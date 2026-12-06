// Mint the Khasi Gift Chip and a stock of one-gate gift circuits from the gift wallet, on X Layer mainnet
// (or on the fork with RPC=http://localhost:8545). Prints JSON with the ids.
import { readFileSync } from 'node:fs';
import { signTx, addressOf } from '/home/claude/khasi/src/signer.js';
const RPC = process.env.RPC || 'https://rpc.xlayer.tech';
const KEY = (process.env.KEY || readFileSync(process.env.HOME + '/.khasi/gift.key', 'utf8')).trim();
const ME = addressOf(KEY), CPU = '0x73153e5fd2acac604d49d6ca9fea27b750718f22';
const G = JSON.parse(readFileSync('/home/claude/khasi/circuit/khasi-gift.json'));
const MAX = Number(process.env.MAX || 30), GIFT_GAS = 50_000_000_000_000n, KEEP = 200_000_000_000_000n; // keep 0.0002 OKB for transfer gas
let id = 1;
const rpc = async (m, p = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: id++, method: m, params: p }) })).json(); if (r.error) throw new Error(m + ': ' + JSON.stringify(r.error)); return r.result; };
const word = (v) => BigInt(v).toString(16).padStart(64, '0');
const enc = (h) => word(h.length / 2) + h.padEnd(Math.ceil(h.length / 64) * 64, '0');
const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
const T = '0x' + (await call(CPU, '0x6fbd1719')).slice(26);
const fee = BigInt(await call(CPU, '0xadfb2b69'));
const price = BigInt(await rpc('eth_gasPrice')) * 12n / 10n;
let nonce = parseInt(await rpc('eth_getTransactionCount', [ME, 'pending']), 16);
const bal = BigInt(await rpc('eth_getBalance', [ME, 'latest']));
const send = async (to, data, value, what) => {
  const gas = BigInt(await rpc('eth_estimateGas', [{ from: ME, to, data, value: '0x' + value.toString(16) }])) * 13n / 10n;
  const raw = signTx({ nonce: nonce++, gasPrice: price, gas, to, value, data }, KEY);
  const h = await rpc('eth_sendRawTransaction', [raw]);
  for (let i = 0; i < 90; i++) {
    const rc = await rpc('eth_getTransactionReceipt', [h]);
    if (rc) { if (rc.status !== '0x1') throw new Error(what + ' failed ' + h); console.error('ok', what, h); return rc; }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error('timeout ' + h);
};
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const idOf = (rc) => Number(BigInt(rc.logs.find((l) => l.address.toLowerCase() === CPU && l.topics[0] === TRANSFER).topics[3]));
// how many gift circuits the balance allows: tapeout fee + gas money for the recipient + about 0.00002 OKB of gas each
const nandFixed = 700_000_000_000_000n, perGift = fee + GIFT_GAS + 20_000_000_000_000n;
const N = process.env.CHIP_ONLY ? 0 : Math.min(MAX, Number((bal - KEEP - nandFixed - fee - 20_000_000_000_000n) / perGift));
if (!process.env.CHIP_ONLY && N < 1) throw new Error(`Balance ${Number(bal) / 1e18} OKB is not enough.`);
console.error(`wallet ${ME} balance ${Number(bal) / 1e18} OKB: Gift Chip + ${N} gift circuits`);
const need = BigInt(G.nands + N), md = '0x1b2ef1ca' + word(0) + word(need);
const ok = async (v) => { try { await rpc('eth_call', [{ from: ME, to: T, data: md, value: '0x' + v.toString(16) }, 'latest']); return true; } catch { return false; } };
let hi = bal - 10n ** 14n, lo = 0n;
if (!(await ok(hi))) throw new Error('transistor mint dry run failed');
while (hi - lo > 10n ** 9n) { const m = (lo + hi) / 2n; if (await ok(m)) hi = m; else lo = m; }
const out = { wallet: ME, txs: [] };
let rc = await send(T, md, hi, `buy ${need} NAND`); out.txs.push(rc.transactionHash);
rc = await send(CPU, '0x7bd3ac1d' + word(0x60) + word(G.nIn) + word(G.nOut) + enc(G.netlist.slice(2)), fee, 'tape out Gift Chip');
out.giftChip = idOf(rc); out.txs.push(rc.transactionHash);
out.stock = [];
for (let i = 0; i < N; i++) {
  rc = await send(CPU, '0x7bd3ac1d' + word(0x60) + word(1) + word(1) + enc('00000002000002'), fee, `gift circuit ${i + 1}/${N}`);
  out.stock.push(idOf(rc)); out.txs.push(rc.transactionHash);
}
console.log(JSON.stringify(out));
