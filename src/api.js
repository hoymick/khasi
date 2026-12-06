// Khasi accounts and social API, backed by Cloudflare D1.
// Passwords: PBKDF2-SHA256 with a per-user salt. Sessions: random tokens, only their SHA-256 is stored.
import { personalMessageHash, recoverAddress } from './vendor/tapekit/send/module/src/keys.js';
import { membershipRule } from './membership.js';
import { trustInputs, trustRule, explainInputs, DAY } from './trust.js';
import { signTx, addressOf, txHash } from './signer.js';
import { PAY_TOKENS, TESTNET_TOKENS, TESTNET_NODES, TESTNET_CHAIN_ID, createKhasi, boardEndpoint, readPayload, HUB, isAddress, checksum, parseTapeName, shortNameOf, labelOf, VIP_MIN_CIRCUITS } from './social.js';
import { decodeResult } from './vendor/tapekit/kernel/src/abi.js';
import { SPACES, spaceBySlug } from './spaces.js';

export const COOKIE = '__Host-khasi_s';
export const LIMITS = Object.freeze({ username: [3, 20], password: [8, 200], displayName: 40, bio: 160, post: 500, message: 1000 });
export const PBKDF2_ITERATIONS = 100_000;
const SESSION_SECONDS = 30 * 86400;
const SENT_TOPIC = '0xd75bb8082dd3ae8bb88682115ee1412a8e8051cc81d0e4c01dc3b06c0cf61020';
const RESERVED = new Set(['admin', 'administrator', 'khasi', 'tapeout', 'support', 'root', 'system', 'api', 'login', 'register', 'settings', 'messages', 'onchain', 'square', 'lounge', 'me', 'help', 'moderator', 'official']);

const enc = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const randomHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const lower = (s) => String(s || '').toLowerCase();

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new ApiError(status, message); };

export async function hashPassword(password, salt = randomHex(16), iterations = PBKDF2_ITERATIONS) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations }, key, 256);
  return { hash: hex(bits), salt, iterations };
}
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Plain text in, plain text out: strip control characters except newlines and tabs, trim, cap length.
function cleanText(value, max, { multiline = true, field = 'Text' } = {}) {
  let s = String(value ?? '').normalize('NFC').replace(/\r\n?/g, '\n');
  s = s.replace(multiline ? /[\u0000-\u0008\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '');
  s = s.replace(/[‪-‮⁦-⁩‎‏؜]/g, '').trim();
  if (multiline) s = s.replace(/\n{4,}/g, '\n\n\n');
  if ([...s].length > max) fail(400, `${field} is too long (max ${max} characters).`);
  return s;
}
export function validUsername(u) {
  const s = String(u || '').trim();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(s)) fail(400, 'Usernames are 3–20 letters, numbers or underscores.');
  if (RESERVED.has(s.toLowerCase())) fail(400, 'That username is reserved.');
  return s;
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
}
const sessionCookie = (token, maxAge) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
function cookieValue(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}
export const AVATAR_MAX_BYTES = 300 * 1024;
export const CHAT_IMAGE_MAX_BYTES = 700 * 1024;
async function readBytes(request, max) {
  if (Number(request.headers.get('content-length') || 0) > max) fail(413, 'That picture is too large.');
  const buf = await request.arrayBuffer();
  if (buf.byteLength > max) fail(413, 'That picture is too large.');
  if (!buf.byteLength) fail(400, 'No picture received.');
  return buf;
}
/** Identify an image by its first bytes (never by the client's claimed type). */
export function imageType(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
async function readBody(request) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > 8192) fail(413, 'Request too large.');
  const text = await request.text();
  if (text.length > 8192) fail(413, 'Request too large.');
  try { return text ? JSON.parse(text) : {}; } catch { fail(400, 'Bad request.'); }
}

/** Fixed-window counter in D1. Returns false when the limit is used up. */
async function allow(db, key, limit, seconds) {
  const t = now();
  const row = await db.prepare(
    `INSERT INTO limits(key, count, expires) VALUES(?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET count = CASE WHEN expires <= ?3 THEN 1 ELSE count + 1 END, expires = CASE WHEN expires <= ?3 THEN ?2 ELSE expires END
     RETURNING count`,
  ).bind(key, t + seconds, t).first();
  return !row || row.count <= limit;
}

