// Builds the Khasi Trust Chip (TAP-02 netlist, NAND only). Khasi asks this chip before letting
// a message into someone's inbox, letting someone ask for money, or letting a reported account post.
//
// Inputs (14, LSB first):
//   i0..i3   c  circuits held on X Layer, capped at 15
//   i4..i5   a  account age: 0 under a day, 1 under a week, 2 under 30 days, 3 30 days or more
//   i6..i7   p  posts and comments: 0 none, 1 one to four, 2 five to nineteen, 3 twenty or more
//   i8..i9   f  followers: 0 none, 1 one to four, 2 five to nineteen, 3 twenty or more
//   i10..i11 r  reports from distinct real accounts in 30 days: 0, 1, 2, 3 or more
//   i12      w  wallet linked
//   i13      k  the other person follows you (only for person-to-person checks)
//
// Trust points T = circuits (1+ -> 2, 3+ -> 3) + age (0,0,1,2) + activity (0,1,1,2)
//                + followers (0,0,1,2) + wallet (1).  T is 0..10.
// Outputs:
//   o0 INBOX        k, or (fewer than 2 reports and T >= 3)
//   o1 CAN_REQUEST  wallet linked, fewer than 2 reports, and (k or T >= 4)
//   o2 CAN_POST     fewer than 3 reports
//   o3 TRUSTED      no reports and T >= 6
import { writeFileSync } from 'node:fs';
const N_IN = 14, N_OUT = 4;
const recs = [];
let next = 2 + N_IN;
const NAND = (a, b) => { recs.push([a, b]); return next++; };
const NOT = (a) => NAND(a, a);
const AND = (a, b) => NOT(NAND(a, b));
const OR = (a, b) => NAND(NOT(a), NOT(b));
const XOR = (a, b) => { const n = NAND(a, b); return NAND(NAND(a, n), NAND(b, n)); };
const FA = (a, b, c) => { const s1 = XOR(a, b); return [XOR(s1, c), OR(AND(a, b), AND(s1, c))]; }; // [sum, carry]
const HA = (a, b) => [XOR(a, b), AND(a, b)];
const i = (n) => 2 + n;
const ZERO = 0;

const c = [i(0), i(1), i(2), i(3)], a = [i(4), i(5)], p = [i(6), i(7)], f = [i(8), i(9)], r = [i(10), i(11)], w = i(12), k = i(13);

// points, each a 2-bit number [lo, hi]
const cm = OR(OR(c[0], c[1]), OR(c[2], c[3]));            // circuits >= 1
const cv = OR(OR(c[3], c[2]), AND(c[1], c[0]));           // circuits >= 3
const P = [
  [cv, cm],                                               // 0, 2, 3
  [AND(a[1], NOT(a[0])), AND(a[1], a[0])],                // 0,0,1,2
  [XOR(p[0], p[1]), AND(p[1], p[0])],                     // 0,1,1,2
  [AND(f[1], NOT(f[0])), AND(f[1], f[0])],                // 0,0,1,2
];
// add four 2-bit numbers and the wallet bit into a 4-bit sum S
const add2 = (x, y, cin) => { const [s0, c0] = FA(x[0], y[0], cin); const [s1, c1] = FA(x[1], y[1], c0); return [s0, s1, c1]; }; // 3 bits
const A = add2(P[0], P[1], w);                            // 0..6
const B = add2(P[2], P[3], ZERO);                         // 0..4
const [S0, k0] = HA(A[0], B[0]);
const [S1, k1] = FA(A[1], B[1], k0);
const [S2, k2] = FA(A[2], B[2], k1);
const S3 = k2;

const ge3 = OR(OR(S3, S2), AND(S1, S0));
const ge4 = OR(S3, S2);
const ge6 = OR(S3, AND(S2, S1));
const nr1 = NOT(r[1]), nr0 = NOT(r[0]);

const outs = [
  OR(k, AND(nr1, ge3)),                                   // INBOX
  AND(AND(w, nr1), OR(k, ge4)),                           // CAN_REQUEST
  NAND(r[1], r[0]),                                       // CAN_POST
  AND(AND(nr1, nr0), ge6),                                // TRUSTED
];
// Move the outputs to the end, in order: the last N_OUT signals are the outputs.
const inv = outs.map((x) => NOT(x));
const final = inv.map((x) => NOT(x));
if (final[N_OUT - 1] !== next - 1) throw new Error('outputs must be the last signals');

const u24 = (v) => [(v >> 16) & 255, (v >> 8) & 255, v & 255];
const bytes = Uint8Array.from(recs.flatMap(([x, y]) => [0x00, ...u24(x), ...u24(y)]));
const hex = '0x' + Buffer.from(bytes).toString('hex');
const out = {
  name: 'Khasi Trust Chip', nIn: N_IN, nOut: N_OUT, gates: recs.length, bytes: bytes.length,
  inputs: ['c0..c3 circuits held (cap 15)', 'a0..a1 account age bucket', 'p0..p1 activity bucket', 'f0..f1 followers bucket', 'r0..r1 reports bucket', 'w wallet linked', 'k other person follows you'],
  outputs: ['INBOX', 'CAN_REQUEST', 'CAN_POST', 'TRUSTED'], netlist: hex,
};
writeFileSync(new URL('./khasi-trust.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
writeFileSync(new URL('./khasi-trust.hex', import.meta.url), hex.slice(2) + '\n');
console.log({ ...out, netlist: hex.slice(0, 40) + '…' });
