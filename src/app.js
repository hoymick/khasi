import {
  createKhasi, TESTNET_CHAIN_ID, TESTNET_NODES, TESTNET_EXPLORER, TESTNET_FAUCET, BOARDS, boardEndpoint, CHAIN_ID, CHAIN_HEX, EXPLORER, VIP_MIN_CIRCUITS, BODY_MAX_BYTES,
  isAddress, checksum, parseTapeName, HubChangedError, endpointId, parseEndpointId, TAPESEND_SOURCE,
} from './social.js';
import { readMembershipCircuit, MEMBERSHIP_NETLIST } from './membership.js';
import { TRUST_NETLIST } from './trust.js';
import { GIFT_V1_NETLIST, GIFT_V2_NETLIST } from './rulebook.js';
import { createWalletSession } from './wallet-session.js';
import { SPACES, spaceBySlug } from './spaces.js';

// Extra X Layer hub implementations the operator allows after an explicit user warning (see README, "Hub status").
const ACCEPT_HUBS = typeof KHASI_ACCEPT_HUBS !== 'undefined' ? KHASI_ACCEPT_HUBS : [];
// The onchain (DeWEB) edition has no server: no accounts, only the pages that read X Layer directly.
const DEWEB = typeof KHASI_EDITION !== 'undefined' && KHASI_EDITION === 'deweb';
const FULL_APP = 'https://khasi.hoymick240.workers.dev/';
// The membership circuit comes from khasi.config.json at build time, or, in a DeWEB copy uploaded by
// the launch page, from <meta name="khasi-circuit"> (the launch page fills it in before upload).
const metaCircuit = (() => { try { const c = document.querySelector('meta[name="khasi-circuit"]')?.content; return c ? readMembershipCircuit(JSON.parse(c)) : null; } catch { return null; } })();
const MEMBERSHIP_CIRCUIT = (typeof KHASI_MEMBERSHIP_CIRCUIT !== 'undefined' && KHASI_MEMBERSHIP_CIRCUIT) || metaCircuit;
const POT = (typeof KHASI_POT !== 'undefined' && KHASI_POT) || null;
const khasi = createKhasi({ acceptHubs: ACCEPT_HUBS, membershipCircuit: MEMBERSHIP_CIRCUIT });

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const app = $('#app'), dialog = $('#dialog');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');
const lower = (s) => String(s || '').toLowerCase();
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

// Invite links: khasi…/?ref=name or #join=name remembers who invited you until you sign up.
(() => { const q = new URLSearchParams(location.search).get('ref') || (location.hash.startsWith('#join=') ? location.hash.slice(6) : ''); if (/^[A-Za-z0-9_]{3,20}$/.test(q)) store.set('khasi-ref', q); if (location.hash.startsWith('#join=')) history.replaceState(null, '', location.pathname + '#register'); })();
const inviteLink = (u) => `${location.origin}/?ref=${encodeURIComponent(u)}#register`;
let address = null, injected = null, routeID = 0;
let member = null, memberState = 'idle', memberError = '', circuits = [], circuitsState = 'idle';
let activeCircuit = store.get('khasi-active-circuit', '');
let muted = store.get('khasi-muted', []);
let hubAcknowledged = false;
const sending = new Set(); // containers with a transaction whose outcome is not yet known (TAP-10 §20 step 8)

// ---------- Khasi accounts (username + password, stored by the Khasi server) ----------
let me = null, unread = 0, meLoaded = false, pollTimer = null;
async function api(method, path, body) {
  const res = await fetch(path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) { const e = new Error(data.error || 'Request failed.'); e.status = res.status; throw e; }
  return data;
}
let notes = 0, dmRequests = 0;
async function loadMe() {
  if (DEWEB) { me = null; meLoaded = true; accountLabel(); return; }
  try { const r = await api('GET', '/api/me'); me = r.user; unread = r.unread || 0; dmRequests = r.requests || 0; notes = r.notifications || 0; } catch { me = null; unread = 0; notes = 0; }
  meLoaded = true; accountLabel();
}
function accountLabel() {
  const b = $('#account');
  if (b) { b.innerHTML = me ? `<span class="avatar sm">${face(me)}</span>` : 'Log in'; b.classList.toggle('is-user', !!me); b.title = me ? '@' + me.username : 'Log in'; }
  const dot = (id, n) => { const d = $(id + ' .dot'); if (d) { d.hidden = !n; d.textContent = n > 9 ? '9+' : n || ''; } };
  dot('#tb-messages', me ? unread : 0); dot('#tb-notes', me ? notes : 0);
  for (const id of ['#tb-messages', '#tb-notes']) { const x = $(id); if (x) x.hidden = !me; }
  if (DEWEB && b) b.hidden = true;
}

// ---------- wallet discovery and session (same flow as the original Khasi) ----------
const discovered = [];
let walletPickerOpen = false;
window.addEventListener('eip6963:announceProvider', (e) => {
  const d = e.detail;
  if (!d?.info?.uuid || typeof d.provider?.request !== 'function') return;
  const i = discovered.findIndex((p) => p.info.uuid === d.info.uuid);
  if (i < 0) discovered.push(d); else discovered[i] = d;
  if (walletPickerOpen && dialog.open && !address) renderWalletPicker();
});
const requestWallets = () => window.dispatchEvent(new Event('eip6963:requestProvider'));
requestWallets();

const walletSession = createWalletSession({
  isAddress, getAddress: checksum,
  onChange: (state) => {
    const changed = lower(state.address) !== lower(address);
    address = state.address; injected = state.provider;
    walletLabel();
    if (state.reason === 'connecting' || state.reason === 'chain') return;
    if (address && walletPickerOpen) { walletPickerOpen = false; dialog.close(); }
    if (changed) void loadMembership();
    route();
  },
});
const syncWallet = () => { if (walletSession.snapshot().provider) void walletSession.refresh().catch(() => {}); };
window.addEventListener('focus', syncWallet);
window.addEventListener('pageshow', syncWallet);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncWallet(); });
void restoreWallet();

// ---------- small UI helpers ----------
function toast(s) { $('#toast').textContent = s; $('#toast').classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => $('#toast').classList.remove('show'), 5000); }
function modal(html) { $('#dialog-content').innerHTML = html; if (!dialog.open) dialog.showModal(); }
function navigate(view) { location.hash = view === 'home' ? '' : view; }
function bind() {
  $$('[data-view]').forEach((b) => { b.onclick = () => navigate(b.dataset.view); });
  $$('[data-tape]').forEach((b) => { b.onclick = () => navigate('tape=' + b.dataset.tape); });
  $$('[data-copy]').forEach((b) => { b.onclick = () => copy(b.dataset.copy); });
  $$('[data-connect]').forEach((b) => { b.onclick = walletOptions; });
  $$('[data-message]').forEach((b) => { b.onclick = () => navigate('inbox=' + b.dataset.message); });
  $$('[data-mute]').forEach((b) => { b.onclick = () => mute(b.dataset.mute); });
}
async function copy(t) {
  try { await navigator.clipboard.writeText(t); toast('Copied.'); }
  catch { modal('<h2>Copy this</h2><input class="share-link" id="copy-manual" readonly aria-label="Copy text">'); $('#copy-manual').value = t; $('#copy-manual').select(); }
}
function mute(container) {
  if (!muted.includes(container)) muted = [...muted, container];
  store.set('khasi-muted', muted);
  toast('Muted. Their posts are hidden on this device.');
  route();
}
function timeAgo(seconds) {
  const d = Math.max(0, Date.now() / 1000 - Number(seconds));
  if (d < 60) return 'just now';
  if (d < 3600) return Math.floor(d / 60) + 'm ago';
  if (d < 86400) return Math.floor(d / 3600) + 'h ago';
  if (d < 86400 * 30) return Math.floor(d / 86400) + 'd ago';
  return new Date(Number(seconds) * 1000).toLocaleDateString();
}
function errorText(e) {
  const pe = e?.info?.error || e?.error || e;
  if (Number(pe?.code) === 4001 || e?.code === 'ACTION_REJECTED') return 'You cancelled the wallet request.';
  if (Number(pe?.code) === 4100) return 'Wallet access needs refreshing. Open your wallet in Khasi and choose Refresh wallet permissions.';
  if (Number(pe?.code) === -32002) return 'A wallet request is already open. Finish it in your wallet extension.';
  if (e?.code === 'rpc' || /rpc\.|agree|conflict|short/i.test(e?.message || '')) return 'X Layer nodes did not agree on that read, or did not answer in time. Try again in a moment.';
  const s = pe?.message || e?.message || 'Something went wrong.';
  if (/insufficient funds/i.test(s)) return 'Not enough OKB on X Layer for gas.';
  if (/input\.|bad input|leading zero|unknown area/i.test(s)) return 'That is not a valid .tape name. X Layer names look like 5.2.12, #5@2.12 or 5.2.12.tape.';
  return String(s).slice(0, 240);
}
// The wallet is optional: its button only shows in the Onchain section and Settings, or once connected.
function walletLabel() { const h = location.hash.slice(1); $('#wallet').hidden = !address && !/^(square|lounge|inbox|tape=|settings)/.test(h); $('#wallet').innerHTML = address ? esc(short(address)) + (member?.vip ? ' <b class="badge vip">VIP</b>' : '') + ' <span>↗</span>' : 'Connect wallet <span>↗</span>'; }

// ---------- membership ----------
async function loadMembership({ fresh = false } = {}) {
  const wallet = address;
  member = null; circuits = []; circuitsState = 'idle';
  if (!wallet) { memberState = 'idle'; walletLabel(); return; }
  memberState = 'loading'; memberError = ''; rerenderIfGated();
  try {
    const m = await khasi.membership(wallet, { fresh });
    if (lower(wallet) !== lower(address)) return;
    member = m; memberState = 'ready'; walletLabel(); rerenderIfGated();
    if (m.member) {
      circuitsState = 'loading';
      const list = await khasi.findCircuits(wallet, m).catch(() => []);
      if (lower(wallet) !== lower(address)) return;
      circuits = list; circuitsState = 'ready';
      if (!activeCircuit || !list.some((c) => c.name === activeCircuit)) { if (list[0]) setActive(list[0].name); }
      rerenderIfGated();
    }
  } catch (e) {
    if (lower(wallet) !== lower(address)) return;
    memberState = 'error'; memberError = errorText(e); rerenderIfGated();
  }
}
function setActive(name) { activeCircuit = name; store.set('khasi-active-circuit', name); }
function rerenderIfGated() {
  const h = location.hash.slice(1) || 'home';
  if (/^(square|lounge|inbox|settings)/.test(h)) route();
}

/** Holders-only gate. Returns '' when the connected wallet may enter, otherwise the page to show. */
function gate(vip = false) {
  if (!address) return `<div class="empty"><h3>Holders only.</h3><p>Connect the wallet that holds your TapeOut circuit. Khasi checks every TapeOut processor on X Layer. No signature, no transaction.</p><button class="btn" data-connect>Connect wallet ↗</button></div>`;
  if (memberState === 'loading' || memberState === 'idle') return `<div class="empty"><h3>Checking your circuits…</h3><p>Reading your TapeOut circuits from every processor on X Layer mainnet.</p></div>`;
  if (memberState === 'error') return `<div class="empty"><h3>Couldn’t check your circuits.</h3><p>${esc(memberError)}</p><button class="btn" id="retry-member">Try again ↻</button></div>`;
  if (!member.member) return `<div class="empty"><h3>TapeOut holders only.</h3><p>This wallet holds no TapeOut circuits on X Layer. Your circuit is your membership card: get one on TapeOut, then come back.</p><div class="buttons" style="justify-content:center"><a class="btn" href="https://github.com/TapeOutProtocol/TAPs" target="_blank" rel="noopener">What is TapeOut? ↗</a><button class="btn secondary" data-view="search">Browse .tape names</button></div></div>`;
  if (vip && !member.vip) return `<div class="empty"><h3>VIP Lounge.</h3><p>The lounge is for holders of ${VIP_MIN_CIRCUITS} or more circuits. You hold ${member.count}. Hold ${VIP_MIN_CIRCUITS - member.count} more to get in.</p><button class="btn" data-view="square">Go to the Square ↗</button></div>`;
  return '';
}
function bindGate() { if ($('#retry-member')) $('#retry-member').onclick = () => loadMembership({ fresh: true }); }

// ---------- wallet UI ----------
function ruleText(by) {
  const c = MEMBERSHIP_CIRCUIT;
  if (by?.onchain) return `Decided onchain by circuit <button class="textbtn" data-tape="${esc(c.name || '')}">${esc(c.name ? c.name + '.tape' : '#' + c.id)}</button> (Khasi Membership), using its eval() on X Layer.`;
  if (c) return 'Decided by the Khasi Membership circuit’s netlist, run locally because the X Layer read did not go through.';
  return 'Decided by the Khasi Membership netlist (23 NAND gates), run locally. It moves onchain once the circuit is taped out.';
}
// On a phone the wallet lives in its own app: offer to reopen this exact page in the wallet app's browser.
function noWalletHelp() {
  const here = location.href, mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const okx = 'okx://wallet/dapp/url?dappUrl=' + encodeURIComponent(here);
  const mm = 'https://metamask.app.link/dapp/' + here.replace(/^https?:\/\//, '');
  return mobile
    ? `<p>On a phone, your wallet lives in its own app. Open Khasi inside it, then log in once more there and connect:</p><a class="btn fullwidth" href="${esc(okx)}">Open in OKX Wallet ↗</a><a class="btn secondary fullwidth" style="margin-top:10px" href="${esc(mm)}">Open in MetaMask ↗</a><p class="service-note">Or open your wallet app, go to its browser (OKX: Discover; MetaMask: Browser) and visit <b>${esc(location.host)}</b>.</p>`
    : '<p>No wallet extension found. Install OKX Wallet or MetaMask in this browser, or open Khasi in your wallet app’s browser on your phone.</p>';
}
function walletOptions() {
  if (address) {
    walletPickerOpen = false;
    modal(`<div class="eyebrow">YOUR MEMBERSHIP CARD</div><h2>${member?.vip ? 'VIP member' : member?.member ? 'Member' : 'Your wallet'}</h2><p class="break">${esc(address)}</p>
      ${member ? `<div class="balance-grid"><div><small>TapeOut circuits on X Layer</small><strong>${member.count}</strong></div><div><small>Status</small><strong>${member.vip ? 'VIP ✦' : member.member ? 'Member ✓' : 'Not a holder'}</strong></div></div><p class="service-note">${ruleText(member.decidedBy)}</p>` : '<p>Checking your circuits…</p>'}
      ${circuits.length ? `<p>Your circuits: ${circuits.slice(0, 12).map((c) => `<button class="textbtn" data-tape="${esc(c.name)}">${esc(c.label)}</button>`).join(' · ')}${circuits.length > 12 ? ' …' : ''}</p>` : ''}
      <button class="btn fullwidth" id="recheck">Recheck circuits ↻</button><button class="wallet-option" id="wallet-reauthorize">Refresh wallet permissions ↗</button><button class="wallet-option" id="disconnect">Disconnect</button>`);
    $('#recheck').onclick = () => { dialog.close(); void loadMembership({ fresh: true }); toast('Rechecking your circuits…'); };
    $('#wallet-reauthorize').onclick = async () => { try { await walletSession.reauthorize(); dialog.close(); toast('Wallet permissions refreshed.'); } catch (e) { toast(errorText(e)); } };
    $('#disconnect').onclick = () => { store.set('khasi-wallet', null); walletSession.disconnect(); dialog.close(); };
    $$('#dialog [data-tape]').forEach((b) => { b.onclick = () => { dialog.close(); navigate('tape=' + b.dataset.tape); }; });
    return;
  }
  walletPickerOpen = true; requestWallets(); renderWalletPicker();
}
function walletChoices() {
  const opts = [...discovered];
  const add = (name, provider) => { if (provider && typeof provider.request === 'function' && !opts.some((o) => o.provider === provider || o.info.name?.toLowerCase() === name.toLowerCase())) opts.push({ info: { name }, provider }); };
  add('OKX Wallet', window.okxwallet?.ethereum || window.okxwallet);
  for (const p of window.ethereum?.providers || [window.ethereum]) add(p?.isMetaMask ? 'MetaMask' : 'Browser wallet', p);
  return opts;
}
const walletKey = (o) => o?.info?.rdns || o?.info?.name || '';
// Reconnect the wallet chosen last time, silently (eth_accounts only, no popup), until the user presses Disconnect.
async function restoreWallet() {
  const want = store.get('khasi-wallet', null);
  if (!want || address) return;
  for (const wait of [300, 1200, 3000]) {
    requestWallets();
    await new Promise((r) => setTimeout(r, wait));
    if (address) return;
    const o = walletChoices().find((x) => walletKey(x) === want);
    if (o) { try { await walletSession.restore(o.provider); } catch { /* wallet locked or permission revoked: stay disconnected */ } return; }
  }
}
function renderWalletPicker() {
  const opts = walletChoices();
  modal(`<div class="eyebrow">YOUR CIRCUIT IS YOUR CARD</div><h2>Connect your wallet.</h2><p>Choose the wallet that holds your TapeOut circuit. Khasi asks for your address only. Checking membership needs no signature and no transaction.</p><div id="wallet-choices">${opts.map((o, i) => `<button class="wallet-option" data-provider="${i}">${esc(o.info.name)} <span>↗</span></button>`).join('') || noWalletHelp()}</div><p id="wallet-connect-status" role="status"></p>`);
  $$('[data-provider]').forEach((b) => {
    b.onclick = async () => {
      const provider = opts[Number(b.dataset.provider)]?.provider;
      $$('[data-provider]').forEach((x) => { x.disabled = true; });
      $('#wallet-connect-status').textContent = 'Check your wallet to finish connecting…';
      try { const s = await walletSession.connect(provider, { renew: !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) }); if (s.address) { store.set('khasi-wallet', walletKey(opts[Number(b.dataset.provider)])); walletPickerOpen = false; if (dialog.open) dialog.close(); toast('Wallet connected. Checking your circuits…'); } }
      catch (e) { const m = errorText(e); toast(m); if ($('#wallet-connect-status')) $('#wallet-connect-status').textContent = m; }
      finally { $$('[data-provider]').forEach((x) => { x.disabled = false; }); }
    };
  });
}

async function chainOK() {
  const provider = injected, account = address;
  if (!provider || !account) throw Error('Connect your wallet first.');
  if (Number(await provider.request({ method: 'eth_chainId' })) !== CHAIN_ID) {
    try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_HEX }] }); }
    catch (e) {
      if (!missingChain(e)) throw e;
      await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CHAIN_HEX, chainName: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: ['https://rpc.xlayer.tech'], blockExplorerUrls: [EXPLORER] }] });
    }
  }
  if (Number(await provider.request({ method: 'eth_chainId' })) !== CHAIN_ID) throw Error('Switch your wallet to X Layer (chain 196) to post.');
  const accounts = await provider.request({ method: 'eth_accounts' });
  if (provider !== injected || lower(accounts[0]) !== lower(account)) throw Error('Your wallet account changed. Reconnect and try again.');
}

// Wallets say "this network isn't added" in different ways: code 4902, a wrapped 4902,
// or only a message ("Unrecognized chain ID … wallet_addEthereumChain"). Treat all as "add it".
function missingChain(e) {
  const codes = [e?.code, e?.data?.originalError?.code, e?.data?.code, e?.error?.code].map(Number);
  if (codes.includes(4001)) return false;
  return codes.includes(4902) || /unrecognized chain|unknown chain|not been added|wallet_addEthereumChain|chain .*not (found|supported)/i.test(String(e?.message || e?.data?.originalError?.message || ''));
}
async function testnetOK() {
  const provider = injected;
  if (!provider || !address) throw Error('Connect your wallet first.');
  const hex = '0x' + TESTNET_CHAIN_ID.toString(16);
  if (Number(await provider.request({ method: 'eth_chainId' })) !== TESTNET_CHAIN_ID) {
    try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }); }
    catch (e) {
      if (!missingChain(e)) throw e;
      await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: 'X Layer Testnet', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: TESTNET_NODES, blockExplorerUrls: [TESTNET_EXPLORER] }] });
      await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }).catch(() => {});
    }
  }
  if (Number(await provider.request({ method: 'eth_chainId' })) !== TESTNET_CHAIN_ID) throw Error('Your wallet didn’t switch to X Layer testnet. Open your wallet, pick the network “X Layer Testnet” (chain 1952), then press the button again.');
}

// ---------- posting ----------
function hubWarning(impl) {
  return new Promise((resolve) => {
    modal(`<div class="eyebrow">TAPEOUT HUB STATUS</div><h2>The messaging hub was changed.</h2><p>TapeOut’s owner upgraded the X Layer messaging hub to code (<span class="break">${esc(impl)}</span>) that is not in TapeOut’s published TAP-10 list. The spec tells apps not to send until it is listed.</p><p>The hub holds no funds. The risk is to message integrity: until TapeOut publishes and seals this code, its owner could change or misattribute messages.</p><label class="field"><span><input type="checkbox" id="hub-ack" style="width:auto;margin-right:8px"> I understand. Post anyway, for this session.</span></label><button class="btn fullwidth" id="hub-go" disabled>Post anyway ↗</button><button class="wallet-option" id="hub-no">Cancel</button>`);
    $('#hub-ack').onchange = (e) => { $('#hub-go').disabled = !e.target.checked; };
    $('#hub-go').onclick = () => { hubAcknowledged = true; dialog.close(); resolve(true); };
    $('#hub-no').onclick = () => { dialog.close(); resolve(false); };
    dialog.addEventListener('close', () => resolve(false), { once: true });
  });
}

/** Send a public TapeSend message from one of the wallet's circuits. Returns the receipt or null. */
async function sendMessage({ from, to, body, button }) {
  if (!address) { walletOptions(); return null; }
  const label = button.textContent;
  button.disabled = true;
  try {
    button.textContent = 'Checking your circuit…';
    let prepared;
    try {
      prepared = await khasi.prepareSend({ from, to, body, wallet: address, acknowledgedUnlistedHub: hubAcknowledged });
    } catch (e) {
      if (!(e instanceof HubChangedError)) throw e;
      if (!ACCEPT_HUBS.map(lower).includes(lower(e.implementation))) {
        modal(`<div class="eyebrow">TAPEOUT HUB STATUS</div><h2>Posting is paused.</h2><p>TapeOut’s X Layer messaging hub runs code (<span class="break">${esc(e.implementation || 'unknown')}</span>) that is not in TapeOut’s published TAP-10 list. TapeOut’s rules say apps must not send until it is listed, so Khasi won’t.</p><p>Reading still works. Posting reopens as soon as TapeOut publishes the new hub version.</p>`);
        return null;
      }
      if (!(await hubWarning(e.implementation))) return null;
      prepared = await khasi.prepareSend({ from, to, body, wallet: address, acknowledgedUnlistedHub: true });
    }
    const { sender, tx } = prepared;
    if (sending.has(sender.container)) throw Error(`A message from ${sender.label} is still confirming. Wait for it before sending another.`);
    button.textContent = 'Switching to X Layer…';
    await chainOK();
    button.textContent = 'Confirm in your wallet…';
    const hash = await injected.request({ method: 'eth_sendTransaction', params: [{ from: address, to: tx.to, data: tx.data }] });
    sending.add(sender.container);
    button.textContent = 'Publishing on X Layer…';
    toast('Sent. Waiting for X Layer to confirm.');
    let receipt = null;
    for (let i = 0; i < 90 && !receipt; i++) { await new Promise((r) => setTimeout(r, 2000)); receipt = await khasi.receipt(hash); }
    if (!receipt) { toast('Still confirming. It will appear once X Layer includes it.'); return null; }
    sending.delete(sender.container);
    if (receipt.status !== '0x1') throw Error('The transaction failed on X Layer.');
    toast(`Posted from ${sender.label}.`);
    return { hash, receipt };
  } catch (e) {
    toast(errorText(e));
    return null;
  } finally {
    if (button.isConnected) { button.disabled = false; button.textContent = label; }
  }
}

