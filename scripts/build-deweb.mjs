// Builds a single self-contained index.html that can be published as a TapeOut (DeWEB) site.
// No backend: the app talks only to X Layer nodes and the visitor's wallet.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { build } from 'esbuild';
import { inlineFontCss } from './font-css.mjs';
import { appBuild } from './build.mjs';
import { XLAYER_NODES } from '../src/social.js';

const out = 'deweb/dist';
fs.mkdirSync(out, { recursive: true });
const css = inlineFontCss(fs.readFileSync('src/style.css', 'utf8'));
const base = appBuild({ write: false });
const bundle = await build({ ...base, define: { ...base.define, KHASI_EDITION: JSON.stringify('deweb') } });
const js = bundle.outputFiles[0].text;
new vm.Script(js, { filename: 'deweb-app.js' });
const html = fs.readFileSync('src/index.html', 'utf8')
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`)
  .replace('<script src="app.js"></script>', () => `<script>${js.replace(/<\/script/gi, '<\\/script')}</script>`);
if (/<script\b[^>]*\bsrc\s*=/i.test(html) || /<link\b[^>]*rel=["']stylesheet/i.test(html) || /url\(\s*["']?https?:/i.test(html)) throw Error('DeWEB build references external code or styles.');
const bytes = Buffer.from(html);
const hash = createHash('sha256').update(bytes).digest('hex');
fs.writeFileSync(path.join(out, 'index.html'), bytes);
const manifest = {
  format: 'khasi-deweb-upload-v2', status: 'prepared-not-published', hostingChainId: 196, entry: 'index.html', fallback: 'index.html',
  files: [{ path: 'index.html', contentType: 'text/html;charset=utf-8', bytes: bytes.length, sha256: '0x' + hash, chunkSize: 24000, chunkCount: Math.ceil(bytes.length / 24000) }],
  externalData: [...XLAYER_NODES],
  publication: { processorContract: null, circuitId: null, container: null, onchainName: null, transactionHashes: [] },
};
fs.writeFileSync('deweb/upload-manifest.json', JSON.stringify(manifest, null, 2) + '\n');
console.log(`DeWEB upload prepared: ${bytes.length} bytes, ${manifest.files[0].chunkCount} chunks; SHA-256 ${hash}. Not published.`);
