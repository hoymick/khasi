# Khasi — testnet phase
Public app: https://khasi.hoymick240.workers.dev/

Khasi creates funded crypto gifts and community rewards on X Layer Testnet (1952). The interface keeps the supplied X Layer palette with rounded Lilita One headings and Nunito Sans text inspired by the supplied Pudgy Penguins reference. Fonts are self-hosted, with OFL notices under `assets/fonts`. Browsing is public. Email code registration is separate from the user's transaction wallet.

## TapeOut integration on X Layer mainnet
Khasi stays on Cloudflare and uses TapeOut onchain data on X Layer mainnet (196). `/#tapeout` resolves a processor through factory `0x1f09DAeFA827f02CBb40967cc91b259763760761`, reads `ownerOf(circuitId)` at the same pinned block and optionally compares the owner with a creator wallet. No mainnet transaction, signature, circuit purchase or container fee is required for reads. The hosted app uses a fixed-target Worker RPC reader at `/api/tapeout`; the optional DeWEB package reads the same fixed RPC directly. A single RPC operator is used; this is not full multi-operator TAP-10 validation.

Creators may attach a circuit while funding a campaign. Khasi checks ownership before requesting funding and writes a canonical `[khasi:tapeout:v1:processor:circuit]` suffix into the existing onchain message. The claim page extracts that reference, resolves the processor again, compares its current owner with the campaign creator from the testnet contract and shows the pinned block. Ownership transfers or RPC failures never produce a verified match. This check is provenance only; it is not a safety rating, legal identity, endorsement or contract-enforced claim eligibility. Older campaigns remain usable and are labelled as having no attached circuit.

Live read evidence is in `deployments/tapeout-xlayer-read.json`: processor #0, contract `0x839bdD6fa7A66416A609A735e11DE5411B98574e`, circuit #1. This is a public protocol example, not a circuit owned by the Khasi team. Users can repeat the check with processor 0 / circuit 1. Documentation: https://github.com/TapeOutProtocol/TAPs/blob/main/TAPs/TAP-10.md .

## Ready in this build
- Testnet-only escrow plus an ERC-20-compatible tKHASI faucet token, 1,000 tokens per wallet per hour. The UI reads the onchain cooldown, disables repeat minting, and shows when the next claim is available.
- Public one-per-wallet campaigns and recipient-only gifts. Recipient-only means restricted redemption, not private blockchain data.
- Exact funding, expiry, replay prevention and creator-only remainder withdrawal.
- Native test OKB or tKHASI rewards; mainnet deployments and transactions blocked.
- Onchain metadata and claims, cross-device claim links, bytecode verification and explorer links.
- Wallet network switching, refreshed EIP-6963 discovery, rejected transaction handling and token watch requests.
- Provider-scoped wallet sessions: disconnect/reconnect, listener cleanup, silent permission refresh on tab focus, late wallet discovery, pending-request feedback and stale-response protection.
- Email registration with a six-digit verification code, server sessions and signed wallet linking. X, Discord and legacy email-link sign-in routes are disabled.

## Test the deployed app (wallet approval required)
1. Open `/#setup`, connect a wallet and switch to X Layer Testnet. The shared contract is already configured.
2. Get test OKB for gas at the official faucet linked in the app.
3. Click Get 1,000 tKHASI and approve in your wallet. Each wallet can mint once per hour; the UI displays the onchain cooldown.
4. Fund a campaign, share its claim link, open it from a second wallet and claim.

For a separate deployment, use Deploy new testnet contract in setup, approve in your wallet, then configure its verified address using the setup link or the Worker's `KHASI_CONTRACT` variable.

Live X Layer Testnet contract: `0x662FafAd87F315868C7f0fc4476d570CBa4b97Bb` (chain 1952), deployed 2026-11-17 from `0x6e0154Bb77480E937cC7d01FdE8Ea9988418CA0C`. Runtime code independently matches the compiled artifact. The public Worker’s `/api/config` returns this address. Details: `deployments/xlayer-testnet.json`.

Deployment and a successful 1,000 tKHASI faucet mint are verified. Campaign #0 has been funded with 100 tKHASI (20 claims of 5), and two 5 tKHASI claims from distinct wallets are verified. The second wallet, `0x79dc01646AAB3da363Bf9b42B9d4cDB710693a62`, received 5 tKHASI. Duplicate claims are rejected for both wallets. Never use real mainnet funds.

## Registration activation
Cloudflare D1: `khasi-auth` (`fbe9ea15-f570-4bc8-9fd3-711da5c4b153`), binding `AUTH_DB`. Schema: `migrations/0001_auth.sql`.

