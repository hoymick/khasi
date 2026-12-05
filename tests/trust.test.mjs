import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TRUST_NETLIST, TRUST_GATES, trustRule, trustInputs, trustInputHex, decodeTrustOutput, explainInputs } from '../src/trust.js';

const spec = (v) => {
  const c = v & 15, a = (v >> 4) & 3, p = (v >> 6) & 3, f = (v >> 8) & 3, r = (v >> 10) & 3, w = (v >> 12) & 1, k = (v >> 13) & 1;
  const T = (c >= 3 ? 3 : c >= 1 ? 2 : 0) + [0, 0, 1, 2][a] + [0, 1, 1, 2][p] + [0, 0, 1, 2][f] + w;
  return { inbox: !!(k || (r < 2 && T >= 3)), canRequest: !!(w && r < 2 && (k || T >= 4)), canPost: r < 3, trusted: r === 0 && T >= 6 };
};

test('the Trust Chip netlist matches its written rule on all 16,384 inputs', () => {
  for (let v = 0; v < 1 << 14; v++) assert.deepEqual(trustRule(v), spec(v), `input ${v}`);
});
test('the module netlist is the one circuit/build-trust.mjs wrote', () => {
  const j = JSON.parse(readFileSync(new URL('../circuit/khasi-trust.json', import.meta.url)));
  assert.equal(j.netlist, TRUST_NETLIST); assert.equal(j.gates, TRUST_GATES); assert.equal(TRUST_GATES, 172);
});
test('facts become input bits, eval packing and output decoding', () => {
  const v = trustInputs({ circuits: 40, ageSeconds: 10 * 86400, activity: 7, followers: 1, reports: 9, wallet: true, followedByOther: true });
  assert.equal(v & 15, 15); assert.equal((v >> 4) & 3, 2); assert.equal((v >> 6) & 3, 2); assert.equal((v >> 8) & 3, 1); assert.equal((v >> 10) & 3, 3);
  assert.equal((v >> 12) & 3, 3);
  assert.equal(trustInputHex(0x2a5c), '5c2a');
  assert.deepEqual(decodeTrustOutput(0b1011), { inbox: true, canRequest: true, canPost: false, trusted: true });
  assert.equal(explainInputs(trustInputs({ circuits: 1, ageSeconds: 31 * 86400, activity: 20, followers: 25, wallet: true })).points, 9);
});
