// Serves the single-page app. Khasi has no backend state: every read and write goes from the
// browser to X Layer nodes and the user's own wallet.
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
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    if (path === '/' || path === '/index.html') return new Response(request.method === 'HEAD' ? null : html, { headers });
    if (path === '/healthz') return new Response('ok', { headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } });
    return new Response('Not found', { status: 404 });
  },
};
