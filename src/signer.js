// Signs and sends X Layer transactions from Khasi's gift wallet (EIP-155 legacy transactions, chain 196).
// The private key lives only in the Worker secret GIFT_KEY; it never reaches the browser.
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';

const hexToBytes = (h) => { h = h.replace(/^0x/, ''); if (h.length % 2) h = '0' + h; return Uint8Array.from(h.match(/../g) || [], (x) => parseInt(x, 16)); };
const bytesToHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const intBytes = (n) => { n = BigInt(n); if (n === 0n) return new Uint8Array(0); return hexToBytes(n.toString(16)); };
const concat = (...a) => { const out = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };

function rlpLength(len, offset) {
  if (len < 56) return Uint8Array.of(offset + len);
  const l = intBytes(len);
  return concat(Uint8Array.of(offset + 55 + l.length), l);
}
export function rlp(item) {
  if (Array.isArray(item)) { const body = concat(...item.map(rlp)); return concat(rlpLength(body.length, 0xc0), body); }
  if (item.length === 1 && item[0] < 0x80) return item;
  return concat(rlpLength(item.length, 0x80), item);
}

export function addressOf(privateKey) {
  const pub = secp256k1.getPublicKey(hexToBytes(privateKey), false);
  return '0x' + bytesToHex(keccak_256(pub.slice(1)).slice(12));
}

// tx: { nonce, gasPrice, gas, to, value, data } with numbers or bigints; returns the raw signed transaction.
export function signTx(tx, privateKey, chainId = 196) {
  const fields = [intBytes(tx.nonce), intBytes(tx.gasPrice), intBytes(tx.gas), hexToBytes(tx.to), intBytes(tx.value || 0), hexToBytes(tx.data || '0x')];
  const hash = keccak_256(rlp([...fields, intBytes(chainId), new Uint8Array(0), new Uint8Array(0)]));
  const sig = secp256k1.sign(hash, hexToBytes(privateKey), { prehash: false, format: 'recovered' }); // [recovery, r, s]
  const v = BigInt(sig[0]) + BigInt(chainId) * 2n + 35n;
  const strip = (b) => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; return b.slice(i); };
  return '0x' + bytesToHex(rlp([...fields, intBytes(v), strip(sig.slice(1, 33)), strip(sig.slice(33, 65))]));
}

export const txHash = (raw) => '0x' + bytesToHex(keccak_256(hexToBytes(raw)));
