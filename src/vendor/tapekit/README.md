# Vendored TapeKit

Unmodified copies of `kernel/src` and `send/module/src` from
[TapeOutProtocol/TapeKit](https://github.com/TapeOutProtocol/TapeKit) at commit
`ebf861bced437b99f20b71deb1445340ea018206` (MIT, see LICENSE). `vectors.json` is TapeKit's TAP-10 test-vector file
from the same commit; `tests/tapekit-vectors.test.mjs` replays it.

Khasi uses these modules for .tape name parsing, multi-node agreement reads,
endpoint resolution, hub inbox and outbox paging, payload checks against the
on-chain digest, and public payload encoding and decoding (TAP-10). Khasi never
calls the key-derivation functions in `keys.js`: TAP-10 section 14.2 reserves
that signature for the official TapeSend client.
