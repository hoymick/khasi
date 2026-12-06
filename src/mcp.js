// Khasi chips as tools for AI agents: a Model Context Protocol server (Streamable HTTP, JSON responses) at /mcp.
// Every answer comes from Khasi's TapeOut chips on X Layer (or, if X Layer can't answer, the same netlist run
// locally, and the answer says so). Read-only: no tool changes anything. The tool definitions are pinned by a
// SHA-256 digest, published in serverInfo, following the idea of TAP-15 so an agent can tell if they change.
import { askTrust, askGiftChip, khasiChain, userByName, trustFacts } from './api.js';
import { trustInputs, explainInputs, DAY } from './trust.js';
import { isAddress } from './social.js';

const CPU = '0x73153e5fd2acac604d49d6ca9fea27b750718f22';
const PROTOCOL = '2025-06-18';
const facts = {
  circuits: { type: 'integer', minimum: 0, description: 'TapeOut circuits the account holds' },
  accountAgeDays: { type: 'number', minimum: 0, description: 'Age of the account in days' },
  posts: { type: 'integer', minimum: 0, description: 'Posts and comments' },
  followers: { type: 'integer', minimum: 0 },
  reports: { type: 'integer', minimum: 0, description: 'Reports in the last 30 days from real accounts' },
  walletLinked: { type: 'boolean' },
  followedByOther: { type: 'boolean', description: 'Whether the person being messaged follows this account' },
};
export const TOOLS = [
  { name: 'khasi_trust_check', title: 'Trust Chip: check a Khasi user',
    description: 'Ask the Khasi Trust Chip (TapeOut circuit 14.2.101 on X Layer) about a Khasi user: can their messages reach inboxes, can they ask for money, can they post, are they trusted. Returns the facts fed to the chip, its four answers and the X Layer block.',
    inputSchema: { type: 'object', properties: { username: { type: 'string', description: 'Khasi username, without @' } }, required: ['username'] } },
  { name: 'khasi_trust_eval', title: 'Trust Chip: evaluate any account',
    description: 'Run the Khasi Trust Chip (14.2.101 on X Layer) on facts from any app, so other apps and agents can use it as a spam and fraud check. Returns INBOX, CAN_REQUEST, CAN_POST and TRUSTED.',
    inputSchema: { type: 'object', properties: facts } },
  { name: 'khasi_membership', title: 'Membership Chip: is this wallet a member?',
    description: 'Count the TapeOut circuits a wallet holds on X Layer and ask the Khasi Membership Chip (13.2.101): MEMBER at 1+, VIP at 3+. This is the same chip that decides who the Community Pot pays.',
    inputSchema: { type: 'object', properties: { wallet: { type: 'string', description: '0x address on X Layer' } }, required: ['wallet'] } },
  { name: 'khasi_gift_check', title: 'Gift Chip: would Khasi gift a free circuit?',
    description: 'Ask the Khasi Gift Chip (32.2.101, built from 13.2.101 and 14.2.101) whether a Khasi user would get a free first TapeOut circuit.',
    inputSchema: { type: 'object', properties: { username: { type: 'string' } }, required: ['username'] } },
  { name: 'khasi_rulebook', title: 'Khasi Rulebook', description: 'List the TapeOut chips that enforce Khasi rules, what each decides, and where it lives on X Layer.',
    inputSchema: { type: 'object', properties: {} } },
];
const RULEBOOK = [
  { chip: '13.2.101', name: 'Membership Chip', decides: 'MEMBER (1+ circuits) and VIP (3+); who the Community Pot pays', processor: CPU, id: 13 },
  { chip: '14.2.101', name: 'Trust Chip', decides: 'inbox or Requests, who can ask for money, muting by reports, Trusted badge', processor: CPU, id: 14 },
  { chip: '32.2.101', name: 'Gift Chip v2', decides: 'who gets a free first TapeOut circuit (REFs 13.2.101 and 14.2.101)', processor: CPU, id: 32 },
  { chip: '21.2.101', name: 'Gift Chip v1 (retired)', decides: 'same, plus a one-day account age; replaced by 32.2.101', processor: CPU, id: 21 },
];
let digest = null;
async function toolsDigest() {
  if (digest) return digest;
  const bytes = new TextEncoder().encode(JSON.stringify(TOOLS));
  digest = 'sha256:' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return digest;
}
const by = (b) => (b ? { onchain: !!b.onchain, ...(b.block ? { block: typeof b.block === 'string' ? parseInt(b.block, 16) : b.block } : {}), ...(b.name ? { chip: b.name } : {}), ...(b.reason ? { note: b.reason } : {}) } : null);
class ToolError extends Error {}

