import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKhasi, PAY_TOKENS, TESTNET_TOKENS } from '../src/social.js';

const A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40), C = '0x' + 'c'.repeat(40);
const USDT0 = PAY_TOKENS.find((t) => t.symbol === 'USD₮0').address;
const topic = (a) => '0x' + a.slice(2).padStart(64, '0');
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const H = (n) => '0x' + String(n).repeat(64);
const txs = {
  [H(1)]: { tx: { from: A, to: B, value: '0x2386f26fc10000', chainId: '0xc4' }, rc: { status: '0x1', blockNumber: '0x10', logs: [] } }, // 0.01 OKB
  [H(2)]: { tx: { from: A, to: USDT0, value: '0x0', chainId: '0xc4' }, rc: { status: '0x1', blockNumber: '0x11', logs: [{ address: USDT0, topics: [TRANSFER, topic(A), topic(B)], data: '0x' + (5_000_000).toString(16).padStart(64, '0') }] } },
  [H(3)]: { tx: { from: A, to: USDT0, value: '0x0', chainId: '0xc4' }, rc: { status: '0x1', blockNumber: '0x12', logs: [{ address: USDT0, topics: [TRANSFER, topic(A), topic(C)], data: '0x' + (5_000_000).toString(16).padStart(64, '0') }] } },
  [H(4)]: { tx: { from: A, to: B, value: '0x1', chainId: '0xc4' }, rc: { status: '0x0', blockNumber: '0x13', logs: [] } },
  [H(5)]: { tx: { from: C, to: B, value: '0x1', chainId: '0xc4' }, rc: { status: '0x1', blockNumber: '0x14', logs: [] } },
  [H(6)]: { tx: { from: A, to: '0x' + '9'.repeat(40), value: '0x0', chainId: '0xc4' }, rc: { status: '0x1', blockNumber: '0x15', logs: [] } },
};
const fetchImpl = async (_u, init) => {
  const body = JSON.parse(init.body);
  const one = (r) => {
    const t = txs[r.params[0]];
    const result = r.method === 'eth_getTransactionByHash' ? (t ? t.tx : null) : r.method === 'eth_getTransactionReceipt' ? (t ? t.rc : null) : null;
    return { jsonrpc: '2.0', id: r.id, result };
  };
  return new Response(JSON.stringify(Array.isArray(body) ? body.map(one) : one(body)), { headers: { 'content-type': 'application/json' } });
};
const k = createKhasi({ fetchImpl });

test('OKB sent straight to the recipient', async () => {
  assert.deepEqual(await k.verifyPayment(H(1), A, B), { symbol: 'OKB', decimals: 18, amount: '10000000000000000', block: 16 });
});
test('a stablecoin transfer to the recipient counts; one to someone else does not', async () => {
  assert.equal((await k.verifyPayment(H(2), A, B)).amount, '5000000');
  await assert.rejects(k.verifyPayment(H(3), A, B), /sent no USD₮0 to this person/);
});
test('failed, foreign, unknown and unconfirmed transactions are refused', async () => {
  await assert.rejects(k.verifyPayment(H(4), A, B), /failed/);
  await assert.rejects(k.verifyPayment(H(5), A, B), /not sent from your linked wallet/);
  await assert.rejects(k.verifyPayment(H(6), A, B), /not a transfer Khasi supports/);
  await assert.rejects(k.verifyPayment(H(7), A, B), (e) => e.pending === true);
  await assert.rejects(k.verifyPayment('0x12', A, B), /Bad transaction hash/);
});

test('testnet USDC is accepted only from the testnet token list', async () => {
  const USDC_T = TESTNET_TOKENS.find((t) => t.symbol === 'USDC').address;
  const h = '0x' + '7'.repeat(64);
  txs[h] = { tx: { from: A, to: USDC_T, value: '0x0', chainId: '0xc4' }, rc: { status: '0x1', blockNumber: '0x20', logs: [{ address: USDC_T, topics: [TRANSFER, topic(A), topic(B)], data: '0x' + (2_500_000).toString(16).padStart(64, '0') }] } };
  assert.deepEqual(await k.verifyPayment(h, A, B, { tokens: TESTNET_TOKENS }), { symbol: 'USDC', decimals: 6, amount: '2500000', block: 32 });
  await assert.rejects(k.verifyPayment(h, A, B), /not a transfer Khasi supports/);
});