async function startSession(db, userId) {
  const token = randomHex(32);
  await db.prepare('INSERT INTO user_sessions(token_hash, user_id, expires) VALUES(?, ?, ?)').bind(await sha256(token), userId, now() + SESSION_SECONDS).run();
  return token;
}
async function currentUser(request, db) {
  const token = cookieValue(request, COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return db.prepare('SELECT u.* FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?').bind(await sha256(token), now()).first();
}

export const FOUNDERS = 50;
async function founderNumber(db, u) {
  if (!u || u.role === 'demo') return null;
  const r = await db.prepare("SELECT COUNT(*) n FROM users WHERE id <= ?1 AND (role IS NULL OR role <> 'demo')").bind(u.id).first();
  return r.n <= FOUNDERS ? r.n : null;
}
const POT_ADDRESS = (typeof KHASI_POT !== 'undefined' && KHASI_POT) || null;
const POT_FROM_BLOCK = '0x' + (77768370).toString(16);
// ----- free first circuit, decided by the Khasi Gift Chip (a circuit that REFs 13.2.101 and 14.2.101) -----
const GIFT_CIRCUIT = (typeof KHASI_GIFT_CIRCUIT !== 'undefined' && KHASI_GIFT_CIRCUIT) || null;
export const GIFT_GAS_WEI = 20_000_000_000_000n; // 0.00002 OKB, about five pot claims' worth of gas
/** The Gift Chip's rule, in plain JavaScript, for previews and tests. Bit 0 GIFT, 1 MEMBER, 2 VIP, 3 TRUSTED. */
export function giftRule(v) {
  const t = trustRule(v), m = membershipRule(v & 15);
  return { gift: t.inbox && !m.member, member: m.member, vip: m.vip, trusted: t.trusted };
}
async function askGiftChip(env, v) {
  const local = giftRule(v);
  const chip = env.giftCircuit || GIFT_CIRCUIT;
  if (!chip) return { ...local, by: { onchain: false, reason: 'not-taped-out' } };
  if (env.giftEval) { const b = await env.giftEval(v); return { gift: !!(b & 1), member: !!(b & 2), vip: !!(b & 4), trusted: !!(b & 8), by: { onchain: true, name: chip.name, test: true } }; }
  const w = (x) => BigInt(x).toString(16).padStart(64, '0');
  const hex = (v & 255).toString(16).padStart(2, '0') + ((v >> 8) & 255).toString(16).padStart(2, '0');
  const out = await xl('eth_call', [{ to: chip.processor, data: '0x934d06ea' + w(chip.id) + w(0x40) + w(2) + hex.padEnd(64, '0') }, 'latest']);
  const b = parseInt(out.slice(130, 132), 16);
  const d = { gift: !!(b & 1), member: !!(b & 2), vip: !!(b & 4), trusted: !!(b & 8) };
  return { ...d, by: { onchain: true, processor: chip.processor, id: chip.id, name: chip.name, agreesWithLocal: ['gift', 'member', 'vip', 'trusted'].every((k) => d[k] === local[k]) } };
}
async function giftSend(env, db, tx) {
  if (env.giftSend) return env.giftSend(tx);
  const from = addressOf(env.GIFT_KEY);
  const pending = parseInt(await xl('eth_getTransactionCount', [from, 'pending']), 16);
  await db.prepare('INSERT INTO gift_state(id, nonce) VALUES(1, ?1) ON CONFLICT(id) DO UPDATE SET nonce = MAX(nonce, ?1)').bind(pending).run();
  const { n } = await db.prepare('UPDATE gift_state SET nonce = nonce + 1 WHERE id = 1 RETURNING nonce - 1 AS n').first();
  const price = BigInt(await xl('eth_gasPrice', [])) * 12n / 10n;
  const raw = signTx({ nonce: n, gasPrice: price, gas: tx.gas, to: tx.to, value: tx.value || 0n, data: tx.data || '0x' }, env.GIFT_KEY);
  try { await xl('eth_sendRawTransaction', [raw]); } catch (e) { await db.prepare('UPDATE gift_state SET nonce = ? WHERE id = 1').bind(pending).run(); throw e; }
  return txHash(raw);
}

const POT_TOPIC = '0x08ab0708d78a71006153c62d0954be84882dff52e76e8f4403bba4095c16a7cb';
async function xl(method, params) {
  for (const url of ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com']) {
    try { const r = await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json(); if (r.result !== undefined) return r.result; } catch {}
  }
  throw Error('X Layer did not answer');
}
// Claims are counted from the pot's Claimed events. The node serves 100 blocks per query, so each
// call moves a stored cursor forward by up to 2,000 blocks and keeps the running tally in D1.
async function potClaims(db) {
  if (!POT_ADDRESS) return null;
  let row = await db.prepare('SELECT * FROM pot_scan WHERE id = 1').first().catch(() => null);
  if (!row) row = { block: 77768369, claims: 0, paid: '0', wallets: '', checked_at: 0 };
  const out = () => ({ claims: row.claims, wallets: row.wallets ? row.wallets.split(',').length : 0, paidWei: row.paid, block: row.block });
  if (now() - row.checked_at < 60) return out();
  try {
    const head = parseInt(await xl('eth_blockNumber', []), 16);
    const to = Math.min(head, row.block + 500), logs = [];
    let done = row.block;
    // One range at a time: the public node turns away bursts, so stop at the first refusal and keep what was read.
    for (let f = row.block + 1; f <= to; f += 100) {
      const t = Math.min(to, f + 99);
      try { logs.push(...await xl('eth_getLogs', [{ address: POT_ADDRESS, fromBlock: '0x' + f.toString(16), toBlock: '0x' + t.toString(16), topics: [POT_TOPIC] }])); done = t; } catch { break; }
    }
    const wallets = new Set(row.wallets ? row.wallets.split(',') : []);
    let paid = BigInt(row.paid);
    for (const l of logs) { wallets.add('0x' + l.topics[1].slice(26)); paid += BigInt('0x' + l.data.slice(2 + 128, 2 + 192)); }
    row = { block: done, claims: row.claims + logs.length, paid: paid.toString(), wallets: [...wallets].join(','), checked_at: now() };
    await db.prepare('INSERT INTO pot_scan(id, block, claims, paid, wallets, checked_at) VALUES(1, ?1, ?2, ?3, ?4, ?5) ON CONFLICT(id) DO UPDATE SET block = ?1, claims = ?2, paid = ?3, wallets = ?4, checked_at = ?5').bind(row.block, row.claims, row.paid, row.wallets, row.checked_at).run();
  } catch {}
  return out();
}
const avatarUrl = (u) => (u && u.avatar_at ? `/api/avatar/${u.username}?v=${u.avatar_at}` : null);
export function publicUser(u, extra = {}) {
  if (!u) return null;
  return {
    username: u.username, displayName: u.display_name, bio: u.bio, joined: u.created_at, avatar: avatarUrl(u), team: u.role === 'team', demo: u.role === 'demo',
    tapeout: u.wallet ? { circuits: u.circuits, vip: membershipRule(u.circuits).vip, circuit: u.circuit_name ? { name: u.circuit_name, label: u.circuit_label } : null, checkedAt: u.checked_at } : null,
    ...extra,
  };
}
export const USERNAME_DAYS = 30;
const selfUser = (u) => publicUser(u, { usernameNext: u.username_at ? u.username_at + USERNAME_DAYS * 86400 : null, wallet: u.wallet ? checksum(u.wallet) : null, processors: u.wallet && u.processors ? u.processors.split(',').filter(Boolean).map(Number) : [] });

const POST_SELECT = `SELECT p.id, p.parent_id, p.body, p.created_at, p.deleted, p.onchain_tx, p.onchain_from, p.community, p.space, u.processors,
  u.username, u.display_name, u.wallet, u.circuits, u.circuit_name, u.circuit_label, u.avatar_at, u.role,
  (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS likes,
  (SELECT COUNT(*) FROM posts r WHERE r.parent_id = p.id AND r.deleted = 0) AS replies,
  EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?1) AS liked,
  (SELECT pu.username FROM posts pp JOIN users pu ON pu.id = pp.user_id WHERE pp.id = p.parent_id) AS parent_author
  FROM posts p JOIN users u ON u.id = p.user_id`;
function postOut(r) {
  return {
    id: r.id, parentId: r.parent_id, replyTo: r.parent_author || null, body: r.deleted ? '' : r.body, deleted: !!r.deleted, createdAt: r.created_at,
    community: r.community ?? null, space: r.space || null, holder: r.community != null && !!r.wallet && String(r.processors || '').includes(',' + r.community + ','),
    likes: r.likes, replies: r.replies, liked: !!r.liked,
    onchain: r.onchain_tx ? { tx: r.onchain_tx, from: r.onchain_from } : null,
    author: { username: r.username, displayName: r.display_name, avatar: avatarUrl(r), team: r.role === 'team', demo: r.role === 'demo', tapeout: r.wallet ? { circuits: r.circuits, vip: membershipRule(r.circuits).vip, circuit: r.circuit_name ? { name: r.circuit_name, label: r.circuit_label } : null } : null },
  };
}
// Likes on my posts, replies to my posts and new followers, newest first. ?1 = my user id.
const NOTIFICATIONS_SQL = `
  SELECT 'like' AS kind, l.created_at AS t, u.username, u.display_name, u.avatar_at, p.id AS post_id, substr(p.body, 1, 90) AS snippet
    FROM likes l JOIN posts p ON p.id = l.post_id JOIN users u ON u.id = l.user_id WHERE p.user_id = ?1 AND l.user_id != ?1 AND p.deleted = 0
  UNION ALL
  SELECT 'reply', r.created_at, u.username, u.display_name, u.avatar_at, r.id, substr(r.body, 1, 90)
    FROM posts r JOIN posts p ON p.id = r.parent_id JOIN users u ON u.id = r.user_id WHERE p.user_id = ?1 AND r.user_id != ?1 AND r.deleted = 0
  UNION ALL
  SELECT 'follow', f.created_at, u.username, u.display_name, u.avatar_at, NULL, NULL
    FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.followee_id = ?1`;
const beforeId = (url) => { const b = Number(url.searchParams.get('before')); return Number.isSafeInteger(b) && b > 0 ? b : 2 ** 53; };
const PAGE = 30;

async function userByName(db, username) {
  if (!/^[a-zA-Z0-9_]{1,20}$/.test(username || '')) return null;
  return db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').bind(username).first();
}

/**
 * Route one /api request. `env.DB` is the D1 database; `env.khasi` may supply a TapeOut client (tests).
 */
export async function handleApi(request, env) {
  const db = env.DB;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method;
  try {
    if (!db) fail(503, 'Accounts are not set up yet.');
    if (method === 'POST') {
      const origin = request.headers.get('Origin');
      if (origin !== url.origin) fail(403, 'Request origin was rejected.');
    } else if (method !== 'GET') fail(405, 'Method not allowed.');
    const me = await currentUser(request, db);
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const need = () => me || fail(401, 'Log in first.');
    const seg = path.split('/').slice(2); // ['api', ...] -> after 'api'

    // ----- accounts -----
    if (path === '/api/me' && method === 'GET') {
      if (!me) return json({ user: null });
      const unread = await db.prepare(`SELECT COUNT(*) AS n FROM messages m WHERE m.recipient_id = ?1 AND m.read_at IS NULL AND NOT (${REQUEST_SQL.replace(/u\.id/g, 'm.sender_id')})`).bind(me.id).first();
      const requests = await db.prepare(`SELECT COUNT(DISTINCT m.sender_id) AS n FROM messages m WHERE m.recipient_id = ?1 AND m.read_at IS NULL AND (${REQUEST_SQL.replace(/u\.id/g, 'm.sender_id')}) AND NOT EXISTS (SELECT 1 FROM dm_state h WHERE h.user_id = ?1 AND h.other_id = m.sender_id AND h.state = 'hidden' AND h.since_id >= m.id)`).bind(me.id).first();
      const notes = await db.prepare(`SELECT COUNT(*) AS n FROM (${NOTIFICATIONS_SQL}) WHERE t > ?2`).bind(me.id, me.notif_seen_at || 0).first();
      return json({ user: selfUser(me), unread: unread.n, requests: requests.n, notifications: notes.n });
    }
    if (path === '/api/stats' && method === 'GET') {
      // Every number describes the same people: accounts that are counted (not Demo), and only what they did.
      const c = await db.prepare(`WITH real AS (SELECT id FROM users WHERE role IS NULL OR role <> 'demo') SELECT
        (SELECT COUNT(*) FROM real) users,
        (SELECT COUNT(*) FROM users WHERE wallet IS NOT NULL AND wallet <> '' AND id IN (SELECT id FROM real)) wallets,
        (SELECT COUNT(*) FROM posts WHERE deleted = 0 AND user_id IN (SELECT id FROM real)) posts,
        (SELECT COUNT(*) FROM messages WHERE sender_id IN (SELECT id FROM real) AND recipient_id IN (SELECT id FROM real)) messages,
        (SELECT COUNT(*) FROM follows WHERE follower_id IN (SELECT id FROM real) AND followee_id IN (SELECT id FROM real)) follows,
        (SELECT COUNT(*) FROM users WHERE invited_by IS NOT NULL AND id IN (SELECT id FROM real)) invited,
        (SELECT COUNT(*) FROM users WHERE created_at > ?1 AND id IN (SELECT id FROM real)) week`).bind(now() - 7 * 86400).first();
      const { results: top } = await db.prepare("SELECT i.username, i.display_name, COUNT(*) n FROM users u JOIN users i ON i.id = u.invited_by WHERE (u.role IS NULL OR u.role <> 'demo') GROUP BY i.id ORDER BY n DESC, i.id LIMIT 10").all();
      let mine = null;
      if (me) { const r = await db.prepare('SELECT COUNT(*) n FROM users WHERE invited_by = ?').bind(me.id).first(); mine = { invites: r.n, founder: await founderNumber(db, me) }; }
      return json({ ...c, foundersLeft: Math.max(0, FOUNDERS - c.users), founders: FOUNDERS, pot: await potClaims(db), inviters: top.map((r) => ({ username: r.username, displayName: r.display_name, invites: r.n })), me: mine });
    }
    if (path === '/api/gift' && (method === 'GET' || method === 'POST')) {
      const stock = await db.prepare('SELECT COUNT(*) AS left FROM gift_stock WHERE given_to IS NULL').first();
      const given = me ? await db.prepare('SELECT circuit_id, tx, gas_tx, wallet FROM gift_stock WHERE given_to = ?').bind(me.id).first() : null;
      const chip = env.giftCircuit || GIFT_CIRCUIT;
      const base = { enabled: !!(chip && (env.GIFT_KEY || env.giftSend)), chip: chip ? { name: chip.name, processor: chip.processor, id: chip.id } : null, stockLeft: stock.left, given: given ? { circuit: `${given.circuit_id}.2.101`, tx: given.tx, gasTx: given.gas_tx, wallet: given.wallet } : null };
      if (!me) return method === 'GET' ? json(base) : fail(401, 'Log in first.');
      const facts = await trustFacts(db, me);
      const input = trustInputs(facts);
      let d;
      // Public X Layer nodes sometimes miss a request: try the chip up to 3 times before giving up.
      for (let i = 0; i < 3 && !d; i++) { try { d = await askGiftChip(env, input); } catch { if (i < 2) await new Promise((r) => setTimeout(r, 400 * (i + 1))); } }
      if (!d) { if (method === 'GET') return json({ ...base, decision: null }); fail(503, 'X Layer did not answer. Try again in a moment.'); }
      const why = !me.wallet ? 'Link a wallet in Settings first: that is where your circuit goes.'
        : d.member ? 'You already own a TapeOut circuit, so the chip keeps gifts for newcomers.'
        : !d.gift ? 'The Trust Chip doesn’t let you reach inboxes yet: get 5 followers and make a post (with a linked wallet), and have fewer than 2 reports.'
        : '';
      const out = { ...base, decision: { gift: d.gift, member: d.member, vip: d.vip, trusted: d.trusted, by: d.by }, facts: explainInputs(input), why };
      if (method === 'GET') return json(out);
      if (me.role === 'demo') fail(403, 'Demo accounts can’t receive gifts.');
      if (given) fail(409, `You already received ${base.given.circuit}.`);
      if (!base.enabled) fail(503, 'Free circuits aren’t switched on yet.');
      if (!me.wallet) fail(400, why);
      if (!d.gift) fail(403, `The Gift Chip says not yet. ${why}`.trim());
      let held = null;
      for (let i = 0; i < 3 && !held; i++) { held = await tapeout(env).membership(me.wallet, { fresh: true }).catch(() => null); if (!held && i < 2) await new Promise((r) => setTimeout(r, 400 * (i + 1))); }
      if (!held) {
        // Fall back to the wallet's balance on Genesis CPU X, where Khasi's gifts and chips live.
        const w = (x) => BigInt(x).toString(16).padStart(64, '0');
        const bal = await xl('eth_call', [{ to: chip.processor, data: '0x70a08231' + w(me.wallet) }, 'latest']).catch(() => null);
        if (bal === null) fail(503, 'X Layer did not answer. Try again in a moment.');
        held = { count: Number(BigInt(bal)) + (me.circuits || 0) };
      }
      if (held.count > 0) { await db.prepare('UPDATE users SET circuits = ? WHERE id = ?').bind(held.count, me.id).run(); fail(403, 'Your wallet already owns a TapeOut circuit, so the gifts are kept for newcomers.'); }
      if (!(await allow(db, 'gift-day', 40, 86400))) fail(429, 'Today’s free circuits are all given. Try again tomorrow.');
      const pick = await db.prepare('UPDATE gift_stock SET given_to = ?1, wallet = ?2, given_at = ?3 WHERE circuit_id = (SELECT circuit_id FROM gift_stock WHERE given_to IS NULL ORDER BY circuit_id LIMIT 1) AND given_to IS NULL RETURNING circuit_id').bind(me.id, me.wallet, now()).first().catch(() => null);
      if (!pick) fail(410, 'All free circuits have been given. Use Make my circuit instead.');
      const w = (x) => BigInt(x).toString(16).padStart(64, '0');
      let tx;
      try {
        const from = env.giftFrom || addressOf(env.GIFT_KEY);
        tx = await giftSend(env, db, { to: chip.processor, gas: 120000n, data: '0x23b872dd' + w(from) + w(me.wallet) + w(pick.circuit_id) });
      } catch (e) {
        await db.prepare('UPDATE gift_stock SET given_to = NULL, wallet = NULL, given_at = NULL WHERE circuit_id = ?').bind(pick.circuit_id).run();
        fail(502, 'Sending your circuit failed on X Layer. Nothing was used up; try again.');
      }
      // Only the circuit is gifted. Khasi sends no OKB: anything the person does onchain next
      // (a pot claim, a payment) is paid from their own wallet, so it counts as their own use.
      await db.prepare('UPDATE gift_stock SET tx = ? WHERE circuit_id = ?').bind(tx, pick.circuit_id).run();
      return json({ ...out, given: { circuit: `${pick.circuit_id}.2.101`, tx, wallet: me.wallet } });
    }
    if (path === '/api/register' && method === 'POST') {
      const b = await readBody(request);
      const username = validUsername(b.username);
      const password = String(b.password || '');
      if (password.length < LIMITS.password[0] || password.length > LIMITS.password[1]) fail(400, `Passwords need at least ${LIMITS.password[0]} characters.`);
      if (password.toLowerCase().includes(username.toLowerCase())) fail(400, 'Your password must not contain your username.');
      if (String(b.confirm ?? '') !== password) fail(400, 'Passwords don’t match.');
      const displayName = cleanText(b.displayName || username, LIMITS.displayName, { multiline: false, field: 'Display name' }) || username;
      if (!(await allow(db, 'register:' + ip, 30, 3600))) fail(429, 'Too many sign-ups from this network. Try again later.');
      if (await userByName(db, username)) fail(409, 'That username is taken.');
      const { hash, salt, iterations } = await hashPassword(password);
      let row;
      try {
        const inviter = b.ref ? await userByName(db, String(b.ref).slice(0, 40)) : null;
        row = await db.prepare('INSERT INTO users(username, display_name, pass_hash, pass_salt, pass_iter, created_at, invited_by) VALUES(?, ?, ?, ?, ?, ?, ?) RETURNING *').bind(username, displayName, hash, salt, iterations, now(), inviter && inviter.role !== 'demo' ? inviter.id : null).first();
      } catch { fail(409, 'That username is taken.'); }
      const token = await startSession(db, row.id);
      return json({ user: selfUser(row) }, 201, { 'Set-Cookie': sessionCookie(token, SESSION_SECONDS) });
    }
    if (path === '/api/login' && method === 'POST') {
      const b = await readBody(request);
      const username = String(b.username || '').trim();
      const password = String(b.password || '');
      if (!(await allow(db, 'login-ip:' + ip, 50, 3600)) || !(await allow(db, 'login-user:' + username.toLowerCase(), 10, 900))) fail(429, 'Too many attempts. Wait a few minutes and try again.');
      const u = await userByName(db, username);
      const check = await hashPassword(password, u ? u.pass_salt : 'no-such-user-salt', u ? u.pass_iter : PBKDF2_ITERATIONS);
      if (!u || !sameText(check.hash, u.pass_hash)) fail(401, 'Wrong username or password.');
      const token = await startSession(db, u.id);
      return json({ user: selfUser(u) }, 200, { 'Set-Cookie': sessionCookie(token, SESSION_SECONDS) });
    }
    if (path === '/api/logout' && method === 'POST') {
      const token = cookieValue(request, COOKIE);
      if (token && /^[0-9a-f]{64}$/.test(token)) await db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').bind(await sha256(token)).run();
      return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
    }
    if (path === '/api/password' && method === 'POST') {
      need();
      const b = await readBody(request);
      if (!(await allow(db, 'password:' + me.id, 10, 3600))) fail(429, 'Too many attempts. Try again later.');
      const check = await hashPassword(String(b.current || ''), me.pass_salt, me.pass_iter);
      if (!sameText(check.hash, me.pass_hash)) fail(401, 'Your current password is wrong.');
      const next = String(b.next || '');
      if (String(b.confirm ?? '') !== next) fail(400, 'New passwords don’t match.');
      if (next.length < LIMITS.password[0] || next.length > LIMITS.password[1]) fail(400, `Passwords need at least ${LIMITS.password[0]} characters.`);
      const { hash, salt, iterations } = await hashPassword(next);
      await db.batch([
        db.prepare('UPDATE users SET pass_hash = ?, pass_salt = ?, pass_iter = ? WHERE id = ?').bind(hash, salt, iterations, me.id),
        db.prepare('DELETE FROM user_sessions WHERE user_id = ?').bind(me.id),
      ]);
      const token = await startSession(db, me.id);
      return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token, SESSION_SECONDS) });
    }
    if (path === '/api/profile' && method === 'POST') {
      need();
      const b = await readBody(request);
      const displayName = cleanText(b.displayName, LIMITS.displayName, { multiline: false, field: 'Display name' }) || me.username;
      const bio = cleanText(b.bio, LIMITS.bio, { field: 'Bio' });
      const row = await db.prepare('UPDATE users SET display_name = ?, bio = ? WHERE id = ? RETURNING *').bind(displayName, bio, me.id).first();
      return json({ user: selfUser(row) });
    }

    if (path === '/api/username' && method === 'POST') {
      need();
      const b = await readBody(request);
      const username = validUsername(b.username);
      if (username === me.username) fail(400, 'That is already your username.');
      if (me.username_at && now() < me.username_at + USERNAME_DAYS * 86400) {
        const next = new Date((me.username_at + USERNAME_DAYS * 86400) * 1000).toISOString().slice(0, 10);
        fail(429, `You can change your username once every ${USERNAME_DAYS} days. Next change: ${next}.`);
      }
      const other = await userByName(db, username);
      if (other && other.id !== me.id) fail(409, 'That username is taken.');
      let row;
      try { row = await db.prepare('UPDATE users SET username = ?, username_at = ? WHERE id = ? RETURNING *').bind(username, now(), me.id).first(); } catch { fail(409, 'That username is taken.'); }
      return json({ user: selfUser(row) });
    }

    // ----- profile pictures -----
    if (seg[0] === 'avatar' && seg[1] && seg.length === 2 && method === 'GET') {
      const row = await db.prepare('SELECT a.mime, a.data FROM avatars a JOIN users u ON u.id = a.user_id WHERE u.username = ? COLLATE NOCASE').bind(seg[1]).first();
      if (!row) fail(404, 'No picture.');
      const bytes = Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0));
      return new Response(bytes, { headers: { 'Content-Type': row.mime, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': 'inline' } });
    }
    if (path === '/api/avatar' && method === 'POST') {
      need();
      if (!(await allow(db, 'avatar:' + me.id, 20, 3600))) fail(429, 'You changed your picture a lot. Try again later.');
      const bytes = new Uint8Array(await readBytes(request, AVATAR_MAX_BYTES));
      const mime = imageType(bytes);
      if (!mime) fail(415, 'Upload a JPEG, PNG or WebP image.');
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const t = now();
      await db.batch([
        db.prepare('INSERT INTO avatars(user_id, mime, data, updated_at) VALUES(?1, ?2, ?3, ?4) ON CONFLICT(user_id) DO UPDATE SET mime = ?2, data = ?3, updated_at = ?4').bind(me.id, mime, btoa(bin), t),
        db.prepare('UPDATE users SET avatar_at = ? WHERE id = ?').bind(t, me.id),
      ]);
      return json({ user: selfUser({ ...me, avatar_at: t }) });
    }
    if (path === '/api/avatar/remove' && method === 'POST') {
      need();
      await db.batch([db.prepare('DELETE FROM avatars WHERE user_id = ?').bind(me.id), db.prepare('UPDATE users SET avatar_at = NULL WHERE id = ?').bind(me.id)]);
      return json({ user: selfUser({ ...me, avatar_at: null }) });
    }

    // ----- official communities -----
    if (path === '/api/spaces' && method === 'GET') {
      const [members, posts, mine] = await Promise.all([
        db.prepare('SELECT slug, COUNT(*) AS n FROM space_members GROUP BY slug').all(),
        db.prepare('SELECT space AS slug, COUNT(*) AS n FROM posts WHERE space IS NOT NULL AND deleted = 0 AND parent_id IS NULL GROUP BY space').all(),
        me ? db.prepare('SELECT slug FROM space_members WHERE user_id = ?').bind(me.id).all() : { results: [] },
      ]);
      const count = (rows, slug) => (rows.results.find((r) => r.slug === slug) || { n: 0 }).n;
      const joined = new Set(mine.results.map((r) => r.slug));
      return json({ spaces: SPACES.map((sp) => ({ ...sp, members: count(members, sp.slug), posts: count(posts, sp.slug), joined: joined.has(sp.slug) })) });
    }
    if (seg[0] === 'spaces' && seg[1] && seg[2] === 'join' && method === 'POST') {
      need();
      if (!spaceBySlug(seg[1])) fail(404, 'No such community.');
      const b = await readBody(request);
      if (b.join === false) await db.prepare('DELETE FROM space_members WHERE slug = ? AND user_id = ?').bind(seg[1], me.id).run();
      else await db.prepare('INSERT OR IGNORE INTO space_members(slug, user_id, created_at) VALUES(?, ?, ?)').bind(seg[1], me.id, now()).run();
      const n = await db.prepare('SELECT COUNT(*) AS n FROM space_members WHERE slug = ?').bind(seg[1]).first();
      return json({ joined: b.join !== false, members: n.n });
    }

    // ----- notifications and suggestions -----
    if (path === '/api/notifications' && method === 'GET') {
      need();
      const r = await db.prepare(`SELECT * FROM (${NOTIFICATIONS_SQL}) ORDER BY t DESC LIMIT 50`).bind(me.id).all();
      return json({ seenAt: me.notif_seen_at || 0, notifications: r.results.map((n) => ({ kind: n.kind, at: n.t, postId: n.post_id, snippet: n.snippet, user: { username: n.username, displayName: n.display_name, avatar: avatarUrl(n) } })) });
    }
    if (path === '/api/notifications/seen' && method === 'POST') {
      need();
      await db.prepare('UPDATE users SET notif_seen_at = ? WHERE id = ?').bind(now(), me.id).run();
      return json({ ok: true });
    }
    if (path === '/api/suggestions' && method === 'GET') {
      const r = await db.prepare(`SELECT * FROM users WHERE id != ?1 AND id NOT IN (SELECT followee_id FROM follows WHERE follower_id = ?1) ORDER BY (wallet IS NOT NULL) DESC, circuits DESC, id DESC LIMIT 12`).bind(me ? me.id : 0).all();
      return json({ users: r.results.map((u) => publicUser(u)) });
    }

    // ----- users -----
    if (path === '/api/search' && method === 'GET') {
      const q = String(url.searchParams.get('q') || '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20);
      if (!q) return json({ users: [] });
      const r = await db.prepare("SELECT * FROM users WHERE username LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\' ORDER BY circuits DESC, id LIMIT 20").bind(q.replace(/_/g, '\\_') + '%', '%' + q.replace(/_/g, '\\_') + '%').all();
      return json({ users: r.results.map((u) => publicUser(u)) });
    }
    if (seg[0] === 'users' && seg[1]) {
      const u = await userByName(db, seg[1]);
      if (!u) fail(404, 'No such user.');
      if (seg.length === 2 && method === 'GET') {
        const [followers, following, posts, isFollowing, followsYou] = await Promise.all([
          db.prepare('SELECT COUNT(*) AS n FROM follows WHERE followee_id = ?').bind(u.id).first(),
          db.prepare('SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?').bind(u.id).first(),
          db.prepare('SELECT COUNT(*) AS n, SUM(parent_id IS NOT NULL) AS c FROM posts WHERE user_id = ? AND deleted = 0').bind(u.id).first(),
          me ? db.prepare('SELECT 1 AS y FROM follows WHERE follower_id = ? AND followee_id = ?').bind(me.id, u.id).first() : null,
          me ? db.prepare('SELECT 1 AS y FROM follows WHERE follower_id = ? AND followee_id = ?').bind(u.id, me.id).first() : null,
        ]);
        const chip = await askTrust(env, db, u).catch(() => null);
        return json({ user: publicUser(u, { followers: followers.n, following: following.n, posts: posts.n - (posts.c || 0), comments: posts.c || 0, isFollowing: !!isFollowing, followsYou: !!followsYou, isMe: !!me && me.id === u.id, trusted: !!chip?.trusted, muted: chip ? !chip.canPost : false, founder: await founderNumber(db, u) }) });
      }
      if ((seg[2] === 'followers' || seg[2] === 'following') && seg.length === 3 && method === 'GET') {
        // Who follows this user, or whom this user follows, newest first, with "you follow them" for the viewer.
        const followers = seg[2] === 'followers';
        const before = Number(url.searchParams.get('before')) || 0;
        const r = await db.prepare(`SELECT x.*, f.created_at AS followed_at,
            EXISTS(SELECT 1 FROM follows m WHERE m.follower_id = ?2 AND m.followee_id = x.id) AS you_follow,
            EXISTS(SELECT 1 FROM follows m2 WHERE m2.follower_id = x.id AND m2.followee_id = ?2) AS follows_you
          FROM follows f JOIN users x ON x.id = ${followers ? 'f.follower_id' : 'f.followee_id'}
          WHERE ${followers ? 'f.followee_id' : 'f.follower_id'} = ?1 AND (?3 = 0 OR f.created_at < ?3)
          ORDER BY f.created_at DESC, x.id DESC LIMIT 50`).bind(u.id, me ? me.id : 0, before).all();
        return json({ users: r.results.map((x) => publicUser(x, { isFollowing: !!x.you_follow, followsYou: !!x.follows_you, isMe: !!me && me.id === x.id, followedAt: x.followed_at })) });
      }
      if (seg[2] === 'posts' && method === 'GET') {
        const comments = url.searchParams.get('kind') === 'comments';
        const r = await db.prepare(`${POST_SELECT} WHERE p.user_id = ?2 AND p.deleted = 0 AND p.parent_id IS ${comments ? 'NOT ' : ''}NULL AND p.id < ?3 ORDER BY p.id DESC LIMIT ${PAGE}`).bind(me ? me.id : 0, u.id, beforeId(url)).all();
        return json({ posts: r.results.map(postOut) });
      }
      if (seg[2] === 'trust' && method === 'GET') {
        // How the Trust Chip sees this account: every input and output, and whether X Layer decided it.
        const d = await askTrust(env, db, u);
        return json({ user: publicUser(u), input: d.input, facts: explainInputs(d.input), outputs: { inbox: d.inbox, canRequest: d.canRequest, canPost: d.canPost, trusted: d.trusted }, decidedBy: d.by });
      }
      if (seg[2] === 'report' && method === 'POST') {
        need();
        if (u.id === me.id) fail(400, 'You can’t report yourself.');
        if (!(await allow(db, 'report:' + me.id, 20, 86400))) fail(429, 'You’ve sent a lot of reports today.');
        const b = await readBody(request);
        const reason = cleanText(b.reason || '', 280, { field: 'Reason' }) || '';
        await db.prepare('INSERT INTO reports(reporter_id, user_id, reason, created_at) VALUES(?, ?, ?, ?) ON CONFLICT(reporter_id, user_id) DO UPDATE SET reason = excluded.reason, created_at = excluded.created_at').bind(me.id, u.id, reason, now()).run();
        return json({ ok: true });
      }
      if (seg[2] === 'follow' && method === 'POST') {
        need();
        if (u.id === me.id) fail(400, 'You can’t follow yourself.');
        const b = await readBody(request);
        if (b.follow === false) await db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').bind(me.id, u.id).run();
        else {
          if (!(await allow(db, 'follow:' + me.id, 200, 3600))) fail(429, 'Slow down a little.');
          await db.prepare('INSERT OR IGNORE INTO follows(follower_id, followee_id, created_at) VALUES(?, ?, ?)').bind(me.id, u.id, now()).run();
        }
        return json({ ok: true, following: b.follow !== false });
      }
    }

    // ----- posts -----
    if (path === '/api/feed' && method === 'GET') {
      const scope = url.searchParams.get('scope');
      if (scope === 'following') {
        need();
        const r = await db.prepare(`${POST_SELECT} WHERE p.parent_id IS NULL AND p.deleted = 0 AND p.id < ?2 AND (p.user_id = ?1 OR p.user_id IN (SELECT followee_id FROM follows WHERE follower_id = ?1)) ORDER BY p.id DESC LIMIT ${PAGE}`).bind(me.id, beforeId(url)).all();
        return json({ posts: r.results.map(postOut) });
      }
      const space = url.searchParams.get('space');
      if (space !== null) {
        if (!spaceBySlug(space)) fail(404, 'No such community.');
        const r = await db.prepare(`${POST_SELECT} WHERE p.parent_id IS NULL AND p.deleted = 0 AND p.space = ?3 AND p.id < ?2 ORDER BY p.id DESC LIMIT ${PAGE}`).bind(me ? me.id : 0, beforeId(url), space).all();
        return json({ posts: r.results.map(postOut) });
      }
      if (scope === 'communities') {
        need();
        const r = await db.prepare(`${POST_SELECT} WHERE p.parent_id IS NULL AND p.deleted = 0 AND p.id < ?2 AND p.space IN (SELECT slug FROM space_members WHERE user_id = ?1) ORDER BY p.id DESC LIMIT ${PAGE}`).bind(me.id, beforeId(url)).all();
        return json({ posts: r.results.map(postOut) });
      }
      const community = url.searchParams.get('community');
      if (community !== null) {
        const c = Number(community);
        if (!Number.isSafeInteger(c) || c < 0 || c > 1e9) fail(400, 'Bad community.');
        const r = await db.prepare(`${POST_SELECT} WHERE p.parent_id IS NULL AND p.deleted = 0 AND p.community = ?3 AND p.id < ?2 ORDER BY p.id DESC LIMIT ${PAGE}`).bind(me ? me.id : 0, beforeId(url), c).all();
        return json({ posts: r.results.map(postOut) });
      }
      if (scope === 'vip') {
        const r = await db.prepare(`${POST_SELECT} WHERE p.parent_id IS NULL AND p.deleted = 0 AND p.id < ?2 AND u.wallet IS NOT NULL AND u.circuits >= ${VIP_MIN_CIRCUITS} ORDER BY p.id DESC LIMIT ${PAGE}`).bind(me ? me.id : 0, beforeId(url)).all();
        return json({ posts: r.results.map(postOut) });
      }
      const r = await db.prepare(`${POST_SELECT} WHERE p.parent_id IS NULL AND p.deleted = 0 AND p.id < ?2 ORDER BY p.id DESC LIMIT ${PAGE}`).bind(me ? me.id : 0, beforeId(url)).all();
      return json({ posts: r.results.map(postOut) });
    }
    if (path === '/api/posts' && method === 'POST') {
      need();
      const b = await readBody(request);
      const body = cleanText(b.body, LIMITS.post, { field: 'Post' });
      if (!body) fail(400, 'Write something first.');
      let parentId = null;
      if (b.parentId !== undefined && b.parentId !== null) {
        parentId = Number(b.parentId);
        const parent = Number.isSafeInteger(parentId) ? await db.prepare('SELECT id, deleted FROM posts WHERE id = ?').bind(parentId).first() : null;
        if (!parent || parent.deleted) fail(404, 'That post no longer exists.');
      }
      let space = null;
      if (b.space !== undefined && b.space !== null && parentId === null) {
        if (!spaceBySlug(String(b.space))) fail(400, 'No such community.');
        space = String(b.space);
      }
      let community = null;
      if (space === null && b.community !== undefined && b.community !== null && parentId === null) {
        community = Number(b.community);
        if (!Number.isSafeInteger(community) || community < 0 || community > 1e9) fail(400, 'Bad community.');
      }
      if (!(await allow(db, 'post:' + me.id, 30, 600))) fail(429, 'You’re posting very fast. Take a short break.');
      const chip = await askTrust(env, db, me);
      if (!chip.canPost) fail(403, `${chipName(chip)} has muted this account: 3 or more people reported it in the last 30 days. You can still read and message.`);
      const row = await db.prepare('INSERT INTO posts(user_id, parent_id, body, created_at, community, space) VALUES(?, ?, ?, ?, ?, ?) RETURNING id').bind(me.id, parentId, body, now(), community, space).first();
      if (space) await db.prepare('INSERT OR IGNORE INTO space_members(slug, user_id, created_at) VALUES(?, ?, ?)').bind(space, me.id, now()).run();
      const full = await db.prepare(`${POST_SELECT} WHERE p.id = ?2`).bind(me.id, row.id).first();
      return json({ post: postOut(full) }, 201);
    }
    if (seg[0] === 'posts' && seg[1]) {
      const id = Number(seg[1]);
      if (!Number.isSafeInteger(id)) fail(404, 'No such post.');
      const post = await db.prepare(`${POST_SELECT} WHERE p.id = ?2`).bind(me ? me.id : 0, id).first();
      if (!post) fail(404, 'No such post.');
      if (seg.length === 2 && method === 'GET') {
        const replies = await db.prepare(`${POST_SELECT} WHERE p.parent_id = ?2 AND p.deleted = 0 ORDER BY p.id ASC LIMIT 200`).bind(me ? me.id : 0, id).all();
        const parent = post.parent_id ? await db.prepare(`${POST_SELECT} WHERE p.id = ?2`).bind(me ? me.id : 0, post.parent_id).first() : null;
        return json({ post: postOut(post), parent: parent ? postOut(parent) : null, replies: replies.results.map(postOut) });
      }
      if (seg[2] === 'like' && method === 'POST') {
        need();
        if (post.deleted) fail(404, 'That post no longer exists.');
        const b = await readBody(request);
        if (b.like === false) await db.prepare('DELETE FROM likes WHERE user_id = ? AND post_id = ?').bind(me.id, id).run();
        else await db.prepare('INSERT OR IGNORE INTO likes(user_id, post_id, created_at) VALUES(?, ?, ?)').bind(me.id, id, now()).run();
        const n = await db.prepare('SELECT COUNT(*) AS n FROM likes WHERE post_id = ?').bind(id).first();
        return json({ liked: b.like !== false, likes: n.n });
      }
      if (seg[2] === 'delete' && method === 'POST') {
        need();
        if (post.username.toLowerCase() !== me.username.toLowerCase()) fail(403, 'You can only delete your own posts.');
        await db.prepare('UPDATE posts SET deleted = 1, body = \'\' WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }
      if (seg[2] === 'onchain' && method === 'POST') {
        need();
        if (post.username.toLowerCase() !== me.username.toLowerCase()) fail(403, 'Not your post.');
        if (post.onchain_tx) return json({ onchain: { tx: post.onchain_tx, from: post.onchain_from } });
        const b = await readBody(request);
        const proof = await verifyOnchainCopy(env, me, post.body, String(b.tx || ''));
        await db.prepare('UPDATE posts SET onchain_tx = ?, onchain_from = ? WHERE id = ?').bind(proof.tx, proof.from, id).run();
        return json({ onchain: { tx: proof.tx, from: proof.from } });
      }
    }

    // ----- direct messages -----
    if (path === '/api/messages' && method === 'GET') {
      need();
      const r = await db.prepare(
        `SELECT u.username, u.display_name, u.wallet, u.circuits, u.circuit_name, u.circuit_label, u.avatar_at, u.role, m.body, m.kind, m.meta, m.created_at, m.sender_id,
           (SELECT COUNT(*) FROM messages x WHERE x.sender_id = u.id AND x.recipient_id = ?1 AND x.read_at IS NULL) AS unread,
           ${REQUEST_SQL} AS request
         FROM (SELECT CASE WHEN sender_id = ?1 THEN recipient_id ELSE sender_id END AS other, MAX(id) AS last FROM messages WHERE sender_id = ?1 OR recipient_id = ?1 GROUP BY other) c
         JOIN messages m ON m.id = c.last JOIN users u ON u.id = c.other
         WHERE NOT EXISTS (SELECT 1 FROM dm_state h WHERE h.user_id = ?1 AND h.other_id = u.id AND h.state = 'hidden' AND h.since_id >= c.last)
         ORDER BY c.last DESC LIMIT 100`,
      ).bind(me.id).all();
      return json({ conversations: r.results.map((c) => ({ user: publicUser({ username: c.username, display_name: c.display_name, bio: '', created_at: 0, wallet: c.wallet, circuits: c.circuits, circuit_name: c.circuit_name, circuit_label: c.circuit_label, avatar_at: c.avatar_at, role: c.role }), last: { body: messagePreview(c), createdAt: c.created_at, mine: c.sender_id === me.id }, unread: c.unread, request: !!c.request })) });
    }
    if (seg[0] === 'chat-images' && seg[1] && method === 'GET') {
      need();
      const img = await db.prepare('SELECT i.mime, i.data FROM message_images i JOIN messages m ON m.id = i.message_id WHERE i.message_id = ? AND (m.sender_id = ?2 OR m.recipient_id = ?2)').bind(Number(seg[1]) || 0, me.id).first();
      if (!img) fail(404, 'No such photo.');
      const bin = atob(img.data), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Response(bytes, { headers: { 'Content-Type': img.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" } });
    }
    if (seg[0] === 'messages' && seg[1] && seg[2] === 'photo' && method === 'POST') {
      need();
      const other = await userByName(db, seg[1]);
      if (!other) fail(404, 'No such user.');
      if (other.id === me.id) fail(400, 'You can’t message yourself.');
      if (!(await allow(db, 'dmphoto:' + me.id, 30, 3600))) fail(429, 'You’ve sent a lot of photos. Try again later.');
      const bytes = new Uint8Array(await readBytes(request, CHAT_IMAGE_MAX_BYTES));
      const mime = imageType(bytes);
      if (!mime) fail(415, 'Send a JPEG, PNG or WebP photo.');
      const caption = cleanText(url.searchParams.get('caption') || '', LIMITS.message, { field: 'Caption' }) || '';
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const chipP = await askTrust(env, db, me, other);
      const row = await db.prepare("INSERT INTO messages(sender_id, recipient_id, body, kind, req, created_at) VALUES(?, ?, ?, 'image', " + (chipP.inbox ? 0 : 1) + ", ?) RETURNING id, created_at").bind(me.id, other.id, caption, now()).first();
      await db.prepare('INSERT INTO message_images(message_id, mime, data) VALUES(?, ?, ?)').bind(row.id, mime, btoa(bin)).run();
      return json({ message: messageOut({ id: row.id, sender_id: me.id, body: caption, kind: 'image', created_at: row.created_at }, me.id) }, 201);
    }
    if (seg[0] === 'messages' && seg[1] && seg[2] === 'payment' && method === 'POST') {
      need();
      const other = await userByName(db, seg[1]);
      if (!other) fail(404, 'No such user.');
      if (other.id === me.id) fail(400, 'You can’t pay yourself.');
      if (!me.wallet) fail(400, 'Link your wallet in Settings first.');
      if (!other.wallet) fail(400, `@${other.username} hasn’t linked a wallet yet.`);
      const b = await readBody(request);
      const note = cleanText(b.note || '', 280, { field: 'Note' }) || '';
      const tx = lower(String(b.tx || ''));
      const testnet = b.network === 'testnet';
      const payKey = (testnet ? 'testnet:' : '') + tx;
      if (!(await allow(db, 'dmpay:' + me.id, 60, 3600))) fail(429, 'Too many payment checks. Try again later.');
      const seen = await db.prepare('SELECT id FROM messages WHERE pay_tx = ?').bind(payKey).first();
      if (seen) fail(409, 'That payment is already in a chat.');
      let pay;
      try { pay = testnet ? await tapeoutTestnet(env).verifyPayment(tx, me.wallet, other.wallet, { tokens: TESTNET_TOKENS }) : await tapeout(env).verifyPayment(tx, me.wallet, other.wallet); }
      catch (e) { fail(e.pending ? 409 : 400, e.message); }
      const meta = JSON.stringify({ symbol: pay.symbol, decimals: pay.decimals, amount: pay.amount, tx, to: checksum(other.wallet), block: pay.block, ...(testnet ? { network: 'testnet' } : {}) });
      let row;
      try { row = await db.prepare("INSERT INTO messages(sender_id, recipient_id, body, kind, meta, pay_tx, created_at) VALUES(?, ?, ?, 'payment', ?, ?, ?) RETURNING id, created_at").bind(me.id, other.id, note, meta, payKey, now()).first(); }
      catch { fail(409, 'That payment is already in a chat.'); }
      return json({ message: messageOut({ id: row.id, sender_id: me.id, body: note, kind: 'payment', meta, created_at: row.created_at }, me.id) }, 201);
    }
    if (seg[0] === 'messages' && seg[1] && (seg[2] === 'accept' || seg[2] === 'decline') && method === 'POST') {
      // Message requests: accept moves the chat to your inbox; decline tucks it away until they write again.
      need();
      const other = await userByName(db, seg[1]);
      if (!other) fail(404, 'No such user.');
      const last = await db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM messages WHERE sender_id = ? AND recipient_id = ?').bind(other.id, me.id).first();
      await db.prepare("INSERT INTO dm_state(user_id, other_id, state, since_id, created_at) VALUES(?, ?, ?, ?, ?) ON CONFLICT(user_id, other_id) DO UPDATE SET state = excluded.state, since_id = excluded.since_id, created_at = excluded.created_at")
        .bind(me.id, other.id, seg[2] === 'accept' ? 'accepted' : 'hidden', last.id, now()).run();
      if (seg[2] === 'decline') await db.prepare('UPDATE messages SET read_at = ? WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL').bind(now(), other.id, me.id).run();
      return json({ ok: true });
    }
    if (seg[0] === 'messages' && seg[1] && seg[2] === 'request' && method === 'POST') {
      // Ask someone to pay you: a chat card they can pay with one tap. Nothing moves until they pay.
      need();
      const other = await userByName(db, seg[1]);
      if (!other) fail(404, 'No such user.');
      if (other.id === me.id) fail(400, 'You can’t ask yourself for money.');
      if (!me.wallet) fail(400, 'Link your wallet in Settings first, so they know where to pay.');
      if (!(await allow(db, 'dmreq:' + me.id, 30, 3600))) fail(429, 'Too many requests. Try again later.');
      const b = await readBody(request);
      const testnet = b.network === 'testnet';
      const list = testnet ? TESTNET_TOKENS : PAY_TOKENS;
      const token = list.find((t) => t.symbol === b.symbol);
      if (!token) fail(400, 'Pick a token.');
      const amount = String(b.amount || '').trim();
      if (!/^\d{1,12}(\.\d{1,18})?$/.test(amount) || !/[1-9]/.test(amount)) fail(400, 'Enter an amount, like 5 or 0.25.');
      if ((amount.split('.')[1] || '').length > token.decimals) fail(400, `${token.symbol} has ${token.decimals} decimal places at most.`);
      const note = cleanText(b.note || '', 280, { field: 'Note' }) || '';
      const chip = await askTrust(env, db, me, other);
      if (!chip.canRequest) fail(403, `${chipName(chip)} says not yet: to ask someone for money, they must follow you, or you need more trust (a linked wallet plus history on Khasi), and fewer than 2 reports. Tap "How the chip sees you" on your profile.`);
      const meta = JSON.stringify({ symbol: token.symbol, amount, to: checksum(me.wallet), ...(testnet ? { network: 'testnet' } : {}) });
      const row = await db.prepare("INSERT INTO messages(sender_id, recipient_id, body, kind, meta, req, created_at) VALUES(?, ?, ?, 'payreq', ?, ?, ?) RETURNING id, created_at").bind(me.id, other.id, note, meta, chip.inbox ? 0 : 1, now()).first();
      return json({ message: messageOut({ id: row.id, sender_id: me.id, body: note, kind: 'payreq', meta, created_at: row.created_at }, me.id) }, 201);
    }
    if (seg[0] === 'messages' && seg[1] && seg[2] === 'typing' && method === 'POST') {
      need();
      const other = await userByName(db, seg[1]);
      if (!other) fail(404, 'No such user.');
      await db.prepare('INSERT INTO typing(user_id, other_id, at) VALUES(?1, ?2, ?3) ON CONFLICT(user_id, other_id) DO UPDATE SET at = ?3').bind(me.id, other.id, now()).run();
      return json({ ok: true });
    }
    if (seg[0] === 'messages' && seg[1]) {
      need();
      const other = await userByName(db, seg[1]);
      if (!other) fail(404, 'No such user.');
      if (method === 'GET') {
        const after = Number(url.searchParams.get('after')) || 0;
        const r = await db.prepare('SELECT id, sender_id, body, kind, meta, created_at FROM messages WHERE ((sender_id = ?1 AND recipient_id = ?2) OR (sender_id = ?2 AND recipient_id = ?1)) AND id > ?3 ORDER BY id DESC LIMIT 200').bind(me.id, other.id, after).all();
        await db.prepare('UPDATE messages SET read_at = ? WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL').bind(now(), other.id, me.id).run();
        // Seen: the newest of my messages they have read. Typing: they typed to me in the last 6 seconds.
        const sn = await db.prepare('SELECT MAX(id) AS id, MAX(read_at) AS at FROM messages WHERE sender_id = ?1 AND recipient_id = ?2 AND read_at IS NOT NULL').bind(me.id, other.id).first();
        const ty = await db.prepare('SELECT at FROM typing WHERE user_id = ?1 AND other_id = ?2').bind(other.id, me.id).first();
        const live = { seenUpTo: sn?.id || 0, seenAt: sn?.at || null, typing: !!ty && now() - ty.at <= 6 };
        const rq = await db.prepare(`SELECT ${REQUEST_SQL.replace(/u\.id/g, '?2')} AS request, EXISTS(SELECT 1 FROM messages WHERE sender_id = ?2 AND recipient_id = ?1) AS theyWrote`).bind(me.id, other.id).first();
        return json({ ...live, user: publicUser(other), messages: r.results.reverse().map((m) => messageOut(m, me.id)), tokens: PAY_TOKENS, testTokens: TESTNET_TOKENS, payTo: other.wallet ? checksum(other.wallet) : null, canPay: !!me.wallet, request: !!(rq.request && rq.theyWrote) });
      }
      if (method === 'POST') {
        if (other.id === me.id) fail(400, 'You can’t message yourself.');
        const b = await readBody(request);
        const body = cleanText(b.body, LIMITS.message, { field: 'Message' });
        if (!body) fail(400, 'Write a message first.');
        if (!(await allow(db, 'dm:' + me.id, 60, 600))) fail(429, 'You’re sending messages very fast. Take a short break.');
        const chip = await askTrust(env, db, me, other);
        const row = await db.prepare('INSERT INTO messages(sender_id, recipient_id, body, created_at, req) VALUES(?, ?, ?, ?, ?) RETURNING id, created_at').bind(me.id, other.id, body, now(), chip.inbox ? 0 : 1).first();
        await db.prepare('DELETE FROM typing WHERE user_id = ? AND other_id = ?').bind(me.id, other.id).run();
        return json({ message: { id: row.id, kind: 'text', body, createdAt: row.created_at, mine: true }, chip: { inbox: chip.inbox, by: chip.by } }, 201);
      }
    }

    // ----- TapeOut wallet link -----
    if (path === '/api/wallet/challenge' && method === 'POST') {
      need();
      const b = await readBody(request);
      if (!isAddress(b.address)) fail(400, 'Invalid wallet address.');
      const wallet = checksum(b.address);
      const nonce = randomHex(16);
      const message = `Khasi wallet link\n\nI am @${me.username} on ${url.host} and I own this wallet.\n\nWallet: ${wallet}\nNonce: ${nonce}\nExpires: ${new Date((now() + 600) * 1000).toISOString()}\n\nThis signature only links your wallet to your Khasi profile. It is not a transaction and costs nothing.`;
      await db.prepare('INSERT INTO wallet_nonces(nonce_hash, user_id, wallet, message, expires) VALUES(?, ?, ?, ?, ?)').bind(await sha256(nonce), me.id, lower(wallet), message, now() + 600).run();
      return json({ nonce, message });
    }
    if (path === '/api/wallet/verify' && method === 'POST') {
      need();
      const b = await readBody(request);
      const row = await db.prepare('DELETE FROM wallet_nonces WHERE nonce_hash = ? AND user_id = ? AND expires > ? RETURNING *').bind(await sha256(String(b.nonce || '')), me.id, now()).first();
      if (!row) fail(400, 'That link request expired. Try again.');
      let signer;
      try { signer = recoverAddress(personalMessageHash(row.message), String(b.signature || '')); } catch { fail(400, 'The signature could not be checked.'); }
      if (lower(signer) !== row.wallet) fail(400, 'The signature is not from that wallet.');
      const taken = await db.prepare('SELECT id FROM users WHERE wallet = ? AND id != ?').bind(row.wallet, me.id).first();
      if (taken) fail(409, 'That wallet is already linked to another Khasi account.');
      const m = await tapeout(env).membership(row.wallet, { fresh: true });
      // Signing with a wallet is a deliberate act by a person: a Demo account that links one becomes a normal account.
      const updated = await db.prepare("UPDATE users SET wallet = ?, wallet_at = ?, circuits = ?, processors = ?, circuit_name = NULL, circuit_label = NULL, checked_at = ?, role = CASE WHEN role = 'demo' THEN NULL ELSE role END WHERE id = ? RETURNING *").bind(row.wallet, now(), m.count, processorList(m), now(), me.id).first();
      return json({ user: selfUser(updated) });
    }
    if (path === '/api/wallet/refresh' && method === 'POST') {
      need();
      if (!me.wallet) fail(400, 'Link a wallet first.');
      if (!(await allow(db, 'refresh:' + me.id, 20, 3600))) fail(429, 'You refreshed a lot. Try again later.');
      const m = await tapeout(env).membership(me.wallet, { fresh: true });
      let name = me.circuit_name, label = me.circuit_label;
      if (name) {
        const r = await tapeout(env).resolve(name).catch(() => null);
        if (!r || lower(r.holder) !== me.wallet) { name = null; label = null; }
      }
      const updated = await db.prepare('UPDATE users SET circuits = ?, processors = ?, circuit_name = ?, circuit_label = ?, checked_at = ? WHERE id = ? RETURNING *').bind(m.count, processorList(m), name, label, now(), me.id).first();
      return json({ user: selfUser(updated) });
    }
    if (path === '/api/wallet/circuit' && method === 'POST') {
      need();
      if (!me.wallet) fail(400, 'Link a wallet first.');
      const b = await readBody(request);
      let parsed;
      try { parsed = parseTapeName(String(b.name || '')); } catch (e) { fail(400, e.message || 'That is not an X Layer .tape name.'); }
      const r = await tapeout(env).resolve(parsed);
      if (r.status !== 'ok' && r.status !== 'not-opened') fail(400, 'That circuit does not exist on X Layer.');
      if (lower(r.holder) !== me.wallet) fail(403, 'Your linked wallet does not hold that circuit.');
      const updated = await db.prepare('UPDATE users SET circuit_name = ?, circuit_label = ? WHERE id = ? RETURNING *').bind(shortNameOf(r.tokenId, r.cpu), labelOf(r.tokenId, r.cpu), me.id).first();
      return json({ user: selfUser(updated) });
    }
    if (path === '/api/wallet/unlink' && method === 'POST') {
      need();
      const updated = await db.prepare('UPDATE users SET wallet = NULL, wallet_at = NULL, circuits = 0, processors = NULL, circuit_name = NULL, circuit_label = NULL, checked_at = NULL WHERE id = ? RETURNING *').bind(me.id).first();
      return json({ user: selfUser(updated) });
    }

    fail(404, 'Not found.');
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
}

const processorList = (m) => (m && Array.isArray(m.byProcessor) && m.byProcessor.length ? ',' + m.byProcessor.map((p) => Number(p.cpu)).join(',') + ',' : null);
let defaultTapeout = null;
const MEMBERSHIP_CIRCUIT = typeof KHASI_MEMBERSHIP_CIRCUIT !== 'undefined' ? KHASI_MEMBERSHIP_CIRCUIT : null;
let testnetTapeout = null;
const tapeoutTestnet = (env) => env.khasiTest || (testnetTapeout = testnetTapeout || createKhasi({ rpcUrls: TESTNET_NODES, chainId: TESTNET_CHAIN_ID }));
const TRUST_CIRCUIT = typeof KHASI_TRUST_CIRCUIT !== 'undefined' ? KHASI_TRUST_CIRCUIT : null;
const tapeout = (env) => env.khasi || (defaultTapeout = defaultTapeout || createKhasi({ membershipCircuit: MEMBERSHIP_CIRCUIT, trustCircuit: TRUST_CIRCUIT }));

/** Facts Khasi feeds the Trust Chip about `u` (and, for a person-to-person check, whether `other` follows `u`). */
async function trustFacts(db, u, other = null) {
  const [act, fol, rep, fb] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND deleted = 0').bind(u.id).first(),
    db.prepare('SELECT COUNT(*) AS n FROM follows WHERE followee_id = ?').bind(u.id).first(),
    // reports in the last 30 days from accounts at least a day old, one per reporter
    db.prepare('SELECT COUNT(*) AS n FROM reports r JOIN users x ON x.id = r.reporter_id WHERE r.user_id = ? AND r.created_at >= ? AND x.created_at <= ?').bind(u.id, now() - 30 * DAY, now() - DAY).first(),
    other ? db.prepare('SELECT 1 AS y FROM follows WHERE follower_id = ? AND followee_id = ?').bind(other.id, u.id).first() : null,
  ]);
  return { circuits: u.wallet ? u.circuits || 0 : 0, ageSeconds: now() - u.created_at, activity: act.n, followers: fol.n, reports: rep.n, wallet: !!u.wallet, followedByOther: !!fb };
}
/** Ask the Trust Chip (on X Layer when taped out). Returns { inbox, canRequest, canPost, trusted, by, input }. */
async function askTrust(env, db, u, other = null) {
  const input = trustInputs(await trustFacts(db, u, other));
  const k = tapeout(env);
  const d = k.decideTrust ? await k.decideTrust(input) : { ...trustRule(input), by: { onchain: false, reason: 'not-taped-out' } };
  return { ...d, input };
}
const chipName = (d) => (d.by?.name ? `the Trust Chip (${d.by.name})` : 'the Trust Chip');

/**
 * Check that `tx` is a successful X Layer transaction whose hub Sent log carries this exact post,
 * sent to the Square from the container of the user's chosen circuit by the user's linked wallet.
 */

// ----- direct message shapes -----
function formatUnits(raw, decimals) {
  const v = BigInt(raw), base = 10n ** BigInt(decimals);
  const whole = v / base, frac = (v % base).toString().padStart(decimals, '0').replace(/0+$/, '').slice(0, 6);
  return whole.toString() + (frac ? '.' + frac : '');
}
// A chat is a request when the Trust Chip sent every message from them to Requests (messages.req),
// you don't follow them, you have never written to them, and you haven't accepted it.
// ?1 = me; u.id = the other person.
const REQUEST_SQL = `(NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ?1 AND f.followee_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM messages s WHERE s.sender_id = ?1 AND s.recipient_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM messages t WHERE t.sender_id = u.id AND t.recipient_id = ?1 AND t.req = 0)
  AND NOT EXISTS (SELECT 1 FROM dm_state a WHERE a.user_id = ?1 AND a.other_id = u.id AND a.state = 'accepted'))`;
function messageOut(m, meId) {
  const out = { id: m.id, kind: m.kind || 'text', body: m.body, createdAt: m.created_at, mine: m.sender_id === meId };
  if (out.kind === 'image') out.image = `/api/chat-images/${m.id}`;
  if (out.kind === 'payment' && m.meta) { const p = JSON.parse(m.meta); out.payment = { ...p, display: formatUnits(p.amount, p.decimals) }; }
  if (out.kind === 'payreq' && m.meta) out.payreq = JSON.parse(m.meta);
  return out;
}
function messagePreview(m) {
  if (m.kind === 'image') return '📷 Photo' + (m.body ? ' · ' + m.body : '');
  if (m.kind === 'payment' && m.meta) { const p = JSON.parse(m.meta); return `💸 ${formatUnits(p.amount, p.decimals)} ${p.network === 'testnet' ? 'test ' : ''}${p.symbol}` + (m.body ? ' · ' + m.body : ''); }
  if (m.kind === 'payreq' && m.meta) { const p = JSON.parse(m.meta); return `🧾 Requested ${p.amount} ${p.network === 'testnet' ? 'test ' : ''}${p.symbol}` + (m.body ? ' · ' + m.body : ''); }
  return m.body;
}

async function verifyOnchainCopy(env, me, body, tx) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) fail(400, 'Bad transaction hash.');
  if (!me.wallet || !me.circuit_name) fail(400, 'Link a wallet and choose your circuit first.');
  const k = tapeout(env);
  const receipt = await k.receipt(tx);
  if (!receipt) fail(409, 'X Layer has not confirmed that transaction yet.');
  if (receipt.status !== '0x1') fail(400, 'That transaction failed on X Layer.');
  if (lower(receipt.from) !== me.wallet) fail(403, 'That transaction was not sent by your linked wallet.');
  const circuit = await k.resolve(me.circuit_name);
  const square = boardEndpoint('square');
  for (const log of receipt.logs || []) {
    if (lower(log.address) !== HUB || !log.topics || lower(log.topics[0]) !== SENT_TOPIC) continue;
    if (lower(log.topics[1]) !== square || lower('0x' + log.topics[2].slice(-40)) !== lower(circuit.container)) continue;
    const [, , payload] = decodeResult(['uint', 'uint', 'bytes'], log.data);
    const content = readPayload(payload);
    if (content.status === 'ok' && content.body === body) return { tx: lower(tx), from: circuit.label };
  }
  fail(400, 'That transaction does not contain this post.');
}

// Shared with the MCP server (src/mcp.js), which lets AI agents ask Khasi's chips.
export { askTrust, askGiftChip, trustFacts, userByName, tapeout as khasiChain };
