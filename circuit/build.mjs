// Builds the Khasi Membership circuit (TAP-02 netlist, NAND only).
// Inputs: c0..c7 = number of TapeOut circuits a wallet holds (capped at 255), LSB first.
// Outputs: out0 = MEMBER (count >= 1), out1 = VIP (count >= 3).
import { writeFileSync } from 'node:fs';
const N_IN = 8;
const recs = [];
let next = 2 + N_IN;
const NAND = (a, b) => { recs.push([a, b]); return next++; };
const NOT = (a) => NAND(a, a);
const AND = (a, b) => NOT(NAND(a, b));
const c = (i) => 2 + i;

const n = [];
for (let i = 2; i < 8; i++) n[i] = NOT(c(i));          // NOT c2..c7
const x = NAND(c(1), c(0));                            // NOT(c1 AND c0)
n[0] = NOT(c(0)); n[1] = NOT(c(1));
let B = n[2]; for (let i = 3; i < 8; i++) B = AND(B, n[i]); // count < 4
const B1 = AND(B, n[1]);                               // count < 2 (with c1 = 0)
const member = NAND(B1, n[0]);                         // NOT(count == 0)
const vip = NAND(B, x);                                // NOT(count < 3)
if (member !== next - 2 || vip !== next - 1) throw new Error('outputs must be the last two signals');

const u24 = (v) => [(v >> 16) & 255, (v >> 8) & 255, v & 255];
const bytes = Uint8Array.from(recs.flatMap(([a, b]) => [0x00, ...u24(a), ...u24(b)]));
const hex = '0x' + Buffer.from(bytes).toString('hex');
const out = { name: 'Khasi Membership', nIn: N_IN, nOut: 2, gates: recs.length, bytes: bytes.length,
  inputs: 'c0..c7: circuits held, LSB first (capped at 255)', outputs: ['MEMBER: held >= 1', 'VIP: held >= 3'], netlist: hex };
writeFileSync(new URL('./khasi-membership.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
writeFileSync(new URL('./khasi-membership.hex', import.meta.url), hex.slice(2) + '\n');
console.log(out);
