# Khasi: the social app for the TapeOut and X Layer community

| | |
|---|---|
| **Live app** | https://khasi.hoymick240.workers.dev |
| **Onchain edition (DeWEB)** | **13.2.101.tape**, opened through the gateway at https://13-2-101.tapekit.org |
| **Khasi's own circuit** | **13.2.101**: Khasi Membership, circuit #13 on Genesis CPU X (processor 101, `0x73153e5fd2acac604d49d6ca9fea27b750718f22`), X Layer mainnet |
| **Circuit owner** | `0xa6add5e1448523563fa9505486a3c9698533b676` ([explorer](https://www.oklink.com/xlayer/address/0xa6add5e1448523563fa9505486a3c9698533b676)) |
| **Circuit container** | `0x72b48a90a929339e62fd1333e3a16ae9c392933e` (opened and live) |
| **First onchain post** | "Gm from Khasi's own circuit 13.2.101", block 77,718,702, tx [`0x38103ea2…1f89256`](https://www.oklink.com/xlayer/tx/0x38103ea22dfd47e701c173800bc7f5ae9e7adae040d689a91f827a4801f89256) |
| **Repository** | https://github.com/hoymick/khasi (public) |
| **Demo video (2:40)** | https://www.youtube.com/watch?v=Yw5-0Fuwg0g |
| **X** | [@Khasiontape](https://x.com/Khasiontape) |

## In one paragraph

Khasi is a free social app, laid out like Facebook, built around TapeOut. Anyone can join with a username and password: no wallet, no gas, no seed phrase. Then TapeOut becomes the fabric of the app. Your circuit is your badge. Who counts as a member or VIP is decided onchain by Khasi's own taped-out circuit. Every TapeOut processor has a community. `.tape` names in posts turn into live cards. Posts can be published onchain through TapeSend. Friends can pay each other in OKB or stablecoins right in chat, verified on X Layer. And Khasi itself is hosted on TapeOut's DeWEB as `13.2.101.tape`.

## Who it is for

- **TapeOut builders and collectors**, who today have no shared place to talk, show circuits and find each other. Most of the ecosystem's tools are dashboards, markets and explorers.
- **Their friends and followers**, who are curious but have no wallet. Khasi lets them join first and meet TapeOut through people, not through a wallet prompt.
- **New X Layer users.** Khasi is a gentle first app: social first, crypto when you want it.

## Every feature

### Accounts and profiles
- **Free sign-up** with a username, password and repeated password. No wallet or money needed.
- **Secure by default:** passwords hashed with PBKDF2-SHA256 (100,000 rounds), sessions in `__Host-` HttpOnly, Secure cookies stored only as hashes, rate limits, and cross-site requests refused.
- **Profiles** with a photo upload (type checked from the file's own bytes), display name, bio, follower and following counts, and separate **Posts** and **Comments** tabs.
- **Follow** people, with a "Follows you" chip and a **Follow back** button.
- **Followers and following lists:** tap either count on a profile to see the people and follow back in one tap.
- **Wallet stays connected** after a reload, without a popup, until you press Disconnect.
- **Notifications** for likes, comments and new followers, with an unread count.
- **Find people** search, which also understands `.tape` names.
- **Verified marks:** a small ✓ for the Khasi dev, so nothing passes as an official account.

### Posts and comments
- **A Facebook-style feed** with tabs: For you, Following, VIP and Communities.
- **Posts** with likes, comments and share links. Post options let the author delete their own posts.
- **Comment threads:** comments sit under the post as compact bubbles, with their own likes and deletes, never mixed into the feed as posts.
- **`.tape` names come alive.** Write `5.2.12` or `#5@2.12` and Khasi shows a live card read from X Layer: the circuit's owner, its processor, and whether its website and inbox are open.
- **Onchain copy.** Holders can tick "Also publish onchain" and the post is also sent through TapeSend from their circuit. It shows "⛓ Also onchain on X Layer" only after the server finds the matching hub `Sent` log in a confirmed receipt.

### Communities
- **Six official communities:** 🛠 TapeOut Builders, ⚡ X Layer Hub, 🌐 .tape Sites, 💎 Circuit Collectors, 🧩 DeWEB & TapeSend Devs and 👋 New to TapeOut. Anyone can join and post; joined ones get their own feed tab.
- **A community for every TapeOut processor** (485 on X Layer). Anyone can post. Verified holders of a circuit in that processor get a **⛓ Holder** badge there.

### Messaging
- **Private direct messages** with unread counts and a clean conversation list.
- **Message requests, decided by the Trust Chip:** whether a message from someone you don't follow reaches your inbox or waits in **Requests** is decided by Khasi's second circuit, the 172-gate Trust Chip **14.2.101** (circuit ID 14 on processor `0x73153e5fd2acac604d49d6ca9fea27b750718f22`, taped out in tx `0xbdc476add5deefc40de61b3057767ecf6f533e518cbe91b896768ad04544b4ae`), from the sender's circuits, account age, activity, followers, reports and wallet. You can **Accept** or **Delete** requests.
- **The Trust Chip also decides** who may ask for money in chat, who is muted by reports (3 or more from real accounts in 30 days), and who earns the **Trusted** badge. Anyone can open **How the Trust Chip sees @name** to see every input and answer, and whether X Layer decided it.
- **📷 Photos in chat,** shrunk in the browser, stored privately, and served only to the two people in the chat.
- **💸 Pay in chat:** send OKB, USD₮0, USDT or USDC on X Layer, wallet to wallet. Khasi never holds funds.
  - It pays only to a wallet the recipient has proved is theirs by signing.
  - Every payment is dry-run before the wallet opens.
  - The payment card appears only after the server confirms the transfer on agreeing X Layer nodes, from the sender's linked wallet to the recipient's.
  - Each transaction can be shown once. Nobody can fake "I sent it".
- **Test money:** a switch in the Pay dialog sends free test OKB on X Layer testnet (chain 1952) instead, so judges and new users can try payments for free. Test payments get the same checks against the testnet, carry a TEST label, link to the testnet explorer and can never pass as real ones. Test money covers test OKB and Circle's official testnet USDC (`0xDec90b78111Ba2fc6FC6d84d8B9ec159A2d4b9B3` on chain 1952). Test USDT and USD₮0 stay off because no official testnet versions are known. Every chat also links to the X Layer testnet faucet (https://web3.okx.com/xlayer/faucet) for free test OKB.
- **🧾 Request money:** ask someone in a chat to pay you a set amount. They get a card with a one-tap Pay, already filled in. Nothing moves until they pay.

### TapeOut, all through the app
- **Your circuit is your badge.** Link a wallet by signing one free message. The server recovers the address and counts circuits across every processor itself, so a badge can't be claimed by editing a request.
- **Khasi's own circuit decides membership.** Member (1+ circuits) and VIP (3+ circuits) come from the **Khasi Membership circuit 13.2.101**, 23 NAND gates taped out on X Layer. Before trusting it, Khasi checks that the stored netlist is byte for byte the published one, then calls the processor's own `eval()`.
- **VIP feed and VIP Lounge** for holders of 3+ circuits.
- **Onchain Square and VIP Lounge:** public TapeSend boards read straight from the hub, sent from your circuit's container.
- **Explore TapeOut:** a directory of every processor on X Layer, with names, circuits, owners and whether each container is open.
- **`.tape` sites inside Khasi:** circuit profiles preview the circuit's onchain website, SHA-256 checked, shown only when activated.
- **TapeOut status page:** a live safety check of TapeOut's contracts on X Layer, including which circuit decides Khasi's rules.

### Khasi lives onchain too
- **Onchain edition on DeWEB:** a server-free edition of Khasi (Explore, Onchain Square, VIP Lounge, status) is stored in the container of circuit 13.2.101: 14 chunks, about 326 KB, SHA-256 verified after upload. Every read it makes goes straight to X Layer nodes.
- **The launch page** (`/launch`) takes any owner through the whole tape-out in their own wallet: buy transistors, tape out, open the container, upload and activate. It dry-runs every step first and can resume from the chain if interrupted. It was rehearsed end to end on a fork of X Layer mainnet before real money was spent.

## Why Khasi stands out

1. **It is the only social app in the program.** Most entries are finance, mining or tooling: escrow, lending, bounties, miner rentals, dashboards. Khasi is the place where the TapeOut community gathers.
2. **Anyone can use it.** Free accounts with no wallet mean real people, not just existing holders, can join. TapeOut is introduced through friends, badges and communities rather than a wallet prompt.
3. **TapeOut is the backbone, not a sticker.** Identity, badges, VIP, communities, onchain posts, `.tape` cards, site previews and the status page all come from TapeOut, and the membership rule is a TapeOut circuit.
4. **The circuit runs the app.** Khasi doesn't just own a circuit as a trophy. Its `eval()` decides, on every check, who is a member and who is VIP, after a byte-for-byte check that the circuit is the published one. Anyone can verify the rule.
5. **Hosted on TapeOut.** Khasi's onchain edition is a real `.tape` site at `13.2.101.tape`.
6. **Real money flows, safely.** In-chat payments in OKB and stablecoins grow X Layer usage, and the verification model makes fake payment screenshots impossible inside Khasi.
7. **Safety-first engineering.** Khasi reads TapeOut through TapeKit with multi-node agreement, refuses to sign key requests it shouldn't, and surfaces protocol risks to users (below).
8. **Cheap to run, cheap to join.** The whole tape-out cost about 0.083 OKB. Users pay nothing to join; holders pay only tiny gas for onchain actions.

## Safety findings, shown live on the status page

- **Unlisted hub upgrade.** On 2026-11-18 the X Layer TapeSend hub (`0xe61A9C72…`) was upgraded to code that is not in TAP-10 or TapeKit. Khasi detects it, explains it, and asks the user before posting through it. Evidence: `deployments/xlayer-mainnet-checks.json`.
- **Unlisted factory implementation.** The X Layer processor factory (`0x1f09DAeF…`) now runs implementation `0x336e9f0f4c3fee7c8c803377e4dea00293f4ae2a`, not the `0x74956236Ab64eD143933040B4137E8A352e4d17b` listed in TAP-10's deployment table.
- **No key signatures.** TAP-10 reserves the TapeSend key-derivation signature for `www.tapesend.com`. Khasi never asks for it.
- **Parked TapeSend domain.** `www.tapesend.com` is currently a parked domain, so Khasi doesn't link to it.

## Business model (proposed, not built yet)

- **Free for everyone,** always.
- **Sponsored and official communities** for TapeOut projects and processors, with moderation tools and pinned posts.
- **Analytics for collection owners:** holder growth, engagement and community activity.
- **Promoted posts** in the feed and communities.
- **Optional small fee on in-chat payments** later, disclosed up front.

No billing exists yet, and no revenue or user numbers are claimed.

## Proof and verification

- **72 automated tests pass.** They cover:
  - accounts, sessions, rate limits and cross-site refusal;
  - posts, comments, likes, follows (with follow-back info), followers and following lists, DMs, message requests and notifications;
  - chat photos (privacy), chat payments (verification, refusal of forged, failed and foreign transactions, one-time use) test-money payments on X Layer testnet (including test USDC) and payment requests;
  - the signed wallet link and holder badges;
  - onchain-post verification against forged receipts;
  - the Trust Chip against its written rule on all 16,384 inputs, chip-routed DMs, gated payment requests, reports and muting;
  - TapeKit's TAP-10 vectors;
  - the membership circuit against all 256 inputs, matching TAP-02's reference evaluator, and the onchain decision path, including refusing a circuit whose stored netlist differs.
- **4 live mainnet read tests** also pass.
- **Mainnet checks of 13.2.101** (read directly from X Layer):
  - its owner is `0xa6ad…b676`;
  - its stored netlist equals Khasi's;
  - its `eval()` gives the right answer for all 256 inputs;
  - its container is open and live;
  - the stored site matches its SHA-256.
- **A full launch rehearsal** on a fork of X Layer mainnet, from a wallet holding exactly 0.09 OKB, before any real spend.
- **Audit:** none yet. There has been no independent security audit.

## Sample content

The 6 sample accounts used during development (grey **Demo** tag) were deleted from the live site on 5 December 2026, together with their posts, likes and follows. On 6 December, 48 more accounts that had been created in bursts and marked **Demo** were also deleted, with their 503 posts, likes and follows. Every account on Khasi now is a real user. No user numbers are claimed as traction.


## Community Pot (added 6 Dec)

An ownerless OKB pot on X Layer that only chip 13.2.101 can pay out of: [`0x89648128c46f4984140f0dd75d330c030c6b11e2`](https://www.oklink.com/xlayer/address/0x89648128c46f4984140f0dd75d330c030c6b11e2). Deploy [`0x2fdbb285…`](https://www.oklink.com/xlayer/tx/0x2fdbb28500a56c44357ea52910f9cee6021a31fb345da613adcc98a47a5be183), seed [`0x5914f133…`](https://www.oklink.com/xlayer/tx/0x5914f133b8d8615e90c3559d98dda8d5dc7957afbb9480b6ff2da2f6a48c837c). First claim [`0x7abb7cbe…`](https://www.oklink.com/xlayer/tx/0x7abb7cbe97bd3f75b87bbd0d04f7c8307d52af8f2f700cb518203ef49bbcd66b): chip said MEMBER, pot paid 0.00006 OKB. Second claim, by a second wallet: [`0xf13eda9a…`](https://www.oklink.com/xlayer/tx/0xf13eda9ab16ba75d4002c4252747bb07ccc0c41fd8a89d2126297e256cef66c6). Source: `pot/KhasiPot.sol`. Public Trust Chip guide: `docs/TRUST-CHIP.md`.


## Gift Chip and free first circuits (added 6 Dec)

Circuit **21.2.101** is built from Khasi's two chips with TapeOut's REF element: it includes the membership chip 13.2.101 and the Trust Chip 14.2.101 and adds 13 NAND gates. Its GIFT output decides who receives a free first circuit from Khasi's gift wallet ([`0xd9ef…24a5`](https://www.oklink.com/xlayer/address/0xd9ef4a13f4af88a81bc0b30f178a505778e624a5)): the Trust Chip would let you reach inboxes, you own no circuit yet, and your account is at least a day old. Taped out in [`0x758500b4…`](https://www.oklink.com/xlayer/tx/0x758500b462ba1351011882a51bc24a4178fb0070211ecc0584399929895c9574); 10 gift circuits (22–31.2.101) are in stock. In the app: **Explore TapeOut → Get a circuit**.


**Update:** Gift Chip v2, **32.2.101** ([tapeout](https://www.oklink.com/xlayer/tx/0x5ad1e60a3a8765cd931d912c8098f6ee636521cc319672ec903b6c6f04df02c1)), drops the one-day age gate so newcomers can claim instantly: GIFT = Trust Chip INBOX and not MEMBER. The app now uses v2.

First free circuit: @Favour received 22.2.101 ([transfer](https://www.oklink.com/xlayer/tx/0xa4bbc2c6e031a04492134daadbc4e3a91001a77ee03116bedc17eeeef5f501e7)), decided by the Gift Chip 32.2.101.


## Video: what's new since the demo

https://youtu.be/g0TIXkJgJko (2:13): the Trust Chip, the Community Pot and its payouts, the Gift Chip and the first free circuit.

Third pot claim, by @Favour with the gifted circuit: [`0x7bfd848a…`](https://www.oklink.com/xlayer/tx/0x7bfd848af80186e7ff4613d107e5191df20f7b1cefb6f16ad583d0821cdfba3c).

Second free circuit, 23.2.101 to @Zara28, and the fourth pot claim: [`0x55d31ad6…`](https://www.oklink.com/xlayer/tx/0x55d31ad6f902e111dbbb061f1fbd2b196ef9b6aa99063100f8a513a443158358).

Free circuits 24.2.101 (@Mateo) and 25.2.101 (@Amina), and the fifth and sixth pot claims: [`0xd498aa7e…`](https://www.oklink.com/xlayer/tx/0xd498aa7ea827c2173e026aa42a8597e832a0497dd9578155eebcad6ea748b471), [`0x8364e12f…`](https://www.oklink.com/xlayer/tx/0x8364e12f9d82b535e7c0b6da032d9c7f18802d9d43afb884c77f80b773caf83e).
