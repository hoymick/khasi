// Khasi's TapeOut layer: membership checks, public boards, inboxes, profiles and posting.
// Everything is read from X Layer mainnet (196) through TapeKit (TAP-10 reference implementation).
// Khasi only sends PUBLIC TapeSend messages (payload kind 0x00). It never asks for the TapeSend
// key-derivation signature: TAP-10 §14.2 reserves that for the official TapeSend client.
import { createTapeSendChain, endpointId, parseEndpointId, HUB_MAINNET } from './vendor/tapekit/send/module/src/chain.js';
import { encodePublic, parsePayload } from './vendor/tapekit/send/module/src/payload.js';
import { encodeContent, decodeContent, displayText } from './vendor/tapekit/send/module/src/content.js';
import { XLAYER_MAINNET } from './vendor/tapekit/kernel/src/config.js';
import { createChainKernel } from './vendor/tapekit/kernel/src/kernel.js';
import { parseInput, formatLabel, InputError } from './vendor/tapekit/kernel/src/name.js';
import { keccakHex, toChecksumAddress } from './vendor/tapekit/kernel/src/keccak.js';
import { decodeResult } from './vendor/tapekit/kernel/src/abi.js';
import { MEMBERSHIP_NETLIST, membershipInput, decodeMembershipOutput, membershipRule, readMembershipCircuit } from './membership.js';
import { TRUST_NETLIST, trustRule, trustInputHex, decodeTrustOutput, readTrustCircuit } from './trust.js';

export const CHAIN_ID = 196;
export const CHAIN_HEX = '0xc4';
export const EXPLORER = 'https://www.okx.com/web3/explorer/xlayer';
// www.tapesend.com (the only origin TAP-10 allows to derive keys) is a parked domain as of 2026-12-04,
// so Khasi points people to TapeOut's source for the official TapeSend client instead.
export const TAPESEND_SOURCE = 'https://github.com/TapeOutProtocol/TapeKit/tree/main/apps/tapesend';
export const VIP_MIN_CIRCUITS = 3;
export const BODY_MAX_BYTES = 4000;
export const MULTICALL3 = '0xca11bde05977b3631167028862be2a173976ca11';
export const HUB = HUB_MAINNET;

const ZERO32 = '0x' + '0'.repeat(64);
const lower = (s) => String(s).toLowerCase();
const hexToBytes = (h) => { const s = h.replace(/^0x/, ''); const out = new Uint8Array(s.length / 2); for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16); return out; };
const bytesToHex = (b) => '0x' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const word = (n) => BigInt(n).toString(16).padStart(64, '0');

export const isAddress = (a) => typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a);
export const checksum = (a) => toChecksumAddress(lower(a));

/**
 * Board endpoints. A board is an ownerless TapeSend inbox: its address is derived from a fixed
 * label, so no circuit holder controls it and nobody can read private mail sent to it. Posts are
 * public messages from holders' containers, stored in the DeWEB hub on X Layer.
 */
export const boardAddress = (label) => '0x' + keccakHex(new TextEncoder().encode(label)).slice(-40);
export const BOARDS = Object.freeze({
  square: Object.freeze({ key: 'square', title: 'The Square', label: 'khasi:board:square:v1', vipOnly: false }),
  lounge: Object.freeze({ key: 'lounge', title: 'VIP Lounge', label: 'khasi:board:vip-lounge:v1', vipOnly: true }),
});
export const boardEndpoint = (board) => endpointId(CHAIN_ID, boardAddress(BOARDS[board].label));