// ---------- rendering pieces ----------
function circuitPicker(id) {
  const options = circuits.map((c) => `<option value="${esc(c.name)}" ${c.name === activeCircuit ? 'selected' : ''}>${esc(c.label)}</option>`).join('');
  const custom = !circuits.some((c) => c.name === activeCircuit);
  return `<label class="field">Post as<select id="${id}-select">${options}<option value="__other" ${custom ? 'selected' : ''}>Another circuit…</option></select></label>
    <label class="field" id="${id}-other" ${custom ? '' : 'hidden'}>Circuit name<input id="${id}-input" placeholder="e.g. 5.2.12" value="${custom ? esc(activeCircuit) : ''}"><small>${circuitsState === 'loading' ? 'Looking for your circuits…' : 'Khasi checks you hold it and that it is opened.'}</small></label>`;
}
function bindPicker(id) {
  const sel = $(`#${id}-select`), other = $(`#${id}-other`), input = $(`#${id}-input`);
  if (!sel) return () => activeCircuit;
  sel.onchange = () => { other.hidden = sel.value !== '__other'; if (sel.value !== '__other') setActive(sel.value); };
  input.oninput = () => setActive(input.value.trim());
  return () => (sel.value === '__other' ? input.value.trim() : sel.value);
}
function composer(id, placeholder) {
  return `<form class="form-panel composer" id="${id}"><div class="fields">${circuitPicker(id)}<label class="field full">Your post<textarea name="body" maxlength="${BODY_MAX_BYTES}" placeholder="${esc(placeholder)}" required></textarea><small><span id="${id}-count">0</span> / ${BODY_MAX_BYTES} bytes · Public and permanent on X Layer. Costs a little OKB gas.</small></label></div><button class="btn fullwidth" type="submit" style="margin-top:18px">Post onchain ↗</button></form>`;
}

function senderHTML(sender, vip) {
  if (!sender?.label) return `<span class="post-name">${esc(short(sender?.container || ''))}</span>`;
  return `<button class="post-name" data-tape="${esc(sender.name)}">${esc(sender.label)}</button>${vip ? ' <b class="badge vip">VIP</b>' : ''}`;
}
function contentHTML(c) {
  if (!c) return '<p class="post-body muted">Loading…</p>';
  if (c.status === 'ok') return `${c.subject ? `<h3 class="post-subject">${esc(c.subject)}</h3>` : ''}<p class="post-body">${esc(c.body)}</p>${c.droppedAttachments ? `<small class="muted">${c.droppedAttachments} attachment(s) failed checks and are not shown.</small>` : ''}${c.attachments ? `<small class="muted">${c.attachments} attachment(s). Khasi doesn’t display attachments yet.</small>` : ''}`;
  if (c.status === 'sealed') return `<p class="post-body sealed">🔒 Private message, encrypted with TapeSend. Khasi never creates TapeSend keys, so it can’t open it. Read it in a TapeSend client you trust, built from <a class="textbtn" href="${TAPESEND_SOURCE}" target="_blank" rel="noopener">TapeOut’s official source ↗</a>.</p>`;
  if (c.status === 'unavailable') return '<p class="post-body muted">The message text could not be fetched from X Layer nodes right now.</p>';
  return `<p class="post-body muted">This message is ${esc(c.status)} and can’t be shown.</p>`;
}
function postHTML(m, { vip = false, showActions = true } = {}) {
  const from = m.sender?.container || m.from;
  return `<article class="post"><div class="post-head"><span class="avatar" aria-hidden="true">${esc((m.sender?.label || '#').replace(/^#/, '').slice(0, 2))}</span><div class="post-meta">${senderHTML(m.sender, vip)}<small>${esc(m.sender?.cpuName || '')}${m.sender?.cpuName ? ' · ' : ''}${esc(timeAgo(m.timestamp))}</small></div></div>${contentHTML(m.content)}<div class="post-foot"><a class="textbtn" href="${EXPLORER}/block/${m.blockNumber}" target="_blank" rel="noopener">Block ${m.blockNumber} ↗</a>${showActions && m.sender?.name ? `<button class="textbtn" data-message="${esc(m.sender.name)}">Message</button>` : ''}${showActions ? `<button class="textbtn subtle" data-mute="${esc(from)}">Mute</button>` : ''}</div></article>`;
}

const vipCache = new Map();
async function senderIsVip(sender) {
  if (!sender?.holder) return false;
  if (vipCache.has(sender.holder)) return vipCache.get(sender.holder);
  const p = khasi.membership(sender.holder).then((m) => m.vip).catch(() => false);
  vipCache.set(sender.holder, p);
  return p;
}

// ---------- pages ----------
async function boardPage(key, version) {
  const board = BOARDS[key], endpoint = boardEndpoint(key), vipOnly = board.vipOnly;
  const intro = vipOnly
    ? `For holders of ${VIP_MIN_CIRCUITS}+ circuits. Only posts from VIP holders are shown here. Posts are public onchain, so “VIP only” is a room, not a secret.`
    : 'The public board for TapeOut holders. Every post is a TapeSend message from a holder’s circuit, stored by TapeOut on X Layer. Nobody owns this board, and nobody can delete from it.';
  app.innerHTML = `<section class="page">${onchainTabs(key)}<div class="eyebrow"><span class="small-dot"></span> ${vipOnly ? 'ONCHAIN VIP LOUNGE · 3+ CIRCUITS' : 'ONCHAIN SQUARE · X LAYER'}</div><h1>${vipOnly ? 'The <em>VIP</em> Lounge.' : 'Say it <em>onchain.</em>'}</h1><p class="page-intro">${intro}</p><div id="board-gate"></div><div class="create-layout"><div><div id="board-composer"></div><div id="feed" class="feed"><p class="page-intro">Reading posts from X Layer…</p></div><div id="older"></div></div><aside><div class="info-box"><h3 style="margin-bottom:8px">Board address</h3><p class="break">${esc(parseEndpointId(endpoint).container)}</p><p>An ownerless TapeSend inbox on X Layer (chain ${CHAIN_ID}). Khasi reads it with strict agreement across independent X Layer node operators and checks every post against its onchain digest.</p></div><div class="info-box" id="trust">Checking TapeOut hub status…</div>${muted.length ? `<div class="info-box">${muted.length} muted sender(s) on this device. <button class="textbtn" id="unmute">Unmute all</button></div>` : ''}</aside></div></section>`;
  bind();
  if ($('#unmute')) $('#unmute').onclick = () => { muted = []; store.set('khasi-muted', []); route(); };
  void showTrust(version);
  const blocked = gate(vipOnly);
  if (blocked) { $('#board-gate').innerHTML = blocked; bind(); bindGate(); }
  else {
    $('#board-composer').innerHTML = composer('compose', vipOnly ? 'Something for the lounge…' : 'What are you building on TapeOut?');
    const getFrom = bindPicker('compose');
    const form = $('#compose');
    form.elements.body.oninput = (e) => { $('#compose-count').textContent = new TextEncoder().encode(e.target.value).length; };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const from = getFrom();
      if (!from) return toast('Choose which circuit to post from.');
      const r = await sendMessage({ from, to: endpoint, body: form.elements.body.value, button: e.submitter });
      if (r) { form.reset(); if (version === routeID) route(); }
    };
  }
  if (vipOnly && blocked) { $('#feed').innerHTML = ''; return; }
  await loadFeed(endpoint, version, { vipOnly });
}

async function loadFeed(endpoint, version, { vipOnly = false, before } = {}) {
  try {
    const r = await khasi.loadMailbox(endpoint, { before, limit: 25, muted });
    if (version !== routeID) return;
    const vips = await Promise.all(r.items.map((m) => senderIsVip(m.sender)));
    if (version !== routeID) return;
    const shown = r.items.filter((_, i) => !vipOnly || vips[i]);
    const html = shown.map((m) => postHTML(m, { vip: vips[r.items.indexOf(m)] })).join('');
    const feed = $('#feed');
    if (!before) feed.innerHTML = html || `<div class="empty"><h3>${vipOnly ? 'The lounge is empty.' : 'The Square is quiet.'}</h3><p>${r.count ? 'No posts to show on this page.' : 'Be the first to post. Your circuit’s name shows next to it.'}</p></div>`;
    else feed.insertAdjacentHTML('beforeend', html);
    $('#older').innerHTML = `${r.folded ? `<p class="service-note">${r.folded} post(s) folded: muted senders, repeats, or more than 3 from one sender on this page.</p>` : ''}${r.next ? '<button class="btn secondary" id="load-older" style="margin-top:18px">Older posts ↓</button>' : ''}<p class="service-note">${r.count} message(s) on this board · read at X Layer block ${Number(r.block)}</p>`;
    if ($('#load-older')) $('#load-older').onclick = () => loadFeed(endpoint, version, { vipOnly, before: r.next });
    bind();
  } catch (e) { if (version === routeID) $('#feed').innerHTML = `<div class="info-box">${esc(errorText(e))} <button class="textbtn" id="retry-feed">Try again ↻</button></div>`; if ($('#retry-feed')) $('#retry-feed').onclick = route; }
}

async function showTrust(version) {
  try {
    const t = await khasi.trustStatus();
    if (version !== routeID || !$('#trust')) return;
    const allowance = khasi.hubAllowance(t.hub);
    $('#trust').innerHTML = `<h3 style="margin-bottom:8px">TapeOut hub status</h3>
      <p>${allowance === 'accepted' ? '✓ Hub code is on TAP-10’s accepted list.' : allowance === 'needs-ack' ? '⚠ The hub was upgraded to code not yet on TAP-10’s accepted list. Khasi asks before posting.' : '⚠ The hub runs code not on TAP-10’s accepted list. Posting is paused. Reading works.'}</p>
      <p>${t.hub.inEffect ? '✓ Hub sealed.' : '⚠ Hub not sealed yet: its owner can still change it.'} ${t.factory.circuitsIntact ? '✓ Circuit code unchanged.' : '⚠ Circuit code changed: messaging stopped.'}</p>`;
  } catch { if ($('#trust')) $('#trust').textContent = 'Hub status unavailable right now.'; }
}

async function inboxPage(arg, version) {
  const prefillTo = arg || '';
  app.innerHTML = `<section class="page">${onchainTabs('inbox')}<div class="eyebrow"><span class="small-dot"></span> ONCHAIN INBOX · TAPESEND ON X LAYER</div><h1>Your circuit’s <em>inbox.</em></h1><p class="page-intro">Messages sent to your circuit’s TapeSend address. Public messages show here. Private ones are encrypted with TapeSend and stay sealed.</p><div id="inbox-gate"></div><div id="inbox-body"></div></section>`;
  bind();
  const blocked = gate(false);
  if (blocked) { $('#inbox-gate').innerHTML = blocked; bind(); bindGate(); return; }
  $('#inbox-body').innerHTML = `<div class="create-layout"><div><div class="form-panel"><div class="fields">${circuitPicker('inbox')}<div class="field" style="justify-content:end"><button class="btn secondary" id="inbox-load">Open inbox ↻</button></div></div></div><div class="tabs"><button class="filter active" data-tab="in">Received</button><button class="filter" data-tab="out">Sent</button></div><div id="inbox-list" class="feed"></div><div id="older"></div></div><aside><form class="form-panel" id="dm"><h2>New message</h2><div class="fields"><label class="field full">To<input name="to" placeholder=".tape name, e.g. 5.2.12" value="${esc(prefillTo)}" required></label><label class="field full">Message<textarea name="body" maxlength="${BODY_MAX_BYTES}" required placeholder="Public message. Anyone can read it."></textarea><small>Khasi sends public messages only, and only to circuits without a private TapeSend key, as TAP-10 requires.</small></label></div><p class="service-note" id="dm-check" role="status"></p><button class="btn fullwidth" type="submit" style="margin-top:12px">Send public message ↗</button></form></aside></div>`;
  const getFrom = bindPicker('inbox');
  let tab = 'in';
  const load = async (before) => {
    const name = getFrom();
    if (!name) { $('#inbox-list').innerHTML = '<div class="empty"><h3>Choose a circuit.</h3><p>Pick one of your circuits, or type its name.</p></div>'; return; }
    if (!before) $('#inbox-list').innerHTML = '<p class="page-intro">Reading your inbox from X Layer…</p>';
    try {
      const me = await khasi.resolve(name);
      if (version !== routeID) return;
      if (me.status !== 'ok' && me.status !== 'not-opened') throw Error(`${name} could not be resolved (${me.status}).`);
      if (lower(me.holder) !== lower(address)) throw Error(`Your wallet doesn’t hold ${me.label}.`);
      const r = tab === 'in' ? await khasi.loadMailbox(me.endpoint, { before, limit: 25, muted }) : await khasi.loadSent(me.container, { before, limit: 25 });
      if (version !== routeID) return;
      const rows = tab === 'in' ? r.items : await Promise.all(r.items.map(async (m) => ({ ...m, sender: await describeEndpoint(m.to) })));
      const html = rows.map((m) => (tab === 'in' ? postHTML(m) : sentHTML(m))).join('');
      if (!before) $('#inbox-list').innerHTML = html || `<div class="empty"><h3>${tab === 'in' ? 'No messages yet.' : 'Nothing sent yet.'}</h3><p>${me.status === 'not-opened' ? `${esc(me.label)} isn’t opened yet. Open it in TapeOut to send and receive.` : `Your TapeSend address is ${esc(me.label)}.`}</p></div>`;
      else $('#inbox-list').insertAdjacentHTML('beforeend', html);
      $('#older').innerHTML = `${r.next ? '<button class="btn secondary" id="load-older" style="margin-top:18px">Older ↓</button>' : ''}<p class="service-note">${r.count} message(s) · ${esc(me.label)} · ${me.key?.usable ? 'has a private TapeSend key' : 'no private TapeSend key'}</p>`;
      if ($('#load-older')) $('#load-older').onclick = () => load(r.next);
      bind();
    } catch (e) { if (version === routeID) $('#inbox-list').innerHTML = `<div class="info-box">${esc(errorText(e))}</div>`; }
  };
  $('#inbox-load').onclick = () => load();
  $$('[data-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; $$('[data-tab]').forEach((x) => x.classList.toggle('active', x === b)); load(); }; });
  const dm = $('#dm');
  dm.onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.submitter, check = $('#dm-check');
    try {
      check.textContent = 'Checking the recipient…';
      const target = await khasi.directTarget(dm.elements.to.value);
      if (target.privateOnly) { check.innerHTML = `${esc(target.label)} has a private TapeSend key, so messages to it should be encrypted. Khasi doesn’t create TapeSend keys. Use a TapeSend client built from <a class="textbtn" href="${TAPESEND_SOURCE}" target="_blank" rel="noopener">TapeOut’s official source ↗</a>.`; return; }
      check.textContent = `${target.label} has no private key. This message will be public.`;
      const r = await sendMessage({ from: getFrom(), to: target.endpoint, body: dm.elements.body.value, button: btn });
      if (r) { dm.reset(); check.textContent = `Delivered to ${target.label}.`; tab = 'out'; $$('[data-tab]').forEach((x) => x.classList.toggle('active', x.dataset.tab === 'out')); load(); }
    } catch (err) { check.textContent = errorText(err); }
  };
  void load();
}
function sentHTML(m) {
  return `<article class="post"><div class="post-head"><span class="avatar" aria-hidden="true">→</span><div class="post-meta"><span>To ${m.sender?.html || esc(short(m.to))}</span><small>${esc(timeAgo(m.timestamp))}</small></div></div>${contentHTML(m.content)}<div class="post-foot"><a class="textbtn" href="${EXPLORER}/block/${m.blockNumber}" target="_blank" rel="noopener">Block ${m.blockNumber} ↗</a></div></article>`;
}
async function describeEndpoint(endpoint) {
  for (const k of Object.keys(BOARDS)) if (boardEndpoint(k) === lower(endpoint)) return { html: `<button class="post-name" data-view="${k}">${esc(BOARDS[k].title)}</button>` };
  const ep = parseEndpointId(endpoint);
  if (!ep || ep.chainId !== CHAIN_ID) return { html: esc(short(endpoint)) };
  const s = await khasi.identify(ep.container).catch(() => null);
  return { html: s?.label ? `<button class="post-name" data-tape="${esc(s.name)}">${esc(s.label)}</button>` : esc(short(ep.container)) };
}

const SITE_CSP = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; media-src data:\">";
async function tapePage(input, version) {
  app.innerHTML = '<section class="page"><p class="page-intro">Resolving that name on X Layer with strict agreement…</p></section>';
  const r = await khasi.resolve(decodeURIComponent(input));
  if (version !== routeID) return;
  if (r.status !== 'ok' && r.status !== 'not-opened') {
    app.innerHTML = `<section class="page"><button class="textbtn" data-view="search">← Search</button><h1>Not found.</h1><p class="page-intro">${esc(decodeURIComponent(input))}: ${r.status === 'no-such-cpu' ? 'there is no processor with that number on X Layer.' : r.status === 'no-such-token' ? 'that processor has no circuit with this ID.' : r.status === 'not-tapeout' ? 'this is not a TapeOut circuit container.' : esc(r.status)}</p></section>`;
    bind(); return;
  }
  const name = `${r.tokenId}.2.${r.cpu}`;
  app.innerHTML = `<section class="page"><button class="textbtn" data-view="search">← Search</button><div class="eyebrow" style="margin-top:20px"><span class="small-dot"></span> ${esc(name)}.tape</div><h1>${esc(r.label)} <span id="profile-vip"></span></h1><p class="page-intro">${esc(r.cpuName || 'TapeOut processor')} · processor ${esc(String(r.cpu))} · circuit #${esc(String(r.tokenId))} on X Layer</p>
  <div class="create-layout"><div class="form-panel"><h2>Onchain identity</h2>
    <div class="account-row"><span>Holder</span><strong><a class="textbtn break" href="${EXPLORER}/address/${esc(r.holder)}" target="_blank" rel="noopener">${esc(short(r.holder))} ↗</a></strong></div>
    <div class="account-row"><span>Circuits held</span><strong id="holder-count">…</strong></div>
    <div class="account-row"><span>Container</span><strong class="break">${esc(short(r.container))}</strong></div>
    <div class="account-row"><span>Opened</span><strong>${r.opened ? 'Yes ✓ can post and send' : 'Not yet'}</strong></div>
    <div class="account-row"><span>Private messages</span><strong>${r.key?.usable ? 'Has a TapeSend key 🔒' : 'No key · public messages only'}</strong></div>
    <div class="buttons" style="margin-top:22px;flex-wrap:wrap">${member?.member ? `<button class="btn" data-message="${esc(name)}">Message ↗</button>` : ''}<button class="btn secondary" data-copy="${esc(name)}.tape">Copy name</button></div>
  </div><aside><div class="preview-label">ONCHAIN WEBSITE · ${esc(name)}.tape</div><div id="site" class="site-box"><p class="page-intro">Reading and verifying the site from X Layer…</p></div></aside></div>
  <h2 style="font-size:23px;margin:40px 0 18px">Posts in the Square</h2><div id="profile-posts" class="feed"><p class="page-intro">Reading posts…</p></div></section>`;
  bind();
  void khasi.membership(r.holder).then((m) => { if (version !== routeID) return; $('#holder-count').textContent = `${m.count}${m.vip ? ' · VIP ✦' : ''}`; if (m.vip) $('#profile-vip').innerHTML = '<b class="badge vip big">VIP</b>'; }).catch(() => { if ($('#holder-count')) $('#holder-count').textContent = 'unavailable'; });
  void khasi.site(name).then((s) => {
    if (version !== routeID) return;
    if (s.status === 'ok') {
      const html = new TextDecoder().decode(s.bytes);
      $('#site').innerHTML = `<iframe class="site-frame" sandbox title="${esc(name)}.tape preview"></iframe><p class="service-note">${esc(s.path)} · ${s.size.toLocaleString()} bytes · SHA-256 verified against the chain. Static preview: scripts and outside requests are blocked.</p>`;
      $('#site .site-frame').srcdoc = SITE_CSP + html;
    } else {
      $('#site').innerHTML = `<div class="empty"><h3>${s.status === 'not-opened' ? 'Not opened yet.' : s.status === 'unpaid' ? 'Site not activated.' : s.status === 'empty' ? 'No website yet.' : 'No preview.'}</h3><p>${s.status === 'unpaid' ? 'This circuit has files, but its name isn’t paid for, so compliant viewers don’t show it.' : s.status === 'empty' ? 'This circuit hasn’t published any files.' : 'Status: ' + esc(s.status)}</p></div>`;
    }
  }).catch((e) => { if (version === routeID) $('#site').innerHTML = `<div class="info-box">${esc(errorText(e))}</div>`; });
  void khasi.loadSent(r.container, { limit: 50, to: boardEndpoint('square') }).then((p) => {
    if (version !== routeID) return;
    const sender = { container: r.container, label: r.label, name, cpuName: r.cpuName, holder: r.holder };
    $('#profile-posts').innerHTML = p.items.length ? p.items.map((m) => postHTML({ ...m, sender }, { showActions: false })).join('') : '<p class="page-intro">No posts in the Square yet.</p>';
    bind();
  }).catch((e) => { if (version === routeID) $('#profile-posts').innerHTML = `<p class="page-intro">${esc(errorText(e))}</p>`; });
}

