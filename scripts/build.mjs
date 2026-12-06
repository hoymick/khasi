import fs from 'node:fs';
import { build } from 'esbuild';
import { inlineFontCss } from './font-css.mjs';

const config = JSON.parse(fs.readFileSync('khasi.config.json', 'utf8'));
const acceptHubs = (config.acceptHubs || []).map((a) => {
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw Error(`khasi.config.json: bad hub implementation address ${a}`);
  return a.toLowerCase();
});
import { readMembershipCircuit } from '../src/membership.js';
const membershipCircuit = readMembershipCircuit(config.membershipCircuit);
const trustCircuit = readMembershipCircuit(config.trustCircuit);
const defines = { KHASI_ACCEPT_HUBS: JSON.stringify(acceptHubs), KHASI_MEMBERSHIP_CIRCUIT: JSON.stringify(membershipCircuit), KHASI_TRUST_CIRCUIT: JSON.stringify(trustCircuit), KHASI_POT: JSON.stringify(config.pot || null), KHASI_GIFT_CIRCUIT: JSON.stringify(config.giftCircuit || null) };
export const appBuild = (extra = {}) => ({
  entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', target: 'es2022', legalComments: 'none',
  // TapeKit's Node-only cache and hash fallbacks are never reached in the browser.
  external: ['node:*'],
  define: defines,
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
  const { MEMBERSHIP_NETLIST, MEMBERSHIP_GATES } = await import('../src/membership.js');
  const launchHtml = fs.readFileSync('src/launch.html', 'utf8').replace('__KHASI_NETLIST__', MEMBERSHIP_NETLIST).replace('__KHASI_GATES__', String(MEMBERSHIP_GATES));
  const { TRUST_NETLIST, TRUST_GATES } = await import('../src/trust.js');
  const swap = (h, pairs) => pairs.reduce((t, [x, y]) => { if (!t.includes(x)) throw Error('launch-trust: missing ' + x); return t.split(x).join(y); }, h);
  const trustLaunchHtml = swap(fs.readFileSync('src/launch.html', 'utf8'), [
    ['__KHASI_NETLIST__', TRUST_NETLIST], ['__KHASI_GATES__', String(TRUST_GATES)], ['const N_IN = 8, N_OUT = 2', 'const N_IN = 14, N_OUT = 4'],
    ['khasi-launch-circuit', 'khasi-trust-circuit'], ['membershipCircuit', 'trustCircuit'], ['Tape out Khasi Membership', 'Tape out the Khasi Trust Chip'],
    ['Tape out <em>Khasi’s circuit</em> and put Khasi onchain.', 'Tape out the <em>Khasi Trust Chip</em>.'],
    ['Five steps, each one a transaction', 'Two steps, each one a transaction'],
    ['Buy 23 NAND transistors', 'Buy ' + TRUST_GATES + ' NAND transistors'],
    ['The Khasi Membership circuit has 23 NAND gates.', 'The Trust Chip has ' + TRUST_GATES + ' NAND gates.'],
    ['Stores Khasi’s member/VIP rule onchain as a circuit NFT you own: 8 inputs (circuits held), 2 outputs (MEMBER, VIP).', 'Stores Khasi’s trust rule onchain as a circuit NFT you own: 14 inputs (circuits, account age, activity, followers, reports, wallet, follows you), 4 outputs (INBOX, CAN REQUEST, CAN POST, TRUSTED).'],
    ['</style></head>', '#s3,#s4{display:none}</style></head>'],
    [' Steps 3–4 are optional: they host Khasi as a .tape site and need about 0.08 OKB more, TapeOut’s one-time container fee.', ''],
    ['so the app takes its VIP rule from your circuit', 'so the app asks your Trust Chip on X Layer'],
    ['<p>Steps 3–4 are optional. You can stop here, or come back to them any time.</p>', ''],
  ]);
  const potHtml = fs.readFileSync('src/launch-pot.html', 'utf8').replace('__POT_BYTECODE__', JSON.parse(fs.readFileSync('pot/KhasiPot.json', 'utf8')).bytecode);
  if (!fs.existsSync('deweb/dist/index.html')) throw Error('Run npm run build:deweb first (the launch page serves the DeWEB edition).');
  const dewebHtml = fs.readFileSync('deweb/dist/index.html', 'utf8');
  await build({ entryPoints: ['src/server.js'], bundle: true, minify: true, format: 'esm', outfile: 'dist/server/index.js', target: 'es2022', legalComments: 'none', external: ['node:*'], define: { ...defines, APP_HTML: JSON.stringify(html), LAUNCH_HTML: JSON.stringify(launchHtml), TRUST_LAUNCH_HTML: JSON.stringify(trustLaunchHtml), POT_LAUNCH_HTML: JSON.stringify(potHtml), DEWEB_HTML: JSON.stringify(dewebHtml) } });
  fs.copyFileSync('dist/server/index.js', 'cloudflare-worker.mjs');
  console.log(`Built Worker and browser app (${(fs.statSync('dist/app.js').size / 1024).toFixed(0)} KiB app). Accepted extra hubs: ${acceptHubs.length ? acceptHubs.join(', ') : 'none'}. Membership circuit: ${membershipCircuit ? membershipCircuit.name || membershipCircuit.processor + '#' + membershipCircuit.id : 'not taped out (local netlist)'}. Trust Chip: ${trustCircuit ? trustCircuit.name || trustCircuit.processor + '#' + trustCircuit.id : 'not taped out (local netlist)'}.`);
}
