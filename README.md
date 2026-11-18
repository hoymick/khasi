# Khasi — testnet phase
Public app: https://khasi.hoymick240.workers.dev/

Khasi creates funded crypto gifts and community rewards on X Layer Testnet (1952). The interface keeps the supplied X Layer palette with rounded Lilita One headings and Nunito Sans text inspired by the supplied Pudgy Penguins reference. Fonts are self-hosted, with OFL notices under `assets/fonts`. Browsing is public. Optional email, X and Discord registration is separate from the user's transaction wallet.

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
- Optional provider-verified profile, single-use email links, X PKCE, Discord OAuth, server sessions and signed wallet linking.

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
- `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`. Callback: `https://khasi.hoymick240.workers.dev/api/auth/discord/callback`. Scope: `identify`.
- `X_CLIENT_ID`, `X_CLIENT_SECRET`. Confidential OAuth 2 client, authorization code with PKCE. Callback: `https://khasi.hoymick240.workers.dev/api/auth/x/callback`. Scopes: `users.read tweet.read`.
- `RESEND_API_KEY`, `EMAIL_FROM`. Use a verified sender domain. Callback email links are generated by the server.

Missing providers appear as Setup pending, never as connected. Provider access tokens are used only to fetch identity and are not persisted. User identities and token hashes reside in D1; sessions use Secure HttpOnly SameSite cookies. Tokens expire and are atomically consumed. The scheduled handler cleans expired sessions/tokens if configured with a cron.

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
10 auth tests with mocked external providers: email sign-in/replay/rate limit, OAuth browser-state binding, X PKCE, wallet proof/replay, session revocation, cross-origin POST rejection and missing-provider handling.
3 faucet-status tests cover chain time, cooldown boundaries, unavailable chain timestamps and wait labels. 9 TapeOut tests cover pinned-block reads, factory membership, ownership comparison, wrong-chain rejection, nonexistent circuits, transport failures, ID validation and message attachment integrity. All 46 automated tests pass.
UI checked for home, private gift form, totals, profile and testnet setup. No independent security audit has been performed.

## Live campaign verification
`deployments/xlayer-testnet-smoke.json` records the funding and claim transaction hashes, observed balances and remaining integration checks. `scripts/verify-live.mjs` verifies the chain, deployed bytecode, successful receipts and events, claim state and duplicate-claim rejection using a read-only call. Run `npm run verify:live`; add `-- --record` to refresh the observation file. No key or wallet signature is used.

The original `deployments/xlayer-testnet.json` balances are deployment-time observations, not current balances. The latest verification observed 905 tKHASI in the creator/claimant wallet and 90 tKHASI reserved in the escrow and 5 tKHASI in the second wallet. Claim counts and balances may change as more wallets participate.

## TapeOut / DeWEB
`npm run build:deweb` embeds the verified testnet contract address and prepares a self-contained frontend at `deweb/dist/index.html`, with embedded fonts, CSS and JavaScript. `deweb/upload-manifest.json` records its size, SHA-256 and upload chunk count. See `deweb/README.md` for publication and verification steps.

The DeWEB edition uses wallet-only testnet rewards and opens optional hosted account settings in a separate tab. It makes no same-origin auth/config API requests. Its external RPC dependency is disclosed; it is not advertised as entirely onchain.

DeWEB publication is optional and remains outstanding. The selected submission route is the implemented TapeOut mainnet-data integration above; Cloudflare remains the access link. The reward contract alone does not establish eligibility. Describe the working integration and relevant addresses accurately; final eligibility is determined by the organizers.

## Live service configuration (2026-11-16)
Discord client ID `1571959024084197416` and encrypted client secret are configured in Cloudflare. The live provider status reports Discord enabled; the browser login still needs completion. The Resend sending-only API key is encrypted in Cloudflare, but email remains disabled until an owned domain is verified and `EMAIL_FROM` is configured. X credentials remain pending. No secret values are committed.