// ---------- social pages ----------
const initials = (s) => esc(String(s || '?').replace(/^@/, '').slice(0, 2).toUpperCase());
// Avatar contents: the user's uploaded picture when they have one, otherwise their initials.
const face = (u) => (u && u.avatar && /^\/api\/avatar\/[A-Za-z0-9_]+\?v=\d+$/.test(u.avatar) ? `<img src="${esc(u.avatar)}" alt="" loading="lazy">` : initials(u && (u.displayName || u.username)));
// Small blue tick next to names; the profile page shows a compact "Khasi dev" label instead.
const teamBadge = (u, full = false) => (u && u.team ? (full ? '<b class="badge team" title="Built and runs Khasi">✓ Khasi dev</b> ' : '<b class="tick" title="Khasi dev" aria-label="Khasi dev">✓</b> ') : '');
function badgesHTML(t) {
  if (!t) return '';
  return `${t.circuit ? `<button class="chip" data-tape="${esc(t.circuit.name)}" title="Verified TapeOut circuit on X Layer">⛓ ${esc(t.circuit.label)}</button>` : '<span class="chip" title="Linked TapeOut wallet">⛓ TapeOut</span>'}${t.vip ? ' <b class="badge vip">VIP</b>' : ''}`;
}
// A whole-row link (conversation, search result). It holds no buttons: a button inside a button
// breaks the row apart in the browser.
function rowHTML(a, sub, { time = '', unread = 0, data = '' } = {}) {
  const avatar = a ? `<span class="avatar">${face(a)}</span>` : '<span class="avatar">⛓</span>';
  const name = a ? `<span class="row-name">${esc(a.displayName)}</span><span class="handle">@${esc(a.username)}</span>${teamBadge(a)}` : '';
  return `<button class="row-item${unread ? ' unread' : ''}" ${data}>${avatar}<span class="row-main"><span class="row-top">${name}${time ? `<small class="row-time">${esc(time)}</small>` : ''}</span><span class="row-sub">${sub}</span></span>${unread ? `<b class="badge count">${unread}</b>` : '<span class="row-go" aria-hidden="true">›</span>'}</button>`;
}
function authorHTML(a, time, extra = '') {
  return `<div class="post-head"><button class="avatar" data-user="${esc(a.username)}" aria-label="@${esc(a.username)}">${face(a)}</button><div class="post-meta"><div class="name-line"><button class="post-name" data-user="${esc(a.username)}">${esc(a.displayName)}</button> <span class="handle">@${esc(a.username)}</span> ${teamBadge(a)}${badgesHTML(a.tapeout)}</div>${time ? `<small>${esc(time)}${extra}</small>` : ''}</div></div>`;
}
// X Layer .tape names in text: 5.2.12, 5.2.12.tape or #5@2.12 (TAP-10 §3.1, area code 2).
const TAPE_RE = /(^|[^\w.#@])(#?([1-9]\d{0,17})(?:@2\.|\.2\.)(0|[1-9]\d{0,8})(?:\.tape)?)(?![\w.]*\w)/g;
function tapeNames(text) { const out = []; for (const m of String(text).matchAll(TAPE_RE)) out.push(`${BigInt(m[3])}.2.${BigInt(m[4])}`); return [...new Set(out)]; }
function linkifyTape(text) { return esc(text).replace(TAPE_RE, (_, pre, all, id, cpu) => `${pre}<button class="tapelink" data-tape="${BigInt(id)}.2.${BigInt(cpu)}">${all}</button>`); }
const tapeCardCache = new Map();
function tapeCardsIn(root) {
  root.querySelectorAll('[data-tapecard]:not([data-done])').forEach((el) => {
    el.dataset.done = '1';
    const name = el.dataset.tapecard;
    if (!tapeCardCache.has(name)) tapeCardCache.set(name, khasi.resolve(name));
    tapeCardCache.get(name).then((r) => {
      if (!el.isConnected) return;
      if (r.status !== 'ok' && r.status !== 'not-opened') { el.innerHTML = `<span class="muted">${esc(name)}.tape: ${r.status === 'no-such-token' ? 'no such circuit' : r.status === 'no-such-cpu' ? 'no such processor' : esc(r.status)} on X Layer</span>`; return; }
      el.innerHTML = `<span class="tc-icon">⛓</span><span class="tc-main"><b>${esc(r.label)}</b> <span class="muted">${esc(r.cpuName || 'TapeOut circuit')} · ${esc(name)}.tape</span><small>Owner ${esc(short(r.holder))} · ${r.opened ? 'opened, has an onchain site and inbox' : 'not opened yet'}${r.key?.usable ? ' · private messages on' : ''}</small></span><span class="tc-go">View ↗</span>`;
      el.onclick = (e) => { e.stopPropagation(); navigate('tape=' + name); };
    }).catch(() => { if (el.isConnected) el.innerHTML = `<span class="muted">${esc(name)}.tape: X Layer didn’t answer. Tap to open.</span>`; el.onclick = () => navigate('tape=' + name); });
  });
  root.querySelectorAll('.tapelink').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); navigate('tape=' + b.dataset.tape); }; });
}
function socialPostHTML(p, { link = true } = {}) {
  const mine = me && p.author.username.toLowerCase() === me.username.toLowerCase();
  const counts = p.likes || p.replies ? `<div class="post-counts"><span>${p.likes ? `<b class="heart">♥</b> <span class="n-likes">${p.likes}</span>` : '<span class="n-likes"></span>'}</span><button class="textlink" data-open="${p.id}">${p.replies ? `${p.replies} ${p.replies === 1 ? 'comment' : 'comments'}` : ''}</button></div>` : `<div class="post-counts" hidden><span><b class="heart">♥</b> <span class="n-likes"></span></span></div>`;
  const sp = p.space ? spaceBySlug(p.space) : null;
  const where = sp ? ` · in <button class="textlink" data-space="${sp.slug}">${sp.emoji} ${esc(sp.name)}</button>` : p.community != null ? ` · in <button class="textlink" data-cpu="${p.community}">Processor ${p.community}</button>${p.holder ? ' <b class="badge holder" title="Verified holder of a circuit in this processor">⛓ Holder</b>' : ''}` : '';
  return `<article class="post fb" data-post="${p.id}" data-time="${p.createdAt}"><div class="post-top">${authorHTML(p.author, timeAgo(p.createdAt) + ' · 🌐', where)}${mine ? `<button class="more" data-menu="${p.id}" aria-label="Post options">•••</button>` : ''}</div><p class="post-body ${link ? 'clickable' : ''}" ${link ? `data-open="${p.id}"` : ''}>${linkifyTape(p.body)}</p>${tapeNames(p.body).slice(0, 1).map((n) => `<div class="tape-card" data-tapecard="${n}"><span class="muted">Looking up ${esc(n)}.tape on X Layer…</span></div>`).join('')}${p.onchain ? `<a class="onchain-tag" href="${EXPLORER}/tx/${esc(p.onchain.tx)}" target="_blank" rel="noopener">⛓ Also onchain on X Layer from ${esc(p.onchain.from)} ↗</a>` : ''}${counts}<div class="post-actions"><button class="act ${p.liked ? 'on' : ''}" data-like="${p.id}" aria-pressed="${p.liked}">${p.liked ? '♥' : '♡'} Like</button><button class="act" data-open="${p.id}">💬 Comment</button><button class="act" data-share="${p.id}">↗ Share</button></div></article>`;
}
function bindPosts(root = document) {
  root.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => navigate('post=' + b.dataset.open); });
  root.querySelectorAll('[data-user]').forEach((b) => { b.onclick = () => navigate('u=' + b.dataset.user); });
  root.querySelectorAll('[data-space]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); navigate('c=' + b.dataset.space); }; });
  root.querySelectorAll('[data-join]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); toggleJoin(b); }; });
  root.querySelectorAll('[data-cpu]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); navigate('cpu=' + b.dataset.cpu); }; });
  tapeCardsIn(root);
  root.querySelectorAll('[data-share]').forEach((b) => { b.onclick = () => copy(location.origin + location.pathname + '#post=' + b.dataset.share); });
  root.querySelectorAll('[data-like]').forEach((b) => {
    b.onclick = async () => {
      if (!me) return navigate('login');
      const on = !b.classList.contains('on');
      try {
        const r = await api('POST', `/api/posts/${b.dataset.like}/like`, { like: on });
        b.classList.toggle('on', r.liked); b.setAttribute('aria-pressed', r.liked); b.textContent = `${r.liked ? '♥' : '♡'} Like`;
        const card = b.closest('.post'), counts = card.querySelector('.post-counts');
        if (counts) { counts.hidden = false; const n = counts.querySelector('.n-likes'); if (n) n.textContent = r.likes || ''; const h = counts.querySelector('.heart'); if (h) h.hidden = !r.likes; else if (r.likes && n) n.insertAdjacentHTML('beforebegin', '<b class="heart">♥</b> '); }
      } catch (e) { toast(e.message); }
    };
  });
  root.querySelectorAll('[data-menu]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      openPopover(b, `<button class="menu-item danger" id="menu-delete">🗑 Delete post</button><button class="menu-item" id="menu-copy">↗ Copy link</button>`);
      $('#menu-copy').onclick = () => { closePopover(); copy(location.origin + location.pathname + '#post=' + b.dataset.menu); };
      $('#menu-delete').onclick = async (ev) => { if (!confirmDelete(ev.target)) return; closePopover(); try { await api('POST', `/api/posts/${b.dataset.menu}/delete`); b.closest('.post').remove(); toast('Post deleted.'); } catch (err) { toast(err.message); } };
    };
  });
}
// ---------- comments: a compact thread under a post, never full post cards ----------
function commentHTML(c) {
  const mine = me && c.author.username.toLowerCase() === me.username.toLowerCase();
  return `<div class="comment" data-comment="${c.id}"><button class="avatar small" data-user="${esc(c.author.username)}" aria-label="@${esc(c.author.username)}">${face(c.author)}</button><div class="comment-main"><div class="comment-bubble"><div class="comment-who"><button class="comment-name" data-user="${esc(c.author.username)}">${esc(c.author.displayName)}</button> ${teamBadge(c.author)}${c.author.tapeout?.vip ? '<b class="badge vip">VIP</b>' : ''}</div><p>${linkifyTape(c.body)}</p></div><div class="comment-meta"><span>${esc(timeAgo(c.createdAt))}</span><button class="clink ${c.liked ? 'on' : ''}" data-clike="${c.id}">${c.liked ? 'Liked' : 'Like'}</button><span class="clikes" ${c.likes ? '' : 'hidden'}>♥ <span>${c.likes}</span></span>${mine ? `<button class="clink" data-cdel="${c.id}">Delete</button>` : ''}</div></div></div>`;
}
function bindComments(root) {
  bindPosts(root);
  root.querySelectorAll('[data-clike]').forEach((b) => {
    b.onclick = async () => {
      if (!me) return navigate('login');
      const on = !b.classList.contains('on');
      try {
        const r = await api('POST', `/api/posts/${b.dataset.clike}/like`, { like: on });
        b.classList.toggle('on', r.liked); b.textContent = r.liked ? 'Liked' : 'Like';
        const n = b.parentElement.querySelector('.clikes'); n.hidden = !r.likes; n.querySelector('span').textContent = r.likes;
      } catch (e) { toast(e.message); }
    };
  });
  root.querySelectorAll('[data-cdel]').forEach((b) => {
    b.onclick = async () => {
      if (!confirmDelete(b)) return;
      try { await api('POST', `/api/posts/${b.dataset.cdel}/delete`); b.closest('.comment').remove(); toast('Comment deleted.'); } catch (e) { toast(e.message); }
    };
  });
}
// A comment on a profile: what it was said on, then the comment itself.
function profileCommentHTML(c) {
  return `<div class="post fb comment-card"><button class="comment-context" data-open="${c.parentId}">💬 Commented on ${c.replyTo ? `@${esc(c.replyTo)}’s` : 'a'} post ›</button>${commentHTML(c)}</div>`;
}
function confirmDelete(b) { if (b.dataset.sure) return true; b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Delete'; } }, 4000); return false; }

function socialComposer({ id = 'post-form', parentId = null, placeholder, community = null, space = null } = {}) {
  const c = me?.tapeout?.circuit;
  const chain = !parentId && community == null && !space && c ? `<label class="onchain-opt"><input type="checkbox" name="onchain"> ⛓ Also publish onchain from <b>${esc(c.label)}</b><small>Uses your linked wallet and a little OKB gas on X Layer.</small></label>` : '';
  const ph = placeholder || (parentId ? 'Write a reply…' : community != null ? `Post in Processor ${community}…` : space ? `Write something in ${spaceBySlug(space).name}…` : `What’s on your mind, ${me.displayName.split(' ')[0]}?`);
  return `<form class="card-panel composer ${parentId ? 'reply' : ''}" id="${id}" ${community != null ? `data-community="${community}"` : ''} ${space ? `data-space-post="${space}"` : ''}><div class="composer-row"><span class="avatar" aria-hidden="true">${face(me)}</span><textarea class="mind" name="body" rows="1" maxlength="500" placeholder="${esc(ph)}" required></textarea></div><div class="composer-more">${chain}<div class="composer-foot"><small><span class="count">0</span>/500</small><button class="btn" type="submit">${parentId ? 'Reply' : 'Post'}</button></div></div></form>`;
}
function bindComposer(id, { parentId = null, onPosted }) {
  const form = $('#' + id);
  if (!form) return;
  const ta = form.elements.body;
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 320) + 'px'; form.classList.toggle('open', document.activeElement === ta || !!ta.value); };
  ta.oninput = () => { form.querySelector('.count').textContent = [...ta.value].length; grow(); };
  ta.onfocus = grow; ta.onblur = () => setTimeout(grow, 150);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.submitter, label = btn.textContent;
    const body = form.elements.body.value;
    const wantChain = form.elements.onchain?.checked;
    if (wantChain && (!address || lower(address) !== lower(me.wallet))) { toast('Connect your linked wallet first to publish onchain.'); walletOptions(); return; }
    btn.disabled = true; btn.textContent = 'Posting…';
    try {
      const { post } = await api('POST', '/api/posts', { body, parentId, ...(form.dataset.community ? { community: Number(form.dataset.community) } : {}), ...(form.dataset.spacePost ? { space: form.dataset.spacePost } : {}) });
      form.reset(); form.querySelector('.count').textContent = '0';
      onPosted(post);
      if (wantChain) {
        const sent = await sendMessage({ from: me.tapeout.circuit.name, to: boardEndpoint('square'), body: post.body, button: btn });
        if (sent) {
          try { await api('POST', `/api/posts/${post.id}/onchain`, { tx: sent.hash }); toast('Posted, and published on X Layer.'); route(); }
          catch (err) { toast('Published onchain, but Khasi could not verify it yet: ' + err.message); }
        }
      } else toast(parentId ? 'Reply posted.' : 'Posted.');
    } catch (err) { toast(err.message); }
    finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
  };
}

function landing() {
  return `<section class="welcome"><div class="welcome-copy"><div class="wordmark">khasi</div><p>Connect and share with people on Khasi. It’s free.<br><span>TapeOut holders get verified circuit badges and can post onchain on X Layer.</span></p></div><div class="card-panel login-card"><form id="quick-login"><input name="username" autocomplete="username" placeholder="Username" required aria-label="Username"><input name="password" type="password" autocomplete="current-password" placeholder="Password" required aria-label="Password"><button class="btn fullwidth" type="submit">Log in</button><p class="service-note" id="quick-status" role="status"></p></form><hr><button class="btn create fullwidth" data-view="register">Create new account</button></div></section>`;
}

async function homePage(version) {
  const tab = sessionStorage.getItem('khasi-tab') || 'all';
  if (!me) {
    app.innerHTML = `${landing()}<section class="public-feed"><div class="section-head"><div><h2>Latest on Khasi</h2><p>Read freely. Join to post, like and reply.</p></div></div><div id="feed" class="feed"><p class="page-intro">Loading posts…</p></div><div id="older"></div></section>`;
    bind();
    $('#quick-login').onsubmit = (e) => doLogin(e, 'quick-status');
    return loadSocialFeed('/api/feed?scope=all', version);
  }
  app.innerHTML = `<div class="start-banner"><span><b>New here?</b> Explore Khasi in 6 easy steps.</span><span class="banner-btns"><button class="btn secondary" data-view="start">Start here</button><button class="btn" data-view="founders">Invite friends</button></span></div>${socialComposer()}<div class="people-row" id="people-row"></div><div class="tabs feed-tabs">${[['all', 'For you'], ['following', 'Following'], ['communities', 'Communities'], ['vip', 'VIP ✦']].map(([k, l]) => `<button class="filter ${tab === k ? 'active' : ''}" data-feed="${k}">${l}</button>`).join('')}</div><div id="feed" class="feed"><p class="page-intro">Loading posts…</p></div><div id="older"></div>`;
  bind();
  $$('[data-feed]').forEach((b) => { b.onclick = () => { sessionStorage.setItem('khasi-tab', b.dataset.feed); route(); }; });
  bindComposer('post-form', { onPosted: (p) => { if ($('#feed .empty')) $('#feed').innerHTML = ''; $('#feed').insertAdjacentHTML('afterbegin', socialPostHTML(p)); bindPosts($('#feed')); } });
  void peopleRow(version);
  await loadSocialFeed(`/api/feed?scope=${tab}`, version);
  if (tab === 'all') void mergeOnchain(version);
}
let suggestions = null;
async function getSuggestions(fresh = false) {
  if (!suggestions || fresh) suggestions = (await api('GET', '/api/suggestions').catch(() => ({ users: [] }))).users;
  return suggestions;
}
const hidden = new Set();
async function peopleRow(version) {
  const users = (await getSuggestions()).filter((u) => !hidden.has(u.username));
  if (version !== routeID || !$('#people-row')) return;
  const invite = `<div class="person-card invite"><div class="pc-art"><span class="pc-plus">+</span></div><b>Invite friends</b><button class="btn secondary" id="invite">Copy invite link</button></div>`;
  $('#people-row').innerHTML = invite + users.map((u) => `<div class="person-card"><button class="pc-art" data-user="${esc(u.username)}" style="--h:${hue(u.username)}"><span class="avatar">${face(u)}</span>${u.tapeout?.circuit ? `<span class="pc-chip">⛓ ${esc(u.tapeout.circuit.label)}</span>` : ''}</button><b>${esc(u.displayName)}</b>${u.tapeout?.vip ? '<b class="badge vip">VIP</b>' : '<small>@' + esc(u.username) + '</small>'}<button class="btn" data-follow="${esc(u.username)}">Follow</button></div>`).join('');
  $('#invite').onclick = () => copy(location.origin + '/');
  bindFollowButtons($('#people-row')); bindPosts($('#people-row'));
}
function bindFollowButtons(root) {
  root.querySelectorAll('[data-follow]').forEach((b) => {
    b.onclick = async () => {
      if (!me) return navigate('login');
      const on = b.textContent !== 'Following';
      try { await api('POST', `/api/users/${encodeURIComponent(b.dataset.follow)}/follow`, { follow: on }); b.textContent = on ? 'Following' : 'Follow'; b.classList.toggle('secondary', on); } catch (e) { toast(e.message); }
    };
  });
  root.querySelectorAll('[data-hide]').forEach((b) => { b.onclick = () => { hidden.add(b.dataset.hide); b.closest('.suggest').remove(); }; });
}
const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

function leftbarHTML() {
  const t = me.tapeout;
  const item = (view, icon, label, cls = '') => `<button class="lb-item ${cls}" data-view="${view}"><span class="lb-icon">${icon}</span>${label}</button>`;
  return `<button class="lb-item" data-user="${esc(me.username)}"><span class="avatar">${face(me)}</span><span>${esc(me.displayName)}${t?.vip ? ' <b class="badge vip">VIP</b>' : ''}</span></button>
    ${item('home', '🏠', 'Home')}${item('start', '👋', 'Start here')}${item('messages', '💬', 'Messages' + (unread + dmRequests ? ` <b class="badge count">${unread + dmRequests}</b>` : ''))}${item('search', '🔍', 'Find people')}${item('communities', '👪', 'Communities')}${item('explore', '🧭', 'Explore TapeOut')}${item('settings', '⚙️', 'Settings')}
    <hr><h4>Communities</h4>${SPACES.map((sp) => `<button class="lb-item" data-space="${sp.slug}"><span class="lb-icon space-mini" style="--h:${sp.hue}">${sp.emoji}</span>${esc(sp.name)}</button>`).join('')}
    <hr><h4>Your TapeOut</h4>${t?.circuit ? `<button class="lb-item" data-tape="${esc(t.circuit.name)}"><span class="lb-icon chip-icon">⛓</span>${esc(t.circuit.label)}</button>` : ''}${t ? item('lounge', '🌙', 'Onchain VIP Lounge') + item('inbox', '📮', 'Circuit inbox') : item('settings', '🔗', 'Link your TapeOut wallet')}
    <p class="lb-foot"><button class="textlink" id="about">About Khasi</button> · <a class="textlink" href="https://github.com/TapeOutProtocol/TapeKit" target="_blank" rel="noopener">Built on TapeKit</a> · X Layer</p>`;
}
async function rightbarHTML(version) {
  const users = (await getSuggestions()).filter((u) => !hidden.has(u.username)).slice(0, 4);
  if (version !== routeID) return null;
  const spaces = (await loadSpaces().catch(() => [])).filter((x) => !x.joined).slice(0, 3);
  if (version !== routeID) return null;
  const spaceBox = spaces.length ? `<div class="rb-head"><h3>Communities for you</h3><button class="textlink" data-view="communities">See all</button></div>${spaces.map((sp) => `<div class="suggest"><button class="lb-icon space-mini big" data-space="${sp.slug}" style="--h:${sp.hue}">${sp.emoji}</button><div><button class="post-name" data-space="${sp.slug}">${esc(sp.name)}</button><small class="handle"><b data-members="${sp.slug}">${sp.members}</b> members</small><div class="suggest-btns one">${joinBtn(sp)}</div></div></div>`).join('')}<hr>` : '';
  return spaceBox + `<div class="rb-head"><h3>People to follow</h3><button class="textlink" data-view="search">See all</button></div>${users.length ? users.map((u) => `<div class="suggest"><button class="avatar big-ish" data-user="${esc(u.username)}">${face(u)}</button><div><button class="post-name" data-user="${esc(u.username)}">${esc(u.displayName)}</button><small class="handle">${u.tapeout?.circuit ? '⛓ ' + esc(u.tapeout.circuit.label) : '@' + esc(u.username)}${u.tapeout?.vip ? ' · VIP' : ''}</small><div class="suggest-btns"><button class="btn" data-follow="${esc(u.username)}">Follow</button><button class="btn secondary" data-hide="${esc(u.username)}">Remove</button></div></div></div>`).join('') : '<p class="service-note">You’re following everyone. Invite friends to Khasi!</p>'}
    <hr><div class="rb-head"><h3>TapeOut communities</h3><button class="textlink" data-view="explore">Explore</button></div><p class="service-note">Every TapeOut processor on X Layer has a community here. Join the conversation; holders get a ⛓ badge.</p><hr><div class="rb-head"><h3>TapeOut status</h3><button class="textlink" data-view="status">Check</button></div><p class="service-note">Live safety checks of TapeOut’s contracts on X Layer.</p>`;
}
// Bring public posts from TapeOut's onchain Square (X Layer) into the For you feed, in time order.
async function mergeOnchain(version) {
  try {
    const r = await khasi.loadMailbox(boardEndpoint('square'), { limit: 20, muted });
    if (version !== routeID || !$('#feed')) return;
    const mirrored = new Set($$('#feed .onchain-tag').map((a) => a.closest('.post')?.querySelector('.post-body')?.textContent || ''));
    const items = r.items.filter((m) => m.content?.status === 'ok' && !mirrored.has(m.content.body));
    if (!items.length) return;
    if ($('#feed .empty')) $('#feed').innerHTML = '';
    for (const m of items) {
      const html = `<div class="onchain-wrap" data-time="${m.timestamp}"><div class="onchain-label">⛓ From the onchain Square · stored by TapeOut on X Layer</div>${postHTML(m, { showActions: false })}</div>`;
      const after = [...$$('#feed > [data-time]')].find((el) => Number(el.dataset.time) < m.timestamp);
      if (after) after.insertAdjacentHTML('beforebegin', html); else $('#feed').insertAdjacentHTML('beforeend', html);
    }
    bind(); bindPosts($('#feed'));
  } catch { /* the onchain Square is optional in the feed */ }
}
async function loadSocialFeed(path, version, before, render = socialPostHTML) {
  try {
    const r = await api('GET', path + (before ? `${path.includes('?') ? '&' : '?'}before=${before}` : ''));
    if (version !== routeID) return;
    const html = r.posts.map((p) => render(p)).join('');
    if (!before) $('#feed').innerHTML = html || `<div class="empty"><h3>Nothing here yet.</h3><p>${path.includes('following') ? 'Follow people to see their posts here.' : path.includes('scope=communities') ? 'Join a community to see its posts here. <button class="textlink" data-view="communities">Browse communities</button>' : path.includes('vip') ? 'No posts from VIP holders yet.' : path.includes('kind=comments') ? 'No comments yet.' : 'Be the first to post.'}</p></div>`;
    else $('#feed').insertAdjacentHTML('beforeend', html);
    const last = r.posts[r.posts.length - 1];
    $('#older').innerHTML = r.posts.length >= 30 ? '<button class="btn secondary" id="load-older" style="margin-top:18px">Older posts ↓</button>' : '';
    if ($('#load-older')) $('#load-older').onclick = () => loadSocialFeed(path, version, last.id, render);
    bindComments($('#feed')); bind();
  } catch (e) { if (version === routeID) $('#feed').innerHTML = `<div class="info-box">${esc(e.message)}</div>`; }
}

