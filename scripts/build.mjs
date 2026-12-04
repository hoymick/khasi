import fs from 'node:fs';
import { build } from 'esbuild';
import { inlineFontCss } from './font-css.mjs';

const config = JSON.parse(fs.readFileSync('khasi.config.json', 'utf8'));
const acceptHubs = (config.acceptHubs || []).map((a) => {
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw Error(`khasi.config.json: bad hub implementation address ${a}`);
  return a.toLowerCase();
});
export const appBuild = (extra = {}) => ({
  entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', target: 'es2022', legalComments: 'none',
  // TapeKit's Node-only cache and hash fallbacks are never reached in the browser.
  external: ['node:*'],
  define: { KHASI_ACCEPT_HUBS: JSON.stringify(acceptHubs) },
  ...extra,
});

if (import.meta.url === `file://${process.argv[1]}`) {
  fs.mkdirSync('dist', { recursive: true });
  fs.copyFileSync('src/style.css', 'dist/style.css');
  fs.cpSync('assets/fonts', 'dist/fonts', { recursive: true });
  await build(appBuild({ outfile: 'dist/app.js' }));
  let html = fs.readFileSync('src/index.html', 'utf8');
  fs.writeFileSync('dist/index.html', html);
  html = html
    .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + inlineFontCss(fs.readFileSync('dist/style.css', 'utf8')) + '</style>')
    .replace('<script src="app.js"></script>', () => '<script>' + fs.readFileSync('dist/app.js', 'utf8').replace(/<\/script/gi, '<\\/script') + '</script>');
  fs.mkdirSync('dist/server', { recursive: true });
  await build({ entryPoints: ['src/server.js'], bundle: true, minify: true, format: 'esm', outfile: 'dist/server/index.js', target: 'es2022', legalComments: 'none', external: ['node:*'], define: { APP_HTML: JSON.stringify(html) } });
  fs.copyFileSync('dist/server/index.js', 'cloudflare-worker.mjs');
  console.log(`Built Worker and browser app (${(fs.statSync('dist/app.js').size / 1024).toFixed(0)} KiB app). Accepted extra hubs: ${acceptHubs.length ? acceptHubs.join(', ') : 'none'}.`);
}
