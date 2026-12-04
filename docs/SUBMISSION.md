# Khasi — crypto gifts and community rewards with TapeOut creator provenance

Access link: https://khasi.hoymick240.workers.dev/
TapeOut feature: https://khasi.hoymick240.workers.dev/#tapeout
Repository: https://github.com/hoymick/khasi (private; grant judges access if required).

## Product and users
Khasi lets a creator fund a gift or community reward, share a link and let recipients claim from a wallet. Public campaigns allow one claim per wallet; recipient-only gifts name a designated wallet. The creator can recover unclaimed funds after expiry. The current release uses tKHASI and test OKB on X Layer Testnet; these have no monetary value. It is a working testnet product, not a mainnet payment service.

Target users are communities welcoming members, teams rewarding contributors, creators thanking supporters and individuals sending gifts. Initial distribution will use builder communities on X and Discord, founder-led demonstrations and shareable reward links. These are proposed acquisition channels; no user-growth figures are claimed.

## TapeOut ecosystem use
Khasi uses existing TapeOut contracts and onchain data on **X Layer mainnet, chain 196**. It remains hosted on Cloudflare; DeWEB hosting is optional and is not claimed as published.

- X Layer processor factory: `0x1f09DAeFA827f02CBb40967cc91b259763760761`.
- Factory methods: `cpuCount()` bounds the processor number; `cpuAt(number)` resolves its actual contract.
- Processor method: `ownerOf(circuitId)` returns the current circuit owner. All contract reads in one check use the same pinned block.
- Demonstrated public example: processor #0, contract `0x839bdD6fa7A66416A609A735e11DE5411B98574e`, circuit #1. This is an existing protocol circuit, not a circuit created or owned by Khasi.
- Repeat the lookup at the hosted endpoint or follow the processor address above in the explorer. Live read record: `deployments/tapeout-xlayer-read.json`. Implementation: `src/tapeout.js`; hosted read endpoint: `/api/tapeout?processor=0&circuit=1`.

Anyone can inspect a circuit without a wallet or transaction. A creator can optionally attach a circuit when funding a campaign. Before requesting funding, Khasi compares the current owner with the connected creator wallet. A canonical circuit reference is then stored in the onchain campaign message. On a claim page, Khasi resolves the reference again and compares its current mainnet owner with the creator address from the testnet escrow. Recipients see a match, a mismatch or an unavailable check, together with the real contract, owner, circuit ID and block.

This connects rewards with verifiable TapeOut creator provenance. A match means ownership at the displayed block only: it is not a safety score, identity check, endorsement or claim-eligibility rule. An ownership transfer can change the result. RPC failure never becomes a successful match. The reader currently trusts one configured RPC operator; full multi-operator TAP-10 access-layer validation is not claimed.

## Commercial model and retention
The proposed model is freemium: individual gifts and basic claims remain free; community teams pay for future workspace features such as campaign reporting, custom branding and bulk campaign management. Those paid features and billing are not implemented in this testnet release, and no production revenue is claimed. The current contract charges no platform fee.

Teams would pay to reduce recurring reward administration and make campaign accounting easier. Repeat uses include member onboarding, weekly contributor rewards, event gifts and supporter appreciation. Share links bring recipients back to subsequent campaigns; circuit checks help TapeOut communities verify the creator's relevant onchain ownership.

## Development and verification
The event-period work includes the testnet escrow and faucet, reward creation/share/claim, provider-scoped wallet reconnect fixes, optional account registration infrastructure, hosted UI, faucet cooldown handling and the TapeOut data integration with message-bound circuit references. The repository preserves the code and testnet verification records.

- 61 automated tests pass, including 9 TapeOut cases for chain checks, factory membership, pinned-block reads, missing/burned circuits, owner mismatch, RPC failures and metadata integrity.
- A public mainnet TapeOut circuit lookup and owner comparison were verified from the application preview and direct RPC.
- Testnet contract: `0x662FafAd87F315868C7f0fc4476d570CBa4b97Bb` (chain 1952).
- A campaign funded 100 tKHASI for 20 claims of 5. Two distinct wallets successfully claimed. The funding and claim receipts and duplicate-claim rejection were rechecked against the live testnet RPC on 2026-11-26. Receipts are in `deployments/xlayer-testnet-smoke.json`.
- An attached-circuit campaign funded by the actual holder of an existing mainnet circuit has not yet been demonstrated end to end. Validation, parsing and ownership checks are covered by automated tests; no positive creator badge is fabricated for the Khasi team.
- Email registration with single-use six-digit codes is implemented, with delivery awaiting a verified sender domain. X and Discord sign-in are disabled. Wallet rewards work without an account.

Public campaigns limit claims to one per wallet, not one per person; a person with many wallets can claim several times. The create form tells creators this and points to recipient-only gifts when each reward must reach a specific person. There is no independent security audit. Mainnet reward payments and DeWEB publication are not live. Final eligibility is determined by the organizers; this document describes the implemented data-integration route rather than assuming eligibility.