async function postPage(id, version) {
  app.innerHTML = '<section class="page"><p class="page-intro">Loading post…</p></section>';
  const r = await api('GET', `/api/posts/${encodeURIComponent(id)}`);
  if (version !== routeID) return;
  const p = r.post;
  const head = p.parentId && !p.deleted
    ? `<div class="info-box parent-note">This is a comment. <button class="textlink" data-open="${p.parentId}">See the post it’s on ›</button></div><div class="post fb">${commentHTML(p)}</div>`
    : `<div class="feed">${p.deleted ? '<div class="empty"><h3>This post was deleted.</h3></div>' : socialPostHTML(p, { link: false })}</div>`;
  const n = r.replies.length;
  app.innerHTML = `<section class="page narrow"><button class="textbtn" id="back">← Back</button>${head}
    <div class="form-panel comments-panel"><h2 class="comments-title">Comments <span id="c-count">${n ? n : ''}</span></h2>
    <div id="replies" class="comments">${n ? r.replies.map(commentHTML).join('') : '<p class="page-intro" id="no-comments">No comments yet. Be the first.</p>'}</div>
    ${me && !p.deleted ? `<form class="comment-form" id="comment-form"><span class="avatar small">${face(me)}</span><textarea name="body" rows="1" maxlength="1000" placeholder="Write a comment…" required></textarea><button class="btn">Post</button></form>` : !me ? '<div class="info-box"><button class="textbtn" data-view="login">Log in</button> to comment.</div>' : ''}</div></section>`;
  $('#back').onclick = () => history.back();
  bind(); bindPosts(app); bindComments($('#replies'));
  const f = $('#comment-form');
  if (f) {
    const box = f.elements.body;
    box.oninput = () => { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 180) + 'px'; };
    box.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const body = box.value.trim();
      if (!body) return;
      const btn = f.querySelector('button'); btn.disabled = true;
      try {
        const { post } = await api('POST', '/api/posts', { body, parentId: p.id });
        if ($('#no-comments')) $('#no-comments').remove();
        $('#replies').insertAdjacentHTML('beforeend', commentHTML(post));
        bindComments($('#replies').lastElementChild.parentElement);
        const total = $('#replies').querySelectorAll('.comment').length;
        $('#c-count').textContent = total;
        const counts = app.querySelector(`.post[data-post="${p.id}"] .post-counts`);
        if (counts) { counts.hidden = false; const b = counts.querySelector('[data-open]'); if (b) b.textContent = `${total} ${total === 1 ? 'comment' : 'comments'}`; }
        box.value = ''; box.oninput();
      } catch (err) { toast(err.message); } finally { btn.disabled = false; }
    };
  }
}

async function userPage(username, version) {
  app.innerHTML = '<section class="page"><p class="page-intro">Loading profile…</p></section>';
  const { user: u } = await api('GET', `/api/users/${encodeURIComponent(username)}`);
  if (version !== routeID) return;
  app.innerHTML = `<section class="page narrow"><div class="form-panel profile-card"><div class="profile-top">${u.isMe ? `<button class="avatar big" data-view="settings" title="Change your photo">${face(u)}</button>` : `<span class="avatar big" aria-hidden="true">${face(u)}</span>`}<div class="profile-actions">${u.isMe ? '<button class="btn secondary" data-view="settings">Edit profile</button>' : me ? `<button class="btn ${u.isFollowing ? 'secondary' : ''}" id="follow">${u.isFollowing ? 'Following' : u.followsYou ? 'Follow back' : 'Follow'}</button><button class="btn secondary" data-dm="${esc(u.username)}">Message</button>` : '<button class="btn" data-view="login">Log in to follow</button>'}</div></div><h1 class="profile-name">${esc(u.displayName)}</h1><p class="handle">@${esc(u.username)}${u.followsYou ? ' <span class="chip">Follows you</span>' : ''}</p><p class="profile-badges">${teamBadge(u, true)}${badgesHTML(u.tapeout)}${u.tapeout ? ` <span class="handle">· ${u.tapeout.circuits} TapeOut circuit(s)</span>` : ''}${u.founder ? ` <span class="chip founder-chip">Founding #${u.founder}</span>` : ''}${u.trusted ? ' <span class="chip trusted-chip">✓ Trusted by chip</span>' : ''}${u.muted ? ' <span class="chip muted-chip">Muted by reports</span>' : ''}</p><p class="chip-links"><button class="textlink" id="chip-view">How the Trust Chip sees @${esc(u.username)} →</button>${me && !u.isMe ? ' · <button class="textlink" id="report">Report</button>' : ''}</p>${u.bio ? `<p class="post-body">${esc(u.bio)}</p>` : ''}<div class="profile-stats"><span><b>${u.posts}</b> posts</span><span><b>${u.comments || 0}</b> comments</span><button class="stat-link" data-list="followers"><b id="followers">${u.followers}</b> followers</button><button class="stat-link" data-list="following"><b>${u.following}</b> following</button><span class="handle">Joined ${new Date(u.joined * 1000).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</span></div></div><div class="feed-tabs profile-tabs"><button class="filter active" data-ptab="posts">Posts</button><button class="filter" data-ptab="comments">Comments</button></div><div id="feed" class="feed"><p class="page-intro">Loading posts…</p></div><div id="older"></div></section>`;
  bind();
  $$('[data-dm]').forEach((b) => { b.onclick = () => navigate('messages=' + b.dataset.dm); });
  if ($('#follow')) $('#follow').onclick = async () => {
    const b = $('#follow'), on = b.textContent !== 'Following';
    try { await api('POST', `/api/users/${encodeURIComponent(u.username)}/follow`, { follow: on }); b.textContent = on ? 'Following' : u.followsYou ? 'Follow back' : 'Follow'; b.classList.toggle('secondary', on); $('#followers').textContent = Number($('#followers').textContent) + (on ? 1 : -1); } catch (e) { toast(e.message); }
  };
  $$('[data-list]').forEach((b) => { b.onclick = () => followList(u, b.dataset.list); });
  $('#chip-view').onclick = () => trustPanel(u);
  if ($('#report')) $('#report').onclick = () => reportDialog(u);
  const base = `/api/users/${encodeURIComponent(u.username)}/posts`;
  $$('[data-ptab]').forEach((b) => {
    b.onclick = () => {
      $$('[data-ptab]').forEach((x) => x.classList.toggle('active', x === b));
      $('#feed').innerHTML = '<p class="page-intro">Loading…</p>'; $('#older').innerHTML = '';
      if (b.dataset.ptab === 'comments') loadSocialFeed(base + '?kind=comments', version, undefined, profileCommentHTML);
      else loadSocialFeed(base, version);
    };
  });
  await loadSocialFeed(base, version);
}

// "How the Trust Chip sees @u": every input Khasi feeds the chip and every answer, and whether X Layer decided it.
async function trustPanel(u) {
  modal(`<div class="eyebrow">THE TRUST CHIP</div><h2>How the chip sees @${esc(u.username)}</h2><div id="trust-body"><p>Asking the chip…</p></div>`);
  try {
    const t = await api('GET', `/api/users/${encodeURIComponent(u.username)}/trust`);
    const f = t.facts, o = t.outputs, by = t.decidedBy;
    const yes = (b, y, n) => `<b class="${b ? 'ok' : 'no'}">${b ? y : n}</b>`;
    $('#trust-body').innerHTML = `<div class="trust-grid">
      <div><small>Circuits held</small><b>${f.circuits}${f.circuits >= 15 ? '+' : ''}</b></div><div><small>Account age</small><b>${esc(f.age)}</b></div>
      <div><small>Posts and comments</small><b>${esc(f.activity)}</b></div><div><small>Followers</small><b>${esc(f.followers)}</b></div>
      <div><small>Reports (30 days)</small><b>${esc(f.reports)}</b></div><div><small>Wallet linked</small><b>${f.wallet ? 'yes' : 'no'}</b></div>
      </div><p class="trust-points">Trust points: <b>${f.points}</b> of 10</p>
      <div class="trust-out"><div>Messages reach inboxes ${yes(o.inbox, 'YES', 'NO, Requests')}</div><div>Can ask for money ${yes(o.canRequest, 'YES', 'NOT YET')}</div><div>Can post ${yes(o.canPost, 'YES', 'MUTED')}</div><div>Trusted ${yes(o.trusted, 'YES ✓', 'NOT YET')}</div></div>
      <p class="service-note">${by.onchain ? `Decided onchain by <b>${esc(by.name || 'the Trust Chip')}</b> on X Layer (block ${Number(by.block).toLocaleString()}), after checking its stored netlist is Khasi’s, byte for byte.` : by.reason === 'not-taped-out' ? 'Decided by the Trust Chip’s 172-gate netlist, run on Khasi’s server until it is taped out on X Layer.' : `X Layer didn’t answer just now, so Khasi ran the same 172-gate netlist itself.`} Someone who follows you always reaches your inbox.</p>
      <p class="service-note">Points: circuits held (1+ = 2, 3+ = 3), account age (a week+ = 1, 30 days+ = 2), posts and comments (1+ = 1, 20+ = 2), followers (5+ = 1, 20+ = 2), linked wallet (1). Inbox at 3 points, asking for money at 4 with a wallet, Trusted at 6 with no reports. 2 reports stop both; 3 reports mute posting.</p>`;
  } catch (e) { $('#trust-body').innerHTML = `<p>${esc(e.message)}</p>`; }
}
function reportDialog(u) {
  modal(`<div class="eyebrow">REPORT</div><h2>Report @${esc(u.username)}?</h2><p>Reports feed the Trust Chip. Two reports from real accounts in 30 days stop their messages reaching inboxes and stop them asking for money; three mute their posts. Reports from accounts younger than a day don’t count.</p><form id="rep-form"><label class="field full">What’s wrong? (optional)<input name="reason" maxlength="280" placeholder="Spam, scam, harassment…"></label><p id="rep-status" class="service-note" role="status"></p><button class="btn fullwidth">Send report</button></form>`);
  $('#rep-form').onsubmit = async (e) => { e.preventDefault(); try { await api('POST', `/api/users/${encodeURIComponent(u.username)}/report`, { reason: e.target.elements.reason.value }); dialog.close(); toast(`Reported @${u.username}. Thank you.`); } catch (err) { $('#rep-status').textContent = err.message; } };
}

// Followers / Following list for a profile, in the dialog. Tap a person to open their profile.
async function followList(u, kind) {
  const title = kind === 'followers' ? `People who follow ${u.isMe ? 'you' : '@' + esc(u.username)}` : `${u.isMe ? 'You follow' : '@' + esc(u.username) + ' follows'}`;
  modal(`<h2>${kind === 'followers' ? 'Followers' : 'Following'}</h2><p>${title}</p><div id="follow-list" class="row-list follow-list"><p class="page-intro">Loading…</p></div>`);
  try {
    const r = await api('GET', `/api/users/${encodeURIComponent(u.username)}/${kind}`);
    const box = $('#follow-list');
    if (!box) return;
    if (!r.users.length) { box.innerHTML = `<p class="page-intro">${kind === 'followers' ? (u.isMe ? 'No followers yet. Post something and share your profile!' : 'No followers yet.') : (u.isMe ? 'You don’t follow anyone yet.' : 'Not following anyone yet.')}</p>`; return; }
    box.innerHTML = r.users.map((x) => `<div class="follow-row">${rowHTML(x, x.bio ? esc(x.bio.slice(0, 90)) : (x.tapeout?.circuit ? '⛓ ' + esc(x.tapeout.circuit.label) : 'View profile'), { data: `data-person="${esc(x.username)}"` })}${me && !x.isMe ? `<button class="btn ${x.isFollowing ? 'secondary' : ''} follow-mini" data-fl="${esc(x.username)}" data-back="${x.followsYou ? 1 : 0}">${x.isFollowing ? 'Following' : x.followsYou ? 'Follow back' : 'Follow'}</button>` : ''}</div>`).join('');
    box.querySelectorAll('[data-person]').forEach((b) => { b.onclick = () => { dialog.close(); navigate('u=' + b.dataset.person); }; });
    box.querySelectorAll('[data-fl]').forEach((b) => {
      b.onclick = async () => {
        const on = b.textContent !== 'Following';
        b.disabled = true;
        try { await api('POST', `/api/users/${encodeURIComponent(b.dataset.fl)}/follow`, { follow: on }); b.textContent = on ? 'Following' : b.dataset.back === '1' ? 'Follow back' : 'Follow'; b.classList.toggle('secondary', on); } catch (e) { toast(e.message); }
        b.disabled = false;
      };
    });
  } catch (e) { const box = $('#follow-list'); if (box) box.innerHTML = `<p class="page-intro">${esc(e.message)}</p>`; }
}