/** Parse a .tape name typed by a user and require it to be an X Layer name (area code 2). */
export function parseTapeName(raw) {
  const value = String(raw || '').trim();
  if (!value) throw new InputError('input.empty');
  const parsed = parseInput(value);
  if (parsed.kind === 'name' && parsed.area !== XLAYER_MAINNET.area) {
    throw new Error(`${formatLabel(parsed.tokenId, parsed.cpu, parsed.area)} is not an X Layer name. X Layer names look like 5.2.12 (circuit 5, area 2, processor 12).`);
  }
  return parsed;
}
export const labelOf = (tokenId, cpu) => formatLabel(tokenId, cpu, XLAYER_MAINNET.area);
export const shortNameOf = (tokenId, cpu) => `${BigInt(tokenId)}.${XLAYER_MAINNET.area}.${BigInt(cpu)}`;

/** Build a TAP-10 public payload (format 0x02, kind 0x00) for a message body. */
export function buildPublicPayload(body, { subject, now = Date.now() } = {}) {
  const text = String(body ?? '').trim();
  if (!text) throw new Error('Write something first.');
  const content = encodeContent({ body: text, ...(subject ? { subject } : {}), ts: Math.floor(now) });
  if (content.length > BODY_MAX_BYTES) throw new Error(`Posts are limited to ${BODY_MAX_BYTES} bytes so they stay cheap to publish.`);
  return encodePublic(content);
}

/** Decode a payload fetched from the hub into something safe to display. */
export function readPayload(payload) {
  let p;
  try { p = parsePayload(payload); } catch (e) { return { status: e.code === 'damaged' ? 'damaged' : 'unsupported' }; }
  if (p.kind === 'sealed') return { status: 'sealed', slots: p.slots.length };
  let c;
  try { c = decodeContent(p.content); } catch (e) { return { status: e.code === 'unsupported' ? 'unsupported' : 'damaged' }; }
  if (c.kind !== 'message') return { status: 'unsupported' };
  return { status: 'ok', subject: c.subject ? displayText(c.subject) : '', body: displayText(c.body), droppedAttachments: c.badAttachments || 0, attachments: c.attachments.length };
}

// ---------- Multicall3 aggregate3 (read-only batching) ----------

export function encodeAggregate3(calls) {
  const n = calls.length;
  const tuples = calls.map(({ target, data }) => {
    const bytes = data.replace(/^0x/, '');
    const len = bytes.length / 2;
    const padded = bytes.padEnd(Math.ceil(len / 32) * 64, '0');
    return word(BigInt(target)) + word(1) + word(0x60) + word(len) + padded;
  });
  let offset = n * 32;
  const offsets = tuples.map((t) => { const o = offset; offset += t.length / 2; return word(o); });
  return '0x82ad56cb' + word(0x20) + word(n) + offsets.join('') + tuples.join('');
}

export function decodeAggregate3(hex) {
  const h = hex.replace(/^0x/, '');
  const at = (byte) => BigInt('0x' + (h.slice(byte * 2, byte * 2 + 64) || '0'));
  const base = Number(at(0));
  const n = Number(at(base));
  if (n > 5000) throw new Error('bad multicall result');
  const head = base + 32;
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = head + Number(at(head + i * 32));
    const success = at(t) === 1n;
    const d = t + Number(at(t + 32));
    const len = Number(at(d));
    out.push({ success, data: '0x' + h.slice((d + 32) * 2, (d + 32 + len) * 2) });
  }
  return out;
}

const SEL = { nextId: '0x61b8ce8c', netlist: '0x3fc4be56', evalCircuit: '0x934d06ea', cpuCount: '0xa94da8a7', cpuAt: '0x4bc7cbbd', balanceOf: '0x70a08231', ownerOf: '0x6352211e', name: '0x06fdde03', isOpened: '0x8b508494' };

/**
 * One Khasi client per page. Reads go through TapeKit's multi-node RPC: membership counts use
 * default agreement (two operators agree); identities, keys and hub inbox/outbox use strict agreement.
 */
export class HubChangedError extends Error {
  constructor(implementation) {
    super('The TapeOut messaging hub on X Layer runs code that is not in TAP-10\'s accepted list (hub-changed), so Khasi will not send.');
    this.code = 'hub-changed';
    this.implementation = implementation;
  }
}

