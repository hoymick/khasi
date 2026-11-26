# Khasi DeWEB edition

This is an upload package, **not a published DeWEB website**. A live TapeOut container, circuit ID, processor address, publication receipts and access link are still required. The upload manifest intentionally leaves those fields empty.

## Build

Run `npm run build:deweb`. The uploader should receive only `deweb/dist/index.html`. A ready-to-upload `deweb/khasi-deweb.zip` is also provided; it contains only `index.html` at the ZIP root. Recreate the ZIP whenever the DeWEB build changes, and compare the entry SHA-256 against the manifest before uploading. The adjacent manifest and this README are operator documentation, not website files.

To preconfigure a confirmed deployment, run `KHASI_TESTNET_CONTRACT=0x... npm run build:deweb` with the actual Khasi contract address on X Layer Testnet. This validates address syntax; the browser checks the deployed runtime bytecode before use. The default build uses the verified contract in `deployments/xlayer-testnet.json`. Users may still attach a matching Khasi testnet contract in Setup.

The build embeds ethers, the application script, CSS and the Lilita One and Nunito Sans font files. It rejects remaining remote scripts, remote CSS/font URLs and same-origin backend routes. It records the exact byte length, SHA-256 digest and number of 24,000-byte upload chunks. No credentials or server code are included.

## Two separate chains

| Purpose | Chain | ID |
| --- | --- | --- |
| TapeOut container and website storage | X Layer mainnet | 196 |
| Khasi escrow, faucet and all reward transactions | X Layer Testnet | 1952 |

Khasi's reward contract deliberately rejects mainnet deployment and transactions. Publishing the frontend on mainnet does not change that guard. A TapeOut upload uses real OKB for gas and any current container/activation fee; the reward faucet uses tokens without monetary value. Read the current publication fee before approving it.

## Publication

1. Use an owned TapeOut circuit on X Layer and open its container through the official tools. Record the processor address, circuit ID and derived container.
2. Upload `dist/index.html` as `index.html`, preserving its bytes and the SHA-256 from `upload-manifest.json`. The file exceeds a single 24,000-byte chunk; finish every chunk before publishing the final hash.
3. Set the entry/fallback to `index.html` and activate the container's onchain name if necessary. Do not use a BNB or Base container for the X Layer event.
4. Resolve the site through a current TAP-10 gateway. Record the real `tape://<circuit-id>.2.<processor-number>.tape/` name and its working HTTPS gateway link.
5. Verify the served bytes against the manifest. Then test wallet connection from the gateway's independent site origin, switching the wallet to chain 1952 for rewards, and creating/claiming a funded testnet campaign.
6. Add the verified container, circuit and processor details, access URL and publication receipts to the submission and manifest. Until those checks pass, describe the integration as prepared, not deployed or eligible.

## External dependencies and account behavior

The page is self-contained, but it is **not fully independent of external services**: reward reads use `https://testrpc.xlayer.tech/terigon` and TapeOut circuit reads use `https://rpc.xlayer.tech`. Faucets and explorers open externally. Optional email registration open the hosted Khasi app in a separate tab. No authentication API or login cookie is shared across origins. Wallet-only rewards do not require hosted registration.

DeWEB preview sandboxes may not provide a wallet or persistent storage. Transaction testing must use a supported gateway with an independent origin. Do not add an iframe wallet bridge or bypass the viewer's restrictions.

Specification reviewed: https://github.com/TapeOutProtocol/TAPs/blob/main/TAPs/TAP-10.md (draft; checked 2026-11-16). Publication interfaces and fees may change; verify live state.