async function callTool(env, name, args = {}) {
  const db = env.DB;
  const user = async () => {
    const u = await userByName(db, String(args.username || '').replace(/^@/, '').trim());
    if (!u || u.role === 'demo') throw new ToolError('No Khasi user by that name.');
    return u;
  };
  if (name === 'khasi_trust_check') {
    const u = await user(); const d = await askTrust(env, db, u);
    return { username: u.username, answers: { inbox: d.inbox, canRequest: d.canRequest, canPost: d.canPost, trusted: d.trusted }, facts: explainInputs(d.input), decidedBy: by(d.by) };
  }
  if (name === 'khasi_trust_eval') {
    const n = (k) => Math.max(0, Number(args[k] || 0));
    const v = trustInputs({ circuits: n('circuits'), ageSeconds: n('accountAgeDays') * DAY, activity: n('posts'), followers: n('followers'), reports: n('reports'), wallet: !!args.walletLinked, followedByOther: !!args.followedByOther });
    const d = await khasiChain(env).decideTrust(v);
    return { answers: { inbox: d.inbox, canRequest: d.canRequest, canPost: d.canPost, trusted: d.trusted }, facts: explainInputs(v), decidedBy: by(d.by) };
  }
  if (name === 'khasi_membership') {
    if (!isAddress(String(args.wallet || ''))) throw new ToolError('Give a 0x wallet address.');
    const m = await khasiChain(env).membership(String(args.wallet));
    return { wallet: m.wallet, circuits: m.count, member: m.member, vip: m.vip, decidedBy: by(m.decidedBy) };
  }
  if (name === 'khasi_gift_check') {
    const u = await user();
    const d = await askGiftChip(env, trustInputs(await trustFacts(db, u)));
    return { username: u.username, gift: d.gift, member: d.member, vip: d.vip, trusted: d.trusted, walletLinked: !!u.wallet, decidedBy: by(d.by) };
  }
  if (name === 'khasi_rulebook') return { processor: 'Genesis CPU X (101) on X Layer mainnet', chips: RULEBOOK, page: 'https://khasi.hoymick240.workers.dev/#rules' };
  throw new ToolError('Unknown tool: ' + name);
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, mcp-protocol-version, mcp-session-id, accept', 'Access-Control-Expose-Headers': 'mcp-session-id' };
const reply = (body, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors } });

export async function handleMcp(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method === 'GET') return reply({ name: 'khasi-chips', description: 'Khasi’s TapeOut chips as MCP tools. POST JSON-RPC to this URL.', tools: TOOLS.map((t) => t.name), toolsDigest: await toolsDigest() }, 200);
  if (request.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  let msg; try { msg = await request.json(); } catch { return reply({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  if (Array.isArray(msg)) return reply({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Batches are not supported' } }, 400);
  const { id, method, params = {} } = msg || {};
  if (id === undefined || id === null) return new Response(null, { status: 202, headers: cors }); // notifications
  const ok = (result) => reply({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: params.protocolVersion === '2025-03-26' ? '2025-03-26' : PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'khasi-chips', title: 'Khasi chips on X Layer', version: '1.0.0', toolsDigest: await toolsDigest() }, instructions: 'Every answer comes from Khasi’s TapeOut chips on X Layer. decidedBy.onchain says whether X Layer answered; if false, Khasi ran the same netlist itself.' });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS });
  if (method === 'tools/call') {
    try {
      const out = await callTool(env, params.name, params.arguments || {});
      return ok({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out, isError: false });
    } catch (e) {
      const text = e instanceof ToolError ? e.message : 'X Layer or Khasi did not answer. Try again in a moment.';
      return ok({ content: [{ type: 'text', text }], isError: true });
    }
  }
  return reply({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
}
