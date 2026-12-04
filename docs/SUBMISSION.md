# Khasi — a free social app for the TapeOut onchain web

Access link: https://khasi.hoymick240.workers.dev/
Repository: https://github.com/hoymick/khasi (private; grant judges access if required).

## Product and users
Khasi is a free social app, laid out like Facebook. Anyone can sign up with a username and password, then post, reply, like, follow people, send direct messages, upload a profile photo and get notifications. No wallet or money is needed.

Six official communities about TapeOut and X Layer are built in: 🛠 TapeOut Builders, ⚡ X Layer Hub, 🌐 .tape Sites, 💎 Circuit Collectors, 🧩 DeWEB & TapeSend Devs and 👋 New to TapeOut. Anyone can join and post. Joined communities get their own feed tab.

Most TapeOut features work for everyone, without owning anything:
- **.tape names come alive in posts.** Mention a circuit such as `5.2.12.tape` or `#5@2.12` and Khasi shows a live card with its owner, its processor and whether its onchain website and inbox are open.
- **Explore TapeOut.** A directory of all 485 processors on X Layer with their names. Each processor has a Khasi **community** that anyone can join and post in, plus a grid of its circuits, their owners and their status.
- **Onchain posts in the feed.** Public TapeSend messages from TapeOut's onchain Square appear in the main "For you" feed next to regular posts.
- **TapeOut status.** A live safety page for TapeOut's contracts on X Layer.

Holders get more:
- **Verified badge.** They link a wallet by signing one free message. Khasi then shows a verified ⛓ circuit badge, a ⛓ Holder badge in their processors' communities, and VIP at 3+ circuits.
- **Onchain posts.** Holders can also publish any post onchain from their circuit.

Target users are TapeOut builders and collectors, plus the people who follow them. Proposed acquisition: TapeOut community channels on X and Discord, with processor communities as the hook for each collection's holders. No user-growth figures are claimed.

## Sample content
To show how the app feels, the live site includes 6 sample accounts (`demo_ada`, `demo_kofi`, `demo_lina`, `demo_max`, `demo_zara`, `demo_tunde`). Each shows a grey **Demo** tag next to its name, has a bio saying it is a sample account, and has an abstract generated avatar. Their 18 posts, 8 replies, likes and follows were written for the demo. They are not real users, and they are not counted as traction. They can be removed with one database command (`DELETE` where `role = 'demo'`).

## TapeOut ecosystem use
- **Identity:** TAP-10 `.tape` names and circuit resolution (factory → processor → `ownerOf` → container), read with TapeKit (MIT, vendored unmodified; its TAP-10 vectors pass in Khasi's tests).
- **Directory and communities:** every processor from the X Layer factory (`0x1f09DAeFA827f02CBb40967cc91b259763760761`), names via `name()`, circuits via `ownerOf`, and opened state via the container opener, all batched through Multicall3.
- **Verified holders:** the server recovers the wallet from a signed message, then counts `balanceOf` on every processor itself, so badges can't be claimed by editing a request.
- **Messaging (TapeSend, TAP-10):** public posts are sent from the holder's circuit container to an ownerless Square endpoint through the DeWEB hub (`0xe61A9C7213a6Aa616C246a2B569e555B417b25ee`). A post only shows as "⛓ onchain" after the server finds the matching hub `Sent` log in the confirmed receipt.
- **Websites:** circuit profiles preview the circuit's onchain site, SHA-256 verified, and only when it is activated.

## Safety findings, shown live on the status page
- **Unlisted hub code:** on 2026-11-18 the X Layer hub was upgraded to code that is not in TAP-10 or TapeKit. Khasi detects it, explains it, and asks before posting through it. Evidence: `deployments/xlayer-mainnet-checks.json`.
- **No key signatures:** Khasi never asks for the TapeSend key signature (TAP-10 §14.2).
- **Parked TapeSend domain:** `www.tapesend.com` is currently a parked domain, so Khasi doesn't link to it.

## Commercial model (proposed, not implemented)
Free for everyone. Proposed paid features: official, moderated processor communities for TapeOut projects, analytics for collection owners, and promoted posts. No billing exists, and no revenue is claimed.

## Development and verification
- **Tests:** 47 automated tests pass. They cover TapeKit's TAP-10 vectors; accounts, hashing, sessions, rate limits and cross-origin rejection; posts, likes, replies, follows, DMs and notifications; photo type checks; the dev badge; communities and the holder badge; the signed wallet link; and onchain-post verification against forged receipts. 4 live read-only mainnet tests also pass.
- **Mainnet reads:** the directory (485 processors), circuit scans, .tape cards and the status page were checked against X Layer mainnet.
- **Hub simulation:** a post built by Khasi was simulated against the live hub without signing. It succeeds from the real holder of `#1@2.0` and reverts with `NotHolder` from anyone else.
- **Live site:** every account flow was tested in a browser on the live site, and the test accounts were deleted afterwards.
- **Not yet demonstrated:** a real onchain post and a real holder badge on the live site, because the team does not own a circuit yet.
- **Audit:** none. There has been no independent security audit.