async function messagesPage(version) {
  if (!me) return authPage('login', version, 'messages');
  app.innerHTML = `<section class="page narrow"><div class="eyebrow"><span class="small-dot"></span> MESSAGES</div><h1>Your <em>messages.</em></h1><form class="form-panel" id="new-dm"><div class="fields"><label class="field full">Start a conversation<input name="to" placeholder="@username" required></label></div><button class="btn" style="margin-top:14px">Open chat ↗</button></form><div class="feed-tabs dm-tabs"><button class="filter active" data-dmtab="chats">Chats</button><button class="filter" data-dmtab="requests">Requests <b class="badge count" id="req-count" hidden></b></button></div><div id="convos" class="feed"><p class="page-intro">Loading…</p></div></section>`;
  bind();
  $('#new-dm').onsubmit = (e) => { e.preventDefault(); const to = e.target.elements.to.value.trim().replace(/^@/, ''); if (to) navigate('messages=' + to); };
  const r = await api('GET', '/api/messages');
  if (version !== routeID) return;
  const reqs = r.conversations.filter((c) => c.request), chats = r.conversations.filter((c) => !c.request);
  if (reqs.length) { $('#req-count').hidden = false; $('#req-count').textContent = reqs.length; }
  const draw = (tab) => {
    const list = tab === 'requests' ? reqs : chats;
    $('#convos').innerHTML = (tab === 'requests' ? '<p class="service-note dm-note">Messages from people you don’t follow wait here. They can’t tell you’ve seen them until you accept.</p>' : '') + (list.length ? `<div class="row-list">${list.map((c) => rowHTML(c.user, `${c.last.mine ? '<span class="row-you">You:</span> ' : ''}${esc(c.last.body.slice(0, 140))}`, { time: timeAgo(c.last.createdAt), unread: c.unread, data: `data-chat="${esc(c.user.username)}"` })).join('')}</div>` : tab === 'requests' ? '<div class="empty"><h3>No message requests.</h3><p>When someone you don’t follow messages you, it shows up here first.</p></div>' : '<div class="empty"><h3>No messages yet.</h3><p>Open someone’s profile and tap Message.</p></div>');
    $$('[data-chat]').forEach((x) => { x.onclick = () => navigate('messages=' + x.dataset.chat); });
  };
  $$('[data-dmtab]').forEach((x) => { x.onclick = () => { $$('[data-dmtab]').forEach((y) => y.classList.toggle('active', y === x)); draw(x.dataset.dmtab); }; });
  draw(sessionStorage.getItem('khasi-dmtab') === 'requests' && reqs.length ? 'requests' : 'chats');
  if (sessionStorage.getItem('khasi-dmtab') === 'requests' && reqs.length) $$('[data-dmtab]').forEach((y) => y.classList.toggle('active', y.dataset.dmtab === 'requests'));
  sessionStorage.removeItem('khasi-dmtab');
}
// ---------- chat: text, photos and X Layer payments ----------
async function chatImage(file) {
  // Shrinks a photo to at most 1600px on its long side so it uploads quickly (the server takes up to 700 KB).
  if (file.size > 25 * 1024 * 1024) throw Error('That file is too large.');
  const bmp = await createImageBitmap(file).catch(() => { throw Error('That file is not a photo Khasi can read.'); });
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const encode = (type, q) => new Promise((r) => canvas.toBlob(r, type, q));
  for (const q of [0.85, 0.75, 0.6, 0.45]) {
    let blob = await encode('image/webp', q);
    if (!blob || blob.type !== 'image/webp') blob = await encode('image/jpeg', q);
    if (blob && blob.size <= 690 * 1024) return blob;
  }
  throw Error('That photo is too detailed to send. Try a smaller one.');
}
function parseUnits(text, decimals) {
  const t = String(text).trim();
  if (!/^\d+(\.\d+)?$/.test(t)) throw Error('Enter an amount like 5 or 0.25.');
  const [w, f = ''] = t.split('.');
  if (f.length > decimals) throw Error(`That token has only ${decimals} decimal places.`);
  const v = BigInt(w) * 10n ** BigInt(decimals) + BigInt((f + '0'.repeat(decimals)).slice(0, decimals) || '0');
  if (v <= 0n) throw Error('Enter an amount above zero.');
  return v;
}
const word32 = (v) => BigInt(v).toString(16).padStart(64, '0');
const formatOKB = (wei) => { const s = (Number(wei) / 1e18).toFixed(6).replace(/0+$/, '').replace(/\.$/, ''); return (s === '0' && wei > 0n ? '<0.000001' : s) + ' OKB'; };
async function xlayerCall(method, params, nodes = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com']) {
  for (const url of nodes) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      const j = await r.json();
      if (j.error) { const e = Error(j.error.message || 'reverted'); e.rpc = true; e.data = j.error.data; throw e; }
      return j.result;
    } catch (e) { if (e.rpc) throw e; }
  }
  throw Error('X Layer is not answering right now. Try again in a moment.');
}
function chatBubble(m, other) {
  const time = `<small>${esc(timeAgo(m.createdAt))}</small>`;
  if (m.kind === 'image') return `<div class="bubble photo ${m.mine ? 'mine' : ''}"><button class="photo-open" data-photo="${esc(m.image)}" aria-label="Open photo"><img src="${esc(m.image)}" alt="Photo" loading="lazy"></button>${m.body ? `<p>${linkifyTape(m.body)}</p>` : ''}${time}</div>`;
  if (m.kind === 'payment' && m.payment) {
    const p = m.payment;
    return `<div class="bubble pay ${m.mine ? 'mine' : ''} ${p.network === 'testnet' ? 'test' : ''}"><div class="pay-top"><span class="pay-icon">💸</span>${p.network === 'testnet' ? '<b class="test-tag">TEST</b>' : ''}<span>${m.mine ? `You sent @${esc(other.username)}` : `@${esc(other.username)} sent you`}</span></div><div class="pay-amount">${esc(p.display)} <span>${p.network === 'testnet' ? 'test ' : ''}${esc(p.symbol)}</span></div>${m.body ? `<p>${esc(m.body)}</p>` : ''}${p.network === 'testnet' ? `<a class="pay-proof" href="${TESTNET_EXPLORER}/tx/${esc(p.tx)}" target="_blank" rel="noopener">✓ Verified on X Layer testnet ↗</a>` : `<a class="pay-proof" href="${EXPLORER}/tx/${esc(p.tx)}" target="_blank" rel="noopener">✓ Verified on X Layer ↗</a>`}${time}</div>`;
  }
  if (m.kind === 'payreq' && m.payreq) {
    const q = m.payreq, test = q.network === 'testnet';
    return `<div class="bubble pay req ${m.mine ? 'mine' : ''} ${test ? 'test' : ''}"><div class="pay-top"><span class="pay-icon">🧾</span>${test ? '<b class="test-tag">TEST</b>' : ''}<span>${m.mine ? `You asked @${esc(other.username)} for` : `@${esc(other.username)} is asking for`}</span></div><div class="pay-amount">${esc(q.amount)} <span>${test ? 'test ' : ''}${esc(q.symbol)}</span></div>${m.body ? `<p>${esc(m.body)}</p>` : ''}${m.mine ? '<small class="pay-proof">Nothing moves until they pay.</small>' : `<button class="btn pay-req-btn" data-payreq="${m.id}">Pay ${esc(q.amount)} ${test ? 'test ' : ''}${esc(q.symbol)}</button>`}${time}</div>`;
  }
  return `<div class="bubble ${m.mine ? 'mine' : ''}"><p>${linkifyTape(m.body)}</p>${time}</div>`;
}
async function threadPage(username, version) {
  if (!me) return authPage('login', version, 'messages=' + username);
  app.innerHTML = '<section class="page"><p class="page-intro">Opening chat…</p></section>';
  const r = await api('GET', `/api/messages/${encodeURIComponent(username)}`);
  if (version !== routeID) return;
  const other = r.user;
  let lastId = 0;
  app.innerHTML = `<section class="page narrow chat-page"><button class="textbtn" data-view="messages">← Messages</button><div class="form-panel chat-head">${authorHTML(other)}</div>${r.request ? `<div class="form-panel dm-request" id="dm-request-box"><p><b>@${esc(other.username)} wants to message you.</b> You don’t follow them yet. Accept to move this chat to your inbox, or delete the request.</p><div class="buttons"><button class="btn" id="dm-accept">Accept</button><button class="btn secondary" id="dm-decline">Delete</button><button class="btn secondary" data-user="${esc(other.username)}">View profile</button></div></div>` : ''}<div id="thread" class="thread"></div>
    <form class="form-panel composer" id="dm-form"><div class="composer-row"><textarea name="body" maxlength="1000" rows="1" placeholder="Message @${esc(other.username)}…"></textarea></div>
    <div class="composer-foot"><div class="composer-tools"><label class="tool" title="Send a photo" aria-label="Send a photo">📷<input type="file" id="dm-photo" accept="image/jpeg,image/png,image/webp" hidden></label><button type="button" class="tool" id="dm-pay" title="Send OKB or stablecoins on X Layer">💸 Pay</button><button type="button" class="tool" id="dm-request" title="Ask them to pay you">🧾 Request</button></div><button class="btn" type="submit">Send ↗</button></div>
    <small class="composer-note">Messages and photos are private between you two on Khasi. Payments go wallet to wallet on X Layer. Want to practise first? <a class="textlink" href="${TESTNET_FAUCET}" target="_blank" rel="noopener">Get free test OKB ↗</a> then turn on Test money in Pay.</small></form></section>`;
  bind(); bindPosts(app);
  const thread = $('#thread');
  const bindThread = () => {
    thread.querySelectorAll('[data-photo]').forEach((b) => { b.onclick = () => modal(`<img class="photo-full" src="${esc(b.dataset.photo)}" alt="Photo">`); });
    bind();
  };
  const seen = new Map();
  let lastMsg = null;
  // Seen ✓✓ under my newest message once they've opened the chat; "…is typing" while they type to me.
  const live = (x) => {
    if (!x) return;
    const atBottom = thread.scrollHeight - thread.clientHeight - thread.scrollTop < 60;
    $$('#thread .seen-tag, #thread .typing-ind').forEach((el) => el.remove());
    if (lastMsg && lastMsg.mine) thread.insertAdjacentHTML('beforeend', x.seenUpTo >= lastMsg.id ? `<div class="seen-tag seen">Seen ✓✓${x.seenAt ? ' · ' + esc(timeAgo(x.seenAt)) : ''}</div>` : '<div class="seen-tag">Sent ✓</div>');
    if (x.typing) thread.insertAdjacentHTML('beforeend', `<div class="typing-ind"><span class="typing-dots"><i></i><i></i><i></i></span> @${esc(other.username)} is typing…</div>`);
    if (atBottom) thread.scrollTop = thread.scrollHeight;
  };
  const add = (list) => {
    list = list.filter((m) => !seen.has(m.id)); // a message can arrive from both the send and a refresh
    if (!list.length) return;
    list.forEach((m) => seen.set(m.id, m));
    if ($('#no-msgs')) $('#no-msgs').remove();
    $$('#thread .seen-tag, #thread .typing-ind').forEach((x) => x.remove());
    thread.insertAdjacentHTML('beforeend', list.map((m) => chatBubble(m, other)).join(''));
    lastId = list[list.length - 1].id;
    lastMsg = list[list.length - 1];
    bindThread();
    const down = () => { thread.scrollTop = thread.scrollHeight; };
    down(); requestAnimationFrame(down); setTimeout(down, 300); thread.querySelectorAll('img').forEach((i) => { if (!i.complete) i.addEventListener('load', down, { once: true }); });
  };
  add(r.messages);
  live(r);
  if (!r.messages.length) thread.innerHTML = '<p class="page-intro" id="no-msgs">Say hi 👋</p>';
  const form = $('#dm-form');
  const box = form.elements.body;
  let typedAt = 0;
  box.oninput = () => {
    box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 160) + 'px';
    // Tell the other person we're typing, at most every 3 seconds.
    if (box.value.trim() && Date.now() - typedAt > 3000) { typedAt = Date.now(); api('POST', `/api/messages/${encodeURIComponent(other.username)}/typing`).catch(() => {}); }
  };
  box.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = box.value;
    if (!body.trim()) return;
    try { const { message, chip } = await api('POST', `/api/messages/${encodeURIComponent(other.username)}`, { body }); box.value = ''; box.oninput(); add([message]); if (chip && !chip.inbox) toast(`The Trust Chip sent this to @${other.username}’s Requests. They’ll see it there and can accept.`); } catch (err) { toast(err.message); }
  };
  $('#dm-photo').onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      toast('Sending your photo…');
      const blob = await chatImage(file);
      const caption = box.value.trim();
      const res = await fetch(`/api/messages/${encodeURIComponent(other.username)}/photo${caption ? '?caption=' + encodeURIComponent(caption) : ''}`, { method: 'POST', headers: { 'content-type': blob.type }, body: blob, credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Error(data.error || 'The photo could not be sent.');
      box.value = ''; box.oninput(); add([data.message]);
    } catch (err) { toast(err.message || 'The photo could not be sent.'); }
  };
  $('#dm-pay').onclick = () => payDialog(other, r, (m) => add([m]));
  $('#dm-request').onclick = () => requestDialog(other, r, (m) => add([m]));
  if ($('#dm-accept')) {
    $('#dm-accept').onclick = async () => { try { await api('POST', `/api/messages/${encodeURIComponent(other.username)}/accept`); $('#dm-request-box').remove(); toast(`Chat with @${other.username} moved to your inbox.`); } catch (e) { toast(e.message); } };
    $('#dm-decline').onclick = async () => { try { await api('POST', `/api/messages/${encodeURIComponent(other.username)}/decline`); toast('Request deleted.'); sessionStorage.setItem('khasi-dmtab', 'requests'); navigate('messages'); } catch (e) { toast(e.message); } };
  }
  thread.addEventListener('click', (e) => {
    const b = e.target.closest('[data-payreq]'); if (!b) return;
    const m = seen.get(Number(b.dataset.payreq)); if (m) payDialog(other, r, (x) => add([x]), m.payreq);
  });
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    if (version !== routeID) return clearInterval(pollTimer);
    try { const n = await api('GET', `/api/messages/${encodeURIComponent(other.username)}?after=${lastId}`); if (version === routeID) { add(n.messages); live(n); } } catch { /* retry next tick */ }
  }, 3000);
}
function payDialog(other, info, done, prefill = null) {
  if (!info.payTo) { modal(`<div class="eyebrow">PAY ON X LAYER</div><h2>@${esc(other.username)} can’t receive yet.</h2><p>Payments go straight to a wallet that person has proved is theirs. @${esc(other.username)} hasn’t linked one. Ask them to open Settings and link their wallet.</p>`); return; }
  if (!me.wallet) { modal(`<div class="eyebrow">PAY ON X LAYER</div><h2>Link your wallet first.</h2><p>Payments are sent from your own wallet, and Khasi shows them in the chat only after checking X Layer. Link the wallet you’ll pay from in Settings.</p><button class="btn fullwidth" data-view="settings">Open Settings ↗</button>`); bind(); return; }
  const main = info.tokens || [], testList = info.testTokens || main.filter((t) => !t.address);
  let tokens = main;
  modal(`<div class="eyebrow">PAY ON X LAYER</div><h2>Send to @${esc(other.username)}</h2>
    <p>To their linked wallet <span class="break mono">${esc(info.payTo)}</span>. It goes straight from your wallet to theirs: Khasi never holds the money. Payments on a blockchain can’t be undone.</p>
    <form id="pay-form"><label class="test-switch"><input type="checkbox" name="test"> <span><b>Test money</b> · free test OKB and USDC on X Layer testnet, nothing real moves. <a class="textlink" href="${TESTNET_FAUCET}" target="_blank" rel="noopener">Get test tokens ↗</a></span></label><div class="fields"><label class="field">Token<select name="token">${tokens.map((t, i) => `<option value="${i}">${esc(t.symbol)}</option>`).join('')}</select></label><label class="field">Amount<input name="amount" inputmode="decimal" placeholder="0.00" autocomplete="off" required></label><label class="field full">Note (optional)<input name="note" maxlength="280" placeholder="What’s it for?"></label></div>
    <p id="pay-status" class="service-note" role="status"></p><button class="btn fullwidth" id="pay-go">Review in your wallet ↗</button></form>`);
  const f = $('#pay-form'), status = (t) => { $('#pay-status').textContent = t; };
  const sel = f.elements.token;
  const label = () => { const t = tokens[Number(sel.value)]; $('#pay-go').textContent = f.elements.test.checked ? `Send test ${t.symbol} in your wallet ↗` : 'Review in your wallet ↗'; };
  f.elements.test.onchange = () => {
    const on = f.elements.test.checked, prev = tokens[Number(sel.value)]?.symbol;
    tokens = on ? testList : main;
    sel.innerHTML = tokens.map((t, i) => `<option value="${i}">${on ? 'test ' : ''}${esc(t.symbol)}</option>`).join('');
    sel.value = String(Math.max(0, tokens.findIndex((t) => t.symbol === prev)));
    label();
  };
  sel.onchange = label;
  if (prefill) {
    if (prefill.network === 'testnet') { f.elements.test.checked = true; f.elements.test.onchange(); }
    const i = tokens.findIndex((t) => t.symbol === prefill.symbol); if (i >= 0) sel.value = String(i);
    f.elements.amount.value = prefill.amount; label();
  }
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#pay-go');
    const test = f.elements.test.checked;
    const token = tokens[Number(f.elements.token.value)];
    btn.disabled = true;
    try {
      const amount = parseUnits(f.elements.amount.value, token.decimals);
      if (!address) { status('Connect your wallet, then press the button again.'); walletOptions(); return; }
      if (lower(address) !== lower(me.wallet)) throw Error(`Your wallet is on ${short(address)}, but your linked wallet is ${short(me.wallet)}. Switch accounts in your wallet.`);
      status(test ? 'Switching to X Layer testnet…' : 'Switching to X Layer…');
      if (test) await testnetOK(); else await chainOK();
      const tx = token.address ? { from: address, to: token.address, data: '0xa9059cbb' + word32(info.payTo) + word32(amount) } : { from: address, to: info.payTo, value: '0x' + amount.toString(16) };
      status('Checking your balance…');
      // Say exactly what's missing: the token itself, or OKB for gas.
      const nodes = test ? TESTNET_NODES : undefined;
      const fmt = (v, d) => (Number(v) / 10 ** d).toLocaleString(undefined, { maximumFractionDigits: 6 });
      const gasBal = BigInt(await xlayerCall('eth_getBalance', [address, 'latest'], nodes));
      if (token.address) {
        const have = BigInt(await xlayerCall('eth_call', [{ to: token.address, data: '0x70a08231' + word32(address) }, 'latest'], nodes));
        if (have < amount) throw Error(test ? `Your wallet has ${fmt(have, token.decimals)} test ${token.symbol}. Get free test USDC at faucet.circle.com (choose X Layer Testnet and paste ${short(address)}), then try again.` : `Your wallet has ${fmt(have, token.decimals)} ${token.symbol} on X Layer, less than ${f.elements.amount.value}.`);
      }
      if (gasBal === 0n) throw Error(test ? 'Your wallet needs a little test OKB for gas. Get it free from the X Layer faucet.' : 'Your wallet needs a little OKB on X Layer for gas.');
      // Work out gas and fee ourselves and give them to the wallet, so it never has to guess
      // (OKX Wallet otherwise can show "Network fee estimation unsuccessful").
      let gas;
      try { gas = BigInt(await xlayerCall('eth_estimateGas', [tx], nodes)) * 13n / 10n; }
      catch { throw Error(test ? 'X Layer testnet says this would fail. Check your test balance, then try again.' : `X Layer says this would fail. Check that you have ${f.elements.amount.value} ${token.symbol} plus a little OKB for gas.`); }
      const gasPrice = BigInt(await xlayerCall('eth_gasPrice', [], nodes)) * 12n / 10n;
      if (!token.address && gasBal < amount + gas * gasPrice) throw Error(`Your wallet has ${fmt(gasBal, 18)} ${test ? 'test ' : ''}OKB. Sending ${f.elements.amount.value} plus the gas fee needs a little more. Try a slightly smaller amount.`);
      tx.gas = '0x' + gas.toString(16); tx.gasPrice = '0x' + gasPrice.toString(16);
      status('Confirm the payment in your wallet…');
      const hash = await injected.request({ method: 'eth_sendTransaction', params: [tx] });
      status('Sent. Waiting for X Layer to confirm…');
      let receipt = null;
      for (let i = 0; i < 180 && !receipt; i++) { await new Promise((res) => setTimeout(res, i ? 1000 : 600)); receipt = test ? await xlayerCall('eth_getTransactionReceipt', [hash], TESTNET_NODES).catch(() => null) : await khasi.receipt(hash); }
      if (!receipt) throw Error(`Still confirming. Your transaction is ${hash}.`);
      if (receipt.status !== '0x1') throw Error('The payment failed on X Layer. No money moved except gas.');
      status('Confirmed. Adding it to the chat…');
      let message = null;
      for (let i = 0; i < 20 && !message; i++) {
        try { message = (await api('POST', `/api/messages/${encodeURIComponent(other.username)}/payment`, { tx: hash, note: f.elements.note.value, ...(test ? { network: 'testnet' } : {}) })).message; }
        catch (err) { if (err.status !== 409 || /already/.test(err.message)) throw err; status('Confirmed on X Layer. Khasi is double-checking it on a second node…'); await new Promise((res) => setTimeout(res, 1500)); }
      }
      if (!message) throw Error(`Your payment went through (${hash}), but Khasi couldn’t show it in the chat yet. Reload in a minute.`);
      dialog.close(); done(message); toast(`Sent ${message.payment.display} ${test ? 'test ' : ''}${message.payment.symbol} to @${other.username}.`);
    } catch (err) { status(errorText(err)); }
    finally { if (btn.isConnected) btn.disabled = false; }
  };
}

function requestDialog(other, info, done) {
  if (!me.wallet) { modal(`<div class="eyebrow">REQUEST ON X LAYER</div><h2>Link your wallet first.</h2><p>So @${esc(other.username)} knows where to pay, link the wallet you want to be paid in. You only do this once.</p><button class="btn fullwidth" data-view="settings">Open Settings ↗</button>`); bind(); return; }
  const main = info.tokens || [], testList = info.testTokens || main.filter((t) => !t.address);
  modal(`<div class="eyebrow">REQUEST ON X LAYER</div><h2>Ask @${esc(other.username)} to pay you</h2><p>They get a card in this chat with a Pay button. Nothing moves until they pay, from their wallet to yours.</p>
    <form id="req-form"><label class="test-switch"><input type="checkbox" name="test"> <span><b>Test money</b> · ask for free test OKB or USDC on X Layer testnet.</span></label><div class="fields"><label class="field">Token<select name="token">${main.map((t) => `<option>${esc(t.symbol)}</option>`).join('')}</select></label><label class="field">Amount<input name="amount" inputmode="decimal" placeholder="0.00" autocomplete="off" required></label><label class="field full">What’s it for? (optional)<input name="note" maxlength="280" placeholder="Lunch, tickets…"></label></div>
    <p id="req-status" class="service-note" role="status"></p><button class="btn fullwidth" id="req-go">Send request</button></form>`);
  const f = $('#req-form');
  f.elements.test.onchange = () => { const list = f.elements.test.checked ? testList : main; f.elements.token.innerHTML = list.map((t) => `<option value="${esc(t.symbol)}">${f.elements.test.checked ? 'test ' : ''}${esc(t.symbol)}</option>`).join(''); };
  f.onsubmit = async (e) => {
    e.preventDefault(); const btn = $('#req-go'); btn.disabled = true;
    try {
      const d = { symbol: f.elements.token.value.replace(/^test /, ''), amount: f.elements.amount.value.trim(), note: f.elements.note.value, ...(f.elements.test.checked ? { network: 'testnet' } : {}) };
      const m = (await api('POST', `/api/messages/${encodeURIComponent(other.username)}/request`, d)).message;
      dialog.close(); done(m); toast(`Asked @${other.username} for ${d.amount} ${d.network ? 'test ' : ''}${d.symbol}.`);
    } catch (err) { $('#req-status').textContent = err.message; } finally { if (btn.isConnected) btn.disabled = false; }
  };
}

async function doLogin(e, statusId) {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target)), btn = e.submitter;
  btn.disabled = true; $('#' + statusId).textContent = 'Logging in…';
  try { me = (await api('POST', '/api/login', d)).user; await loadMe(); toast(`Welcome back, ${me.displayName}.`); return true; }
  catch (err) { $('#' + statusId).textContent = err.message; btn.disabled = false; return false; }
  finally { if (me) route(); }
}
function authPage(mode, version, next = '') {
  const reg = mode === 'register';
  app.innerHTML = `<section class="auth"><div class="card-panel auth-card"><div class="wordmark small">khasi</div><h1>${reg ? 'Create a new account' : 'Log in to Khasi'}</h1><p class="service-note">${reg ? 'It’s quick, easy and free.' + (store.get('khasi-ref') ? ` Invited by <b>@${esc(store.get('khasi-ref'))}</b>.` : '') : 'Welcome back.'}</p><form id="auth-form"><div class="fields">
    <label class="field full">Username<input name="username" autocomplete="username" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]{3,20}" placeholder="satoshi_01"></label>
    ${reg ? '<label class="field full">Display name<input name="displayName" maxlength="40" placeholder="Your name"></label>' : ''}
    <label class="field full">Password<input name="password" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required minlength="8" maxlength="200">${reg ? '<small>At least 8 characters. Don’t reuse a password from another site.</small>' : ''}</label>
    ${reg ? '<label class="field full">Repeat password<input name="confirm" type="password" autocomplete="new-password" required minlength="8" maxlength="200"><small id="match-note"></small></label>' : ''}
  </div><button class="btn fullwidth" style="margin-top:20px" type="submit">${reg ? 'Sign up' : 'Log in'}</button><p class="service-note" id="auth-status" role="status"></p></form><hr><p class="service-note center">${reg ? 'Already have an account? <button class="textlink" data-view="login">Log in</button>' : '<button class="btn create" data-view="register">Create new account</button>'}</p></div></section>`;
  bind();
  const form = $('#auth-form');
  if (reg) {
    const check = () => { const a = form.elements.password.value, b = form.elements.confirm.value; const ok = !b || a === b; form.elements.confirm.setCustomValidity(ok ? '' : 'Passwords don’t match.'); $('#match-note').textContent = b ? (ok ? '✓ Passwords match' : 'Passwords don’t match') : ''; $('#match-note').className = ok ? 'ok' : 'bad'; };
    form.elements.password.oninput = check; form.elements.confirm.oninput = check;
  }
  form.onsubmit = async (e) => {
    if (!reg) { e.preventDefault(); if (await doLogin(e, 'auth-status')) navigate(next || 'home'); return; }
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target)), btn = e.submitter;
    if (d.password !== d.confirm) { $('#auth-status').textContent = 'Passwords don’t match.'; return; }
    btn.disabled = true; $('#auth-status').textContent = 'Creating your account…';
    if (store.get('khasi-ref')) d.ref = store.get('khasi-ref');
    try { me = (await api('POST', '/api/register', d)).user; try { localStorage.removeItem('khasi-ref'); } catch {} await loadMe(); toast(`Welcome to Khasi, ${me.displayName}!`); navigate(next || 'home'); route(); }
    catch (err) { $('#auth-status').textContent = err.message; btn.disabled = false; }
  };
}

