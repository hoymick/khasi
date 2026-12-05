# Launching Khasi on X Layer

Open `/launch` on the Khasi site in a browser wallet (OKX Wallet, MetaMask) holding about **0.09 OKB** on X Layer.
Each step is a transaction the owner signs; each is dry-run against X Layer before the wallet opens.

| Step | What happens | Cost (read live, 5 Dec 2026) |
|---|---|---|
| 1 | Buy 23 NAND transistors on Genesis CPU X (processor 101) | ≈0.000683 OKB |
| 2 | Tape out the Khasi Membership circuit (`circuit/khasi-membership.json`, 23 NAND, 8 in / 2 out) | 0.0013 OKB (`TAPEOUT_FEE`) |
| 3 | Open the circuit's container | 0.08 OKB (opener `FEE()`) |
| 4 | Upload Khasi's onchain edition (14 × 24 KB), verify SHA-256, activate the name if needed | gas only; `monthlyFee()` is 0 |

Rehearsed end to end on a local fork of X Layer mainnet (block 77,662,17x) from a wallet holding exactly 0.09 OKB:
all steps succeeded, total spent 0.0834 OKB at X Layer's 0.02 gwei gas price, `eval()` matched all 256 inputs,
and the stored site matched its SHA-256.

After launch, put the line the page shows into `khasi.config.json` as `"membershipCircuit"` and redeploy: the app and
server then take member/VIP decisions from the circuit's `eval()` on X Layer, after checking its stored netlist byte for byte.

Optional branding: a processor named "Khasi" can be created with `createCPU`, which costs 0.1 BEM on X Layer
(paid to 0x571d…6aF15). The launch page uses Genesis CPU X so no BEM is needed.