/**
 * @param {{ fetchImpl?: typeof fetch, rpcUrls?: string[], acceptHubs?: string[] }} [o]
 *   acceptHubs: extra X Layer hub implementations the operator chose to allow AFTER the user
 *   explicitly acknowledges that they are not in TAP-10's accepted list. Empty by default (fail-closed).
 */
// thirdweb's X Layer node forwards to OKX (TapeKit counts it as the OKX operator) and refuses
// browser POSTs from most origins, so Khasi reads from the two independent operators directly.
export const XLAYER_NODES = Object.freeze(['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com', 'https://xlayer.drpc.org']);


// Tokens Khasi chat can send on X Layer. OKB is native; the rest are ERC-20 (addresses checked on chain 196).
export const PAY_TOKENS = Object.freeze([
  { symbol: 'OKB', address: null, decimals: 18 },
  { symbol: 'USD₮0', address: '0x779ded0c9e1022225f8e0630b35a9b54be713736', decimals: 6 },
  { symbol: 'USDT', address: '0x1e4a5963abfd975d8c9021ce480b42188849d41d', decimals: 6 },
  { symbol: 'USDC', address: '0x74b7f16337b8972027f6196a17a631ac6de26d22', decimals: 6 },
]);
// X Layer testnet (chain 1952): free test OKB from the faucet, for trying Pay in chat without real money.
export const TESTNET_CHAIN_ID = 1952;
export const TESTNET_NODES = Object.freeze(['https://testrpc.xlayer.tech/terigon', 'https://xlayertestrpc.okx.com/terigon']);
export const TESTNET_EXPLORER = 'https://web3.okx.com/explorer/x-layer-testnet';
export const TESTNET_FAUCET = 'https://web3.okx.com/xlayer/faucet';
// Test tokens Khasi chat can send on X Layer testnet: test OKB (native) and Circle's official testnet
// USDC (checked on chain 1952: symbol USDC, 6 decimals). No official testnet USDT or USD₮0 is known.
export const TESTNET_TOKENS = Object.freeze([
  { symbol: 'OKB', address: null, decimals: 18 },
  { symbol: 'USDC', address: '0xdec90b78111ba2fc6fc6d84d8b9ec159a2d4b9b3', decimals: 6 },
]);
const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