/** Centre-crop an image file to a square and re-encode it (WebP, or JPEG where WebP encoding is unavailable). */
async function squareImage(file, size) {
  if (file.size > 20 * 1024 * 1024) throw Error('That file is too large.');
  const bmp = await createImageBitmap(file).catch(() => { throw Error('That file is not an image Khasi can read.'); });
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  const encode = (type, q) => new Promise((r) => canvas.toBlob(r, type, q));
  let blob = await encode('image/webp', 0.85);
  if (!blob || blob.type !== 'image/webp') blob = await encode('image/jpeg', 0.85);
  if (!blob) throw Error('Could not process that image.');
  return blob;
}
async function settingsPage(version) {
  if (!me) return authPage('login', version, 'settings');
  const t = me.tapeout;
  const walletMatches = address && me.wallet && lower(address) === lower(me.wallet);
  app.innerHTML = `<section class="page"><div class="eyebrow"><span class="small-dot"></span> SETTINGS · @${esc(me.username)}</div><h1>Your <em>account.</em></h1><div class="create-layout"><div>
    <form class="form-panel" id="profile-form"><h2>Profile</h2><div class="avatar-edit"><span class="avatar big" id="avatar-preview">${face(me)}</span><div><label class="btn secondary" for="avatar-file">📷 ${me.avatar ? 'Change photo' : 'Upload photo'}</label><input type="file" id="avatar-file" accept="image/jpeg,image/png,image/webp" hidden>${me.avatar ? '<button type="button" class="textlink" id="avatar-remove">Remove photo</button>' : ''}<small class="service-note">JPEG, PNG or WebP. We crop it to a square.</small></div></div><div class="fields"><label class="field full">Display name<input name="displayName" maxlength="40" value="${esc(me.displayName)}"></label><label class="field full">Bio<textarea name="bio" maxlength="160" placeholder="Say something about yourself">${esc(me.bio)}</textarea></label></div><button class="btn" style="margin-top:18px">Save profile ↗</button></form><form class="form-panel" id="username-form"><h2>Username</h2><div class="fields"><label class="field full">@ username<input name="username" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]{3,20}" value="${esc(me.username)}"><small>${me.usernameNext && me.usernameNext * 1000 > Date.now() ? `You changed it recently. Next change: ${new Date(me.usernameNext * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.` : 'You can change it once every 30 days. Your posts, followers and badges stay with you; old links to your profile stop working.'}</small></label></div><button class="btn secondary" style="margin-top:12px">Change username</button></form>
    <form class="form-panel" id="pw-form" style="margin-top:20px"><h2>Password</h2><div class="fields"><label class="field">Current<input name="current" type="password" autocomplete="current-password" required></label><label class="field">New<input name="next" type="password" autocomplete="new-password" minlength="8" required></label><label class="field full">Repeat new password<input name="confirm" type="password" autocomplete="new-password" minlength="8" required></label></div><button class="btn secondary" style="margin-top:18px">Change password</button></form>
    <button class="wallet-option" id="logout" style="margin-top:20px">Log out</button></div>
    <aside><div class="form-panel"><h2>TapeOut identity</h2>${t ? `
      <div class="account-row"><span>Linked wallet</span><strong class="break">${esc(short(me.wallet))}</strong></div>
      <div class="account-row"><span>Circuits on X Layer</span><strong>${t.circuits}${t.vip ? ' · VIP ✦' : ''}</strong></div>
      <div class="account-row"><span>Badge</span><strong>${t.circuit ? esc(t.circuit.label) : 'Choose a circuit'}</strong></div>
      <div class="fields" style="margin-top:16px">${walletMatches && circuits.length ? `<label class="field full">Show this circuit on my posts<select id="circuit-pick">${circuits.map((c) => `<option value="${esc(c.name)}" ${t.circuit?.name === c.name ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>` : `<label class="field full">Circuit to show (.tape name)<input id="circuit-pick" placeholder="e.g. 5.2.12" value="${esc(t.circuit?.name || '')}"><small>${walletMatches ? (circuitsState === 'loading' ? 'Finding your circuits…' : 'Type any circuit your linked wallet holds.') : 'Connect your linked wallet to pick from a list.'}</small></label>`}</div>
      <button class="btn fullwidth" id="circuit-save" style="margin-top:14px">Use this circuit ↗</button>
      <button class="wallet-option" id="wallet-refresh">Recheck my circuits ↻</button><button class="wallet-option" id="wallet-unlink">Unlink wallet</button>`
      : `<p class="page-intro">Hold a TapeOut circuit? Link your wallet to get a verified circuit badge on every post, VIP at ${VIP_MIN_CIRCUITS}+ circuits, and the option to publish posts onchain.</p><p class="service-note">You’ll sign one free message to prove the wallet is yours. No transaction.</p><button class="btn fullwidth" id="wallet-link">${address ? 'Link ' + esc(short(address)) : 'Connect wallet to link'} ↗</button>`}
      <p class="service-note" id="wallet-status" role="status"></p></div></aside></div></section>`;
  bind();
  const status = (m) => { if ($('#wallet-status')) $('#wallet-status').textContent = m; };
  $('#avatar-file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      toast('Uploading your photo…');
      const blob = await squareImage(file, 320);
      const res = await fetch('/api/avatar', { method: 'POST', headers: { 'content-type': blob.type }, body: blob, credentials: 'same-origin' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Error(data.error || 'Upload failed.');
      me = data.user; accountLabel(); toast('Profile photo updated.'); route();
    } catch (err) { toast(err.message || 'That image could not be used.'); }
  };
  if ($('#avatar-remove')) $('#avatar-remove').onclick = async () => { try { me = (await api('POST', '/api/avatar/remove')).user; accountLabel(); toast('Photo removed.'); route(); } catch (err) { toast(err.message); } };
  $('#username-form').onsubmit = async (e) => { e.preventDefault(); const u = e.target.elements.username.value.trim(); if (u === me.username) return toast('That is already your username.'); if (!confirm(`Change your username to @${u}? You can only change it once every 30 days.`)) return; try { me = (await api('POST', '/api/username', { username: u })).user; toast(`You're now @${me.username}.`); accountLabel(); route(); } catch (err) { toast(err.message); } };
  $('#profile-form').onsubmit = async (e) => { e.preventDefault(); try { me = (await api('POST', '/api/profile', Object.fromEntries(new FormData(e.target)))).user; toast('Profile saved.'); accountLabel(); } catch (err) { toast(err.message); } };
  $('#pw-form').onsubmit = async (e) => { e.preventDefault(); if (e.target.elements.next.value !== e.target.elements.confirm.value) return toast('New passwords don’t match.'); try { await api('POST', '/api/password', Object.fromEntries(new FormData(e.target))); e.target.reset(); toast('Password changed. Other sessions were logged out.'); } catch (err) { toast(err.message); } };
  $('#logout').onclick = async () => { await api('POST', '/api/logout').catch(() => {}); me = null; unread = 0; accountLabel(); toast('Logged out.'); navigate('home'); };
  if ($('#wallet-link')) $('#wallet-link').onclick = async () => {
    if (!address) return walletOptions();
    const b = $('#wallet-link'); b.disabled = true;
    try {
      status('Preparing the message to sign…');
      const ch = await api('POST', '/api/wallet/challenge', { address });
      status('Sign the message in your wallet (free, no transaction)…');
      const hexMsg = '0x' + [...new TextEncoder().encode(ch.message)].map((x) => x.toString(16).padStart(2, '0')).join('');
      const signature = await injected.request({ method: 'personal_sign', params: [hexMsg, address] });
      status('Checking your circuits on X Layer…');
      me = (await api('POST', '/api/wallet/verify', { nonce: ch.nonce, signature })).user;
      toast(me.tapeout.circuits ? `Linked. ${me.tapeout.circuits} TapeOut circuit(s) found.` : 'Linked. No TapeOut circuits in this wallet yet.');
      route();
    } catch (e) { status(errorText(e)); b.disabled = false; }
  };
  if ($('#circuit-save')) $('#circuit-save').onclick = async () => { try { status('Checking you hold it…'); me = (await api('POST', '/api/wallet/circuit', { name: $('#circuit-pick').value })).user; toast(`Your badge is now ${me.tapeout.circuit.label}.`); route(); } catch (e) { status(e.message); } };
  if ($('#wallet-refresh')) $('#wallet-refresh').onclick = async () => { try { status('Rechecking…'); me = (await api('POST', '/api/wallet/refresh')).user; toast('Circuits rechecked.'); route(); } catch (e) { status(e.message); } };
  if ($('#wallet-unlink')) $('#wallet-unlink').onclick = async (e) => { if (!confirmDelete(e.target)) return; try { me = (await api('POST', '/api/wallet/unlink')).user; toast('Wallet unlinked.'); route(); } catch (err) { status(err.message); } };
}

async function searchPage(version) {
  app.innerHTML = `<section class="page narrow"><div class="eyebrow"><span class="small-dot"></span> SEARCH</div><h1>Find <em>people.</em></h1><form class="form-panel" id="search-form"><div class="fields"><label class="field full">Username, name, or a .tape name<input name="q" placeholder="satoshi · 5.2.12 · #5@2.12" required></label></div><button class="btn fullwidth" type="submit" style="margin-top:18px">Search ↗</button></form><div id="results" class="feed"></div></section>`;
  bind();
  const pre = sessionStorage.getItem('khasi-q');
  if (pre) { sessionStorage.removeItem('khasi-q'); setTimeout(() => { if (version === routeID && $('#search-form')) { $('#search-form').elements.q.value = pre; $('#search-form').requestSubmit(); } }, 0); }
  $('#search-form').onsubmit = async (e) => {
    e.preventDefault();
    const q = e.target.elements.q.value.trim();
    let tape = null;
    try { const p = parseTapeName(q); if (p.kind === 'name') tape = `${p.tokenId}.2.${p.cpu}`; else tape = q; } catch { /* not a .tape name */ }
    try {
      const r = await api('GET', '/api/search?q=' + encodeURIComponent(q.replace(/^@/, '')));
      if (version !== routeID) return;
      $('#results').innerHTML = ((tape || r.users.length) ? `<div class="row-list">${tape ? rowHTML(null, `<span class="row-name">${esc(q)}</span> · Open this TapeOut circuit on X Layer`, { data: `data-tape="${esc(tape)}"` }) : ''}${r.users.map((u) => rowHTML(u, u.bio ? esc(u.bio) : 'View profile', { data: `data-user="${esc(u.username)}"` })).join('')}</div>` : '<p class="page-intro">No one found.</p>');
      bind(); bindPosts($('#results'));
    } catch (err) { toast(err.message); }
  };
}

function onchainTabs(active) {
  return `<div class="tabs onchain-tabs">${[['explore', 'Explore'], ['circuit', 'Get a circuit'], ['pot', 'Community Pot'], ['founders', 'Founding 50'], ['rules', 'Rulebook'], ['square', 'Onchain Square'], ['lounge', 'VIP Lounge'], ['inbox', 'Circuit inbox'], ['status', 'Status']].map(([k, l]) => `<button class="filter ${active === k ? 'active' : ''}" data-view="${k}">${l}</button>`).join('')}</div>`;
}




// ---------- Official communities ----------
let spacesCache = null;
async function loadSpaces(fresh = false) {
  if (!spacesCache || fresh) spacesCache = (await api('GET', '/api/spaces')).spaces;
  return spacesCache;
}
async function toggleJoin(b) {
  if (!me) return navigate('login');
  const on = b.dataset.joined !== '1';
  try {
    const r = await api('POST', `/api/spaces/${b.dataset.join}/join`, { join: on });
    b.dataset.joined = r.joined ? '1' : '0'; b.textContent = r.joined ? '✓ Joined' : '+ Join'; b.classList.toggle('secondary', r.joined);
    const m = document.querySelector(`[data-members="${b.dataset.join}"]`); if (m) m.textContent = r.members;
    spacesCache = null; toast(r.joined ? 'Joined. Its posts now appear in your Communities feed.' : 'Left the community.');
  } catch (e) { toast(e.message); }
}
const joinBtn = (sp) => `<button class="btn ${sp.joined ? 'secondary' : ''}" data-join="${sp.slug}" data-joined="${sp.joined ? 1 : 0}">${sp.joined ? '✓ Joined' : '+ Join'}</button>`;
async function communitiesPage(version) {
  app.innerHTML = `<section class="page"><div class="eyebrow"><span class="small-dot"></span> COMMUNITIES</div><h1>Find your <em>people.</em></h1><p class="page-intro">Official Khasi communities about TapeOut and X Layer. Anyone can join and post. TapeOut holders carry their verified ⛓ badge everywhere.</p><div id="spaces" class="space-grid"><p class="page-intro">Loading communities…</p></div><div class="card-panel more-communities"><div><h3>🧭 485 processor communities</h3><p class="service-note">Every TapeOut processor on X Layer also has its own community, where verified holders get a ⛓ Holder badge.</p></div><button class="btn secondary" data-view="explore">Explore processors →</button></div></section>`;
  bind();
  const list = await loadSpaces(true);
  if (version !== routeID) return;
  $('#spaces').innerHTML = list.map((sp) => `<article class="space-card" style="--h:${sp.hue}"><button class="space-cover" data-space="${sp.slug}"><span>${sp.emoji}</span></button><div class="space-info"><button class="post-name" data-space="${sp.slug}">${esc(sp.name)}</button><p>${esc(sp.about)}</p><small><b data-members="${sp.slug}">${sp.members}</b> members · ${sp.posts} posts</small><div class="space-actions">${joinBtn(sp)}<button class="btn secondary" data-space="${sp.slug}">Open</button></div></div></article>`).join('');
  bindPosts($('#spaces')); bind();
}
async function spacePage(slug, version) {
  const base = spaceBySlug(slug);
  if (!base) throw Object.assign(new Error('There is no such community.'), { status: 404 });
  const sp = (await loadSpaces(true)).find((x) => x.slug === slug) || { ...base, members: 0, posts: 0, joined: false };
  if (version !== routeID) return;
  app.innerHTML = `<section class="page narrow"><div class="space-hero" style="--h:${sp.hue}"><span class="space-emoji">${sp.emoji}</span></div><div class="card-panel space-head"><div><h1>${esc(sp.name)}</h1><p class="service-note">Official Khasi community · <b data-members="${sp.slug}">${sp.members}</b> members · ${sp.posts} posts</p><p class="post-body">${esc(sp.about)}</p></div><div class="space-actions">${joinBtn(sp)}<button class="btn secondary" id="share-space">↗ Share</button></div></div>${me ? socialComposer({ id: 'space-form', space: slug }) : '<div class="info-box"><button class="textlink" data-view="login">Log in</button> or <button class="textlink" data-view="register">create an account</button> to post here.</div>'}<div id="feed" class="feed"><p class="page-intro">Loading posts…</p></div><div id="older"></div></section>`;
  bind(); bindPosts(app);
  $('#share-space').onclick = () => copy(location.origin + location.pathname + '#c=' + slug);
  bindComposer('space-form', { onPosted: (x) => { if ($('#feed .empty')) $('#feed').innerHTML = ''; $('#feed').insertAdjacentHTML('afterbegin', socialPostHTML(x)); bindPosts($('#feed')); spacesCache = null; } });
  await loadSocialFeed(`/api/feed?space=${slug}`, version);
}
// ---------- Explore TapeOut: processors, communities, circuits, status ----------
let dirCache = null;
async function explorePage(version) {
  app.innerHTML = `<section class="page">${onchainTabs('explore')}<div class="eyebrow"><span class="small-dot"></span> EXPLORE TAPEOUT · X LAYER</div><h1>The onchain <em>web</em>, as a community.</h1><p class="page-intro">Every TapeOut processor on X Layer is a collection of circuits, and every circuit is an onchain website plus an inbox. Each processor has a Khasi community: anyone can join and post, and verified holders get a ⛓ Holder badge.</p><div class="card-panel"><div class="fields"><label class="field full">Find a processor<input id="cpu-filter" placeholder="Name or number, e.g. Behemoth or 3"></label></div></div><div id="cpu-grid" class="cpu-grid"><p class="page-intro">Reading every processor from the X Layer factory…</p></div><div id="cpu-more"></div></section>`;
  bind();
  try {
    dirCache = dirCache || (await khasi.processorDirectory()).reverse();
    if (version !== routeID) return;
    let shown = 60;
    const draw = () => {
      const q = $('#cpu-filter').value.trim().toLowerCase();
      const list = dirCache.filter((p) => !q || String(p.cpu) === q || p.name.toLowerCase().includes(q));
      $('#cpu-grid').innerHTML = list.slice(0, shown).map((p) => `<button class="cpu-card" data-cpu="${p.cpu}" style="--h:${hue(p.name || String(p.cpu))}"><span class="cpu-num">#${p.cpu}</span><b>${esc(p.name || 'Unnamed processor')}</b><small>${esc(short(p.address))}</small><span class="cpu-go">Community →</span></button>`).join('') || '<p class="page-intro">No processor matches.</p>';
      $('#cpu-more').innerHTML = list.length > shown ? `<button class="btn secondary" id="cpu-more-btn" style="margin-top:18px">Show more (${list.length - shown} left)</button>` : `<p class="service-note">${dirCache.length} processors registered by the TapeOut factory on X Layer. Newest first.</p>`;
      if ($('#cpu-more-btn')) $('#cpu-more-btn').onclick = () => { shown += 60; draw(); };
      bindPosts($('#cpu-grid'));
    };
    $('#cpu-filter').oninput = () => { shown = 60; draw(); };
    draw();
  } catch (e) { if (version === routeID) $('#cpu-grid').innerHTML = `<div class="info-box">${esc(errorText(e))}</div>`; }
}

async function processorPage(cpuRaw, version) {
  const cpu = Number(cpuRaw);
  if (!Number.isSafeInteger(cpu) || cpu < 0) throw Object.assign(new Error('No such processor.'), { status: 404 });
  const tab = sessionStorage.getItem('khasi-cputab') || 'community';
  dirCache = dirCache || (await khasi.processorDirectory()).reverse();
  if (version !== routeID) return;
  const p = dirCache.find((x) => x.cpu === cpu);
  if (!p) throw Object.assign(new Error(`There is no processor #${cpu} on X Layer.`), { status: 404 });
  const holder = me?.processors?.includes(cpu);
  app.innerHTML = `<section class="page narrow">${onchainTabs('explore')}<div class="card-panel cpu-hero" style="--h:${hue(p.name || String(cpu))}"><span class="cpu-num big">#${cpu}</span><div><h1>${esc(p.name || 'Unnamed processor')}</h1><p class="handle">TapeOut processor ${cpu} on X Layer · <a class="textlink" href="${EXPLORER}/address/${esc(p.address)}" target="_blank" rel="noopener">${esc(short(p.address))} ↗</a></p>${holder ? '<p><b class="badge holder">⛓ You hold a circuit here</b></p>' : ''}</div></div>
    <div class="tabs">${[['community', 'Community'], ['circuits', 'Circuits']].map(([k, l]) => `<button class="filter ${tab === k ? 'active' : ''}" data-cputab="${k}">${l}</button>`).join('')}</div><div id="cpu-body"></div></section>`;
  bind();
  $$('[data-cputab]').forEach((b) => { b.onclick = () => { sessionStorage.setItem('khasi-cputab', b.dataset.cputab); route(); }; });
  if (tab === 'circuits') return circuitsTab(cpu, version);
  $('#cpu-body').innerHTML = `${me ? socialComposer({ id: 'cpu-form', community: cpu }) : '<div class="info-box"><button class="textlink" data-view="login">Log in</button> to post in this community.</div>'}<p class="service-note">Anyone can post here. People whose linked wallet holds a circuit of processor #${cpu} get a ⛓ Holder badge.</p><div id="feed" class="feed"><p class="page-intro">Loading posts…</p></div><div id="older"></div>`;
  bind();
  bindComposer('cpu-form', { onPosted: (x) => { if ($('#feed .empty')) $('#feed').innerHTML = ''; $('#feed').insertAdjacentHTML('afterbegin', socialPostHTML(x)); bindPosts($('#feed')); } });
  await loadSocialFeed(`/api/feed?community=${cpu}`, version);
}
async function circuitsTab(cpu, version, from = 1) {
  if (from === 1) $('#cpu-body').innerHTML = '<div id="circ-grid" class="circ-grid"><p class="page-intro">Reading circuits and owners from X Layer…</p></div><div id="circ-more"></div>';
  try {
    const r = await khasi.processorCircuits(cpu, { from, count: 48 });
    if (version !== routeID) return;
    const html = r.circuits.map((c) => `<button class="circ" data-tape="${esc(c.name)}"><b>${esc(c.label)}</b><small>${esc(short(c.owner))}${me?.wallet && c.owner === lower(me.wallet) ? ' · you' : ''}</small><span class="${c.opened ? 'on' : ''}">${c.opened ? '● site & inbox' : '○ not opened'}</span></button>`).join('');
    if (from === 1) $('#circ-grid').innerHTML = html || '<p class="page-intro">No circuits minted in this processor yet.</p>'; else $('#circ-grid').insertAdjacentHTML('beforeend', html);
    $('#circ-more').innerHTML = r.more ? '<button class="btn secondary" id="circ-more-btn" style="margin-top:18px">More circuits ↓</button>' : '';
    if ($('#circ-more-btn')) $('#circ-more-btn').onclick = () => circuitsTab(cpu, version, from + 48);
    bind();
  } catch (e) { if (version === routeID) $('#circ-grid').innerHTML = `<div class="info-box">${esc(errorText(e))}</div>`; }
}

// The Community Pot: OKB on X Layer that only chip 13.2.101 can pay out of. All reads and writes go
// straight to X Layer from the browser; Khasi's server is not involved.
const POT_ERRORS = { '0x5ac50c78': 'One of those circuits isn’t owned by this wallet.', '0x4702834f': 'One of your circuits was already counted in a claim this week.', '0x646cf558': 'This wallet already claimed this week. Come back next week.', '0x1f127ce4': 'The chip says you’re not a member yet: you need at least one TapeOut circuit.', '0x969bf728': 'The pot is empty right now.', '0x395919fd': 'No circuits found for this wallet.', '0x050f51cc': 'One processor wasn’t a TapeOut processor.' };
const potError = (e) => { const d = String(e?.data?.data || e?.data || e?.message || ''); const k = Object.keys(POT_ERRORS).find((x) => d.includes(x.slice(2))); return k ? POT_ERRORS[k] : (e?.message || 'X Layer says this would fail.'); };
async function potPage(version) {
  app.innerHTML = `<section class="page pot-page">${onchainTabs('pot')}<div class="eyebrow">ON X LAYER · DECIDED BY CHIP 13.2.101</div><h1>The Community <span class="lime">Pot</span></h1>
    <p class="page-intro">A pot of OKB that only Khasi’s membership chip can pay out of. Anyone can fund it. Members claim 2% a week, VIPs 5%. To claim, the pot checks your TapeOut circuits on X Layer and asks chip 13.2.101. No owner, no admin: nobody can take the money out except through the chip.</p>
    <div id="pot-body"><p class="page-intro">Reading the pot from X Layer…</p></div></section>`;
  if (!POT) { $('#pot-body').innerHTML = '<div class="empty"><h3>Launching soon.</h3><p>The pot contract is being deployed on X Layer.</p></div>'; return; }
  const W = (h, i) => BigInt('0x' + h.slice(2 + i * 64, 2 + (i + 1) * 64));
  const [bal, mShare, vShare, ep] = await Promise.all([xlayerCall('eth_getBalance', [POT, 'latest']), xlayerCall('eth_call', [{ to: POT, data: '0xaae7df4a' + word32(0) }, 'latest']), xlayerCall('eth_call', [{ to: POT, data: '0xaae7df4a' + word32(1) }, 'latest']), xlayerCall('eth_call', [{ to: POT, data: '0x900cf0cf' }, 'latest'])]);
  if (version !== routeID) return;
  const okb = (v) => formatOKB(BigInt(v));
  $('#pot-body').innerHTML = `<div class="pot-stats"><div><small>In the pot</small><b>${okb(bal)}</b></div><div><small>A MEMBER claims</small><b>${okb(W(mShare, 0))}</b></div><div><small>A VIP claims</small><b>${okb(W(vShare, 0))}</b></div></div>
    <div class="form-panel" id="pot-me"><h3>Your claim</h3><p id="pot-status">${me?.wallet ? 'Checking your circuits on X Layer…' : 'Link your wallet in Settings, then connect it here to claim.'}</p><button class="btn" id="pot-claim">Claim from the pot</button></div>
    <div class="form-panel"><h3>Fund the pot</h3><p class="service-note">Anyone can add OKB. It can only leave through the chip.</p><div class="pot-fund"><input id="pot-amt" inputmode="decimal" value="0.001"> <span>OKB</span> <button class="btn secondary" id="pot-fund">Add to the pot</button></div><p id="pot-fund-status" class="service-note"></p></div>
    <p class="service-note">Contract <a class="textlink" href="https://www.oklink.com/xlayer/address/${POT}" target="_blank" rel="noopener">${short(POT)} ↗</a> · source <a class="textlink" href="https://github.com/hoymick/khasi/blob/main/pot/KhasiPot.sol" target="_blank" rel="noopener">pot/KhasiPot.sol ↗</a> · week ${W(ep, 0)} · one claim per wallet per week; each circuit counts once a week.</p>`;
  const who = me?.wallet;
  if (who) {
    try {
      const [m, last] = await Promise.all([khasi.membership(who, { fresh: true }), xlayerCall('eth_call', [{ to: POT, data: '0x928d08c0' + word32(who) }, 'latest'])]);
      if (version !== routeID) return;
      const claimed = W(last, 0) === W(ep, 0) + 1n;
      $('#pot-status').innerHTML = `Your linked wallet ${short(who)} holds <b>${m.count}</b> TapeOut circuit(s). Chip 13.2.101 says: <b class="${m.member ? 'lime' : ''}">${m.vip ? 'VIP ✦' : m.member ? 'MEMBER' : 'not a member yet'}</b>.${claimed ? ' <b>You already claimed this week.</b>' : m.member ? ` You can claim <b>${okb(W(m.vip ? vShare : mShare, 0))}</b>.` : ' <a class="textlink" href="#circuit">Get your first circuit →</a>'}`;
      $('#pot-claim').disabled = claimed || !m.member;
    } catch { $('#pot-status').textContent = 'X Layer didn’t answer. Try again in a moment.'; }
  }
  const send = async (tx, el) => {
    await chainOK();
    el.textContent = 'Checking on X Layer first…';
    try { await xlayerCall('eth_call', [tx, 'latest']); } catch (e) { throw Error(potError(e)); }
    const gas = BigInt(await xlayerCall('eth_estimateGas', [tx])), price = BigInt(await xlayerCall('eth_gasPrice', []));
    tx = { ...tx, gas: '0x' + (gas * 13n / 10n).toString(16), gasPrice: '0x' + (price * 12n / 10n).toString(16) };
    el.textContent = 'Confirm in your wallet…';
    const hash = await injected.request({ method: 'eth_sendTransaction', params: [tx] });
    el.innerHTML = `Sent <a class="textlink" href="https://www.oklink.com/xlayer/tx/${hash}" target="_blank" rel="noopener">${hash.slice(0, 10)}… ↗</a>. Waiting for X Layer…`;
    for (let i = 0; i < 90; i++) { await new Promise((r) => setTimeout(r, 2000)); const rc = await xlayerCall('eth_getTransactionReceipt', [hash]).catch(() => null); if (rc) { if (rc.status !== '0x1') throw Error('It failed on X Layer. Only gas was spent.'); return { hash, rc }; } }
    throw Error('Still confirming: ' + hash);
  };
  $('#pot-claim').onclick = async () => {
    const el = $('#pot-status'), btn = $('#pot-claim'); btn.disabled = true;
    try {
      if (!address) { el.textContent = 'Connect your wallet, then press Claim again.'; walletOptions(); return; }
      el.textContent = 'Finding your circuits on X Layer…';
      const m = await khasi.membership(address); // the page already counted these; the pot re-checks ownership onchain
      const ck = 'khasi-circuits:' + address.toLowerCase();
      const list = (await khasi.findCircuits(address, m, { known: store.get(ck, null) })).slice(0, 64);
      store.set(ck, list.map((c) => ({ cpu: c.cpu, tokenId: c.tokenId })));
      if (!list.length) throw Error('No TapeOut circuits found in this wallet.');
      const arr = (v) => word32(v.length) + v.map((x) => word32(x)).join('');
      const data = '0x1397e91c' + word32(0x40) + word32(0x40 + 32 * (list.length + 1)) + arr(list.map((c) => c.cpu)) + arr(list.map((c) => c.tokenId));
      const { hash, rc } = await send({ from: address, to: POT, data }, el);
      const log = rc.logs.find((l) => l.topics[0] === '0x08ab0708d78a71006153c62d0954be84882dff52e76e8f4403bba4095c16a7cb');
      const amount = log ? BigInt('0x' + log.data.slice(2 + 64 * 2, 2 + 64 * 3)) : 0n;
      el.innerHTML = `<b class="lime">Claimed ${formatOKB(amount)}</b> with ${list.length} circuit(s), decided by chip 13.2.101 on X Layer. <a class="textlink" href="https://www.oklink.com/xlayer/tx/${hash}" target="_blank" rel="noopener">See it ↗</a>`;
      toast(`Claimed ${formatOKB(amount)} from the Community Pot.`);
    } catch (e) { el.textContent = e.message || String(e); btn.disabled = false; }
  };
  $('#pot-fund').onclick = async () => {
    const el = $('#pot-fund-status');
    try {
      if (!address) { el.textContent = 'Connect your wallet, then press the button again.'; walletOptions(); return; }
      const v = parseUnits($('#pot-amt').value, 18);
      if (v <= 0n) throw Error('Enter an amount like 0.001.');
      await send({ from: address, to: POT, data: '0xb60d4288', value: '0x' + v.toString(16) }, el);
      el.innerHTML = '<b class="lime">Thank you! The pot grew.</b>'; setTimeout(() => route(), 1500);
    } catch (e) { el.textContent = e.message || String(e); }
  };
}

async function foundersPage(version) {
  app.innerHTML = '<section class="page founders-page"><p class="page-intro">Loading live numbers…</p></section>';
  const s = await api('GET', '/api/stats');
  if (version !== routeID) return;
  const n = (v) => `<b>${Number(v).toLocaleString()}</b>`;
  const okb = s.pot ? formatOKB(BigInt(s.pot.paidWei)) : '';
  const link = me ? inviteLink(me.username) : '';
  app.innerHTML = `<section class="page founders-page">${onchainTabs('founders')}<div class="eyebrow">LIVE FROM KHASI AND X LAYER</div><h1>The Founding <span class="lime">50</span></h1>
    <p class="page-intro">The first 50 people on Khasi get a numbered <b>Founding</b> badge on their profile, forever. ${s.foundersLeft ? `<b class="lime">${s.foundersLeft} spots left.</b>` : 'All 50 spots are taken.'} Bring friends with your invite link and climb the board.</p>
    <div class="pot-stats founders-stats"><div><small>People on Khasi</small>${n(s.users)}</div><div><small>Joined this week</small>${n(s.week)}</div><div><small>Wallets linked</small>${n(s.wallets)}</div><div><small>Posts</small>${n(s.posts)}</div><div><small>Messages</small>${n(s.messages)}</div><div><small>Follows</small>${n(s.follows)}</div>${s.pot ? `<div><small>Pot claims, decided by chip 13.2.101</small>${n(s.pot.claims)} <span class="handle">by ${s.pot.wallets} wallet(s) · ${okb} paid</span></div>` : ''}<div><small>Joined by invite</small>${n(s.invited)}</div></div>
    <div class="form-panel"><h3>Your invite link</h3>${me ? `<p class="service-note">${s.me?.founder ? `You're <b class="lime">Founding #${s.me.founder}</b>. ` : ''}You've brought <b>${s.me?.invites || 0}</b> ${s.me?.invites === 1 ? 'person' : 'people'} to Khasi.</p><div class="pot-fund"><input id="inv-link" readonly value="${esc(link)}" style="flex:1;min-width:240px"><button class="btn" id="inv-copy">Copy</button>${navigator.share ? '<button class="btn secondary" id="inv-share">Share</button>' : ''}</div>` : '<p class="service-note">Sign up to get your own invite link. No wallet needed.</p><button class="btn" data-view="register">Sign up</button>'}</div>
    <div class="form-panel"><h3>Top inviters</h3>${s.inviters.length ? `<ol class="inviters">${s.inviters.map((r) => `<li><a class="textlink" href="#u=${esc(r.username)}">${esc(r.displayName)}</a> <span class="handle">@${esc(r.username)}</span> <b>${r.invites}</b></li>`).join('')}</ol>` : '<p class="service-note">No invites yet. Be the first.</p>'}</div>
    <p class="service-note">These numbers come straight from Khasi's database and, for the pot, from X Layer's event log. They update as people join.</p></section>`;
  bind();
  if (me) {
    $('#inv-copy').onclick = () => { navigator.clipboard?.writeText(link).then(() => toast('Invite link copied.')).catch(() => $('#inv-link').select()); };
    if ($('#inv-share')) $('#inv-share').onclick = () => navigator.share({ title: 'Join me on Khasi', text: 'Join me on Khasi, the clubhouse run by TapeOut chips on X Layer. The first 50 get a Founding badge.', url: link }).catch(() => {});
  }
}

async function startPage() {
  const L = (v, t) => `<button class="textlink" data-view="${v}">${t}</button>`;
  const steps = [
    ['Sign up', `<p>Tap <b>Create new account</b>, pick a username and a password. No wallet needed.</p>${me ? '<p class="lime">✓ Done.</p>' : '<button class="btn" data-view="register">Create new account</button>'}`],
    ['Post and follow', `<p>Write a hello post on ${L('home', 'Home')}. Then follow 3 people in ${L('search', 'Find people')}.</p>`],
    ['Message someone', `<p>Open a profile and tap <b>Message</b>. The Trust Chip decides if it lands in their inbox or in <b>Requests</b>.</p>`],
    ['Watch the chip', `<p>On any profile, tap <b>How the Trust Chip sees @username</b>. Try <a class="textlink" href="#u=sisi">@sisi</a>.</p>`],
    ['Try free test money', `<p>Get free test OKB from the <a class="textlink" href="https://web3.okx.com/xlayer/faucet" target="_blank" rel="noopener">faucet ↗</a>. Link your wallet in ${L('settings', 'Settings')}. In a chat, tap <b>Pay</b> and tick <b>Test money</b>.</p>`],
    ['Invite friends', `<p>Open ${L('founders', 'Founding 50')} and share your link. The first 50 people get a Founding badge.</p>`],
  ];
  app.innerHTML = `<section class="page narrow start-page"><div class="eyebrow">START HERE · 5 MINUTES · FREE</div><h1>Explore <span class="lime">Khasi</span> in 6 steps</h1>
    <p class="page-intro">Khasi is a social app where chips on X Layer make the rules, not a server.</p>
    <ol class="start-steps">${steps.map(([h, b]) => `<li class="form-panel"><h3>${h}</h3>${b}</li>`).join('')}</ol>
    <div class="form-panel"><h3>Bonus: get a TapeOut circuit</h3><p>${L('circuit', 'Get your first circuit')} (about 0.002 OKB), then open the ${L('pot', 'Community Pot')} and tap <b>Claim from the pot</b>. The chip checks your circuits and pays you.</p></div>
    <p class="service-note">Stuck? Message <a class="textlink" href="#u=sisi">@sisi</a> or <a class="textlink" href="#u=Khadee">@Khadee</a> on Khasi.</p></section>`;
  bind();
}

// Get your first circuit: buy one NAND transistor and tape out a one-gate circuit on Genesis CPU X (processor 101),
// in the person's own wallet, then link it to Khasi. Rehearsed on a mainnet fork: about 0.002 OKB in all.
const CARD = { cpu: '0x73153e5fd2acac604d49d6ca9fea27b750718f22', index: 101, netlist: '00000002000002', nIn: 1, nOut: 1 };
async function sendTx(tx, log) {
  await chainOK();
  log('Checking on X Layer first…');
  const g = BigInt(await xlayerCall('eth_estimateGas', [tx]).catch((e) => { throw Error('X Layer says this would fail: ' + (e.message || e)); }));
  const price = BigInt(await xlayerCall('eth_gasPrice', []));
  tx = { ...tx, gas: '0x' + (g * 13n / 10n).toString(16), gasPrice: '0x' + (price * 12n / 10n).toString(16) };
  log('Confirm in your wallet…');
  const hash = await injected.request({ method: 'eth_sendTransaction', params: [tx] });
  log(`Sent <a class="textlink" href="https://www.oklink.com/xlayer/tx/${hash}" target="_blank" rel="noopener">${hash.slice(0, 10)}… ↗</a>. Waiting for X Layer…`);
  for (let i = 0; i < 90; i++) { await new Promise((r) => setTimeout(r, 2000)); const rc = await xlayerCall('eth_getTransactionReceipt', [hash]).catch(() => null); if (rc) { if (rc.status !== '0x1') throw Error('It failed on X Layer. Only gas was spent.'); return { hash, rc }; } }
  throw Error('Still confirming: ' + hash);
}
async function giftPanel(version) {
  const g = await api('GET', '/api/gift').catch(() => null);
  if (version !== routeID || !g || !g.enabled) return;
  const el = $('#gift-panel'); el.hidden = false;
  const link = (h) => `<a class="textlink" href="https://www.oklink.com/xlayer/tx/${h}" target="_blank" rel="noopener">${h.slice(0, 10)}… ↗</a>`;
  const chipLink = `<a class="textlink" href="#cpu=101">${esc(g.chip.name)}</a>`;
  const head = `<div class="eyebrow">FREE · DECIDED ONCHAIN BY THE KHASI GIFT CHIP ${esc(g.chip.name)}</div><h3>Your first circuit, free from Khasi</h3><p class="service-note">The Gift Chip ${chipLink} is a circuit made of Khasi’s two chips: it includes the membership chip 13.2.101 and the Trust Chip 14.2.101. It says yes when the Trust Chip would let you reach inboxes and you don’t own a circuit yet. ${g.stockLeft} left.</p>`;
  if (g.given) { el.innerHTML = head + `<p><b class="lime">✓ You received ${esc(g.given.circuit)}.</b> Circuit ${link(g.given.tx)}</p><p class="service-note">To claim from the Community Pot, keep a little OKB of your own on X Layer for the fee (0.0001 OKB is plenty). Khasi gifts the circuit only.</p><button class="btn" data-view="pot">Claim from the Community Pot →</button>`; bind(); return; }
  if (!me) { el.innerHTML = head + '<button class="btn" data-view="register">Sign up to get yours</button>'; bind(); return; }
  const d = g.decision;
  el.innerHTML = head + (d ? `<p>The Gift Chip says: <b class="${d.gift ? 'lime' : ''}">${d.gift ? 'YES, it’s yours' : 'NOT YET'}</b>${d.by?.onchain ? ' <span class="handle">(decided on X Layer)</span>' : ''}</p>` : '') + (g.why ? `<p class="service-note">${esc(g.why)}</p>` : '') + `<button class="btn" id="gift-go" ${d?.gift && g.stockLeft ? '' : 'disabled'}>Get my free circuit</button><p class="service-note" id="gift-status"></p>`;
  if ($('#gift-go')) $('#gift-go').onclick = async () => {
    const b = $('#gift-go'); b.disabled = true; $('#gift-status').textContent = 'Asking the Gift Chip on X Layer and sending your circuit…';
    try {
      const r = await api('POST', '/api/gift');
      el.innerHTML = head + `<p><b class="lime">✓ ${esc(r.given.circuit)} is on its way to your wallet.</b> Circuit ${link(r.given.tx)}</p><p class="service-note">It takes a few seconds to land. Then claim from the pot.</p><p class="service-note">To claim from the Community Pot, keep a little OKB of your own on X Layer for the fee (0.0001 OKB is plenty). Khasi gifts the circuit only.</p><button class="btn" data-view="pot">Claim from the Community Pot →</button>`;
      bind(); toast('Your free circuit is on its way!');
      setTimeout(() => api('POST', '/api/wallet/refresh').then((x) => { me = x.user; }).catch(() => {}), 8000);
    } catch (e) {
      // The gift may have gone through even if this answer was lost: ask before showing an error.
      const again = await api('GET', '/api/gift').catch(() => null);
      if (again?.given) { giftPanel(version); toast('Your free circuit is on its way!'); return; }
      $('#gift-status').textContent = e.message; b.disabled = false;
    }
  };
}

async function circuitPage(version) {
  app.innerHTML = `<section class="page narrow circuit-page">${onchainTabs('circuit')}<div class="eyebrow">ON X LAYER · FREE FOR NEWCOMERS, OR ABOUT 0.002 OKB</div><h1>Get your first <span class="lime">TapeOut circuit</span></h1>
    <p class="page-intro">A TapeOut circuit is a tiny logic chip that lives on X Layer and belongs to your wallet. Owning one makes Khasi’s chip 13.2.101 call you a <b>MEMBER</b>, and lets you claim from the Community Pot.</p>
    <div class="form-panel gift-panel" id="gift-panel" hidden></div>
    <div class="form-panel"><h3>What you’ll make</h3><p class="service-note">A one-gate circuit, the smallest a chip can be: one NAND gate that flips its input. It’s yours forever and has its own number, like <b>15.2.101</b>.</p>
    <p class="service-note">Cost: 1 NAND transistor (0.00066 OKB with its fee) + the tapeout fee (0.0013 OKB) + a little gas. You need about <b>0.0025 OKB on X Layer</b> to be safe. No OKB yet? Buy OKB in the OKX app and withdraw it to your wallet on the <b>X Layer</b> network.</p></div>
    <div class="form-panel"><h3>Make it</h3><p id="cc-status" class="service-note">${me ? '' : 'Log in to Khasi first.'}</p><button class="btn" id="cc-go">${address ? 'Make my circuit' : 'Connect wallet'}</button><div id="cc-log" class="service-note cc-log"></div></div>
    <p class="service-note">Every step is checked on X Layer before your wallet opens. Khasi never holds your money: you pay the TapeOut contracts directly.</p></section>`;
  bind();
  const go = $('#cc-go'), status = (t) => { $('#cc-status').innerHTML = t; }, log = (t) => { $('#cc-log').innerHTML += `<div>${t}</div>`; };
  void giftPanel(version);
  if (!me) { go.textContent = 'Log in'; go.onclick = () => navigate('login'); return; }
  async function linkAndRecheck() {
    try {
      if (!me.wallet || me.wallet.toLowerCase() !== address.toLowerCase()) {
        status('Last step: link this wallet to your Khasi profile (free, just a signature).');
        const ch = await api('POST', '/api/wallet/challenge', { address });
        const hexMsg = '0x' + [...new TextEncoder().encode(ch.message)].map((x) => x.toString(16).padStart(2, '0')).join('');
        const signature = await injected.request({ method: 'personal_sign', params: [hexMsg, address] });
        me = (await api('POST', '/api/wallet/verify', { nonce: ch.nonce, signature })).user;
      }
      for (let i = 0; i < 5 && !(me.tapeout?.circuits > 0); i++) { await new Promise((r) => setTimeout(r, 3000)); me = (await api('POST', '/api/wallet/refresh')).user; }
      status(`<b class="lime">Done! Chip 13.2.101 counts ${me.tapeout?.circuits || 0} circuit(s) in your wallet: you’re a ${me.tapeout?.vip ? 'VIP' : 'MEMBER'}.</b>`);
    } catch (e) {
      console.error('circuit link step', e);
      status(`<span class="err">Your circuit is made. Linking didn’t finish: ${esc(e?.message || String(e))}. Open Settings, connect this wallet and tap Recheck my circuits.</span>`);
    }
  }
  const run = async () => {
    if (!address) { walletOptions(); return; }
    go.disabled = true; $('#cc-log').innerHTML = '';
    try {
      await chainOK();
      // Never sell a second circuit by accident: a wallet that already holds one only needs linking.
      if (!go.dataset.again) {
        status('Checking what this wallet already owns…');
        const held = await khasi.membership(address, { fresh: true }).catch(() => null);
        if (held && held.count > 0) {
          await linkAndRecheck();
          go.textContent = 'Claim from the Community Pot →'; go.disabled = false; go.onclick = () => navigate('pot');
          $('#cc-log').innerHTML = `<div>This wallet already owns ${held.count} TapeOut circuit(s), so there’s nothing to buy. <button class="textlink" id="cc-again">Make another one anyway</button></div>`;
          $('#cc-again').onclick = () => { go.dataset.again = '1'; go.textContent = 'Make another circuit'; go.onclick = run; status('This will buy one more circuit (about 0.002 OKB).'); };
          return;
        }
      }
      delete go.dataset.again;
      const T = '0x' + (await xlayerCall('eth_call', [{ to: CARD.cpu, data: '0x6fbd1719' }, 'latest'])).slice(26);
      const fee = BigInt(await xlayerCall('eth_call', [{ to: CARD.cpu, data: '0xadfb2b69' }, 'latest']));
      const nand = BigInt(await xlayerCall('eth_call', [{ to: T, data: '0x00fdd58e' + word32(address) + word32(0) }, 'latest']));
      const bal = BigInt(await xlayerCall('eth_getBalance', [address, 'latest']));
      if (nand < 1n) {
        status('Step 1 of 2 · Buy 1 NAND transistor');
        const data = '0x1b2ef1ca' + word32(0) + word32(1);
        const ok = async (v) => { try { await xlayerCall('eth_call', [{ from: address, to: T, data, value: '0x' + v.toString(16) }, 'latest', { [address]: { balance: '0x' + (10n ** 24n).toString(16) } }]); return true; } catch { return false; } };
        let hi = 10n ** 16n, lo = 0n;
        if (!(await ok(hi))) throw Error('Genesis CPU X isn’t selling transistors right now. Try again later.');
        while (hi - lo > 10n ** 9n) { const m = (lo + hi) / 2n; if (await ok(m)) hi = m; else lo = m; }
        if (bal < hi + fee + 10n ** 14n) throw Error(`This wallet has ${formatOKB(bal)}. You need about ${formatOKB(hi + fee + 2n * 10n ** 14n)} on X Layer.`);
        await sendTx({ from: address, to: T, data, value: '0x' + hi.toString(16) }, log);
        log('<b class="lime">✓ You own 1 NAND transistor.</b>');
      } else if (bal < fee + 10n ** 14n) throw Error(`This wallet has ${formatOKB(bal)}. You need about ${formatOKB(fee + 2n * 10n ** 14n)} on X Layer.`);
      status('Step 2 of 2 · Tape out your circuit');
      const data = '0x7bd3ac1d' + word32(0x60) + word32(CARD.nIn) + word32(CARD.nOut) + word32(CARD.netlist.length / 2) + CARD.netlist.padEnd(64, '0');
      const { hash, rc } = await sendTx({ from: address, to: CARD.cpu, data, value: '0x' + fee.toString(16) }, log);
      const ev = rc.logs.find((l) => l.address.toLowerCase() === CARD.cpu && l.topics[0] === '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef');
      const id = ev ? Number(BigInt(ev.topics[3])) : null;
      log(`<b class="lime">✓ Your circuit ${id ? `<b>${id}.2.101</b> ` : ''}is on X Layer.</b> <a class="textlink" href="https://www.oklink.com/xlayer/tx/${hash}" target="_blank" rel="noopener">See it ↗</a>`);
      // A brand-new circuit can take a few seconds to show on every X Layer node: wait until the chip can count it.
      status('Waiting for X Layer to show your new circuit…');
      for (let i = 0; i < 15; i++) { try { if ((await khasi.membership(address, { fresh: true })).count > 0) break; } catch {} await new Promise((r) => setTimeout(r, 2000)); }
      await linkAndRecheck();
      go.textContent = 'Claim from the Community Pot →'; go.disabled = false; go.onclick = () => navigate('pot');
      toast('You own a TapeOut circuit!');
    } catch (e) { console.error('circuit page', e); const t = errorText(e); status(`<span class="err">${esc(t === 'Something went wrong.' && e?.message ? e.message : t)}</span>`); go.disabled = false; }
  };
  go.onclick = run;
}

// The Rulebook: every chip that enforces a Khasi rule, what it decides, and every change, in the open.
// Rules change only by taping out a new chip; the old one stays on X Layer for anyone to compare.
const RULE_CPU = '0x73153e5fd2acac604d49d6ca9fea27b750718f22';
const RULES = [
  { id: 13, name: 'Membership Chip', status: 'live', netlist: MEMBERSHIP_NETLIST, size: '23 NAND', io: 'circuits held → MEMBER, VIP',
    rule: 'You are a MEMBER if your wallet holds at least 1 TapeOut circuit, and a VIP at 3 or more.',
    uses: 'Badges, the VIP feed and lounge, and <b>who the Community Pot pays</b>: the pot contract calls this chip itself on X Layer.',
    tx: '0xaaa228c49aa369245ff6b6dcd8079fa0961e0dfc17733400232f5b2c11510eba', when: '5 Dec 2026, 17:08', block: 77717864, owner: '0xa6add5e1448523563fa9505486a3c9698533b676' },
  { id: 14, name: 'Trust Chip', status: 'live', netlist: TRUST_NETLIST, size: '172 NAND', io: 'circuits, account age, activity, followers, reports, wallet, “follows you” → INBOX, CAN_REQUEST, CAN_POST, TRUSTED',
    rule: 'Trust points come from circuits, account age, activity, followers and a linked wallet. 3 points (or being followed) reaches inboxes; 4 with a wallet lets you ask for money; 6 with no reports makes you Trusted. 2 reports stop inbox and money requests; 3 mute posting.',
    uses: 'Whether a message reaches your inbox or Requests, who can ask for money, who is muted, the Trusted badge. Any app can call it.',
    tx: '0xbdc476add5deefc40de61b3057767ecf6f533e518cbe91b896768ad04544b4ae', when: '6 Dec 2026, 06:39', block: 77766526, owner: '0xa6add5e1448523563fa9505486a3c9698533b676' },
  { id: 32, name: 'Gift Chip v2', status: 'live', netlist: GIFT_V2_NETLIST, size: '8 NAND + REF 13.2.101 + REF 14.2.101', io: 'the Trust Chip’s 14 inputs → GIFT, MEMBER, VIP, TRUSTED',
    rule: 'GIFT when the Trust Chip would let you reach inboxes and you own no circuit yet. A chip made of Khasi’s two other chips.',
    uses: 'Who receives a free first TapeOut circuit from Khasi’s gift wallet.',
    tx: '0x5ad1e60a3a8765cd931d912c8098f6ee636521cc319672ec903b6c6f04df02c1', when: '6 Dec 2026, 10:53', block: 77781800, owner: '0xd9ef4a13f4af88a81bc0b30f178a505778e624a5',
    replaces: 21, why: 'v1 also required an account at least a day old, so people who joined today had to wait until tomorrow. v2 drops that gate; every other rule is the same.' },
  { id: 21, name: 'Gift Chip v1', status: 'retired', netlist: GIFT_V1_NETLIST, size: '13 NAND + REF 13.2.101 + REF 14.2.101', io: 'the Trust Chip’s 14 inputs → GIFT, MEMBER, VIP, TRUSTED',
    rule: 'GIFT when the Trust Chip would let you reach inboxes, you own no circuit yet, <b>and your account is at least a day old</b>.',
    uses: 'Decided gifts for 23 minutes on 6 Dec (none given). Replaced by v2; it stays on X Layer so anyone can compare the two.',
    tx: '0x758500b462ba1351011882a51bc24a4178fb0070211ecc0584399929895c9574', when: '6 Dec 2026, 10:30', block: 77780398, owner: '0xd9ef4a13f4af88a81bc0b30f178a505778e624a5' },
];
const RULE_TIMELINE = [
  ['5 Dec, 17:08', 'Membership Chip 13.2.101 taped out. Khasi’s first rule: who is a member and who is VIP.'],
  ['6 Dec, 06:39', 'Trust Chip 14.2.101 taped out. Inboxes, money requests and muting move from Khasi’s server to a chip.'],
  ['6 Dec, 07:10', 'Community Pot deployed. It has no owner and pays only when chip 13.2.101 says MEMBER.'],
  ['6 Dec, 10:30', 'Gift Chip v1 21.2.101 taped out, built from 13.2.101 and 14.2.101.'],
  ['6 Dec, 10:53', 'Gift Chip v2 32.2.101 replaces v1: the one-day wait is dropped. The change is a new chip, not a hidden edit.'],
];
function rulesPage() {
  const ok = (h) => `<a class="textlink" href="https://www.oklink.com/xlayer/tx/${h}" target="_blank" rel="noopener">${h.slice(0, 10)}… ↗</a>`;
  const addr = (a) => `<a class="textlink mono" href="https://www.oklink.com/xlayer/address/${a}" target="_blank" rel="noopener">${short(a)} ↗</a>`;
  app.innerHTML = `<section class="page rules-page">${onchainTabs('rules')}<div class="eyebrow">EVERY RULE, IN THE OPEN</div><h1>The Khasi <span class="lime">Rulebook</span></h1>
    <p class="page-intro">Every rule Khasi enforces with a chip, what it decides, and every change. Khasi’s rules change only by taping out a <b>new chip</b>: the old one stays on X Layer forever, so anyone can compare them. There is no hidden admin switch. Press <b>Check on X Layer</b> on any chip to read it back from the chain and compare it with Khasi’s copy, byte for byte.</p>
    <div class="rules-list">${RULES.map((r, i) => `<article class="form-panel rule-card ${r.status}">
      <div class="rule-head"><span class="pill ${r.status === 'live' ? 'lime' : ''}">${r.status === 'live' ? 'LIVE' : 'RETIRED'}</span><h2>${r.name} <span class="lime">${r.id}.2.101</span></h2></div>
      ${r.replaces ? `<p class="rule-change"><b>Replaced ${r.replaces}.2.101.</b> ${r.why}</p>` : ''}
      <p class="rule-text">${r.rule}</p>
      <dl class="rule-facts"><div><dt>Decides</dt><dd>${r.uses}</dd></div><div><dt>Inputs → outputs</dt><dd>${r.io}</dd></div><div><dt>Size</dt><dd>${r.size} · ${(r.netlist.length - 2) / 2} bytes</dd></div><div><dt>Taped out</dt><dd>${r.when} · block ${r.block.toLocaleString()} · ${ok(r.tx)}</dd></div><div><dt>Owner</dt><dd>${addr(r.owner)}</dd></div><div><dt>Processor</dt><dd>Genesis CPU X (101) · ${addr(RULE_CPU)}</dd></div></dl>
      <button class="btn secondary" data-check="${i}">Check on X Layer</button><span class="rule-check" id="rc${i}"></span>
    </article>`).join('')}</div>
    <div class="form-panel"><h2>History</h2><ol class="rule-timeline">${RULE_TIMELINE.map(([t, x]) => `<li><b>${t}</b> ${x}</li>`).join('')}</ol></div>
    <p class="service-note">For builders: <a class="textlink" href="https://github.com/hoymick/khasi/blob/main/docs/TRUST-CHIP.md" target="_blank" rel="noopener">use the Trust Chip in your app ↗</a> · for AI agents: <a class="textlink" href="https://github.com/hoymick/khasi/blob/main/docs/MCP.md" target="_blank" rel="noopener">Khasi’s chips as MCP tools ↗</a> · netlists in <a class="textlink" href="https://github.com/hoymick/khasi/tree/main/circuit" target="_blank" rel="noopener">circuit/ ↗</a></p></section>`;
  bind();
  $$('[data-check]').forEach((b) => { b.onclick = async () => {
    const r = RULES[Number(b.dataset.check)], el = $('#rc' + b.dataset.check);
    b.disabled = true; el.textContent = ' Reading from X Layer…';
    try {
      const out = await xlayerCall('eth_call', [{ to: RULE_CPU, data: '0x3fc4be56' + word32(r.id) }, 'latest']);
      const n = Number(BigInt('0x' + out.slice(66, 130))), stored = '0x' + out.slice(130, 130 + n * 2);
      const own = '0x' + (await xlayerCall('eth_call', [{ to: RULE_CPU, data: '0x6352211e' + word32(r.id) }, 'latest'])).slice(26);
      const same = stored.toLowerCase() === r.netlist.toLowerCase();
      el.innerHTML = same ? ` <b class="lime">✓ Matches byte for byte</b> (${n} bytes) · owner ${short(own)}` : ` <span class="err">✗ Differs from Khasi’s copy</span>`;
    } catch (e) { el.textContent = ' X Layer didn’t answer. Try again.'; }
    b.disabled = false;
  }; });
}

async function statusPage(version) {
  app.innerHTML = `<section class="page narrow">${onchainTabs('status')}<div class="eyebrow"><span class="small-dot"></span> TAPEOUT STATUS · LIVE FROM X LAYER</div><h1>Is TapeOut <em>safe</em> right now?</h1><p class="page-intro">Khasi checks TapeOut’s contracts on X Layer against TAP-10, the TapeOut spec, every time you open this page. Reads must agree across independent node operators (OKX and dRPC).</p><div id="status" class="status-grid"><p class="page-intro">Reading contracts…</p></div></section>`;
  bind();
  try {
    const s = await khasi.statusSnapshot();
    if (version !== routeID) return;
    const row = (ok, title, text) => `<div class="card-panel status ${ok === true ? 'good' : ok === false ? 'warn' : ''}"><span class="st-icon">${ok === true ? '✓' : ok === false ? '!' : 'i'}</span><div><h3>${title}</h3><p>${text}</p></div></div>`;
    const acc = khasi.hubAllowance(s.hub);
    $('#status').innerHTML = [
      row(acc === 'accepted', 'Messaging hub code', acc === 'accepted' ? 'The DeWEB hub runs code listed in TAP-10.' : `The hub runs <span class="break">${esc(s.hub.implementation)}</span>, which is not on TAP-10’s accepted list. It was swapped in on 18 Nov 2026 (X Layer block 76,218,561). Khasi ${acc === 'needs-ack' ? 'warns you before you post through it' : 'does not post through it'}.`),
      row(s.hub.inEffect, 'Messaging hub sealed', s.hub.inEffect ? 'Sealed: nobody can change the hub anymore.' : `Not sealed. Its owner (<span class="break">${esc(short(s.hub.owner))}</span>) can still replace its code.`),
      row(s.factory.circuitsIntact, 'Circuit code unchanged', s.factory.circuitsIntact ? 'Circuits still run the reviewed implementation, so holders and keys can’t be faked by swapping it.' : 'Circuit code changed: TAP-10 says messaging must stop.'),
      row(s.factory.frozen, 'Processors frozen', s.factory.frozen ? 'Processor code is frozen: nobody can change already-built processors.' : 'Processor code can still be changed by the factory owner.'),
      row(s.factory.inEffect, 'Factory sealed', s.factory.inEffect ? 'The factory is sealed too.' : 'The factory itself is still upgradeable, so its owner could change how processors are registered.'),
      row(MEMBERSHIP_CIRCUIT ? true : null, 'Khasi’s own circuit', MEMBERSHIP_CIRCUIT ? `Who is a member and who is VIP is decided by <button class="textbtn" data-tape="${esc(MEMBERSHIP_CIRCUIT.name || '')}">${esc(MEMBERSHIP_CIRCUIT.name ? MEMBERSHIP_CIRCUIT.name + '.tape' : 'circuit #' + MEMBERSHIP_CIRCUIT.id)}</button>, the Khasi Membership circuit: 23 NAND gates taped out on X Layer. Khasi checks its stored netlist byte for byte, then calls its eval().` : 'Who is a member and who is VIP is decided by the Khasi Membership circuit: 23 NAND gates in TapeOut’s netlist format. Until it is taped out, Khasi runs that exact netlist locally.'),
      row(null, 'Processors on X Layer', `${s.processors} processors registered by the factory. Read at block ${Number(s.block).toLocaleString()}.`),
      row(null, 'Official TapeSend web client', 'TAP-10 allows private-message keys only on www.tapesend.com. On 4 Dec 2026 that domain was a parked “for sale” page, so Khasi never links there and never asks for that signature.'),
    ].join('');
    bind();
  } catch (e) { if (version === routeID) $('#status').innerHTML = `<div class="info-box">${esc(errorText(e))}</div>`; }
}
// ---------- popovers: account menu and notifications ----------
function openPopover(anchor, html) {
  const pop = $('#popover');
  pop.innerHTML = html; pop.hidden = false;
  const r = anchor.getBoundingClientRect();
  pop.style.top = Math.round(r.bottom + window.scrollY + 8) + 'px';
  pop.style.left = Math.round(Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth))) + 'px';
}
function closePopover() { $('#popover').hidden = true; }
document.addEventListener('click', (e) => { if (!$('#popover').hidden && !$('#popover').contains(e.target) && !e.target.closest('#account,#tb-notes,[data-menu]')) closePopover(); });
async function showNotifications(anchor) {
  openPopover(anchor, '<h3 class="pop-title">Notifications</h3><p class="service-note">Loading…</p>');
  try {
    const r = await api('GET', '/api/notifications');
    const text = { like: 'liked your post', reply: 'replied to your post', follow: 'started following you' };
    $('#popover').innerHTML = `<h3 class="pop-title">Notifications</h3>${r.notifications.length ? r.notifications.map((n) => `<button class="note ${n.at > r.seenAt ? 'new' : ''}" ${n.postId ? `data-open="${n.postId}"` : `data-user="${esc(n.user.username)}"`}><span class="avatar">${face(n.user)}</span><span><b>${esc(n.user.displayName)}</b> ${text[n.kind]}${n.snippet ? `: “${esc(n.snippet)}”` : ''}<small>${esc(timeAgo(n.at))}</small></span></button>`).join('') : '<p class="service-note">Nothing yet. When people like, reply or follow, you’ll see it here.</p>'}`;
    $$('#popover [data-open], #popover [data-user]').forEach((b) => { const go = b.dataset.open ? 'post=' + b.dataset.open : 'u=' + b.dataset.user; b.onclick = () => { closePopover(); navigate(go); }; });
    if (notes) { await api('POST', '/api/notifications/seen').catch(() => {}); notes = 0; accountLabel(); }
  } catch (e) { $('#popover').innerHTML = `<p class="service-note">${esc(e.message)}</p>`; }
}
function accountMenu(anchor) {
  if (!me) return navigate('login');
  openPopover(anchor, `<button class="menu-item profile" id="m-profile"><span class="avatar">${face(me)}</span><span><b>${esc(me.displayName)}</b><small>@${esc(me.username)} · see your profile</small></span></button><hr><button class="menu-item" id="m-settings">⚙️ Settings & TapeOut</button><button class="menu-item" id="m-logout">↪ Log out</button>`);
  $('#m-profile').onclick = () => { closePopover(); navigate('u=' + me.username); };
  $('#m-settings').onclick = () => { closePopover(); navigate('settings'); };
  $('#m-logout').onclick = async () => { closePopover(); await api('POST', '/api/logout').catch(() => {}); me = null; unread = 0; notes = 0; accountLabel(); toast('Logged out.'); navigate('home'); route(); };
}

// ---------- router ----------
// Facebook-style shell: left menu for signed-in users, right column (people to follow) on Home.
function setMenu(open) {
  document.body.classList.toggle('menu-open', open);
  if ($('#menu-btn')) $('#menu-btn').setAttribute('aria-expanded', String(open));
}
document.addEventListener('click', (e) => {
  if (e.target.closest('#menu-btn')) { setMenu(!document.body.classList.contains('menu-open')); return; }
  if (e.target.id === 'menu-scrim') setMenu(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
function layout(view, version) {
  const shell = $('#shell'), home = view === 'home' || view === '';
  const showLeft = !!me, showRight = !!me && home;
  // Phones and tablets hide the sidebar; the ☰ button opens it as a panel, and any navigation closes it.
  setMenu(false); if ($('#menu-btn')) $('#menu-btn').hidden = !showLeft;
  shell.className = 'shell' + (showLeft ? ' with-left' : '') + (showRight ? ' with-right' : '') + (!me && home && !DEWEB ? ' landing' : '');
  $('#leftbar').innerHTML = showLeft ? leftbarHTML() : '';
  $('#rightbar').innerHTML = '';
  if (showLeft) { bindPosts($('#leftbar')); $$('#leftbar [data-view]').forEach((b) => { b.onclick = () => navigate(b.dataset.view); }); $$('#leftbar [data-tape]').forEach((b) => { b.onclick = () => navigate('tape=' + b.dataset.tape); }); if ($('#about')) $('#about').onclick = showAbout; }
  if (showRight) void rightbarHTML(version).then((html) => { if (html === null || version !== routeID) return; $('#rightbar').innerHTML = html; bindFollowButtons($('#rightbar')); bindPosts($('#rightbar')); $$('#rightbar [data-view]').forEach((b) => { b.onclick = () => navigate(b.dataset.view); }); });
}
const SERVER_VIEWS = new Set(['home', 'search', 'login', 'register', 'settings', 'messages', 'post', 'u', 'communities', 'c', 'me', 'feed-following', 'feed-vip']);
function dewebHome() {
  const c = MEMBERSHIP_CIRCUIT;
  app.innerHTML = `<section class="page narrow"><div class="eyebrow"><span class="small-dot"></span> KHASI · ONCHAIN EDITION</div><h1>Served from <em>X Layer.</em></h1>
    <p class="page-intro">You are reading Khasi from TapeOut DeWEB. This page’s bytes are stored onchain${c?.name ? ` in the container of circuit <button class="textbtn" data-tape="${esc(c.name)}">${esc(c.name)}.tape</button>` : ' in a TapeOut circuit container'}, and every read below goes straight to X Layer nodes. No Khasi server is involved.</p>
    <div class="buttons"><button class="btn" data-view="explore">Explore TapeOut</button><button class="btn secondary" data-view="square">Onchain Square</button><button class="btn secondary" data-view="lounge">VIP Lounge</button><button class="btn secondary" data-view="status">TapeOut status</button></div>
    <div class="info-box" style="margin-top:24px"><h3 style="margin-bottom:8px">Want the full social app?</h3><p>Accounts, profiles, communities and messages live on the full Khasi app, which needs a server. <a class="textlink" href="${FULL_APP}" target="_blank" rel="noopener">Open Khasi ↗</a></p></div></section>`;
}
async function route() {
  const version = ++routeID, hash = location.hash.slice(1) || 'home';
  clearInterval(pollTimer);
  walletLabel(); accountLabel();
  if (!meLoaded) await loadMe();
  if (version !== routeID) return;
  const view = hash.split('=')[0];
  const section = { communities: 'communities', c: 'communities', square: 'explore', pot: 'explore', circuit: 'explore', rules: 'explore', founders: 'explore', lounge: 'explore', inbox: 'explore', tape: 'explore', explore: 'explore', cpu: 'explore', status: 'explore', u: me && hash === 'u=' + me.username ? 'me' : 'search', post: 'home', messages: 'messages', settings: 'me', login: 'me', register: 'me' }[view] || view;
  $$('nav .nav').forEach((b) => b.classList.toggle('active', b.dataset.view === section || (section === 'me' && b.dataset.view === 'me')));
  layout(view, version);
  try {
    if (DEWEB && SERVER_VIEWS.has(view)) dewebHome();
    else if (hash === 'square') await boardPage('square', version);
    else if (hash === 'lounge') await boardPage('lounge', version);
    else if (hash === 'inbox' || hash.startsWith('inbox=')) await inboxPage(decodeURIComponent(hash.slice(6)), version);
    else if (hash.startsWith('tape=')) await tapePage(hash.slice(5), version);
    else if (hash === 'search') await searchPage(version);
    else if (hash === 'login' || hash === 'register') authPage(hash, version);
    else if (hash === 'settings') await settingsPage(version);
    else if (hash === 'messages') await messagesPage(version);
    else if (hash.startsWith('messages=')) await threadPage(decodeURIComponent(hash.slice(9)), version);
    else if (hash.startsWith('post=')) await postPage(hash.slice(5), version);
    else if (hash.startsWith('u=')) await userPage(decodeURIComponent(hash.slice(2)), version);
    else if (hash === 'communities') await communitiesPage(version);
    else if (hash.startsWith('c=')) await spacePage(hash.slice(2), version);
    else if (hash === 'explore') await explorePage(version);
    else if (hash.startsWith('cpu=')) await processorPage(hash.slice(4), version);
    else if (hash === 'status') await statusPage(version);
    else if (hash === 'pot') await potPage(version);
    else if (hash === 'founders') await foundersPage(version);
    else if (hash === 'start') await startPage();
    else if (hash === 'rules') rulesPage();
    else if (hash === 'circuit') await circuitPage(version);
    else if (hash === 'me') navigate(me ? 'u=' + me.username : 'login');
    else if (hash === 'feed-following' || hash === 'feed-vip') { sessionStorage.setItem('khasi-tab', hash.slice(5)); navigate('home'); }
    else await homePage(version);
    if (version === routeID) bind();
  } catch (e) {
    if (version !== routeID) return;
    app.innerHTML = `<section class="page"><h1>${e.status === 404 ? 'Not found.' : 'Let’s try that again.'}</h1><p class="page-intro">${esc(e.status ? e.message : errorText(e))}</p><div class="buttons"><button class="btn" id="retry-route">Try again ↻</button><button class="btn secondary" data-view="home">Home</button></div></section>`;
    $('#retry-route').onclick = route; bind();
  }
}
// Navigating to a new page scrolls to the top; re-renders of the same page keep the reader's place.
let lastHash = null;
window.addEventListener('hashchange', () => { if (location.hash !== lastHash) { lastHash = location.hash; window.scrollTo(0, 0); } route(); });

$('.close').onclick = () => { walletPickerOpen = false; dialog.close(); };
dialog.addEventListener('close', () => { walletPickerOpen = false; });
dialog.addEventListener('click', (e) => { if (e.target === dialog) { const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close(); } });
$('#wallet').onclick = walletOptions;
$('#account').onclick = (e) => accountMenu(e.currentTarget);
$('#tb-notes').onclick = (e) => showNotifications(e.currentTarget);
$('#top-search').onsubmit = (e) => { e.preventDefault(); const q = e.target.elements.q.value.trim(); if (q) { sessionStorage.setItem('khasi-q', q); if (location.hash === '#search') route(); else navigate('search'); } };
function showAbout() { modal(`<div class="eyebrow">HOW KHASI WORKS</div><h2>Free for everyone.</h2><p><strong>Accounts.</strong> Sign up with a username and password. Post, reply, like, follow and send private messages. No wallet needed.</p><p><strong>TapeOut holders.</strong> Optionally link your wallet in Settings by signing one free message. Khasi counts your TapeOut circuits on X Layer and adds a verified circuit badge to your posts; ${VIP_MIN_CIRCUITS}+ circuits makes you VIP.</p><p><strong>Onchain.</strong> Holders can also publish posts as TapeSend messages on X Layer (TAP-10), from their circuit. Those live on the blockchain, not on Khasi’s server.</p><p><strong>Privacy.</strong> Passwords are stored only as salted PBKDF2 hashes. Direct messages are stored on Khasi’s server, not onchain.</p>`); }
bind();
route();
