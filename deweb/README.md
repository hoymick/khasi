# Khasi DeWEB edition

`npm run build:deweb` writes a single self-contained `deweb/dist/index.html`. It includes the app, styles and fonts, and has no backend. `deweb/khasi-deweb.zip` contains only that file. `upload-manifest.json` records its byte length, SHA-256 and 24,000-byte chunk count.

This package has been **prepared, not published**. To host Khasi on TapeOut itself:

1. Use an owned X Layer circuit whose container is opened.
2. Upload `index.html` with TapeOut's official tools, keeping the bytes and the SHA-256 from the manifest.
3. Activate the name if needed, open it through a TAP-10 gateway, and test wallet connection from that origin.
4. Record the container, name and receipts in the manifest.

The page only reads from the X Layer nodes listed in `externalData` and talks to the visitor's wallet.
