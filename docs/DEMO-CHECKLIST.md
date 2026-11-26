# Khasi judge demo and submission

- [Official submission form](https://forms.gle/EoDNbxQ65dev1wFd9)
- [Khasi app](https://khasi.hoymick240.workers.dev/)
- [TapeOut ownership lookup](https://khasi.hoymick240.workers.dev/#tapeout)
- [Verified campaign #0](https://khasi.hoymick240.workers.dev/#claim=0x662FafAd87F315868C7f0fc4476d570CBa4b97Bb:0)
- [Product, market, revenue model and protocol details](SUBMISSION.md)

## Elevator pitch

Khasi lets creators and community teams fund crypto gifts and rewards and share them with a claim link. Khasi reads TapeOut circuit ownership from X Layer mainnet so recipients can verify that a creator owns an attached circuit. The live reward flow uses X Layer Testnet. Individual gifts are free in the proposed model, with paid branding, reporting and bulk campaign tools planned for teams that reward contributors regularly.

## Release verification

- [x] Clean dependency installation, contract compilation, production build, syntax checks and 61 automated tests.
- [x] Deployed the release to the existing Cloudflare Worker, active version `42c566e7`.
- [x] Confirmed the hosted app shows email-code registration and that X and Discord sign-in routes return 404. Live email delivery requires a verified sender domain and `EMAIL_FROM`.
- [x] Rechecked campaign funding, two distinct claims and duplicate-claim rejection against live X Layer Testnet. See [the receipt record](../deployments/xlayer-testnet-smoke.json).
- [x] Ran the public TapeOut lookup from the deployed app using processor 0 and circuit 1. The result displayed the processor contract, circuit owner and pinned mainnet block.

## Submit the entry

The form requires a full name, nationality, project name, 256×256 logo under 10 MB, Telegram handle, project X account, team email, team size, team background, elevator pitch, GitHub URL and a demo video URL. It also accepts the app URL. Upload the logo and use a video URL accessible to judges. The video must be at most three minutes. Provide judge access to the private repository through the organizer's requested process.

For the demo, show the reward creation form, the recorded testnet campaign and receipts, and the live TapeOut ownership lookup. Identify processor 0 / circuit 1 as a public example. The recorded reward campaign has no attached circuit. A live campaign funded by the actual holder of an attached circuit remains unverified. The DeWEB package is prepared for upload. Cloudflare is the live access link.
