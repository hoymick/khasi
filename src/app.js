import {
  createKhasi, BOARDS, boardEndpoint, CHAIN_ID, CHAIN_HEX, EXPLORER, VIP_MIN_CIRCUITS, BODY_MAX_BYTES,
  isAddress, checksum, parseTapeName, HubChangedError, endpointId, parseEndpointId, TAPESEND_SOURCE,
} from './social.js';
import { createWalletSession } from './wallet-session.js';

// Extra X Layer hub implementations the operator allows after an explicit user warning (see README, "Hub status").
const ACCEPT_HUBS = typeof KHASI_ACCEPT_HUBS !== 'undefined' ? KHASI_ACCEPT_HUBS : [];
const khasi = createKhasi({ acceptHubs: ACCEPT_HUBS });

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const app = $('#app'), dialog = $('#dialog');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');
const lower = (s) => String(s || '').toLowerCase();
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

let address = null, injected = null, routeID = 0;
let member = null, memberState = 'idle', memberError = '', circuits = [], circuitsState = 'idle';
let activeCircuit = store.get('khasi-active-circuit', '');
let muted = store.get('khasi-muted', []);
let hubAcknowledged = false;
const sending = new Set(); // containers with a transaction whose outcome is not yet known (TAP-10 §20 step 8)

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
function walletLabel() { $('#wallet').innerHTML = address ? esc(short(address)) + (member?.vip ? ' <b class="badge vip">VIP</b>' : '') + ' <span>↗</span>' : 'Connect wallet <span>↗</span>'; }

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
  if (/^(square|lounge|inbox|home)/.test(h)) route();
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
function walletOptions() {
  if (address) {
    walletPickerOpen = false;
    modal(`<div class="eyebrow">YOUR MEMBERSHIP CARD</div><h2>${member?.vip ? 'VIP member' : member?.member ? 'Member' : 'Your wallet'}</h2><p class="break">${esc(address)}</p>
      ${member ? `<div class="balance-grid"><div><small>TapeOut circuits on X Layer</small><strong>${member.count}</strong></div><div><small>Status</small><strong>${member.vip ? 'VIP ✦' : member.member ? 'Member ✓' : 'Not a holder'}</strong></div></div>` : '<p>Checking your circuits…</p>'}
      ${circuits.length ? `<p>Your circuits: ${circuits.slice(0, 12).map((c) => `<button class="textbtn" data-tape="${esc(c.name)}">${esc(c.label)}</button>`).join(' · ')}${circuits.length > 12 ? ' …' : ''}</p>` : ''}
      <button class="btn fullwidth" id="recheck">Recheck circuits ↻</button><button class="wallet-option" id="wallet-reauthorize">Refresh wallet permissions ↗</button><button class="wallet-option" id="disconnect">Disconnect</button>`);
    $('#recheck').onclick = () => { dialog.close(); void loadMembership({ fresh: true }); toast('Rechecking your circuits…'); };
    $('#wallet-reauthorize').onclick = async () => { try { await walletSession.reauthorize(); dialog.close(); toast('Wallet permissions refreshed.'); } catch (e) { toast(errorText(e)); } };
    $('#disconnect').onclick = () => { walletSession.disconnect(); dialog.close(); };
    $$('#dialog [data-tape]').forEach((b) => { b.onclick = () => { dialog.close(); navigate('tape=' + b.dataset.tape); }; });
    return;
  }
  walletPickerOpen = true; requestWallets(); renderWalletPicker();
}
function renderWalletPicker() {
  const opts = [...discovered];
  const add = (name, provider) => { if (provider && typeof provider.request === 'function' && !opts.some((o) => o.provider === provider || o.info.name?.toLowerCase() === name.toLowerCase())) opts.push({ info: { name }, provider }); };
  add('OKX Wallet', window.okxwallet?.ethereum || window.okxwallet);
  for (const p of window.ethereum?.providers || [window.ethereum]) add(p?.isMetaMask ? 'MetaMask' : 'Browser wallet', p);
  modal(`<div class="eyebrow">YOUR CIRCUIT IS YOUR CARD</div><h2>Connect your wallet.</h2><p>Choose the wallet that holds your TapeOut circuit. Khasi asks for your address only. Checking membership needs no signature and no transaction.</p><div id="wallet-choices">${opts.map((o, i) => `<button class="wallet-option" data-provider="${i}">${esc(o.info.name)} <span>↗</span></button>`).join('') || '<p>No wallet extension found. Open this site in your wallet’s browser, or install an EVM wallet.</p>'}</div><p id="wallet-connect-status" role="status"></p>`);
  $$('[data-provider]').forEach((b) => {
    b.onclick = async () => {
      const provider = opts[Number(b.dataset.provider)]?.provider;
      $$('[data-provider]').forEach((x) => { x.disabled = true; });
      $('#wallet-connect-status').textContent = 'Check your wallet to finish connecting…';
      try { const s = await walletSession.connect(provider); if (s.address) { walletPickerOpen = false; if (dialog.open) dialog.close(); toast('Wallet connected. Checking your circuits…'); } }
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
      if (Number(e.code) !== 4902) throw e;
      await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: CHAIN_HEX, chainName: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: ['https://rpc.xlayer.tech'], blockExplorerUrls: [EXPLORER] }] });
    }
  }
  if (Number(await provider.request({ method: 'eth_chainId' })) !== CHAIN_ID) throw Error('Switch your wallet to X Layer (chain 196) to post.');
  const accounts = await provider.request({ method: 'eth_accounts' });
  if (provider !== injected || lower(accounts[0]) !== lower(account)) throw Error('Your wallet account changed. Reconnect and try again.');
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
function home() {
  const card = circuits[0]?.label || '#4246@2.0';
  app.innerHTML = `<section class="hero"><div><div class="eyebrow"><span class="small-dot"></span> TAPEOUT HOLDERS ONLY · X LAYER</div><h1>Your circuit.<br>Your <em>voice.</em></h1><p>The social app for TapeOut holders.<br>Post to the Square. Meet VIPs in the Lounge.<br>Find anyone by their .tape name.</p><div class="buttons"><button class="btn" data-view="square">Enter the Square <span>↗</span></button><button class="btn secondary" data-view="search">Find a .tape name <span>+</span></button></div><div class="micro"><b>↗ X Layer mainnet</b><span>Your circuit is your membership card.</span></div></div><div class="hero-art" aria-label="An illustrative TapeOut membership card"><div class="orbit"></div><div class="orbit two"></div><div class="giftcard"><div class="top">khasi <span>↗</span></div><div class="star">✳</div><div style="font-size:11px;margin-bottom:4px">TAPEOUT MEMBER</div><div class="amount">${esc(card)}</div><div class="bottom"><span>HOLD. OPEN. POST.</span><span>VIP AT ${VIP_MIN_CIRCUITS}+</span></div></div><div class="floating one"><span>✓</span> Holder verified onchain</div><div class="floating two"><span>✦</span> VIP Lounge unlocked</div><div class="art-label">YOUR CIRCUIT, YOUR CARD.</div></div></section>
  <div class="strip"><span class="strip-head">MADE FOR TAPEOUT HOLDERS</span><strong>↗ The Square</strong><strong>✳ VIP Lounge</strong><strong>◇ .tape profiles</strong><span class="strip-head">ONCHAIN. UNCENSORED.</span></div>
  <section class="section"><div class="section-head"><div><h2>Latest in the Square.</h2><p>Public posts from TapeOut holders, read straight from X Layer.</p></div><button class="textbtn" data-view="square">Open the Square ↗</button></div><div id="home-feed" class="feed"><p class="page-intro">Reading the Square from X Layer…</p></div></section>
  <section class="section" style="border-top:1px solid var(--border)"><div class="eyebrow">HOW MEMBERSHIP WORKS</div><h2 style="font-size:32px;font-weight:500;letter-spacing:-1px">Hold. Open. Post.</h2><div class="step-grid"><div><div class="step-num">01 / HOLD</div><h3>Own a circuit.</h3><p>Any TapeOut circuit on X Layer is your membership card. Hold ${VIP_MIN_CIRCUITS} or more and you’re VIP. Sell it and your access goes with it.</p></div><div><div class="step-num">02 / OPEN</div><h3>Open its container.</h3><p>Open your circuit’s container once in TapeOut. It becomes an onchain identity, like #5@2.12, that can post and receive messages.</p></div><div><div class="step-num">03 / POST</div><h3>Say it onchain.</h3><p>Post to the Square, talk in the Lounge or message any .tape name. Every post is a TapeSend message stored by TapeOut on X Layer.</p></div></div></section>
  <section class="bottom-cta"><div><h2>Your circuit is your membership card.</h2><p>Connect your wallet. Khasi checks every TapeOut processor for your circuits.</p></div><button class="btn" ${address ? 'data-view="square"' : 'data-connect'}>${address ? 'Enter the Square ↗' : 'Check my membership ↗'}</button></section>`;
  bind();
  void (async (version) => {
    try {
      const r = await khasi.loadMailbox(boardEndpoint('square'), { limit: 6, muted });
      if (version !== routeID) return;
      const list = r.items.slice(0, 3);
      $('#home-feed').innerHTML = list.length ? list.map((m) => postHTML(m, { showActions: false })).join('') : '<div class="empty"><h3>The Square is quiet.</h3><p>Be the first TapeOut holder to post here.</p><button class="btn" data-view="square">Write the first post ↗</button></div>';
      bind();
    } catch (e) { if (version === routeID) $('#home-feed').innerHTML = `<div class="info-box">${esc(errorText(e))}</div>`; }
  })(routeID);
}

