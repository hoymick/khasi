# Khasi — the social app for TapeOut holders

**Your circuit is your membership card.** Khasi is a holders-only social app built on TapeOut's messaging layer (TapeSend, TAP-10) on X Layer mainnet. Hold a TapeOut circuit to post; hold 3 or more to enter the VIP Lounge.

Live: https://khasi.hoymick240.workers.dev/

## What it does

| Feature | How it uses TapeOut |
| --- | --- |
| **Holder gate** | Counts the wallet's circuits with `balanceOf` on every processor the X Layer factory has registered (485 today), batched through Multicall3. No signature, no transaction. Selling your circuits ends your access. |
| **VIP tier** | 3+ circuits. VIP badge, and entry to the VIP Lounge, which only shows posts from VIP holders. |
| **The Square** | A public board. Every post is a public TapeSend message (payload format `0x02`, kind `0x00`) sent from the holder's circuit container to an ownerless board endpoint through the DeWEB hub. There is no Khasi database. |
| **Inbox** | Reads your circuit's TapeSend inbox and outbox. Public messages are shown; encrypted ones are shown as sealed. Send public messages to circuits that have no private key. |
| **.tape profiles** | Any circuit: holder, opened state, private-key status, holder's circuit count, the posts it made in the Square, and a static preview of its onchain website (SHA-256 verified, shown only when activated). |
| **Search** | Every X Layer name form: `5.2.12`, `#5@2.12`, `5.2.12.tape`, container address, processor `0x…#ID`. |

## How it stays faithful to TAP-10

- **Reads** use [TapeKit](https://github.com/TapeOutProtocol/TapeKit) (MIT), vendored unmodified in `src/vendor/tapekit` with its commit recorded. Identity, keys and hub inbox/outbox use strict agreement across independent X Layer node operators (OKX and dRPC). Each payload is checked against its onchain digest. TapeKit's official TAP-10 test vectors run in `npm test`.
- **Display rules**: content is rendered as plain text, bidi and invisible controls are made visible, repeats are shown once, at most 3 messages per sender per page are fetched, block time is used, and senders can be muted.
- **Sending** (§20): the sender must hold the circuit, the container must be opened, the processor implementation must be unchanged, and the hub must be accepted. If the outcome of a send is unknown, no second send from that circuit is allowed until it resolves.
- **No TapeSend keys.** The key-derivation signature in §14.2 is reserved for the official TapeSend client, so Khasi never asks for it and only sends public messages. It sends a public message to a circuit only when that circuit has no usable key (§14.4).

## Hub status (important)

On 2026-11-18 (X Layer block 76218561) the DeWEB hub's owner upgraded the X Layer hub to `0xf6b8…9261`. That implementation is **not** in TAP-10's accepted list or in TapeKit, and its code differs from the listed one. TAP-10 §13.8 says clients must not send while the hub is not accepted. Khasi shows the status live on every board.

- **This deployment:** `khasi.config.json` → `acceptHubs` lists that implementation, so users can post after they tick a box on a warning that explains the hub is unlisted and unsealed. Any other unlisted hub code stops posting entirely.
- **Strict mode:** set `acceptHubs` to `[]`. Reading still works and posting is paused, as TAP-10 requires.

Details and evidence: `deployments/xlayer-mainnet-checks.json`. That file also records that `www.tapesend.com`, the origin TAP-10 reserves for key creation, is currently a parked domain, so Khasi links to TapeKit's source instead.

## Develop

```
npm ci
npm test               # unit tests + TapeKit TAP-10 vectors (offline)
npm run test:mainnet   # read-only checks against X Layer mainnet
npm run dev            # local preview on :3000 (build first)
npm run build          # Cloudflare Worker + browser bundle
npm run deploy         # build and deploy with Wrangler
npm run build:deweb    # single-file index.html for publishing on TapeOut itself
```

Layout: `src/social.js` is the TapeOut layer (membership, boards, inbox, profiles, sending); `src/app.js` is the UI; `src/server.js` only serves the page; `src/wallet-session.js` scopes wallet events to the chosen provider.

## Limits

- The holders-only gate is in the app. TapeSend data on X Layer is public to anyone reading the chain.
- Circuit discovery scans IDs 1–300 on up to 12 processors where the wallet holds circuits. Any other circuit can be typed by name.
- Khasi reads X Layer only. TAP-10 suggests reading inboxes on every active chain.
- No independent security audit.
