# KHASI — judge demo checklist

Live app: https://khasi.hoymick240.workers.dev/

## Three-minute demo
- 0:00–0:30: Explain crypto gifts and community rewards; show homepage and X Layer testnet label.
- 0:30–1:15: Connect a wallet, switch to chain 1952, obtain test OKB and mint tKHASI if eligible. Create and fund a reward; show the transaction and share link.
- 1:15–2:00: Open the claim link with a second wallet, claim, then demonstrate duplicate prevention. If live signing is unavailable, show the recorded receipts in deployments/xlayer-testnet-smoke.json and label them as prior evidence.
- 2:00–2:40: Open https://khasi.hoymick240.workers.dev/#tapeout and look up processor 0, circuit 1. Show the actual processor, owner and pinned block. Explain that this public example is not owned by Khasi. Demonstrate mismatch honestly if using a non-owner wallet.
- 2:40–3:00: Explain target communities, recurring rewards and proposed freemium model. State testnet-only rewards and optional account features.

## Before submitting
- [ ] Run npm ci, npm run compile, npm run build, npm test, npm run check, npm run verify:live in an authorized development environment.
- [ ] Verify hosted endpoint /api/tapeout?processor=0&circuit=1 and wallet reconnect/faucet/claim flows on the deployed site.
- [ ] Record demo; grant judges repository access if required. Keep secrets and private keys out of the recording.
- [ ] Verify current organizer requirements and submit the live link, demo and docs/SUBMISSION.md.

Known gaps: email sender setup, actual circuit-owner funded campaign demonstration, independent security audit. DeWEB publication is not claimed. No new mainnet spending is necessary for the read-only TapeOut demonstration. Historical evidence is not a fresh test result.
