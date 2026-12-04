import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  boardAddress, boardEndpoint, BOARDS, parseTapeName, buildPublicPayload, readPayload, encodeAggregate3, decodeAggregate3,
  labelOf, shortNameOf, BODY_MAX_BYTES, createKhasi, HubChangedError, checksum, isAddress,
} from '../src/social.js';
import { seal } from '../src/vendor/tapekit/send/module/src/payload.js';
import { x25519 } from '@noble/curves/ed25519.js';

test('board endpoints are fixed, ownerless X Layer endpoint IDs', () => {
  assert.equal(boardAddress(BOARDS.square.label), '0xe867d2b67732714a576a306a25aa4a933b7d1bc4');
  assert.equal(boardEndpoint('square'), '0x0000000000000000000000c4e867d2b67732714a576a306a25aa4a933b7d1bc4');
  assert.equal(boardEndpoint('lounge'), '0x0000000000000000000000c4254d4a6bcfc687ca703dec5de1f92aca75e86791');
  assert.notEqual(boardEndpoint('square'), boardEndpoint('lounge'));
});

test('.tape names: every X Layer form parses to the same circuit; other chains are refused', () => {
  for (const s of ['5.2.12', '5.2.12.tape', '#5@2.12', '5@2.12', 'tape://5.2.12.tape/']) {
    const p = parseTapeName(s);
    assert.equal(p.kind, 'name');
    assert.equal(p.tokenId, 5n);
    assert.equal(p.cpu, 12n);
    assert.equal(p.area, 2);
  }
  assert.throws(() => parseTapeName('4246.0'), /not an X Layer name/);
  assert.throws(() => parseTapeName('1.3.1'), /not an X Layer name/);
  assert.throws(() => parseTapeName('05.2.12'));
  assert.throws(() => parseTapeName(''));
  assert.equal(labelOf(5n, 12n), '#5@2.12');
  assert.equal(shortNameOf(5n, 12n), '5.2.12');
});

test('posts are TAP-10 public payloads (format 0x02, kind 0x00) that decode back', () => {
  const payload = buildPublicPayload('  gm from #5@2.12  ', { now: 1_700_000_000_000 });
  assert.deepEqual([...payload.slice(0, 4)], [0x54, 0x53, 0x02, 0x00]);
  const json = JSON.parse(new TextDecoder().decode(payload.slice(4)));
  assert.deepEqual(json, { v: 1, kind: 'message', body: 'gm from #5@2.12', ts: 1_700_000_000_000 });
  assert.deepEqual(readPayload(payload), { status: 'ok', subject: '', body: 'gm from #5@2.12', droppedAttachments: 0, attachments: 0 });
  assert.throws(() => buildPublicPayload('   '), /Write something/);
  assert.throws(() => buildPublicPayload('x'.repeat(BODY_MAX_BYTES + 10)), /limited/);
});

test('display rules: bidi and invisible controls are made visible', () => {
  const p = buildPublicPayload('safe‮evil​text');
  const r = readPayload(p);
  assert.equal(r.status, 'ok');
  assert.ok(!/[‮​]/.test(r.body));
  assert.match(r.body, /\\u\{202e\}/);
});

test('sealed payloads are recognised but never opened', () => {
  const recipient = x25519.utils.randomSecretKey();
  const R = x25519.getPublicKey(recipient);
  const payload = seal({
    content: new TextEncoder().encode('{"v":1,"kind":"message","body":"secret"}'),
    recipients: [R],
    to: '0x0000000000000000000000c4' + '11'.repeat(20), from: '0x0000000000000000000000c4' + '22'.repeat(20),
    ref: '0x' + '0'.repeat(64), hub: '0xe61a9c7213a6aa616c246a2b569e555b417b25ee',
  });
  assert.deepEqual(readPayload(payload), { status: 'sealed', slots: 1 });
});

test('broken payloads are reported, not shown', () => {
  assert.equal(readPayload(new Uint8Array([1, 2, 3])).status, 'unsupported');
  assert.equal(readPayload(Uint8Array.of(0x54, 0x53, 0x01, 0x00, 0x7b, 0x7d)).status, 'unsupported');
  const dup = new TextEncoder().encode('{"v":1,"kind":"message","body":"a","body":"b"}');
  assert.equal(readPayload(Uint8Array.of(0x54, 0x53, 0x02, 0x00, ...dup)).status, 'damaged');
  const other = new TextEncoder().encode('{"v":2,"kind":"message","body":"a"}');
  assert.equal(readPayload(Uint8Array.of(0x54, 0x53, 0x02, 0x00, ...other)).status, 'unsupported');
});