export function createKhasi({ fetchImpl, rpcUrls = XLAYER_NODES, acceptHubs = [], membershipCircuit = null, trustCircuit = null, chainId = CHAIN_ID } = {}) {
  const extraHubs = acceptHubs.map(lower);
  const rule = readMembershipCircuit(membershipCircuit);
  const trustChip = readTrustCircuit(trustCircuit);
  const trustCache = new Map();
  const chain = createTapeSendChain({ network: XLAYER_MAINNET, fetchImpl, rpcUrls });
  const rpc = chain.rpc;
  let processors = null; // [address] by processor number
  const identityCache = new Map(); // container -> identity
  const memberCache = new Map(); // holder -> { at, value }
  const payloadCache = new Map(); // message id -> decoded payload

  async function call(to, data, block = 'latest') {
    const [oc] = await rpc.many([{ method: 'eth_call', params: [{ to, data }, block] }]);
    if (!oc || !oc.ok) throw new Error('X Layer nodes did not agree on a read. Try again in a moment.');
    return String(oc.value);
  }
  async function multicall(calls, block) {
    const out = [];
    for (let i = 0; i < calls.length; i += 250) out.push(...decodeAggregate3(await call(MULTICALL3, encodeAggregate3(calls.slice(i, i + 250)), block)));
    return out;
  }
  async function processorList(block) {
    const count = Number(BigInt(await call(XLAYER_MAINNET.factory, SEL.cpuCount, block)));
    if (!processors) processors = [];
    if (processors.length < count) {
      const need = [];
      for (let i = processors.length; i < count; i++) need.push({ target: XLAYER_MAINNET.factory, data: SEL.cpuAt + word(i) });
      const got = await multicall(need, block);
      for (const r of got) {
        if (!r.success) throw new Error('Could not read the TapeOut processor list.');
        processors.push('0x' + r.data.slice(-40));
      }
    }
    return processors.slice(0, count);
  }

  /**
   * Runs Khasi's member/VIP rule. When the Khasi Membership circuit is taped out, the decision is
   * the processor's own eval() on X Layer, after checking that the stored netlist is exactly
   * MEMBERSHIP_NETLIST. Otherwise (or if that read fails) the same netlist is evaluated locally.
   */
  async function decideMembership(count, block) {
    const local = membershipRule(count);
    if (!rule) return { ...local, by: { onchain: false, reason: 'not-taped-out' } };
    try {
      const input = membershipInput(count).toString(16).padStart(2, '0');
      const [stored, out] = await multicall([
        { target: rule.processor, data: SEL.netlist + word(rule.id) },
        { target: rule.processor, data: SEL.evalCircuit + word(rule.id) + word(0x40) + word(1) + input.padEnd(64, '0') },
      ], block);
      if (!stored.success || !out.success) throw new Error('circuit read failed');
      const bytesOf = (d) => { const len = Number(BigInt('0x' + d.slice(66, 130))); return '0x' + d.slice(130, 130 + len * 2); };
      if (bytesOf(stored.data).toLowerCase() !== MEMBERSHIP_NETLIST) throw new Error('netlist differs');
      const outByte = parseInt(bytesOf(out.data).slice(2, 4) || '00', 16);
      const chain = decodeMembershipOutput(outByte);
      return { ...chain, by: { onchain: true, processor: rule.processor, id: rule.id, name: rule.name, block, agreesWithLocal: chain.member === local.member && chain.vip === local.vip } };
    } catch (e) {
      return { ...local, by: { onchain: false, reason: 'onchain-read-failed', processor: rule.processor, id: rule.id, name: rule.name } };
    }
  }

  /**
   * Ask the Trust Chip on X Layer (eval of the taped-out circuit, after checking its stored netlist
   * is byte-for-byte Khasi's). Falls back to running the same netlist locally if X Layer can't answer.
   * Answers depend only on the 14 input bits, so they are cached.
   */
  async function decideTrust(v) {
    const local = trustRule(v);
    if (!trustChip) return { ...local, by: { onchain: false, reason: 'not-taped-out' } };
    const hit = trustCache.get(v);
    if (hit && Date.now() - hit.at < 600_000) return hit.value;
    try {
      const block = await rpc.pinBlock();
      const [stored, out] = await multicall([
        { target: trustChip.processor, data: SEL.netlist + word(trustChip.id) },
        { target: trustChip.processor, data: SEL.evalCircuit + word(trustChip.id) + word(0x40) + word(2) + trustInputHex(v).padEnd(64, '0') },
      ], block);
      if (!stored.success || !out.success) throw new Error('circuit read failed');
      const bytesOf = (d) => { const len = Number(BigInt('0x' + d.slice(66, 130))); return '0x' + d.slice(130, 130 + len * 2); };
      if (bytesOf(stored.data).toLowerCase() !== TRUST_NETLIST) throw new Error('netlist differs');
      const chain = decodeTrustOutput(parseInt(bytesOf(out.data).slice(2, 4) || '00', 16));
      const value = { ...chain, by: { onchain: true, processor: trustChip.processor, id: trustChip.id, name: trustChip.name, block, agreesWithLocal: ['inbox', 'canRequest', 'canPost', 'trusted'].every((k) => chain[k] === local[k]) } };
      trustCache.set(v, { at: Date.now(), value });
      return value;
    } catch {
      return { ...local, by: { onchain: false, reason: 'onchain-read-failed', processor: trustChip.processor, id: trustChip.id, name: trustChip.name } };
    }
  }

  /**
   * Count the TapeOut circuits a wallet holds on X Layer (balanceOf on every registered processor).
   * Returns { count, vip, member, byProcessor: [{ cpu, address, balance }] }.
   */
  async function membership(wallet, { fresh = false } = {}) {
    if (!isAddress(wallet)) throw new Error('Connect a wallet first.');
    const key = lower(wallet);
    const hit = memberCache.get(key);
    if (!fresh && hit && Date.now() - hit.at < 120_000) return hit.value;
    const block = await rpc.pinBlock();
    const list = await processorList(block);
    const res = await multicall(list.map((address) => ({ target: address, data: SEL.balanceOf + word(BigInt(key)) })), block);
    const byProcessor = [];
    let count = 0n;
    res.forEach((r, cpu) => {
      if (!r.success || r.data.length < 66) return;
      const balance = BigInt(r.data.slice(0, 66));
      if (balance > 0n) { byProcessor.push({ cpu, address: list[cpu], balance: Number(balance) }); count += balance; }
    });
    const decided = await decideMembership(Number(count), block);
    const value = { wallet: key, count: Number(count), member: decided.member, vip: decided.vip, decidedBy: decided.by, byProcessor, block };
    memberCache.set(key, { at: Date.now(), value });
    return value;
  }

  /**
   * Find the circuit IDs a wallet holds, for processors where it has a balance.
   * Processors do not enumerate owners, so this scans ownerOf(1..maxId). Circuits above maxId
   * can still be used by typing their name.
   */
  // Which circuits a wallet owns, for building a pot claim. TapeOut has no "list my circuits" call, so this
  // asks each processor how many circuits exist (nextId) and checks only those, all processors in parallel.
  // A list found earlier (passed as `known`) is re-checked in one request first and reused if it still holds.
  async function findCircuits(wallet, member, { maxId = 300, known = null } = {}) {
    const key = lower(wallet);
    const procs = member.byProcessor.filter((p) => p.balance > 0).slice(0, 12);
    const want = procs.reduce((a, p) => a + Number(p.balance), 0);
    const owned = (r) => r.success && r.data.length >= 66 && lower('0x' + r.data.slice(26, 66)) === key;
    const item = (cpu, id) => ({ cpu, tokenId: id, label: labelOf(id, cpu), name: shortNameOf(id, cpu) });
    if (Array.isArray(known) && known.length && known.length >= want) {
      const addr = new Map(member.byProcessor.map((p) => [Number(p.cpu), p.address]));
      const list = known.filter((c) => addr.has(Number(c.cpu)));
      if (list.length) {
        const res = await multicall(list.map((c) => ({ target: addr.get(Number(c.cpu)), data: SEL.ownerOf + word(c.tokenId) })), member.block).catch(() => null);
        if (res && res.every(owned)) return list.map((c) => item(Number(c.cpu), Number(c.tokenId)));
      }
    }
    const next = await multicall(procs.map((p) => ({ target: p.address, data: SEL.nextId })), member.block).catch(() => null);
    const lists = await Promise.all(procs.map(async (p, i) => {
      const n = next && next[i]?.success && next[i].data.length >= 66 ? Math.min(maxId, Number(BigInt(next[i].data.slice(0, 66))) - 1) : maxId;
      const calls = [];
      for (let id = 1; id <= n; id++) calls.push({ target: p.address, data: SEL.ownerOf + word(id) });
      if (!calls.length) return [];
      const res = await multicall(calls, member.block);
      return res.flatMap((r, j) => (owned(r) ? [item(p.cpu, j + 1)] : []));
    }));
    return lists.flat();
  }

  /** Resolve a .tape name, container address or processor#ID to a full TAP-10 endpoint view (strict reads). */
  async function resolve(input) {
    const parsed = typeof input === 'string' ? parseTapeName(input) : input;
    const r = await chain.resolveEndpoint(parsed);
    if (r.container) identityCache.set(r.container, r);
    return r;
  }

  /** Reverse-resolve a sender container to its name; cached for the page's lifetime. */
  async function identify(container, block) {
    const c = lower(container);
    if (identityCache.has(c)) return identityCache.get(c);
    const { identity } = await chain.identity.resolveIdentity({ kind: 'container', container: c }, block || (await rpc.pinBlock()));
    const v = identity && identity.status === 'ok'
      ? { container: c, label: labelOf(identity.tokenId, identity.cpu), name: shortNameOf(identity.tokenId, identity.cpu), holder: identity.holder ? lower(identity.holder) : null, cpuName: identity.cpuName || '', opened: identity.opened }
      : { container: c, label: null, holder: null, status: identity ? identity.status : 'unavailable' };
    identityCache.set(c, v);
    return v;
  }

  async function decode(entry) {
    if (payloadCache.has(entry.id)) return payloadCache.get(entry.id);
    let out;
    try {
      const { payload, ref } = await chain.fetchMessage(entry);
      out = { ...readPayload(payload), ref };
    } catch {
      out = { status: 'unavailable' };
    }
    if (out.status !== 'unavailable') payloadCache.set(entry.id, out);
    return out;
  }

  /**
   * Load messages for a mailbox (board or holder inbox), newest first, with decoded content and
   * sender names. TAP-10 §18.4: identical (from, to, digest) messages are shown once; a sender the
   * reader has muted is not fetched; at most `perSender` messages per sender per page are fetched.
   */
  async function loadMailbox(endpoint, { before, limit = 20, muted = [], perSender = 3 } = {}) {
    const page = await chain.inbox(endpoint, { before, limit });
    const seen = new Set();
    const perFrom = new Map();
    const items = [];
    let folded = 0;
    for (const e of page.items) {
      const dup = `${e.from}|${e.to}|${e.digest}`;
      if (seen.has(dup)) continue;
      seen.add(dup);
      if (muted.includes(e.from)) { folded++; continue; }
      const n = (perFrom.get(e.from) || 0) + 1;
      perFrom.set(e.from, n);
      if (n > perSender) { folded++; continue; }
      items.push(e);
    }
    const decoded = await Promise.all(items.map(async (e) => ({ ...e, sender: await identify(e.from, page.block).catch(() => ({ container: e.from, label: null })), content: await decode(e) })));
    return { count: page.count, next: page.next, items: decoded, folded, block: page.block };
  }

  /** Messages a container has sent (its outbox), optionally only those to one endpoint. */
  async function loadSent(container, { before, limit = 30, to } = {}) {
    const page = await chain.outbox(container, { before, limit });
    const list = to ? page.items.filter((e) => e.to === lower(to)) : page.items;
    const decoded = await Promise.all(list.map(async (e) => ({ ...e, content: await decode(e) })));
    return { count: page.count, next: page.next, items: decoded, block: page.block };
  }

  /**
   * Check that a wallet may post from a circuit (TAP-10 §20 steps 1–2), and return the
   * transaction to sign. The hub must be accepted and the processor implementation unchanged.
   */
  async function prepareSend({ from, to, body, wallet, ref = ZERO32, acknowledgedUnlistedHub = false }) {
    const sender = typeof from === 'object' && from.circuits ? from : await resolve(from);
    if (sender.status === 'not-opened') throw new Error(`${sender.label} is not opened yet. Open its container in TapeOut first, then post from it.`);
    if (sender.status !== 'ok') throw new Error(`${sender.label || 'That circuit'} cannot send (${sender.status}).`);
    if (!sender.holder || lower(sender.holder) !== lower(wallet)) throw new Error(`Your connected wallet does not hold ${sender.label}.`);
    if (!sender.hub || !sender.hub.expectedImplementation) {
      const impl = sender.hub && sender.hub.implementation;
      if (!impl || !extraHubs.includes(lower(impl)) || !acknowledgedUnlistedHub) throw new HubChangedError(impl || null);
    }
    if (!sender.factory || !sender.factory.circuitsIntact) throw new Error('TapeOut circuits changed implementation, so messaging is stopped (TAP-10 circuits-changed).');
    if (!parseEndpointId(to)) throw new Error('Bad recipient.');
    const payload = buildPublicPayload(body);
    const tx = chain.encodeSend({ circuits: sender.circuits, tokenId: sender.tokenId, to, ref, payload });
    return { sender, tx, payload };
  }

  /** Recipient check for a direct message: public messages only when the recipient has no usable key (TAP-10 §14.4). */
  async function directTarget(input) {
    const r = await resolve(input);
    if (r.status !== 'ok' && r.status !== 'not-opened') throw new Error(`${input} could not be resolved (${r.status}).`);
    return { ...r, privateOnly: !!(r.key && r.key.usable) };
  }

  /** Poll one node at a time for a receipt (a hint only; the hub inbox is re-read with strict agreement afterwards). */
  async function receipt(hash) {
    const doFetch = fetchImpl || globalThis.fetch.bind(globalThis);
    for (const url of rpc.urls) {
      try {
        const r = await doFetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getTransactionReceipt', params: [hash] }) });
        if (!r.ok) continue;
        const j = await r.json();
        if (j && j.result) return j.result;
        if (j && j.result === null) return null;
      } catch { /* try the next node */ }
    }
    return null;
  }

  /**
   * Checks that a transaction is a confirmed X Layer payment from one wallet to another, in OKB or one
   * of PAY_TOKENS, sent as a plain transfer. Every field comes from nodes that agree. Returns
   * { symbol, decimals, amount (base units, string), block } or throws a message for the sender.
   */
  async function verifyPayment(hash, from, to, { nativeOnly = false, tokens = PAY_TOKENS } = {}) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash || '')) throw new Error('Bad transaction hash.');
    const [tx, rc] = await rpc.many([{ method: 'eth_getTransactionByHash', params: [hash] }, { method: 'eth_getTransactionReceipt', params: [hash] }]);
    if (!tx?.ok || !rc?.ok || !tx.raw || !rc.raw) { const e = new Error('X Layer has not confirmed that payment yet.'); e.pending = true; throw e; }
    const t = tx.raw, r = rc.raw;
    if (t.chainId && Number(t.chainId) !== chainId) throw new Error(chainId === CHAIN_ID ? 'That transaction is not on X Layer.' : 'That transaction is not on X Layer testnet.');
    if (r.status !== '0x1') throw new Error('That payment failed on X Layer.');
    if (lower(t.from) !== lower(from)) throw new Error('That payment was not sent from your linked wallet.');
    const block = Number(r.blockNumber);
    if (lower(t.to) === lower(to)) {
      const amount = BigInt(t.value || '0x0');
      if (amount <= 0n) throw new Error('That transaction sent no OKB.');
      return { symbol: 'OKB', decimals: 18, amount: amount.toString(), block };
    }
    if (nativeOnly) throw new Error('Test payments send test OKB straight to the other person.');
    const token = tokens.find((k) => k.address && k.address === lower(t.to));
    if (!token) throw new Error('That transaction is not a transfer Khasi supports.');
    let amount = 0n;
    for (const log of r.logs || []) {
      if (lower(log.address) !== token.address || lower(log.topics?.[0]) !== TRANSFER_TOPIC || log.topics.length !== 3) continue;
      if (lower('0x' + log.topics[1].slice(-40)) !== lower(from) || lower('0x' + log.topics[2].slice(-40)) !== lower(to)) continue;
      amount += BigInt(log.data);
    }
    if (amount <= 0n) throw new Error(`That transaction sent no ${token.symbol} to this person.`);
    return { symbol: token.symbol, decimals: token.decimals, amount: amount.toString(), block };
  }

  async function trustStatus() {
    const block = await rpc.pinBlock();
    const [factory, hub] = await Promise.all([chain.factoryStatus(block), chain.hubStatus(block)]);
    return { factory, hub, block };
  }

  /**
   * A holder's .tape website, read and SHA-256-verified by TapeKit's kernel. Only sites whose
   * container or name is paid (status ok) are shown, as TAP-10 §6 asks of compliant viewers.
   */
  let kernel = null;
  async function site(input) {
    kernel = kernel || createChainKernel({ network: XLAYER_MAINNET, rpc });
    const res = await kernel.resolve(typeof input === 'string' ? parseTapeName(input) : input);
    if (res.status !== 'ok') return { status: res.status };
    const man = await kernel.manifest(res);
    const entry = man.pathSet.has('index.html') ? 'index.html' : man.fallback || man.paths[0];
    if (!entry) return { status: 'empty', paths: 0 };
    const file = await kernel.getFile(res, man, entry);
    if (!file || file.status !== 'ok' || !file.bytes) return { status: file ? file.status : 'missing', paths: man.paths.length };
    return { status: 'ok', path: file.path, bytes: file.bytes, size: file.bytes.length, paths: man.paths.length, paidUntil: res.paidUntil || null };
  }

  /**
   * The processor directory: every processor the X Layer factory has registered, with its name.
   * Names are read once per page load (two Multicall3 calls for ~500 processors).
   */
  let names = null;
  async function processorDirectory() {
    const block = await rpc.pinBlock();
    const list = await processorList(block);
    if (!names || names.length < list.length) {
      const res = await multicall(list.map((address) => ({ target: address, data: SEL.name })), block);
      names = res.map((r) => { try { return r.success ? decodeResult(['string'], r.data)[0].slice(0, 80) : ''; } catch { return ''; } });
    }
    return list.map((address, cpu) => ({ cpu, address, name: names[cpu] || '' }));
  }

  /**
   * Circuits of one processor, by ID, with their current owner and whether the container is opened.
   * Processors do not enumerate, so this scans ownerOf over a window of IDs; a fully empty window ends the list.
   */
  async function processorCircuits(cpu, { from = 1, count = 48 } = {}) {
    const block = await rpc.pinBlock();
    const list = await processorList(block);
    const address = list[Number(cpu)];
    if (!address) throw new Error('No such processor on X Layer.');
    const ids = Array.from({ length: count }, (_, i) => from + i);
    const calls = ids.flatMap((id) => [
      { target: address, data: SEL.ownerOf + word(id) },
      { target: XLAYER_MAINNET.opener, data: SEL.isOpened + word(BigInt(address)) + word(id) },
    ]);
    const res = await multicall(calls, block);
    const circuits = [];
    ids.forEach((id, i) => {
      const o = res[i * 2], op = res[i * 2 + 1];
      if (!o.success || o.data.length < 66) return;
      circuits.push({ tokenId: id, label: labelOf(id, cpu), name: shortNameOf(id, cpu), owner: lower('0x' + o.data.slice(26, 66)), opened: op.success && BigInt(op.data.slice(0, 66) || '0x0') === 1n });
    });
    return { cpu: Number(cpu), address, from, count, circuits, more: circuits.length > 0 && circuits[circuits.length - 1].tokenId === from + count - 1 };
  }

  /** Everything the status page shows, read at one pinned block. */
  async function statusSnapshot() {
    const block = await rpc.pinBlock();
    const [factory, hub, list] = await Promise.all([chain.factoryStatus(block), chain.hubStatus(block), processorList(block)]);
    return { block, factory, hub, processors: list.length, hubAccepted: hubAllowance(hub) };
  }

  const hubAllowance = (hub) => (hub && hub.expectedImplementation ? 'accepted' : hub && extraHubs.includes(lower(hub.implementation)) ? 'needs-ack' : 'blocked');

  return { verifyPayment, decideTrust, trustCircuit: trustChip, membershipCircuit: rule, chain, rpc, hubAllowance, site, processorDirectory, processorCircuits, statusSnapshot, membership, findCircuits, resolve, identify, loadMailbox, loadSent, prepareSend, directTarget, receipt, trustStatus };
}

export { endpointId, parseEndpointId, bytesToHex, hexToBytes };