Set provider credentials as Cloudflare Worker secrets, never browser variables:
- X and Discord sign-in are disabled. Existing account records remain in D1.
- `RESEND_API_KEY`, `EMAIL_FROM`. Use a verified sender domain. Email registration uses six-digit codes instead of links. Configure a verified sending-domain address; the Resend testing sender is not a production alternative.

The app reports when email registration is temporarily unavailable. User identities and token hashes reside in D1; sessions use Secure HttpOnly SameSite cookies. Tokens expire and are atomically consumed. The scheduled handler cleans expired sessions/tokens if configured with a cron.

## Development
`npm ci`
`npm run compile`
`npm run build`
`npm test`
`npm run check`
`npm run verify:live` (read-only X Layer Testnet verification; requires Node 22+ with native fetch)
`npm run deploy` (requires Cloudflare authentication)

`npm run dev -- --port 4173` serves a local Worker preview without provider secrets. Bundled Worker: `cloudflare-worker.mjs`; source: `src/`. Solidity targets the Paris EVM for compatibility.

## Verification
11 contract tests: funding, faucet cooldown, recipient restriction, duplicate claim, exhaustion, native accounting, expiry, withdrawal authorization, pagination, allowances and mainnet rejection.
13 wallet-session regression tests cover reconnects, external permission changes, stale providers, pending requests, transport recovery, stale authorization refresh, permission revocation, explicit account-permission repair and rejection/retry.
23 auth tests with mocked email delivery: email-code registration, cookie binding, single-use consumption, expiration, five-attempt lockout, concurrent requests, resend invalidation, hourly recipient/IP limits, delivery failure, disabled legacy routes, wallet proof and session revocation.
5 faucet tests cover chain time, cooldown boundaries, unavailable chain timestamps, wait labels, missing gas and generic wallet errors after a mint. 9 TapeOut tests cover pinned-block reads, factory membership, ownership comparison, wrong-chain rejection, nonexistent circuits, transport failures, ID validation and message attachment integrity. All 61 automated tests pass.
UI checked for home, private gift form, totals, profile and testnet setup. No independent security audit has been performed.

## Live campaign verification
`deployments/xlayer-testnet-smoke.json` records the funding and claim transaction hashes, observed balances and remaining integration checks. `scripts/verify-live.mjs` verifies the chain, deployed bytecode, successful receipts and events, claim state and duplicate-claim rejection using a read-only call. Run `npm run verify:live`; add `-- --record` to refresh the observation file. No key or wallet signature is used.

The original `deployments/xlayer-testnet.json` balances are deployment-time observations, not current balances. The latest verification observed 905 tKHASI in the creator/claimant wallet and 90 tKHASI reserved in the escrow and 5 tKHASI in the second wallet. Claim counts and balances may change as more wallets participate.

## TapeOut / DeWEB
`npm run build:deweb` embeds the verified testnet contract address and prepares a self-contained frontend at `deweb/dist/index.html`, with embedded fonts, CSS and JavaScript. `deweb/upload-manifest.json` records its size, SHA-256 and upload chunk count. See `deweb/README.md` for publication and verification steps.

The DeWEB edition uses wallet-only testnet rewards and opens optional hosted account settings in a separate tab. It makes no same-origin auth/config API requests. Its external RPC dependency is disclosed; it is not advertised as entirely onchain.

DeWEB publication is optional and remains outstanding. The selected submission route is the implemented TapeOut mainnet-data integration above; Cloudflare remains the access link. The reward contract alone does not establish eligibility. Describe the working integration and relevant addresses accurately; final eligibility is determined by the organizers.

## Email verification-code registration
POST `/api/auth/email/register` sends a six-digit random code through Resend and sets a Secure HttpOnly SameSite browser-challenge cookie. POST `/api/auth/email/verify` accepts the code from that same browser. Codes expire in 10 minutes, are stored as nonce-bound SHA-256 hashes and are atomically consumed once. An account/session is created only after successful verification. The browser restores pending verification after reload via `/api/auth/status`; `/api/auth/email/cancel` invalidates it.

Resends have a 60-second cooldown, a 10-per-hour email budget and a 30-per-hour IP budget. Each challenge permits at most five verification attempts, including malformed codes. Rate limits and attempts use conditional SQL writes rather than browser-only timers. A successful resend invalidates previous codes for that email. Delivery failure creates no usable challenge, and the response never includes a code. Existing verified emails cannot be silently replaced.

The old email-link, X and Discord OAuth endpoints return 404. Wallet features are available without registration. As checked on 2026-11-18, the Resend account has no verified domains and Cloudflare has no `EMAIL_FROM`. The flow is implemented and tested with a mocked mail provider, but public code delivery cannot activate until a sender domain is verified and `EMAIL_FROM` is configured. No live successful email delivery is claimed.
