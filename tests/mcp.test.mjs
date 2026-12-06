import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1.mjs';
import { handleMcp, TOOLS } from '../src/mcp.js';
import { handleApi, COOKIE } from '../src/api.js';
import { trustRule } from '../src/trust.js';

const rpc = async (env, method, params, id = 1) => (await handleMcp(new Request('https://khasi.test/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) }), env)).json();

test('MCP: initialize, list tools with a digest, and answer from the chips', async () => {
  const env = { DB: createD1(), khasi: {
    decideTrust: async (v) => ({ ...trustRule(v), by: { onchain: true, name: '14.2.101', block: '0x10' } }),
    membership: async (w) => ({ wallet: w.toLowerCase(), count: 3, member: true, vip: true, decidedBy: { onchain: true, name: '13.2.101' } }),
  } };
  await handleApi(new Request('https://khasi.test/api/register', { method: 'POST', headers: { 'content-type': 'application/json', Origin: 'https://khasi.test', 'CF-Connecting-IP': '5.5.5.5' }, body: JSON.stringify({ username: 'agentfriend', password: 'correct horse', confirm: 'correct horse' }) }), env);
  const init = await rpc(env, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  assert.equal(init.result.serverInfo.name, 'khasi-chips');
  assert.match(init.result.serverInfo.toolsDigest, /^sha256:[0-9a-f]{64}$/);
  const list = await rpc(env, 'tools/list', {});
  assert.deepEqual(list.result.tools.map((t) => t.name), TOOLS.map((t) => t.name));
  const check = await rpc(env, 'tools/call', { name: 'khasi_trust_check', arguments: { username: '@agentfriend' } });
  assert.equal(check.result.isError, false);
  assert.equal(check.result.structuredContent.username, 'agentfriend');
  assert.equal(check.result.structuredContent.decidedBy.chip, '14.2.101');
  assert.equal(check.result.structuredContent.decidedBy.block, 16);
  const evalr = await rpc(env, 'tools/call', { name: 'khasi_trust_eval', arguments: { circuits: 3, accountAgeDays: 40, posts: 25, followers: 25, walletLinked: true } });
  assert.equal(evalr.result.structuredContent.answers.trusted, true);
  const mem = await rpc(env, 'tools/call', { name: 'khasi_membership', arguments: { wallet: '0x' + 'ab'.repeat(20) } });
  assert.equal(mem.result.structuredContent.vip, true);
  const bad = await rpc(env, 'tools/call', { name: 'khasi_trust_check', arguments: { username: 'nobody_here' } });
  assert.equal(bad.result.isError, true);
  const note = await handleMcp(new Request('https://khasi.test/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), env);
  assert.equal(note.status, 202);
});
