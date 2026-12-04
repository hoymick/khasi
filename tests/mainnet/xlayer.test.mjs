// Live, read-only checks against X Layer mainnet (196). Run with: npm run test:mainnet
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKhasi, boardEndpoint } from '../../src/social.js';

const k = createKhasi();

test('resolves a known X Layer circuit with strict agreement', async () => {
  const r = await k.resolve('1.2.0');
  assert.equal(r.status, 'ok');
  assert.equal(r.label, '#1@2.0');
  assert.equal(r.circuits, '0x839bdd6fa7a66416a609a735e11de5411b98574e');
  assert.match(r.holder, /^0x[0-9a-f]{40}$/);
  assert.equal(r.endpoint.slice(0, 26), '0x0000000000000000000000c4');
});

test('membership counts circuits across every processor', async () => {
  const r = await k.resolve('1.2.0');
  const m = await k.membership(r.holder);
  assert.ok(m.count >= 1);
  assert.ok(m.byProcessor.some((p) => p.cpu === 0));
  const none = await k.membership('0x' + 'c0ffee'.padEnd(40, '7'));
  assert.equal(none.member, false);
});

test('board inboxes are readable', async () => {
  const sq = await k.loadMailbox(boardEndpoint('square'), { limit: 5 });
  assert.ok(sq.count >= 0);
  for (const m of sq.items) assert.ok(['ok', 'sealed', 'unsupported', 'damaged', 'unavailable'].includes(m.content.status));
});

test('the hub simulation accepts a post only from the holder', async () => {
  const r = await k.resolve('1.2.0');
  const { tx } = await createKhasi({ acceptHubs: [r.hub.implementation] }).prepareSend({ from: r, to: boardEndpoint('square'), body: 'simulation', wallet: r.holder, acknowledgedUnlistedHub: true });
  const call = async (from) => (await (await fetch('https://rpc.xlayer.tech', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ from, to: tx.to, data: tx.data }, 'latest'] }) })).json());
  assert.ok((await call(r.holder)).result, 'holder can send');
  assert.equal((await call('0x000000000000000000000000000000000000dEaD')).error?.data, '0x7623fb52', 'NotHolder');
});