async function boardPage(key, version) {
  const board = BOARDS[key], endpoint = boardEndpoint(key), vipOnly = board.vipOnly;
  const intro = vipOnly
    ? `For holders of ${VIP_MIN_CIRCUITS}+ circuits. Only posts from VIP holders are shown here. Posts are public onchain, so “VIP only” is a room, not a secret.`
    : 'The public board for TapeOut holders. Every post is a TapeSend message from a holder’s circuit, stored by TapeOut on X Layer. Nobody owns this board, and nobody can delete from it.';
  app.innerHTML = `<section class="page"><div class="eyebrow"><span class="small-dot"></span> ${vipOnly ? 'VIP LOUNGE · 3+ CIRCUITS' : 'THE SQUARE · PUBLIC BOARD'}</div><h1>${vipOnly ? 'The <em>VIP</em> Lounge.' : 'Say it <em>onchain.</em>'}</h1><p class="page-intro">${intro}</p><div id="board-gate"></div><div class="create-layout"><div><div id="board-composer"></div><div id="feed" class="feed"><p class="page-intro">Reading posts from X Layer…</p></div><div id="older"></div></div><aside><div class="info-box"><h3 style="margin-bottom:8px">Board address</h3><p class="break">${esc(parseEndpointId(endpoint).container)}</p><p>An ownerless TapeSend inbox on X Layer (chain ${CHAIN_ID}). Khasi reads it with strict agreement across independent X Layer node operators and checks every post against its onchain digest.</p></div><div class="info-box" id="trust">Checking TapeOut hub status…</div>${muted.length ? `<div class="info-box">${muted.length} muted sender(s) on this device. <button class="textbtn" id="unmute">Unmute all</button></div>` : ''}</aside></div></section>`;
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
  app.innerHTML = `<section class="page"><div class="eyebrow"><span class="small-dot"></span> INBOX · TAPESEND ON X LAYER</div><h1>Your <em>inbox.</em></h1><p class="page-intro">Messages sent to your circuit’s TapeSend address. Public messages show here. Private ones are encrypted with TapeSend and stay sealed.</p><div id="inbox-gate"></div><div id="inbox-body"></div></section>`;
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

function searchPage(version) {
  app.innerHTML = `<section class="page"><div class="eyebrow"><span class="small-dot"></span> .TAPE DIRECTORY · X LAYER</div><h1>Find anyone by <em>.tape</em> name.</h1><p class="page-intro">Look up any X Layer circuit: its holder, whether it can receive private messages, its onchain website and what it has posted. Anyone can search. No wallet needed.</p><form class="form-panel" id="search-form"><div class="fields"><label class="field full">.tape name, container address or processor#ID<input name="q" placeholder="5.2.12 · #5@2.12 · 5.2.12.tape · 0x…" required></label></div><button class="btn fullwidth" type="submit" style="margin-top:18px">Look it up ↗</button><p class="service-note" id="search-status" role="status"></p></form>${circuits.length ? `<h2 style="font-size:23px;margin:35px 0 18px">Your circuits</h2><div class="chips">${circuits.map((c) => `<button class="filter" data-tape="${esc(c.name)}">${esc(c.label)}</button>`).join('')}</div>` : ''}<h2 style="font-size:23px;margin:35px 0 18px">Active in the Square</h2><div id="active" class="chips"><p class="page-intro">Reading the Square…</p></div></section>`;
  bind();
  $('#search-form').onsubmit = (e) => {
    e.preventDefault();
    const q = e.target.elements.q.value.trim();
    try { const p = parseTapeName(q); navigate('tape=' + (p.kind === 'name' ? `${p.tokenId}.2.${p.cpu}` : q)); }
    catch (err) { $('#search-status').textContent = errorText(err); }
  };
  void (async () => {
    try {
      const r = await khasi.loadMailbox(boardEndpoint('square'), { limit: 50, muted, perSender: 50 });
      if (version !== routeID) return;
      const seen = new Map();
      for (const m of r.items) if (m.sender?.name && !seen.has(m.sender.name)) seen.set(m.sender.name, m.sender);
      $('#active').innerHTML = seen.size ? [...seen.values()].map((s) => `<button class="filter" data-tape="${esc(s.name)}">${esc(s.label)}</button>`).join('') : '<p class="page-intro">Nobody has posted yet.</p>';
      bind();
    } catch (e) { if (version === routeID) $('#active').innerHTML = `<p class="page-intro">${esc(errorText(e))}</p>`; }
  })();
}

const SITE_CSP = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; media-src data:\">";
async function profilePage(input, version) {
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

// ---------- router ----------
async function route() {
  const version = ++routeID, hash = location.hash.slice(1) || 'home';
  walletLabel();
  const view = hash.split('=')[0];
  $$('nav .nav').forEach((b) => b.classList.toggle('active', b.dataset.view === view || (view === 'tape' && b.dataset.view === 'search')));
  try {
    if (hash === 'square') await boardPage('square', version);
    else if (hash === 'lounge') await boardPage('lounge', version);
    else if (hash === 'inbox' || hash.startsWith('inbox=')) await inboxPage(decodeURIComponent(hash.slice(6)), version);
    else if (hash === 'search') searchPage(version);
    else if (hash.startsWith('tape=')) await profilePage(hash.slice(5), version);
    else home();
    if (version === routeID) bind();
  } catch (e) {
    if (version !== routeID) return;
    app.innerHTML = `<section class="page"><h1>Let’s try that again.</h1><p class="page-intro">${esc(errorText(e))}</p><div class="buttons"><button class="btn" id="retry-route">Try again ↻</button><button class="btn secondary" data-view="home">Home</button></div></section>`;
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
$('#about').onclick = () => modal(`<div class="eyebrow">HOW KHASI WORKS</div><h2>Your circuit is your membership card.</h2><p><strong>Holders only.</strong> Khasi counts your TapeOut circuits across every processor on X Layer. Hold one to post; hold ${VIP_MIN_CIRCUITS}+ for the VIP Lounge. Sell your circuits and access goes with them. The gate is in the app: data on X Layer is public.</p><p><strong>Onchain posts.</strong> Every post is a public TapeSend message (TAP-10), sent from your circuit’s container to TapeOut’s hub on X Layer. Khasi has no server database: it reads the hub directly from several independent X Layer nodes and checks every message against its onchain digest.</p><p><strong>Private messages.</strong> TapeSend encryption keys come from a signature TAP-10 reserves for the official TapeSend client, so Khasi never asks for it. Encrypted messages show as sealed.</p><p><strong>Built on TapeKit.</strong> Khasi uses TapeOut’s MIT-licensed TapeKit for names, reads and message formats.</p>`);
bind();
route();
