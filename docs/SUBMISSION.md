# Khasi — a free social app, built on TapeOut

Access link: https://khasi.hoymick240.workers.dev/
Repository: https://github.com/hoymick/khasi (private; grant judges access if required).

## Product and users
Khasi is a free social app. Anyone can register with a username and password, post, reply, like, follow people and send direct messages. No wallet is needed. TapeOut holders can link a wallet to get a verified circuit badge on everything they post, VIP status at 3+ circuits (with a VIP feed), and the option to publish posts onchain on X Layer from their circuit. Everyone can also browse the onchain Square and look up any .tape name.

Target users: TapeOut builders and holders who want a social home that recognises their onchain identity, and their audience, who can join with just a username. Proposed acquisition: TapeOut community channels on X and Discord. No user-growth figures are claimed.

## TapeOut ecosystem use
TapeOut is how Khasi verifies identity and status, and it's where onchain posts live. Accounts themselves need no wallet.

- **Verified badges and VIP** — `balanceOf` on every processor registered by the X Layer factory `0x1f09DAeFA827f02CBb40967cc91b259763760761` (485 processors on 2026-12-04), batched through Multicall3.
- **Identity** — circuits are shown by their TAP-10 names (`#ID@2.processor`). Containers are derived and checked with TapeKit's resolver.
- **Messaging** — every post and message is a TapeSend public message (TAP-10 payload `0x02`, kind `0x00`) sent through the DeWEB hub `0xe61A9C7213a6Aa616C246a2B569e555B417b25ee`. Boards are ownerless hub endpoints.
- **Websites** — profiles preview the circuit's onchain site, SHA-256 verified by TapeKit's kernel and shown only when activated.
- **Reference implementation** — built on TapeKit (MIT), vendored unmodified; TapeKit's TAP-10 vectors pass in Khasi's test suite.

## Safety and protocol findings
- Khasi never asks for the TapeSend key signature (TAP-10 §14.2). Encrypted messages are shown as sealed.
- The X Layer hub was upgraded on 2026-11-18 to an implementation not listed in TAP-10 or TapeKit. Khasi detects this live and tells users before they post. Posting through this specific implementation is allowed only after the user ticks a warning; any other unlisted hub code stops posting, and a one-line config change restores strict §13.8 behaviour. Evidence: `deployments/xlayer-mainnet-checks.json`.
- `www.tapesend.com`, the only origin TAP-10 allows for key creation, currently serves a domain-parking page. Khasi does not link to it.

## Commercial model (proposed, not implemented)
Free for everyone. Proposed paid features: holder-only boards for TapeOut projects (gated by their own processor), and project analytics. No billing exists and no revenue is claimed.

## Development and verification
- Accounts and social API: 11 tests on a real SQLite database. They cover hashing, sessions, cross-origin rejection, rate limits, posts, replies, likes, follows, DM privacy, the signed wallet link, one wallet per account, the VIP feed, and onchain-copy verification against forged receipts.
- 31 further offline tests pass, including TapeKit's TAP-10 vectors, payload and display rules, sealed-message handling, multicall encoding and the send checks (holder, opened, circuits intact, hub accepted). 4 live read-only mainnet tests pass.
- A post built by Khasi was simulated against the live hub without signing. From the real holder of `#1@2.0` it succeeds (about 167k gas). From a non-holder it reverts `NotHolder`.
- The signed-in flow was tested in a headless browser with a simulated wallet holding 58 real circuits: VIP detection, circuit discovery, the composer, the Lounge, the inbox and the hub-status pause.
- No independent security audit.
