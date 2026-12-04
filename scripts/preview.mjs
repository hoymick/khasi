// Local preview of the built Worker with an in-memory SQLite stand-in for D1 (data resets on restart).
import http from 'node:http';
import worker from '../cloudflare-worker.mjs';
import { createD1 } from '../tests/helpers/d1.mjs';

const env = { DB: createD1() };
const port = Number(process.argv[process.argv.indexOf('--port') + 1] || process.env.PORT || 3000);
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost:' + port);
    const body = [];
    for await (const chunk of req) body.push(chunk);
    const response = await worker.fetch(new Request(url, { method: req.method, headers: req.headers, ...(body.length ? { body: Buffer.concat(body) } : {}) }), env);
    const headers = {};
    response.headers.forEach((v, k) => { headers[k] = v; });
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) { res.writeHead(500); res.end(e.message); }
}).listen(port, '0.0.0.0', () => console.log(`Khasi preview on http://localhost:${port}`));
