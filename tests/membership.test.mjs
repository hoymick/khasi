import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  MEMBERSHIP_NETLIST, MEMBERSHIP_N_IN, MEMBERSHIP_N_OUT, MEMBERSHIP_GATES, evalNandNetlist, membershipRule,
  membershipInput, decodeMembershipOutput, readMembershipCircuit,
} from '../src/membership.js';
import { createKhasi, VIP_MIN_CIRCUITS, MULTICALL3 } from '../src/social.js';

test('the netlist in src matches the one circuit/build.mjs generates', () => {
  const built = JSON.parse(readFileSync(new URL('../circuit/khasi-membership.json', import.meta.url)));
  assert.equal(built.netlist, MEMBERSHIP_NETLIST);
  assert.equal(built.nIn, MEMBERSHIP_N_IN);
  assert.equal(built.nOut, MEMBERSHIP_N_OUT);
  assert.equal(built.gates, MEMBERSHIP_GATES);
  assert.equal((MEMBERSHIP_NETLIST.length - 2) / 2, MEMBERSHIP_GATES * 7);
});

test('all 256 inputs: MEMBER = held >= 1, VIP = held >= 3', () => {
  for (let v = 0; v < 256; v++) {
    const out = evalNandNetlist(MEMBERSHIP_NETLIST, 8, 2, Array.from({ length: 8 }, (_, i) => (v >> i) & 1));
    assert.deepEqual(out, [v >= 1 ? 1 : 0, v >= 3 ? 1 : 0], `input ${v}`);
  }
});

test('the rule agrees with the VIP feed SQL threshold for any count (counts above 255 are capped)', () => {
  for (const n of [0, 1, 2, 3, 4, 7, 8, 100, 255, 256, 1000, 1e9]) {
    assert.equal(membershipRule(n).vip, n >= VIP_MIN_CIRCUITS, `count ${n}`);
    assert.equal(membershipRule(n).member, n >= 1, `count ${n}`);
  }
  assert.equal(membershipInput(-3), 0);
  assert.equal(membershipInput(9999), 255);
  assert.deepEqual(decodeMembershipOutput(0b11), { member: true, vip: true });
  assert.deepEqual(decodeMembershipOutput(0b01), { member: true, vip: false });
});

test('TAP-02 reference evaluator agrees on every input', { skip: !existsSync('/home/claude/ext/TAPs/assets/tap-02/reference.py') && 'TAP-02 reference.py not available' }, () => {
  const py = `
import sys
sys.path.insert(0, '/home/claude/ext/TAPs/assets/tap-02')
import reference as R
d = bytes.fromhex(sys.argv[1][2:])
c = R.load(d, 8, 2)
assert R.encode(R.decode(d, 8)) == d
print(''.join(str(R.beat(c, [], [(v >> i) & 1 for i in range(8)])[1][0] + 2 * R.beat(c, [], [(v >> i) & 1 for i in range(8)])[1][1]) for v in range(256)))`;
  const got = execFileSync('python3', ['-I', '-c', py, MEMBERSHIP_NETLIST], { encoding: 'utf8' }).trim();
  const want = Array.from({ length: 256 }, (_, v) => String((v >= 1 ? 1 : 0) + (v >= 3 ? 2 : 0))).join('');
  assert.equal(got, want);
});

