# Khasi — a free social app, built on TapeOut

**Say it. Own it.** Anyone can sign up with a username and password, then post, reply, like, follow and send direct messages. TapeOut holders can optionally link their wallet to get a verified circuit badge on their posts, VIP status at 3+ circuits, and the option to publish posts onchain as TapeSend messages on X Layer.

Live: https://khasi.hoymick240.workers.dev/

## Accounts and social (Khasi server, Cloudflare D1)

- **Accounts:** usernames are 3–20 letters, numbers or underscores, and passwords at least 8 characters. Passwords are stored only as salted PBKDF2-SHA256 hashes (100,000 iterations).
- **Sessions:** random 256-bit tokens in `__Host-` HttpOnly, Secure, SameSite=Lax cookies; only their SHA-256 is stored. Changing your password logs out other sessions.
- **Abuse limits:** POSTs must come from the same origin, and sign-ups, logins, posts, follows and messages are rate-limited.
- **Content:** posts (500 characters) with replies and likes. Feeds are For you, Following and VIP. Profiles have a bio, follower counts, follow and message buttons. Direct messages show unread counts. You can search for users.
- **Wallet link (optional):** sign one free message (`personal_sign`). The server recovers the signer, counts the wallet's TapeOut circuits on X Layer itself, and only lets you show a circuit badge your wallet actually holds. One wallet per account.
- **Onchain copies:** a holder can tick "Also publish onchain". The browser sends the TapeSend message from the holder's circuit. The server only marks the post "onchain" after it finds, in the confirmed receipt, a hub `Sent` log to the Square from that circuit's container, sent by the linked wallet and carrying exactly the same text.

Direct messages are stored on Khasi's server, not onchain.

## TapeOut for everyone (free reads, no wallet needed)

- **.tape names in posts:** `5.2.12`, `5.2.12.tape` and `#5@2.12` become links, and the first one gets a live card (owner, processor, opened state) resolved with strict agreement.
- **Explore TapeOut (`#explore`):** all processors from the X Layer factory with their names. Each processor page (`#cpu=N`) has a **community** feed that anyone can post in. Authors whose verified wallet holds a circuit of that processor get a ⛓ Holder badge. There is also a circuits grid with owners and opened state.
- **Onchain in the feed:** the For you feed merges in public posts from the onchain Square in time order, skipping Khasi posts that were mirrored onchain.
- **TapeOut status (`#status`):** live checks of hub code against TAP-10, hub and factory seals, circuit code and processor count, plus the tapesend.com finding.

## Onchain section (TapeOut, X Layer)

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

Layout: `src/api.js` is the accounts/social API (D1, schema in `migrations/0002_social.sql`); `src/social.js` is the TapeOut layer (membership, boards, inbox, profiles, sending); `src/app.js` is the UI; `src/server.js` serves the page and the API; `src/wallet-session.js` scopes wallet events to the chosen provider. Apply the schema with `npm run migrate`. `npm run dev` uses an in-memory SQLite stand-in for D1.

## Limits

- Onchain boards are public to anyone reading X Layer; the holder gate for posting there is enforced by the TapeOut hub itself.
- Circuit discovery scans IDs 1–300 on up to 12 processors where the wallet holds circuits. Any other circuit can be typed by name.
- Khasi reads X Layer only. TAP-10 suggests reading inboxes on every active chain.
- No independent security audit.
