// Khasi Gift Chip: a circuit made of Khasi's two chips. It REFs (includes) the membership chip 13.2.101 and the
// Trust Chip 14.2.101 on Genesis CPU X, and adds 13 NAND gates on top.
// Inputs: the Trust Chip's 14 inputs (c0..c3 circuits, a0..a1 age, p0..p1 activity, f0..f1 followers,
//         r0..r1 reports, w wallet, k followed). The circuit count also feeds 13.2.101 (upper 4 bits zero).
// Outputs: GIFT = Trust Chip INBOX and not MEMBER and account at least a day old; MEMBER; VIP; TRUSTED.
import { writeFileSync } from 'node:fs';
const CPU = '73153e5fd2acac604d49d6ca9fea27b750718f22';
const u24 = (n) => n.toString(16).padStart(6, '0');
const ref = (id, ins, nOut) => '02' + CPU + id.toString(16).padStart(16, '0') + ins.length.toString(16).padStart(2, '0') + nOut.toString(16).padStart(2, '0') + ins.map(u24).join('');
const nand = (a, b) => '00' + u24(a) + u24(b);
const IN = (i) => 2 + i;
let hex = '';
hex += ref(13, [IN(0), IN(1), IN(2), IN(3), 0, 0, 0, 0], 2); // 16 MEMBER, 17 VIP
hex += ref(14, Array.from({ length: 14 }, (_, i) => IN(i)), 4); // 18 INBOX, 19 CAN_REQUEST, 20 CAN_POST, 21 TRUSTED
const g = [
  [16, 16], // 22 not MEMBER
  [IN(4), IN(4)], // 23 not a0
  [IN(5), IN(5)], // 24 not a1
  [23, 24], // 25 age >= 1 day
  [18, 22], // 26
  [26, 26], // 27 INBOX and not MEMBER
  [27, 25], // 28
  [17, 17], // 29 not VIP
  [21, 21], // 30 not TRUSTED
  [28, 28], // 31 GIFT
  [22, 22], // 32 MEMBER
  [29, 29], // 33 VIP
  [30, 30], // 34 TRUSTED
];
for (const [a, b] of g) hex += nand(a, b);
const out = { name: 'Khasi Gift Chip', nIn: 14, nOut: 4, nands: g.length, refs: ['13.2.101', '14.2.101'], inputs: 'same 14 inputs as the Trust Chip 14.2.101', outputs: ['GIFT: INBOX and not MEMBER and age >= 1 day', 'MEMBER', 'VIP', 'TRUSTED'], netlist: '0x' + hex };
writeFileSync(new URL('./khasi-gift.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(out.name, out.nands, 'NAND +2 REF,', hex.length / 2, 'bytes');