test('multicall aggregate3 encoding round-trips through a hand-built result', () => {
  const data = encodeAggregate3([{ target: '0x' + '11'.repeat(20), data: '0x70a08231' + '00'.repeat(32) }, { target: '0x' + '22'.repeat(20), data: '0xa94da8a7' }]);
  assert.ok(data.startsWith('0x82ad56cb'));
  assert.equal((data.length - 10) % 64, 0);
  const w = (n) => BigInt(n).toString(16).padStart(64, '0');
  // Result[] { (true, 0x..05), (false, 0x) }
  const t0 = w(1) + w(0x40) + w(32) + w(5);
  const t1 = w(0) + w(0x40) + w(0);
  const hex = '0x' + w(0x20) + w(2) + w(0x40) + w(0x40 + t0.length / 2) + t0 + t1;
  assert.deepEqual(decodeAggregate3(hex), [{ success: true, data: '0x' + w(5) }, { success: false, data: '0x' }]);
});

test('addresses: checksum and validation', () => {
  assert.equal(checksum('0x571d447f4f24688ec35ccf07f1d6993655f6af15'), '0x571d447f4f24688eC35Ccf07f1D6993655F6aF15');
  assert.ok(isAddress('0x571d447f4f24688ec35ccf07f1d6993655f6af15'));
  assert.ok(!isAddress('0x123'));
});

test('sending is refused when the hub is not accepted (fail-closed), and allowed only with acknowledgement for a pinned extra hub', async () => {
  const sender = {
    status: 'ok', label: '#1@2.0', circuits: '0x839bdd6fa7a66416a609a735e11de5411b98574e', tokenId: 1n, container: '0x' + '33'.repeat(20),
    holder: '0x571d447f4f24688ec35ccf07f1d6993655f6af15', factory: { circuitsIntact: true },
    hub: { expectedImplementation: false, implementation: '0xf6b86f44bd039bacc8d3670971d556202d579261' },
  };
  const base = { from: sender, to: boardEndpoint('square'), body: 'gm', wallet: sender.holder };
  const strict = createKhasi({ fetchImpl: async () => { throw Error('no network in tests'); } });
  await assert.rejects(strict.prepareSend(base), HubChangedError);
  const pinned = createKhasi({ fetchImpl: async () => { throw Error('no network'); }, acceptHubs: [sender.hub.implementation] });
  await assert.rejects(pinned.prepareSend(base), HubChangedError);
  const ok = await pinned.prepareSend({ ...base, acknowledgedUnlistedHub: true });
  assert.equal(ok.tx.to, '0xe61a9c7213a6aa616c246a2b569e555b417b25ee');
  assert.ok(ok.tx.data.startsWith('0xa181b579'), 'hub send(address,uint256,bytes32,bytes32,bytes)');
  const accepted = await strict.prepareSend({ ...base, from: { ...sender, hub: { expectedImplementation: true } } });
  assert.ok(accepted.tx.data.startsWith('0xa181b579'));
});

test('sending checks holder, opened state and circuit integrity', async () => {
  const k = createKhasi({ fetchImpl: async () => { throw Error('no network'); } });
  const sender = { status: 'ok', label: '#1@2.0', circuits: '0x' + '44'.repeat(20), tokenId: 1n, holder: '0x' + '55'.repeat(20), factory: { circuitsIntact: true }, hub: { expectedImplementation: true } };
  const to = boardEndpoint('square');
  await assert.rejects(k.prepareSend({ from: sender, to, body: 'x', wallet: '0x' + '66'.repeat(20) }), /does not hold/);
  await assert.rejects(k.prepareSend({ from: { ...sender, status: 'not-opened' }, to, body: 'x', wallet: sender.holder }), /not opened/);
  await assert.rejects(k.prepareSend({ from: { ...sender, factory: { circuitsIntact: false } }, to, body: 'x', wallet: sender.holder }), /circuits-changed/);
  await assert.rejects(k.prepareSend({ from: sender, to: '0x1234', body: 'x', wallet: sender.holder }), /recipient/i);
});
