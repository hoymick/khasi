// The Khasi Membership circuit: Khasi's member and VIP rule as a TapeOut NAND netlist (TAP-02).
//
// Inputs  c0..c7: how many TapeOut circuits a wallet holds on X Layer, least significant bit first,
//                 capped at 255.
// Outputs out0  : MEMBER, holds at least 1 circuit.
//         out1  : VIP, holds at least 3 circuits.
//
// circuit/build.mjs generates the netlist; tests check every one of the 256 inputs against
// TAP-02's reference evaluator. Before the circuit is taped out Khasi evaluates these exact bytes
// locally. Once it is taped out (khasi.config.json "membershipCircuit"), Khasi asks the processor's
// eval() on X Layer and first checks that the stored netlist is byte-for-byte this one.

export const MEMBERSHIP_NETLIST = '0x0000000400000400000005000005000000060000060000000700000700000008000008000000090000090000000300000200000002000002000000030000030000000a00000b000000130000130000001400000c000000150000150000001600000d000000170000170000001800000e000000190000190000001a00000f0000001b00001b0000001c0000120000001d00001d0000001e0000110000001c000010';
export const MEMBERSHIP_N_IN = 8;
export const MEMBERSHIP_N_OUT = 2;
export const MEMBERSHIP_GATES = 23;

const hexBytes = (h) => Uint8Array.from(String(h).replace(/^0x/, '').match(/../g) || [], (b) => parseInt(b, 16));

/** One beat of a NAND-only TAP-02 netlist (no LATCH, no REF). Returns the output bits. */
export function evalNandNetlist(netlist, nIn, nOut, inputs) {
  const bytes = typeof netlist === 'string' ? hexBytes(netlist) : netlist;
  if (bytes.length % 7) throw new Error('Not a NAND-only netlist.');
  const s = [0, 1];
  for (let i = 0; i < nIn; i++) s.push(inputs[i] ? 1 : 0);
  for (let p = 0; p < bytes.length; p += 7) {
    if (bytes[p] !== 0x00) throw new Error('Not a NAND-only netlist.');
    const a = (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3];
    const b = (bytes[p + 4] << 16) | (bytes[p + 5] << 8) | bytes[p + 6];
    if (a >= s.length || b >= s.length) throw new Error('NAND: future signal');
    s.push(1 - (s[a] & s[b]));
  }
  if (s.length < 2 + nIn + nOut) throw new Error('too few signals for outputs');
  return s.slice(s.length - nOut);
}

/** Packs a circuit count into the circuit's 8 input bits (one byte, LSB first, capped at 255). */
export const membershipInput = (count) => Math.max(0, Math.min(255, Math.floor(Number(count) || 0)));

/** Decodes the packed output byte of eval(): bit 0 MEMBER, bit 1 VIP. */
export const decodeMembershipOutput = (byte) => ({ member: (byte & 1) === 1, vip: (byte & 2) === 2 });

/** Khasi's rule, computed by running the circuit's own netlist locally. */
export function membershipRule(count) {
  const v = membershipInput(count);
  const [member, vip] = evalNandNetlist(MEMBERSHIP_NETLIST, MEMBERSHIP_N_IN, MEMBERSHIP_N_OUT, Array.from({ length: 8 }, (_, i) => (v >> i) & 1));
  return { member: member === 1, vip: vip === 1 };
}

/** Validates the "membershipCircuit" config entry. Returns null when the circuit is not taped out yet. */
export function readMembershipCircuit(c) {
  if (!c) return null;
  if (!/^0x[0-9a-fA-F]{40}$/.test(c.processor || '')) throw new Error('membershipCircuit.processor must be an address');
  if (!Number.isInteger(c.id) || c.id < 1) throw new Error('membershipCircuit.id must be a circuit #ID');
  if (c.name && !/^\d+\.2\.\d+$/.test(c.name)) throw new Error('membershipCircuit.name must look like 1.2.485');
  return Object.freeze({ processor: c.processor.toLowerCase(), id: c.id, name: c.name || null });
}
