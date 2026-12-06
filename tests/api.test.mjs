import { test } from 'node:test';
import assert from 'node:assert/strict';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { createD1 } from './helpers/d1.mjs';
import { handleApi, COOKIE, hashPassword, giftRule, GIFT_GAS_WEI } from '../src/api.js';
import { personalMessageHash } from '../src/vendor/tapekit/send/module/src/keys.js';
import { buildPublicPayload, boardEndpoint, HUB, TESTNET_TOKENS } from '../src/social.js';
import { encodeCall } from '../src/vendor/tapekit/kernel/src/abi.js';

const ORIGIN = 'https://khasi.test';
function client(env) {
  let cookie = '';
  const call = async (method, path, body, extra = {}) => {
    if (path === '/api/register' && body && body.confirm === undefined && !extra.noConfirm) body = { ...body, confirm: body.password };
    const headers = { 'content-type': 'application/json', Origin: ORIGIN, 'CF-Connecting-IP': extra.ip || '1.1.1.1', ...(cookie ? { Cookie: `${COOKIE}=${cookie}` } : {}) };
    if (extra.origin !== undefined) headers.Origin = extra.origin;
    const res = await handleApi(new Request(ORIGIN + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const set = res.headers.get('Set-Cookie');
    if (set) { const m = set.match(new RegExp(`${COOKIE}=([^;]*)`)); cookie = m ? m[1] : ''; }
    return { status: res.status, data: await res.json(), setCookie: set };
  };
  return { get: (p) => call('GET', p), post: (p, b = {}, e) => call('POST', p, b, e), get cookie() { return cookie; } };
}
const envWith = (khasi) => ({ DB: createD1(), khasi });

test('register, me, logout, login; cookie is HttpOnly, Secure, SameSite=Lax; password is hashed', async () => {
  const env = envWith();
  const a = client(env);
  const r = await a.post('/api/register', { username: 'Ada_1', password: 'correct horse', displayName: 'Ada' });
  assert.equal(r.status, 201);
  assert.match(r.setCookie, /HttpOnly; Secure; SameSite=Lax/);
  assert.equal(r.data.user.username, 'Ada_1');
  const row = await env.DB.prepare('SELECT pass_hash, pass_salt, pass_iter FROM users').first();
  assert.notEqual(row.pass_hash, 'correct horse');
  assert.equal(row.pass_hash, (await hashPassword('correct horse', row.pass_salt, row.pass_iter)).hash);
  assert.equal((await a.get('/api/me')).data.user.displayName, 'Ada');
  await a.post('/api/logout');
  assert.equal((await a.get('/api/me')).data.user, null);
  assert.equal((await a.post('/api/login', { username: 'ada_1', password: 'wrong password' })).status, 401);
  const ok = await a.post('/api/login', { username: 'ADA_1', password: 'correct horse' });
  assert.equal(ok.status, 200);
  assert.equal((await a.get('/api/me')).data.user.username, 'Ada_1');
});

test('registration rules', async () => {
  const a = client(envWith());
  assert.equal((await a.post('/api/register', { username: 'ab', password: 'longenough' })).status, 400);
  assert.equal((await a.post('/api/register', { username: 'bad name', password: 'longenough' })).status, 400);
  assert.equal((await a.post('/api/register', { username: 'admin', password: 'longenough' })).status, 400);
  assert.equal((await a.post('/api/register', { username: 'bob', password: 'short' })).status, 400);
  assert.equal((await a.post('/api/register', { username: 'bobby', password: 'bobby1234' })).status, 400);
  assert.equal((await a.post('/api/register', { username: 'tom', password: 'longenough', confirm: 'different1' })).status, 400, 'repeat password must match');
  assert.equal((await a.post('/api/register', { username: 'tom', password: 'longenough' }, { noConfirm: true })).status, 400, 'repeat password is required');
  assert.equal((await a.post('/api/register', { username: 'bob', password: 'longenough' })).status, 201);
  assert.equal((await a.post('/api/password', { current: 'longenough', next: 'newpassword1', confirm: 'newpassword2' })).status, 400);
  assert.equal((await a.post('/api/password', { current: 'longenough', next: 'newpassword1', confirm: 'newpassword1' })).status, 200);
});

test('duplicate usernames are refused case-insensitively', async () => {
  const env = envWith();
  assert.equal((await client(env).post('/api/register', { username: 'Neo', password: 'longenough1' })).status, 201);
  assert.equal((await client(env).post('/api/register', { username: 'neo', password: 'longenough2' })).status, 409);
});

test('cross-origin POSTs are rejected', async () => {
  const a = client(envWith());
  assert.equal((await a.post('/api/register', { username: 'eve', password: 'longenough' }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await a.post('/api/register', { username: 'eve', password: 'longenough' }, { origin: null })).status, 403);
});

test('login attempts are rate limited per username', async () => {
  const env = envWith();
  const a = client(env);
  await a.post('/api/register', { username: 'target', password: 'longenough' });
  let last;
  for (let i = 0; i < 11; i++) last = await a.post('/api/login', { username: 'target', password: 'nope-' + i }, { ip: '9.9.9.' + i });
  assert.equal(last.status, 429);
});

test('posts, feed, replies, likes, delete and text cleaning', async () => {
  const env = envWith();
  const a = client(env), b = client(env), anon = client(env);
  await a.post('/api/register', { username: 'alice', password: 'longenough' });
  await b.post('/api/register', { username: 'bob', password: 'longenough' });
  assert.equal((await anon.post('/api/posts', { body: 'hi' })).status, 401);
  const p = await a.post('/api/posts', { body: '  hello‮ world\u0007  ' });
  assert.equal(p.status, 201);
  assert.equal(p.data.post.body, 'hello world');
  assert.equal((await a.post('/api/posts', { body: '   ' })).status, 400);
  assert.equal((await a.post('/api/posts', { body: 'x'.repeat(501) })).status, 400);
  const reply = await b.post('/api/posts', { body: 'nice', parentId: p.data.post.id });
  assert.equal(reply.status, 201);
  assert.equal((await b.post('/api/posts', { body: 'orphan', parentId: 999 })).status, 404);
  const feed = await anon.get('/api/feed');
  assert.equal(feed.data.posts.length, 1, 'replies are not in the main feed');
  assert.equal(feed.data.posts[0].replies, 1);
  const liked = await b.post(`/api/posts/${p.data.post.id}/like`, { like: true });
  assert.deepEqual(liked.data, { liked: true, likes: 1 });
  await b.post(`/api/posts/${p.data.post.id}/like`, { like: true });
  assert.equal((await b.get(`/api/posts/${p.data.post.id}`)).data.post.likes, 1, 'likes are idempotent');
  assert.equal((await b.get(`/api/posts/${p.data.post.id}`)).data.post.liked, true);
  const thread = await anon.get(`/api/posts/${p.data.post.id}`);
  assert.equal(thread.data.replies[0].body, 'nice');
  assert.equal((await b.post(`/api/posts/${p.data.post.id}/delete`)).status, 403);
  assert.equal((await a.post(`/api/posts/${p.data.post.id}/delete`)).status, 200);
  assert.equal((await anon.get('/api/feed')).data.posts.length, 0);
});

test('follows and the following feed', async () => {
  const env = envWith();
  const a = client(env), b = client(env), c = client(env);
  for (const [x, n] of [[a, 'ann'], [b, 'ben'], [c, 'cat']]) await x.post('/api/register', { username: n, password: 'longenough' });
  await b.post('/api/posts', { body: 'from ben' });
  await c.post('/api/posts', { body: 'from cat' });
  assert.equal((await a.post('/api/users/ann/follow', { follow: true })).status, 400);
  await a.post('/api/users/ben/follow', { follow: true });
  const f = await a.get('/api/feed?scope=following');
  assert.deepEqual(f.data.posts.map((p) => p.body), ['from ben']);
  const profile = await a.get('/api/users/ben');
  assert.equal(profile.data.user.followers, 1);
  assert.equal(profile.data.user.isFollowing, true);
  await a.post('/api/users/ben/follow', { follow: false });
  assert.equal((await a.get('/api/users/ben')).data.user.followers, 0);
  assert.equal((await a.get('/api/users/nobody')).status, 404);
});

test('followers and following lists', async () => {
  const env = envWith();
  const a = client(env), b = client(env), c = client(env);
  for (const [x, n] of [[a, 'ann'], [b, 'ben'], [c, 'cat']]) await x.post('/api/register', { username: n, password: 'longenough' });
  await a.post('/api/users/ben/follow', { follow: true });
  await c.post('/api/users/ben/follow', { follow: true });
  await b.post('/api/users/cat/follow', { follow: true });
  const fol = await a.get('/api/users/ben/followers');
  assert.equal(fol.status, 200);
  assert.deepEqual(fol.data.users.map((u) => u.username).sort(), ['ann', 'cat']);
  const annRow = fol.data.users.find((u) => u.username === 'ann');
  assert.equal(annRow.isMe, true);
  assert.equal(fol.data.users.find((u) => u.username === 'cat').isFollowing, false);
  const ing = await a.get('/api/users/ben/following');
  assert.deepEqual(ing.data.users.map((u) => u.username), ['cat']);
  assert.equal((await a.get('/api/users/ann/followers')).data.users.length, 0);
  assert.deepEqual((await a.get('/api/users/ann/following')).data.users.map((u) => u.username), ['ben']);
  assert.equal(ing.data.users[0].pass_hash, undefined);
  const anon = client(env);
  assert.equal((await anon.get('/api/users/ben/followers')).data.users.length, 2);
  assert.equal((await a.get('/api/users/nobody/followers')).status, 404);
});

test('direct messages: send, thread, unread counts, privacy', async () => {
  const env = envWith();
  const a = client(env), b = client(env), c = client(env);
  for (const [x, n] of [[a, 'amy'], [b, 'bob'], [c, 'cyd']]) await x.post('/api/register', { username: n, password: 'longenough' });
  assert.equal((await a.post('/api/messages/bob', { body: 'hey bo' })).status, 201);
  assert.equal((await a.post('/api/messages/amy', { body: 'me' })).status, 400);
  { const d = (await b.get('/api/me')).data; assert.equal(d.unread + d.requests, 1); }
  const convos = await b.get('/api/messages');
  assert.equal(convos.data.conversations[0].user.username, 'amy');
  assert.equal(convos.data.conversations[0].unread, 1);
  const thread = await b.get('/api/messages/amy');
  assert.deepEqual(thread.data.messages.map((m) => [m.body, m.mine]), [['hey bo', false]]);
  assert.equal((await b.get('/api/me')).data.unread, 0);
  assert.equal((await c.get('/api/messages/amy')).data.messages.length, 0, 'a third user cannot read the thread');
  assert.equal((await client(env).get('/api/messages')).status, 401);
});

test('profile edits and user search', async () => {
  const env = envWith();
  const a = client(env);
  await a.post('/api/register', { username: 'zed', password: 'longenough' });
  const r = await a.post('/api/profile', { displayName: 'Zed <b>', bio: 'builds on TapeOut' });
  assert.equal(r.data.user.displayName, 'Zed <b>', 'stored as plain text; the client escapes it');
  assert.equal((await a.post('/api/profile', { displayName: 'x', bio: 'y'.repeat(161) })).status, 400);
  assert.equal((await a.get('/api/search?q=ze')).data.users[0].username, 'zed');
});

test('wallet link: signed challenge, one wallet per account, circuit badge and VIP', async () => {
  const sk = secp256k1.utils.randomSecretKey();
  const pub = secp256k1.getPublicKey(sk, false);
  const wallet = '0x' + Buffer.from(keccak_256(pub.slice(1)).slice(12)).toString('hex');
  const fake = {
    membership: async (w) => ({ count: w === wallet ? 3 : 0 }),
    resolve: async (name) => ({ status: 'ok', holder: wallet, tokenId: 5n, cpu: 12n, container: '0x' + 'ab'.repeat(20), label: '#5@2.12', name }),
  };
  const env = envWith(fake);
  const a = client(env), b = client(env);
  await a.post('/api/register', { username: 'holder', password: 'longenough' });
  await b.post('/api/register', { username: 'other', password: 'longenough' });
  const sign = (message) => {
    const rec = secp256k1.sign(personalMessageHash(message), sk, { prehash: false, format: 'recovered' });
    return '0x' + Buffer.from(new Uint8Array([...rec.slice(1), rec[0] + 27])).toString('hex');
  };
  await env.DB.prepare("UPDATE users SET role = 'demo' WHERE username = 'holder'").run();
  const ch = await a.post('/api/wallet/challenge', { address: wallet });
  assert.match(ch.data.message, /@holder/);
  assert.equal((await a.post('/api/wallet/verify', { nonce: ch.data.nonce, signature: '0x' + '11'.repeat(65) })).status, 400);
  const ch2 = await a.post('/api/wallet/challenge', { address: wallet });
  const ok = await a.post('/api/wallet/verify', { nonce: ch2.data.nonce, signature: sign(ch2.data.message) });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.tapeout.circuits, 3);
  assert.equal(ok.data.user.demo, false, 'linking a wallet un-marks a Demo account');
  assert.equal(ok.data.user.tapeout.vip, true);
  assert.equal((await a.post('/api/wallet/verify', { nonce: ch2.data.nonce, signature: sign(ch2.data.message) })).status, 400, 'nonces are single use');
  const ch3 = await b.post('/api/wallet/challenge', { address: wallet });
  assert.equal((await b.post('/api/wallet/verify', { nonce: ch3.data.nonce, signature: sign(ch3.data.message) })).status, 409, 'one wallet per account');
  const pick = await a.post('/api/wallet/circuit', { name: '5.2.12' });
  assert.deepEqual(pick.data.user.tapeout.circuit, { name: '5.2.12', label: '#5@2.12' });
  assert.equal((await a.post('/api/wallet/circuit', { name: '4246.0' })).status, 400, 'non-X-Layer names refused');
  await a.post('/api/posts', { body: 'vip post' });
  await b.post('/api/posts', { body: 'normal post' });
  assert.deepEqual((await b.get('/api/feed?scope=vip')).data.posts.map((p) => p.body), ['vip post']);
  assert.equal((await a.post('/api/wallet/unlink')).data.user.tapeout, null);
});

test('onchain copy: accepted only for a real Sent log carrying the same post from the user’s circuit', async () => {
  const sk = secp256k1.utils.randomSecretKey();
  const wallet = '0x' + Buffer.from(keccak_256(secp256k1.getPublicKey(sk, false).slice(1)).slice(12)).toString('hex');
  const container = '0x' + 'cd'.repeat(20);
  let receipt = null;
  const fake = {
    membership: async () => ({ count: 1 }),
    resolve: async () => ({ status: 'ok', holder: wallet, tokenId: 1n, cpu: 0n, container, label: '#1@2.0' }),
    receipt: async () => receipt,
  };
  const env = envWith(fake);
  const a = client(env);
  await a.post('/api/register', { username: 'chain', password: 'longenough' });
  await env.DB.prepare('UPDATE users SET wallet = ?, circuits = 1, circuit_name = ?, circuit_label = ?').bind(wallet, '1.2.0', '#1@2.0').run();
  const post = (await a.post('/api/posts', { body: 'gm onchain' })).data.post;
  const tx = '0x' + 'ef'.repeat(32);
  const logFor = (body, from = container) => ({
    address: HUB,
    topics: ['0xd75bb8082dd3ae8bb88682115ee1412a8e8051cc81d0e4c01dc3b06c0cf61020', boardEndpoint('square'), '0x' + '0'.repeat(24) + from.slice(2), '0x' + '0'.repeat(64)],
    data: '0x' + encodeCall('0x00000000', ['uint256', 'uint256', 'bytes'], [0n, 0n, '0x' + Buffer.from(buildPublicPayload(body)).toString('hex')]).slice(10),
  });
  assert.equal((await a.post(`/api/posts/${post.id}/onchain`, { tx })).status, 409, 'not yet confirmed');
  receipt = { status: '0x1', from: wallet, logs: [logFor('different text')] };
  assert.equal((await a.post(`/api/posts/${post.id}/onchain`, { tx })).status, 400);
  receipt = { status: '0x1', from: wallet, logs: [logFor('gm onchain', '0x' + '99'.repeat(20))] };
  assert.equal((await a.post(`/api/posts/${post.id}/onchain`, { tx })).status, 400, 'wrong sender container');
  receipt = { status: '0x1', from: '0x' + '77'.repeat(20), logs: [logFor('gm onchain')] };
  assert.equal((await a.post(`/api/posts/${post.id}/onchain`, { tx })).status, 403, 'not sent by the linked wallet');
  receipt = { status: '0x1', from: wallet, logs: [logFor('gm onchain')] };
  const ok = await a.post(`/api/posts/${post.id}/onchain`, { tx });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.data.onchain, { tx, from: '#1@2.0' });
  assert.deepEqual((await a.get('/api/feed')).data.posts[0].onchain, { tx, from: '#1@2.0' });
});

test('notifications and follow suggestions', async () => {
  const env = envWith();
  const a = client(env), b = client(env);
  await a.post('/api/register', { username: 'nora', password: 'longenough' });
  await b.post('/api/register', { username: 'omar', password: 'longenough' });
  assert.deepEqual((await a.get('/api/suggestions')).data.users.map((u) => u.username), ['omar']);
  const { post } = (await a.post('/api/posts', { body: 'hello' })).data;
  await b.post(`/api/posts/${post.id}/like`, { like: true });
  await b.post('/api/posts', { body: 'hi nora', parentId: post.id });
  await b.post('/api/users/nora/follow', { follow: true });
  await a.post(`/api/posts/${post.id}/like`, { like: true });
  assert.equal((await a.get('/api/me')).data.notifications, 3, 'own like does not notify');
  const n = await a.get('/api/notifications');
  assert.deepEqual(n.data.notifications.map((x) => x.kind).sort(), ['follow', 'like', 'reply']);
  assert.ok(n.data.notifications.every((x) => x.user.username === 'omar'));
  await a.post('/api/notifications/seen');
  assert.equal((await a.get('/api/me')).data.notifications, 0);
  assert.equal((await b.get('/api/suggestions')).data.users.length, 0, 'already-followed users are not suggested');
  assert.equal((await client(env).get('/api/notifications')).status, 401);
});

test('profile pictures: upload, serve, type checks, remove', async () => {
  const env = envWith();
  const a = client(env);
  await a.post('/api/register', { username: 'pic', password: 'longenough' });
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  const send = (body, cookie = a.cookie) => handleApi(new Request(ORIGIN + '/api/avatar', { method: 'POST', headers: { Origin: ORIGIN, Cookie: `${COOKIE}=${cookie}`, 'content-type': 'image/png' }, body }), env);
  assert.equal((await send(new TextEncoder().encode('<svg onload=alert(1)>'))).status, 415, 'non-images refused whatever the claimed type');
  assert.equal((await send(new Uint8Array(300 * 1024 + 1))).status, 413);
  const ok = await send(png);
  assert.equal(ok.status, 200);
  const url = (await ok.json()).user.avatar;
  assert.match(url, /^\/api\/avatar\/pic\?v=\d+$/);
  const img = await handleApi(new Request(ORIGIN + url), env);
  assert.equal(img.headers.get('Content-Type'), 'image/png');
  assert.equal(img.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.deepEqual(new Uint8Array(await img.arrayBuffer()), png);
  await a.post('/api/posts', { body: 'with face' });
  assert.equal((await a.get('/api/feed')).data.posts[0].author.avatar, url);
  assert.equal((await a.post('/api/avatar/remove')).data.user.avatar, null);
  assert.equal((await handleApi(new Request(ORIGIN + '/api/avatar/pic'), env)).status, 404);
  assert.equal((await handleApi(new Request(ORIGIN + '/api/avatar', { method: 'POST', headers: { Origin: ORIGIN }, body: png }), env)).status, 401);
});

test('team badge is set only in the database and is separate from TapeOut verification', async () => {
  const env = envWith();
  const a = client(env);
  await a.post('/api/register', { username: 'devy', password: 'longenough' });
  await a.post('/api/profile', { displayName: 'Dev', bio: 'x', role: 'team' });
  assert.equal((await a.get('/api/users/devy')).data.user.team, false, 'users cannot give themselves the badge');
  await env.DB.prepare("UPDATE users SET role = 'team' WHERE username = 'devy'").run();
  const u = (await a.get('/api/users/devy')).data.user;
  assert.equal(u.team, true);
  assert.equal(u.tapeout, null, 'no TapeOut badge without a linked wallet');
  await a.post('/api/posts', { body: 'hi' });
  assert.equal((await a.get('/api/feed')).data.posts[0].author.team, true);
  await env.DB.prepare("UPDATE users SET role = 'demo' WHERE username = 'devy'").run();
  const d = (await a.get('/api/users/devy')).data.user;
  assert.equal(d.demo, true);
  assert.equal(d.team, false);
});

test('processor communities: posts, community feed and verified holder badge', async () => {
  const sk = secp256k1.utils.randomSecretKey();
  const wallet = '0x' + Buffer.from(keccak_256(secp256k1.getPublicKey(sk, false).slice(1)).slice(12)).toString('hex');
  const env = envWith({ membership: async () => ({ count: 2, byProcessor: [{ cpu: 0, balance: 1 }, { cpu: 393, balance: 1 }] }) });
  const a = client(env), b = client(env);
  await a.post('/api/register', { username: 'holdr', password: 'longenough' });
  await b.post('/api/register', { username: 'fanny', password: 'longenough' });
  const ch = await a.post('/api/wallet/challenge', { address: wallet });
  const rec = secp256k1.sign(personalMessageHash(ch.data.message), sk, { prehash: false, format: 'recovered' });
  const sig = '0x' + Buffer.from(new Uint8Array([...rec.slice(1), rec[0] + 27])).toString('hex');
  const linked = await a.post('/api/wallet/verify', { nonce: ch.data.nonce, signature: sig });
  assert.deepEqual(linked.data.user.processors, [0, 393]);
  await a.post('/api/posts', { body: 'holder here', community: 393 });
  await b.post('/api/posts', { body: 'fan here', community: 393 });
  await b.post('/api/posts', { body: 'elsewhere', community: 7 });
  assert.equal((await b.post('/api/posts', { body: 'bad', community: -1 })).status, 400);
  const feed = (await b.get('/api/feed?community=393')).data.posts;
  assert.deepEqual(feed.map((p) => [p.body, p.holder]), [['fan here', false], ['holder here', true]]);
  assert.equal((await b.get('/api/feed')).data.posts.length, 3, 'community posts also appear in For you');
  await a.post('/api/wallet/unlink');
  assert.equal((await b.get('/api/feed?community=393')).data.posts[1].holder, false, 'unlinking removes the holder badge');
});

test('official communities: list, join, post, feeds', async () => {
  const env = envWith();
  const a = client(env), b = client(env);
  await a.post('/api/register', { username: 'joiner', password: 'longenough' });
  await b.post('/api/register', { username: 'poster', password: 'longenough' });
  const list = (await a.get('/api/spaces')).data.spaces;
  assert.equal(list.length, 6);
  assert.deepEqual(list.map((x) => x.slug), ['builders', 'xlayer', 'sites', 'collectors', 'devs', 'newcomers']);
  assert.equal((await a.post('/api/spaces/nope/join', { join: true })).status, 404);
  assert.deepEqual((await a.post('/api/spaces/builders/join', { join: true })).data, { joined: true, members: 1 });
  assert.equal((await b.post('/api/posts', { body: 'circuit tips', space: 'builders' })).status, 201);
  assert.equal((await b.post('/api/posts', { body: 'x', space: 'made-up' })).status, 400);
  await b.post('/api/posts', { body: 'hello x layer', space: 'xlayer' });
  const feed = (await a.get('/api/feed?space=builders')).data.posts;
  assert.deepEqual(feed.map((p) => [p.body, p.space]), [['circuit tips', 'builders']]);
  assert.deepEqual((await a.get('/api/feed?scope=communities')).data.posts.map((p) => p.body), ['circuit tips'], 'only communities I joined');
  const after = (await b.get('/api/spaces')).data.spaces.find((x) => x.slug === 'builders');
  assert.equal(after.members, 2, 'posting joins the community');
  assert.equal(after.posts, 1);
  assert.equal(after.joined, true);
  assert.equal((await a.post('/api/spaces/builders/join', { join: false })).data.members, 1);
});

test('photos in direct messages: only the two people in the chat can open them', async () => {
  const env = envWith();
  const a = client(env), b = client(env), c = client(env);
  for (const [x, n] of [[a, 'amy'], [b, 'bob'], [c, 'cyd']]) await x.post('/api/register', { username: n, password: 'longenough' });
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const send = (bytes, cookie, to = 'bob', q = '') => handleApi(new Request(ORIGIN + `/api/messages/${to}/photo${q}`, { method: 'POST', headers: { Origin: ORIGIN, Cookie: `${COOKIE}=${cookie}`, 'content-type': 'image/png' }, body: bytes }), env);
  assert.equal((await send(new TextEncoder().encode('<svg onload=alert(1)>'), a.cookie)).status, 415);
  const r = await send(png, a.cookie, 'bob', '?caption=look');
  assert.equal(r.status, 201);
  const m = (await r.json()).message;
  assert.equal(m.kind, 'image'); assert.equal(m.body, 'look'); assert.match(m.image, /^\/api\/chat-images\/\d+$/);
  const open = (cookie) => handleApi(new Request(ORIGIN + m.image, { headers: { Cookie: `${COOKIE}=${cookie}` } }), env);
  const got = await open(b.cookie);
  assert.equal(got.status, 200); assert.equal(got.headers.get('content-type'), 'image/png');
  assert.deepEqual(new Uint8Array(await got.arrayBuffer()), png);
  assert.equal((await open(a.cookie)).status, 200);
  assert.equal((await open(c.cookie)).status, 404, 'a third user cannot open the photo');
  assert.equal((await b.get('/api/messages')).data.conversations[0].last.body, '📷 Photo · look');
  assert.equal((await b.get('/api/messages/amy')).data.messages[0].image, m.image);
});

test('payments in direct messages are verified on X Layer and shared once', async () => {
  const W = { amy: '0x' + 'a'.repeat(40), bob: '0x' + 'b'.repeat(40) };
  const TX = '0x' + '1'.repeat(64);
  const calls = [];
  const khasi = { verifyPayment: async (hash, from, to) => { calls.push([hash, from, to]); if (hash === TX) return { symbol: 'USD₮0', decimals: 6, amount: '2500000', block: 99 }; const e = new Error('X Layer has not confirmed that payment yet.'); e.pending = true; throw e; } };
  const env = envWith(khasi);
  const a = client(env), b = client(env), c = client(env);
  for (const [x, n] of [[a, 'amy'], [b, 'bob'], [c, 'cyd']]) await x.post('/api/register', { username: n, password: 'longenough' });
  assert.equal((await a.post('/api/messages/bob/payment', { tx: TX })).status, 400, 'sender needs a linked wallet');
  await env.DB.prepare('UPDATE users SET wallet = ? WHERE username = ?').bind(W.amy, 'amy').run();
  assert.match((await a.post('/api/messages/bob/payment', { tx: TX })).data.error, /hasn’t linked a wallet/);
  await env.DB.prepare('UPDATE users SET wallet = ? WHERE username = ?').bind(W.bob, 'bob').run();
  assert.equal((await a.get('/api/messages/bob')).data.payTo.toLowerCase(), W.bob);
  assert.equal((await a.post('/api/messages/bob/payment', { tx: '0x' + '2'.repeat(64) })).status, 409, 'not confirmed yet');
  const ok = await a.post('/api/messages/bob/payment', { tx: TX, note: 'for lunch' });
  assert.equal(ok.status, 201);
  assert.deepEqual(calls.at(-1), [TX, W.amy, W.bob], 'checked from the sender’s wallet to the recipient’s');
  assert.equal(ok.data.message.payment.display, '2.5'); assert.equal(ok.data.message.payment.symbol, 'USD₮0'); assert.equal(ok.data.message.body, 'for lunch');
  assert.equal((await a.post('/api/messages/bob/payment', { tx: TX })).status, 409, 'the same payment cannot be posted twice');
  const thread = await b.get('/api/messages/amy');
  assert.equal(thread.data.messages[0].kind, 'payment'); assert.equal(thread.data.messages[0].mine, false);
  assert.equal((await b.get('/api/messages')).data.conversations[0].last.body, '💸 2.5 USD₮0 · for lunch');
});

test('profiles keep posts and comments apart', async () => {
  const env = envWith();
  const a = client(env), b = client(env);
  await a.post('/api/register', { username: 'amy', password: 'longenough' });
  await b.post('/api/register', { username: 'bob', password: 'longenough' });
  const post = (await b.post('/api/posts', { body: 'bob says gm' })).data.post;
  await a.post('/api/posts', { body: 'amy posts' });
  await a.post('/api/posts', { body: 'nice one', parentId: post.id });
  const u = (await a.get('/api/users/amy')).data.user;
  assert.equal(u.posts, 1); assert.equal(u.comments, 1);
  assert.deepEqual((await a.get('/api/users/amy/posts')).data.posts.map((p) => p.body), ['amy posts']);
  const c = (await a.get('/api/users/amy/posts?kind=comments')).data.posts;
  assert.deepEqual(c.map((p) => [p.body, p.replyTo, p.parentId]), [['nice one', 'bob', post.id]]);
  assert.deepEqual((await a.get('/api/feed')).data.posts.map((p) => p.body).sort(), ['amy posts', 'bob says gm']);
});

test('test-money payments are checked on X Layer testnet, labelled, and kept apart from real ones', async () => {
  const W = { amy: '0x' + 'a'.repeat(40), bob: '0x' + 'b'.repeat(40) };
  const TX = '0x' + '3'.repeat(64);
  const seen = [];
  const khasi = { verifyPayment: async () => { throw new Error('mainnet should not be asked'); } };
  const khasiTest = { verifyPayment: async (hash, from, to, opts) => { seen.push([hash, from, to, opts]); return { symbol: 'OKB', decimals: 18, amount: '10000000000000000', block: 5 }; } };
  const env = { DB: createD1(), khasi, khasiTest };
  const a = client(env), b = client(env);
  for (const [x, n] of [[a, 'amy'], [b, 'bob']]) await x.post('/api/register', { username: n, password: 'longenough' });
  for (const n of ['amy', 'bob']) await env.DB.prepare('UPDATE users SET wallet = ? WHERE username = ?').bind(W[n], n).run();
  const r = await a.post('/api/messages/bob/payment', { tx: TX, note: 'try it', network: 'testnet' });
  assert.equal(r.status, 201);
  assert.deepEqual(seen[0], [TX, W.amy, W.bob, { tokens: TESTNET_TOKENS }]);
  assert.equal(r.data.message.payment.network, 'testnet');
  assert.equal(r.data.message.payment.display, '0.01');
  assert.equal((await a.post('/api/messages/bob/payment', { tx: TX, network: 'testnet' })).status, 409);
  assert.equal((await b.get('/api/messages')).data.conversations[0].last.body, '💸 0.01 test OKB · try it');
});

test('message requests: strangers land in Requests until accepted; declining hides until they write again', async () => {
  const env = envWith();
  const a = client(env), b = client(env), c = client(env);
  for (const [x, n] of [[a, 'ann'], [b, 'ben'], [c, 'cat']]) await x.post('/api/register', { username: n, password: 'longenough' });
  await b.post('/api/messages/ann', { body: 'hi ann, from a stranger' });
  let list = (await a.get('/api/messages')).data.conversations;
  assert.equal(list.length, 1); assert.equal(list[0].request, true);
  let meR = (await a.get('/api/me')).data; assert.equal(meR.unread, 0); assert.equal(meR.requests, 1);
  assert.equal((await a.get('/api/messages/ben')).data.request, true);
  // the sender never sees their own chat as a request
  assert.equal((await b.get('/api/messages')).data.conversations[0].request, false);
  // accept
  assert.equal((await a.post('/api/messages/ben/accept')).status, 200);
  assert.equal((await a.get('/api/messages')).data.conversations[0].request, false);
  assert.equal((await a.get('/api/messages/ben')).data.request, false);
  // following someone means their messages are never requests
  await a.post('/api/users/cat/follow', { follow: true });
  await c.post('/api/messages/ann', { body: 'hello from cat' });
  assert.equal((await a.get('/api/messages')).data.conversations.find((x) => x.user.username === 'cat').request, false);
  // decline hides, and a new message brings it back as a request
  const env2 = envWith(); const x = client(env2), y = client(env2);
  await x.post('/api/register', { username: 'xen', password: 'longenough' }); await y.post('/api/register', { username: 'yas', password: 'longenough' });
  await y.post('/api/messages/xen', { body: 'buy my stuff' });
  assert.equal((await x.post('/api/messages/yas/decline')).status, 200);
  assert.equal((await x.get('/api/messages')).data.conversations.length, 0);
  assert.equal((await x.get('/api/me')).data.requests, 0);
  await y.post('/api/messages/xen', { body: 'hello again' });
  list = (await x.get('/api/messages')).data.conversations;
  assert.equal(list.length, 1); assert.equal(list[0].request, true);
  // replying counts as accepting
  await x.post('/api/messages/yas', { body: 'ok, hi' });
  assert.equal((await x.get('/api/messages')).data.conversations[0].request, false);
});

test('payment requests: a card with the amount, only from a linked wallet, checked amounts', async () => {
  const env = envWith();
  const a = client(env), b = client(env);
  for (const [x, n] of [[a, 'amy'], [b, 'bob']]) await x.post('/api/register', { username: n, password: 'longenough' });
  assert.equal((await a.post('/api/messages/bob/request', { symbol: 'OKB', amount: '1' })).status, 400);
  await env.DB.prepare('UPDATE users SET wallet = ? WHERE username = ?').bind('0x' + 'a'.repeat(40), 'amy').run();
  // a brand-new account can't ask a stranger for money: the Trust Chip says no
  const no = await a.post('/api/messages/bob/request', { symbol: 'USDC', amount: '2.5', network: 'testnet' });
  assert.equal(no.status, 403); assert.match(no.data.error, /Trust Chip/);
  await b.post('/api/users/amy/follow', { follow: true });
  const r = await a.post('/api/messages/bob/request', { symbol: 'USDC', amount: '2.5', note: 'lunch', network: 'testnet' });
  assert.equal(r.status, 201);
  assert.deepEqual(r.data.message.payreq, { symbol: 'USDC', amount: '2.5', to: '0xaAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa', network: 'testnet' });
  assert.equal((await b.get('/api/messages')).data.conversations[0].last.body, '🧾 Requested 2.5 test USDC · lunch');
  const t = (await b.get('/api/messages/amy')).data;
  assert.equal(t.messages[0].kind, 'payreq');
  assert.deepEqual(t.testTokens.map((x) => x.symbol), ['OKB', 'USDC']);
  assert.equal((await a.post('/api/messages/bob/request', { symbol: 'USDT', amount: '1', network: 'testnet' })).status, 400);
  assert.equal((await a.post('/api/messages/bob/request', { symbol: 'USDC', amount: '0' })).status, 400);
  assert.equal((await a.post('/api/messages/bob/request', { symbol: 'USDC', amount: '1.1234567' })).status, 400);
  assert.equal((await a.post('/api/messages/bob/request', { symbol: 'OKB', amount: 'abc' })).status, 400);
});

test('followers list says who follows you back', async () => {
  const env = envWith();
  const a = client(env), b = client(env), c = client(env);
  for (const [x, n] of [[a, 'ann'], [b, 'ben'], [c, 'cat']]) await x.post('/api/register', { username: n, password: 'longenough' });
  await b.post('/api/users/ann/follow', { follow: true });
  await c.post('/api/users/ann/follow', { follow: true });
  await a.post('/api/users/cat/follow', { follow: true });
  const f = (await a.get('/api/users/ann/followers')).data.users;
  const ben = f.find((u) => u.username === 'ben'), cat = f.find((u) => u.username === 'cat');
  assert.equal(ben.followsYou, true); assert.equal(ben.isFollowing, false);
  assert.equal(cat.followsYou, true); assert.equal(cat.isFollowing, true);
});

test('Trust Chip: strangers go to Requests, trusted senders reach the inbox, reports mute, all explained', async () => {
  const env = envWith();
  const a = client(env), b = client(env), c = client(env);
  for (const [x, n] of [[a, 'ann'], [b, 'ben'], [c, 'old']]) await x.post('/api/register', { username: n, password: 'longenough' });
  // ben is brand new: his message waits in ann's Requests
  const m1 = await b.post('/api/messages/ann', { body: 'hi' });
  assert.equal(m1.data.chip.inbox, false);
  assert.equal((await a.get('/api/messages')).data.conversations[0].request, true);
  // "old" has a 40-day-old account, a wallet, 2 circuits and some posts: T = 2 + 2 + 1 + 0 + 1 = 6 -> inbox, trusted
  await env.DB.prepare('UPDATE users SET created_at = ?, wallet = ?, circuits = 2 WHERE username = ?').bind(Math.floor(Date.now() / 1000) - 40 * 86400, '0x' + 'c'.repeat(40), 'old').run();
  for (let i = 0; i < 5; i++) await c.post('/api/posts', { body: 'post ' + i });
  const m2 = await c.post('/api/messages/ann', { body: 'hello ann' });
  assert.equal(m2.data.chip.inbox, true);
  assert.equal((await a.get('/api/messages')).data.conversations.find((x) => x.user.username === 'old').request, false);
  const t = (await a.get('/api/users/old/trust')).data;
  assert.equal(t.outputs.trusted, true); assert.equal(t.facts.points, 6); assert.equal(t.facts.age, '30 days or more');
  assert.equal(t.decidedBy.onchain, false);
  assert.equal((await a.get('/api/users/old')).data.user.trusted, true);
  // three reports from accounts at least a day old mute "old"
  const reporters = [];
  for (const [j, n] of ['rep1', 'rep2', 'rep3'].entries()) { const x = client(env); await x.post('/api/register', { username: n, password: 'longenough' }, { ip: '9.9.9.' + j }); reporters.push(x); }
  await env.DB.prepare("UPDATE users SET created_at = created_at - 2 * 86400 WHERE username IN ('rep1','rep2','rep3')").run();
  assert.equal((await c.post('/api/users/old/report', {})).status, 400);
  for (const x of reporters) assert.equal((await x.post('/api/users/old/report', { reason: 'spam' })).status, 200);
  const muted = await c.post('/api/posts', { body: 'can I still post?' });
  assert.equal(muted.status, 403); assert.match(muted.data.error, /muted/);
  assert.equal((await a.get('/api/users/old/trust')).data.outputs.canPost, false);
  // reports from brand-new accounts don't count
  const env2 = envWith(); const v = client(env2); await v.post('/api/register', { username: 'vic', password: 'longenough' });
  for (const [j, n] of ['sib1', 'sib2', 'sib3'].entries()) { const x = client(env2); await x.post('/api/register', { username: n, password: 'longenough' }, { ip: '8.8.8.' + j }); assert.equal((await x.post('/api/users/vic/report', {})).status, 200); }
  assert.equal((await v.post('/api/posts', { body: 'still here' })).status, 201);
});

test('Trust Chip uses X Layer when it can, and falls back to the same netlist', async () => {
  const seen = [];
  const khasi = { decideTrust: async (v) => { seen.push(v); return { inbox: true, canRequest: false, canPost: true, trusted: false, by: { onchain: true, name: '14.2.101', block: 7 } }; } };
  const env = { DB: createD1(), khasi };
  const a = client(env), b = client(env);
  await a.post('/api/register', { username: 'ann', password: 'longenough' }); await b.post('/api/register', { username: 'ben', password: 'longenough' });
  const r = await b.post('/api/messages/ann', { body: 'hi' });
  assert.equal(r.data.chip.inbox, true); assert.equal(r.data.chip.by.name, '14.2.101');
  assert.equal(seen.length, 1);
  assert.equal((await a.get('/api/users/ben/trust')).data.decidedBy.onchain, true);
});

test('invite links, Founding numbers and public stats', async () => {
  const env = envWith();
  const a = client(env), b = client(env), c = client(env);
  await a.post('/api/register', { username: 'inviter1', password: 'correct horse' }, { ip: '2.2.2.1' });
  await b.post('/api/register', { username: 'friend1', password: 'correct horse', ref: 'inviter1' }, { ip: '2.2.2.2' });
  await c.post('/api/register', { username: 'friend2', password: 'correct horse', ref: 'no_such_user' }, { ip: '2.2.2.3' });
  const s = (await a.get('/api/stats')).data;
  assert.equal(s.users, 3);
  assert.equal(s.invited, 1);
  assert.equal(s.foundersLeft, 47);
  assert.deepEqual(s.inviters.map((r) => [r.username, r.invites]), [['inviter1', 1]]);
  assert.deepEqual(s.me, { invites: 1, founder: 1 });
  assert.equal((await c.get('/api/users/friend1')).data.user.founder, 2);
  assert.equal((await client(env).get('/api/stats')).data.me, null);
});

test('username can change once every 30 days, keeping posts and followers', async () => {
  const env = envWith();
  const a = client(env), b = client(env);
  await a.post('/api/register', { username: 'oldname1', password: 'correct horse' }, { ip: '3.3.3.1' });
  await b.post('/api/register', { username: 'taken_1', password: 'correct horse' }, { ip: '3.3.3.2' });
  await b.post('/api/users/oldname1/follow');
  assert.equal((await a.post('/api/username', { username: 'taken_1' })).status, 409);
  assert.equal((await a.post('/api/username', { username: 'khasi' })).status, 400);
  const ok = await a.post('/api/username', { username: 'newname1' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.username, 'newname1');
  assert.ok(ok.data.user.usernameNext > Date.now() / 1000 + 29 * 86400);
  assert.equal((await a.get('/api/users/newname1')).data.user.followers, 1);
  assert.equal((await a.get('/api/users/oldname1')).status, 404);
  const again = await a.post('/api/username', { username: 'third_1' });
  assert.equal(again.status, 429);
  assert.match(again.data.error, /once every 30 days/);
});

test('free first circuit: the Gift Chip decides, one per person and wallet, stock runs out cleanly', async () => {
  const sent = [];
  let held = 0;
  const env = {
    DB: createD1(),
    khasi: { membership: async () => ({ count: held }) },
    giftCircuit: { processor: '0x73153e5fd2acac604d49d6ca9fea27b750718f22', id: 20, name: '20.2.101' },
    giftEval: async (v) => { const d = giftRule(v); return (d.gift ? 1 : 0) | (d.member ? 2 : 0) | (d.vip ? 4 : 0) | (d.trusted ? 8 : 0); },
    giftSend: async (tx) => { sent.push(tx); return '0x' + String(sent.length).padStart(64, '0'); },
    giftFrom: '0x00000000000000000000000000000000000091f7',
  };
  await env.DB.prepare('INSERT INTO gift_stock(circuit_id) VALUES (30), (31)').run();
  const W = '0x0000000000000000000000000000000000005e55';
  const amy = client(env);
  await amy.post('/api/register', { username: 'giftee', password: 'correct horse' }, { ip: '4.4.4.0' });
  // a brand-new account with no wallet: not yet
  let g = (await amy.get('/api/gift')).data;
  assert.equal(g.enabled, true); assert.equal(g.stockLeft, 2); assert.equal(g.decision.gift, false); assert.match(g.why, /Link a wallet/);
  await env.DB.prepare('UPDATE users SET wallet = ? WHERE username = ?').bind(W, 'giftee').run();
  assert.equal((await amy.post('/api/gift')).status, 403); // no followers or posts yet
  await amy.post('/api/posts', { body: 'hello Khasi' });
  for (let i = 0; i < 5; i++) { const f = client(env); await f.post('/api/register', { username: 'fan_' + i, password: 'correct horse' }, { ip: '4.4.4.' + (i + 1) }); await f.post('/api/users/giftee/follow'); }
  g = (await amy.get('/api/gift')).data;
  assert.equal(g.decision.gift, true); assert.equal(g.why, '');
  const r = await amy.post('/api/gift');
  assert.equal(r.status, 200);
  assert.equal(r.data.given.circuit, '30.2.101');
  assert.equal(sent.length, 2);
  assert.equal(sent[0].to, env.giftCircuit.processor);
  assert.ok(sent[0].data.startsWith('0x23b872dd') && sent[0].data.includes(W.slice(2)) && sent[0].data.endsWith((30).toString(16).padStart(64, '0')));
  assert.equal(sent[1].to, W); assert.equal(sent[1].value, GIFT_GAS_WEI);
  assert.equal((await amy.post('/api/gift')).status, 409);
  assert.equal((await amy.get('/api/gift')).data.stockLeft, 1);
  // someone whose wallet already owns a circuit is turned away by the onchain check
  const bo = client(env);
  await bo.post('/api/register', { username: 'holder1', password: 'correct horse' }, { ip: '4.4.5.0' });
  await env.DB.prepare('UPDATE users SET wallet = ?, created_at = created_at - 2 * 86400 WHERE username = ?').bind('0x0000000000000000000000000000000000005e56', 'holder1').run();
  await bo.post('/api/posts', { body: 'hi' });
  for (let i = 0; i < 5; i++) { const f = client(env); await f.post('/api/login', { username: 'fan_' + i, password: 'correct horse' }, { ip: '4.4.4.' + (i + 1) }); await f.post('/api/users/holder1/follow'); }
  held = 1;
  const h = await bo.post('/api/gift');
  assert.equal(h.status, 403); assert.match(h.data.error, /already owns/);
  assert.equal(sent.length, 2);
});

test('stats count only counted accounts and what they did, so the numbers agree with each other', async () => {
  const env = envWith();
  const a = client(env), b = client(env), d = client(env);
  await a.post('/api/register', { username: 'real_one', password: 'correct horse' }, { ip: '6.6.6.1' });
  await b.post('/api/register', { username: 'real_two', password: 'correct horse' }, { ip: '6.6.6.2' });
  await d.post('/api/register', { username: 'demo_one', password: 'correct horse' }, { ip: '6.6.6.3' });
  await a.post('/api/posts', { body: 'hello' }); await d.post('/api/posts', { body: 'demo post' });
  await a.post('/api/users/real_two/follow'); await d.post('/api/users/real_one/follow');
  await env.DB.prepare("UPDATE users SET role = 'demo' WHERE username = 'demo_one'").run();
  const s = (await a.get('/api/stats')).data;
  assert.equal(s.users, 2); assert.equal(s.posts, 1); assert.equal(s.follows, 1);
});

test('free circuit: a missed X Layer read is retried instead of failing the gift', async () => {
  let calls = 0; const sent = [];
  const env = { DB: createD1(), khasi: { membership: async () => { if (++calls === 1) throw Error('node missed'); return { count: 0 }; } },
    giftCircuit: { processor: '0x73153e5fd2acac604d49d6ca9fea27b750718f22', id: 32, name: '32.2.101' },
    giftEval: (() => { let n = 0; return async (v) => { if (++n === 1) throw Error('node missed'); const d = giftRule(v); return (d.gift ? 1 : 0) | (d.member ? 2 : 0); }; })(),
    giftSend: async (tx) => { sent.push(tx); return '0x' + String(sent.length).padStart(64, '0'); }, giftFrom: '0x00000000000000000000000000000000000091f7' };
  await env.DB.prepare('INSERT INTO gift_stock(circuit_id) VALUES (40)').run();
  const a = client(env);
  await a.post('/api/register', { username: 'retry_me', password: 'correct horse' }, { ip: '7.7.7.0' });
  await env.DB.prepare('UPDATE users SET wallet = ? WHERE username = ?').bind('0x0000000000000000000000000000000000007e77', 'retry_me').run();
  await a.post('/api/posts', { body: 'hi' });
  for (let i = 0; i < 5; i++) { const f = client(env); await f.post('/api/register', { username: 'rfan_' + i, password: 'correct horse' }, { ip: '7.7.7.' + (i + 1) }); await f.post('/api/users/retry_me/follow'); }
  const r = await a.post('/api/gift');
  assert.equal(r.status, 200); assert.equal(r.data.given.circuit, '40.2.101'); assert.equal(sent.length, 2);
});

test('chats show Seen and "is typing"', async () => {
  const env = envWith();
  const a = client(env), b = client(env);
  await a.post('/api/register', { username: 'seen_a', password: 'correct horse' }, { ip: '8.8.8.1' });
  await b.post('/api/register', { username: 'seen_b', password: 'correct horse' }, { ip: '8.8.8.2' });
  await a.post('/api/users/seen_b/follow'); await b.post('/api/users/seen_a/follow');
  const m = (await a.post('/api/messages/seen_b', { body: 'hello' })).data.message;
  assert.equal((await a.get('/api/messages/seen_b')).data.seenUpTo, 0, 'not seen yet');
  await b.post('/api/messages/seen_a/typing');
  assert.equal((await a.get('/api/messages/seen_b')).data.typing, true, 'b is typing');
  await b.get('/api/messages/seen_a'); // b opens the chat
  const after = (await a.get('/api/messages/seen_b')).data;
  assert.equal(after.seenUpTo, m.id);
  await b.post('/api/messages/seen_a', { body: 'hi back' });
  assert.equal((await a.get('/api/messages/seen_b')).data.typing, false, 'sending clears typing');
});
