// Serves the single-page app and the accounts/social API (D1). Onchain reads and writes go
// from the browser straight to X Layer nodes and the user's own wallet.
import { handleApi } from './api.js';
import { handleMcp } from './mcp.js';

const html = APP_HTML;
const headers = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-cache',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'none'",
};
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/mcp') return handleMcp(request, env);
    if (path.startsWith('/api/')) return handleApi(request, env);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    if (path === '/' || path === '/index.html') return new Response(request.method === 'HEAD' ? null : html, { headers });
    // Owner tool: tape out Khasi's circuit and publish the onchain edition. Every step is signed in
    // the visitor's own wallet; nothing here holds keys or funds.
    if (path === '/launch') return new Response(request.method === 'HEAD' ? null : LAUNCH_HTML, { headers: { ...headers, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
    if (path === '/launch-pot') return new Response(request.method === 'HEAD' ? null : POT_LAUNCH_HTML, { headers: { ...headers, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
    if (path === '/launch-trust') return new Response(request.method === 'HEAD' ? null : TRUST_LAUNCH_HTML, { headers: { ...headers, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
    if (path === '/launch/khasi-deweb.html') return new Response(request.method === 'HEAD' ? null : DEWEB_HTML, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    if (path === '/healthz') return new Response('ok', { headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } });
    return new Response('Not found', { status: 404 });
  },
  async scheduled(_event, env) {
    if (!env.DB) return;
    const t = Math.floor(Date.now() / 1000);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM user_sessions WHERE expires < ?').bind(t),
      env.DB.prepare('DELETE FROM limits WHERE expires < ?').bind(t),
      env.DB.prepare('DELETE FROM wallet_nonces WHERE expires < ?').bind(t),
    ]);
  },
};
