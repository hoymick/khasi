# Use Khasi's Trust Chip in your app

The Khasi Trust Chip is a public TapeOut circuit on X Layer mainnet. Any app can ask it the same
question Khasi asks: **should this account's message reach someone's inbox, may it ask for money,
is it muted, is it trusted?** There's no API key, no Khasi server and no fee: you call the
processor's `eval()` directly.

| | |
|---|---|
| Circuit | **14.2.101**, circuit ID **14** |
| Processor | Genesis CPU X, `0x73153e5fd2acac604d49d6ca9fea27b750718f22` (factory index 101) |
| Netlist | 172 NAND gates, TAP-02, 14 inputs, 4 outputs ([`circuit/khasi-trust.json`](../circuit/khasi-trust.json)) |
| Taped out | [`0xbdc476…4544b4ae`](https://www.oklink.com/xlayer/tx/0xbdc476add5deefc40de61b3057767ecf6f533e518cbe91b896768ad04544b4ae), block 77,766,526 |

## Inputs (bit i = input i)

| Bits | Input | Values |
|---|---|---|
| 0–3 | circuits held | 0–15 (cap at 15) |
| 4–5 | account age | 0 under a day, 1 under a week, 2 under 30 days, 3 30 days or more |
| 6–7 | posts and comments | 0 none, 1 one to four, 2 five to nineteen, 3 twenty or more |
| 8–9 | followers | 0 none, 1 one to four, 2 five to nineteen, 3 twenty or more |
| 10–11 | reports in 30 days from real accounts | 0, 1, 2, 3 or more |
| 12 | wallet linked | 0 / 1 |
| 13 | the other person follows them | 0 / 1 |

Bring your own facts: your app decides what counts as a post, a follower or a report.

## Outputs (bit j of the first output byte)

| Bit | Output | Rule |
|---|---|---|
| 0 | INBOX | followed by the other person, or fewer than 2 reports and 3+ trust points |
| 1 | CAN_REQUEST | wallet linked, fewer than 2 reports, and (followed or 4+ points) |
| 2 | CAN_POST | fewer than 3 reports |
| 3 | TRUSTED | no reports and 6+ points |

Trust points: circuits held (1+ = 2, 3+ = 3), account age (a week+ = 1, 30 days+ = 2),
activity (1+ = 1, 20+ = 2), followers (5+ = 1, 20+ = 2), linked wallet (1). Maximum 10.

## Call it (any JavaScript, no library)

```js
const CPU = '0x73153e5fd2acac604d49d6ca9fea27b750718f22', ID = 14;
const word = (v) => BigInt(v).toString(16).padStart(64, '0');

async function askTrustChip(v) {                       // v: the 14 input bits as one number
  const input = (v & 255).toString(16).padStart(2, '0') + ((v >> 8) & 255).toString(16).padStart(2, '0');
  const data = '0x934d06ea' + word(ID) + word(0x40) + word(2) + input.padEnd(64, '0'); // eval(uint256,bytes)
  const r = await fetch('https://rpc.xlayer.tech', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: CPU, data }, 'latest'] }) });
  const b = parseInt((await r.json()).result.slice(130, 132), 16);
  return { inbox: !!(b & 1), canRequest: !!(b & 2), canPost: !!(b & 4), trusted: !!(b & 8) };
}

// A 40-day-old account with a linked wallet, 2 circuits, 6 posts, no followers, no reports:
// 2 circuits | age 3 << 4 | activity 2 << 6 | wallet 1 << 12
askTrustChip(2 | (3 << 4) | (2 << 6) | (1 << 12)).then(console.log);
// -> { inbox: true, canRequest: true, canPost: true, trusted: true }
```

From Solidity: `ITapeOutProcessor(0x7315…8f22).eval(14, abi.encodePacked(uint8(v & 255), uint8(v >> 8)))`
returns the output byte. [`pot/KhasiPot.sol`](../pot/KhasiPot.sol) does the same with the membership chip 13.2.101.

## Check before you trust

Read the stored netlist with `netlist(14)` (`0x3fc4be56`) and compare it with
`circuit/khasi-trust.json`. Khasi does this on every decision. The test suite checks the netlist
against the written rule on all 16,384 inputs (`tests/trust.test.mjs`).