test('rejects malformed netlists and bad config', () => {
  assert.throws(() => evalNandNetlist('0x01000002', 1, 1, [1]), /NAND-only/);
  assert.throws(() => evalNandNetlist('0x00000009000002', 1, 1, [1]), /future signal/);
  assert.equal(readMembershipCircuit(null), null);
  assert.throws(() => readMembershipCircuit({ processor: '0x12', id: 1 }), /address/);
  assert.throws(() => readMembershipCircuit({ processor: '0x' + '1'.repeat(40), id: 0 }), /#ID/);
  assert.deepEqual(readMembershipCircuit({ processor: '0x' + 'A'.repeat(40), id: 1, name: '1.2.485' }), { processor: '0x' + 'a'.repeat(40), id: 1, name: '1.2.485' });
});

// ---- membership() against a fake X Layer: the circuit decides when it is configured ----
const CPU = '0x' + '5'.repeat(40);
const word = (n) => BigInt(n).toString(16).padStart(64, '0');
function decodeAgg3(data) {
  const h = data.slice(10);
  const at = (b) => BigInt('0x' + h.slice(b * 2, b * 2 + 64));
  const arr = Number(at(0)), n = Number(at(arr));
  const calls = [];
  for (let i = 0; i < n; i++) {
    const t = arr + 32 + Number(at(arr + 32 + i * 32));
    const target = '0x' + h.slice(t * 2 + 24, t * 2 + 64);
    const d = t + Number(at(t + 64));
    const len = Number(at(d));
    calls.push({ target, data: '0x' + h.slice((d + 32) * 2, (d + 32 + len) * 2) });
  }
  return calls;
}
const bytesRet = (hex) => { const b = hex.replace(/^0x/, ''); return word(32) + word(b.length / 2) + b.padEnd(Math.ceil(b.length / 64) * 64, '0'); };
function encodeResults(rs) {
  const tuples = rs.map(({ ok, ret }) => word(ok ? 1 : 0) + word(64) + word(ret.length / 2) + ret.padEnd(Math.ceil(ret.length / 64) * 64, '0'));
  let off = rs.length * 32; const heads = tuples.map((t) => { const o = off; off += t.length / 2; return word(o); });
  return '0x' + word(32) + word(rs.length) + heads.join('') + tuples.join('');
}
function fakeChain({ balance, netlist = MEMBERSHIP_NETLIST, evalOut }) {
  const answer = (req) => {
    if (req.method === 'eth_blockNumber') return '0x1000';
    if (req.method === 'eth_getBlockByNumber') return { number: '0x1000', hash: '0x' + '1'.repeat(64) };
    if (req.method === 'eth_chainId') return '0xc4';
    if (req.method === 'eth_call') {
      const { to, data } = req.params[0];
      if (to.toLowerCase() === '0x1f09daefa827f02cbb40967cc91b259763760761' && data.startsWith('0xa94da8a7')) return '0x' + word(1);
      if (to.toLowerCase() !== MULTICALL3.toLowerCase()) throw new Error('unexpected call ' + to + ' ' + data.slice(0, 10));
      return encodeResults(decodeAgg3(data).map((c) => {
        const sel = c.data.slice(0, 10);
        if (sel === '0x4bc7cbbd') return { ok: true, ret: word(BigInt(CPU)) };
        if (sel === '0x70a08231') return { ok: true, ret: word(balance) };
        if (sel === '0x3fc4be56') return { ok: true, ret: bytesRet(netlist) };
        if (sel === '0x934d06ea') { const input = parseInt(c.data.slice(10 + 192, 10 + 194), 16); return { ok: true, ret: bytesRet((evalOut ? evalOut(input) : (input >= 1 ? 1 : 0) | (input >= 3 ? 2 : 0)).toString(16).padStart(2, '0')) }; }
        throw new Error('unexpected selector ' + sel);
      }));
    }
    throw new Error('unexpected method ' + req.method);
  };
  return async (_url, init) => {
    const body = JSON.parse(init.body);
    const one = (r) => { try { return { jsonrpc: '2.0', id: r.id, result: answer(r) }; } catch (e) { return { jsonrpc: '2.0', id: r.id, error: { code: -32000, message: e.message } }; } };
    const out = Array.isArray(body) ? body.map(one) : one(body);
    return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
  };
}
const WALLET = '0x' + '7'.repeat(40);

test('without a taped-out circuit, membership runs the netlist locally', async () => {
  const k = createKhasi({ fetchImpl: fakeChain({ balance: 3 }) });
  const m = await k.membership(WALLET);
  assert.equal(m.count, 3); assert.equal(m.vip, true); assert.equal(m.decidedBy.onchain, false); assert.equal(m.decidedBy.reason, 'not-taped-out');
});

test('with the circuit configured, the chain eval() decides after the netlist check', async () => {
  const cfg = { processor: CPU, id: 1, name: '1.2.485' };
  const k = createKhasi({ fetchImpl: fakeChain({ balance: 2 }), membershipCircuit: cfg });
  const m = await k.membership(WALLET);
  assert.equal(m.vip, false); assert.equal(m.member, true);
  assert.equal(m.decidedBy.onchain, true); assert.equal(m.decidedBy.name, '1.2.485'); assert.equal(m.decidedBy.agreesWithLocal, true);
  // The chain's answer is what counts, even if it were to differ from the local run.
  const odd = createKhasi({ fetchImpl: fakeChain({ balance: 2, evalOut: () => 3 }), membershipCircuit: cfg });
  const m2 = await odd.membership(WALLET);
  assert.equal(m2.vip, true); assert.equal(m2.decidedBy.agreesWithLocal, false);
});

test('a circuit whose stored netlist is not ours is not trusted', async () => {
  const k = createKhasi({ fetchImpl: fakeChain({ balance: 5, netlist: '0x00000002000003', evalOut: () => 0 }), membershipCircuit: { processor: CPU, id: 1 } });
  const m = await k.membership(WALLET);
  assert.equal(m.decidedBy.onchain, false); assert.equal(m.decidedBy.reason, 'onchain-read-failed'); assert.equal(m.vip, true);
});
