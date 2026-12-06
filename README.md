# Khasi

**A social app where TapeOut chips, not a server, decide who gets in, whose message reaches your inbox, and who gets paid.**

Three taped-out circuits on X Layer run Khasi's rules. One controls an ownerless pot of OKB that has already paid six wallets. The Gift Chip is **a chip made of chips**: it includes the other two and decides who gets a free TapeOut circuit from Khasi. Anyone can join with a username and password.

**New since the demo video:** [watch what's new in 2 minutes](https://youtu.be/g0TIXkJgJko): the Trust Chip, the Community Pot paying six wallets, and the Gift Chip giving free circuits.

**Rulebook:** [every chip-run rule and every change, checkable on X Layer](https://khasi.hoymick240.workers.dev/#rules) · **For AI agents:** [Khasi's chips as MCP tools](docs/MCP.md) · **Business:** [who pays and the 90-day plan](#business-and-whats-next).

**Plain numbers:** [what's real so far](#whats-real-so-far-in-plain-words).

**30 seconds for judges:** [watch what's new](https://youtu.be/g0TIXkJgJko) (or the [original demo](https://www.youtube.com/watch?v=Yw5-0Fuwg0g)) · open [@sisi](https://khasi.hoymick240.workers.dev/#u=sisi) and tap **How the Trust Chip sees @sisi** (a chip decides, on X Layer, live) · open the [Community Pot](https://khasi.hoymick240.workers.dev/#pot) and its six payouts ([1](https://www.oklink.com/xlayer/tx/0x7abb7cbe97bd3f75b87bbd0d04f7c8307d52af8f2f700cb518203ef49bbcd66b), [2](https://www.oklink.com/xlayer/tx/0xf13eda9ab16ba75d4002c4252747bb07ccc0c41fd8a89d2126297e256cef66c6), [3](https://www.oklink.com/xlayer/tx/0x7bfd848af80186e7ff4613d107e5191df20f7b1cefb6f16ad583d0821cdfba3c), [4](https://www.oklink.com/xlayer/tx/0x55d31ad6f902e111dbbb061f1fbd2b196ef9b6aa99063100f8a513a443158358), [5](https://www.oklink.com/xlayer/tx/0xd498aa7ea827c2173e026aa42a8597e832a0497dd9578155eebcad6ea748b471), [6](https://www.oklink.com/xlayer/tx/0x8364e12f9d82b535e7c0b6da032d9c7f18802d9d43afb884c77f80b773caf83e)).

| | |
|---|---|
| **Live app** | https://khasi.hoymick240.workers.dev |
| **Onchain edition (DeWEB)** | `13.2.101.tape`, opened through the gateway at https://13-2-101.tapekit.org |
| **Khasi's chips** | **13.2.101** Membership, **14.2.101** Trust Chip, **32.2.101** Gift Chip (built from the other two): circuits #13, #14 and #32 on Genesis CPU X (processor 101, `0x73153e5fd2acac604d49d6ca9fea27b750718f22`), X Layer mainnet |
| **Circuit owner** | [`0xa6add5e1448523563fa9505486a3c9698533b676`](https://www.oklink.com/xlayer/address/0xa6add5e1448523563fa9505486a3c9698533b676) |
| **Container** | [`0x72b48a90a929339e62fd1333e3a16ae9c392933e`](https://www.oklink.com/xlayer/address/0x72b48a90a929339e62fd1333e3a16ae9c392933e) |
| **X** | [@Khasiontape](https://x.com/Khasiontape) |
| **Demo videos** | [What's new, 2:13](https://youtu.be/g0TIXkJgJko) · [original 2:40 demo](https://www.youtube.com/watch?v=Yw5-0Fuwg0g) |

Built for **X Layer TapeOut Accelerate** (Build X Series).

### How Khasi was built (dates from the [full commit history](https://github.com/hoymick/khasi/commits/main))

Khasi was built in three stages over three weeks, not in two days. If your clone shows only recent commits, it is shallow: run `git fetch --unshallow`.

| Date | What happened |
|---|---|
| **17 Nov** | First Khasi app on X Layer **testnet**: wallet sign-in, a funded campaign, claims with duplicate and replay protection, and the onchain DeWEB edition. |
| **18 Nov** | Live TapeOut creator provenance read from X Layer. |
| **26 Nov** | First hackathon release: judge demo, verification checklist and live rewards. |
| **4 Dec** | Rebuilt as a **social app for TapeOut holders**: accounts, profiles, photos, communities, an onchain feed and `.tape` previews. |
| **5 Dec** | **Membership chip 13.2.101 taped out on mainnet.** Chat, wallet-to-wallet payments, and test money on testnet. Trust Chip designed and tested. |
| **6 Dec** | **Trust Chip 14.2.101** and **Gift Chip 32.2.101** taped out on mainnet. The ownerless **Community Pot** launched and paid six wallets. Rulebook and MCP tools for AI agents. |

Most of the commits land on 4–6 December because that is when the app moved from testnet to the mainnet chips. Every stage above can be checked in the commit history and on X Layer.

## Judges, start here (2 minutes, no wallet)

1. **Watch what's new (2:13):** https://youtu.be/g0TIXkJgJko. The original 2:40 demo: https://www.youtube.com/watch?v=Yw5-0Fuwg0g
2. **Join:** open https://khasi.hoymick240.workers.dev, tap **Create new account**, pick a username and password. No wallet.
3. **See a chip decide:** open any profile, e.g. [@sisi](https://khasi.hoymick240.workers.dev/#u=sisi), and tap **How the Trust Chip sees @sisi**. Every input Khasi feeds the chip, every answer, and whether X Layer decided it.
4. **Feel it:** message someone. The Trust Chip decides whether it lands in their inbox or their **Requests**. A brand-new account can't ask strangers for money until the chip says so.
5. **See a chip pay money:** open **Explore → [Community Pot](https://khasi.hoymick240.workers.dev/#pot)**. An ownerless OKB pot on X Layer that only chip 13.2.101 can pay out of; six wallets have been paid so far, each decided by the chip ([first](https://www.oklink.com/xlayer/tx/0x7abb7cbe97bd3f75b87bbd0d04f7c8307d52af8f2f700cb518203ef49bbcd66b), [second](https://www.oklink.com/xlayer/tx/0xf13eda9ab16ba75d4002c4252747bb07ccc0c41fd8a89d2126297e256cef66c6), [third](https://www.oklink.com/xlayer/tx/0x7bfd848af80186e7ff4613d107e5191df20f7b1cefb6f16ad583d0821cdfba3c), by a newcomer using a free circuit, [fourth](https://www.oklink.com/xlayer/tx/0x55d31ad6f902e111dbbb061f1fbd2b196ef9b6aa99063100f8a513a443158358), [fifth](https://www.oklink.com/xlayer/tx/0xd498aa7ea827c2173e026aa42a8597e832a0497dd9578155eebcad6ea748b471), [sixth](https://www.oklink.com/xlayer/tx/0x8364e12f9d82b535e7c0b6da032d9c7f18802d9d43afb884c77f80b773caf83e)). No circuit yet? **Explore TapeOut → Get a circuit** makes one in two approvals, about 0.002 OKB.
6. **New users:** [Start here](https://khasi.hoymick240.workers.dev/#start) walks anyone through Khasi in 6 steps.
7. **See the live numbers:** [Founding 50](https://khasi.hoymick240.workers.dev/#founders) shows people, posts, messages, invites and pot claims, read live from Khasi's database and X Layer's event log ([`/api/stats`](https://khasi.hoymick240.workers.dev/api/stats)).
8. **Check the chain:** the Trust Chip **14.2.101**, the membership chip **13.2.101** and its onchain edition [13-2-101.tapekit.org](https://13-2-101.tapekit.org); every transaction is listed under [Onchain proof](#onchain-proof-x-layer-mainnet).

**Three circuits run Khasi's rules, not Khasi's server:**

| Chip | Gates | Inputs → outputs | What it decides |
|---|---|---|---|
| **Membership, 13.2.101** | 23 NAND | circuits held → MEMBER, VIP | badges, VIP feed and lounge, and **who gets paid from the Community Pot** (onchain, by the pot contract) |
| **Gift Chip, 32.2.101** | 8 NAND + **REF 13.2.101 + REF 14.2.101** | the Trust Chip's 14 inputs → GIFT, MEMBER, VIP, TRUSTED | who gets a **free first TapeOut circuit** from Khasi's gift wallet, instantly (GIFT = the Trust Chip would let you reach inboxes and you own no circuit yet). Its first version, 21.2.101, also required a day-old account; v2 dropped that so newcomers can claim straight away. A circuit built from Khasi's two other chips with TapeOut's REF element |
| **Trust Chip, 14.2.101** | 172 NAND | circuits held, account age, activity, followers, reports, wallet, "follows you" → INBOX, CAN_REQUEST, CAN_POST, TRUSTED | whether a message reaches the inbox or Requests; who may ask for money; who is muted by reports; the Trusted badge |

All three are taped out on Genesis CPU X (processor `0x73153e5fd2acac604d49d6ca9fea27b750718f22`, circuit IDs 13, 14 and 32). 13 and 14 are owned by Khasi's wallet; the Gift Chip (v1 21, v2 32) and the gift stock by Khasi's gift wallet [`0xd9ef…24a5`](https://www.oklink.com/xlayer/address/0xd9ef4a13f4af88a81bc0b30f178a505778e624a5). Both netlists are checked on every possible input (256 and 16,384) by the test suite. For every decision, Khasi reads its stored netlist from X Layer, checks it is byte-for-byte Khasi's, then asks its `eval()`; if X Layer can't answer, it runs the same netlist itself and says so.

 The full write-up is in [`docs/SUBMISSION.md`](docs/SUBMISSION.md).


## What's real so far, in plain words

Khasi is an early community, and we'd rather you read the numbers from us than discover them.

- **People:** Khasi has **14 accounts, all real** (2 of them the team's: @sisi and @Khasiontape). 48 accounts created in bursts on 6 December were marked **Demo**, and on 6 December at about 15:50 Lagos time they were **deleted** with their 503 posts, likes and follows. Every account and post you see on Khasi now belongs to a real person.
- **Live numbers** (6 Dec, 16:00 Lagos time): **14 people, 7 wallets, 56 posts, 42 messages, 43 follows, 6 pot claims.** Always current at [`/api/stats`](https://khasi.hoymick240.workers.dev/api/stats).
- **Pot claims 1 and 2 were the team's own wallets,** made to prove the pot works on mainnet.
- **Pot claims 3 to 6** (@Favour, @Zara28, @Mateo, @Amina) came from **new wallets whose only funds were Khasi's gift:** a free circuit plus 0.00002 OKB for gas. That is the point of the Gift Chip, letting someone with no OKB and no circuit take part. It also means these wallets have no other history yet, and we don't claim more than that.
- **Since 6 Dec, 15:50 Lagos time, gifts are the circuit only.** Khasi no longer sends any OKB with a gift, so every pot claim or payment after that is paid from the person's own wallet.
- **The chips, pot and gift stock were set up from team wallets** (listed under [Onchain proof](#onchain-proof-x-layer-mainnet)). Every decision since then is the chips', and anyone can re-check it.
- **Payments in chat:** 9 test-money payments (test OKB and test USDC on X Layer testnet) between @sisi, @Khadee and @Favour, each checked on chain before it showed in the chat. They are testnet, so no real money moved.
- **Free circuits:** 5 of the 10 gift circuits have been given (to @Favour, @Zara28, @Mateo, @Amina and @Khadee); 5 are left.
- **Invites** come from the official account's link, shared in our WhatsApp groups.

What we are proud of is that every rule above is enforced by a chip anyone can read, not that the numbers are big yet.

## Community Pot: the chip controls real money

[`pot/KhasiPot.sol`](pot/KhasiPot.sol) is a contract on X Layer that holds OKB and has **no owner**. Anyone can fund it. The only way money leaves is `claim()`, which:

1. checks with the TapeOut factory that each circuit you list is a real processor's circuit and that you own it,
2. asks Khasi's membership chip **13.2.101** (`eval(13, count)`) whether you are a MEMBER or a VIP,
3. pays 2% of the pot to a member or 5% to a VIP, once per wallet per week, with each circuit counted once per week.

So a TapeOut circuit decides who gets paid. Khasi's server and the Khasi team can't change the decision. Open it in the app at **Explore → Community Pot** (`#pot`).

| Pot onchain | |
|---|---|
| Contract | [`0x89648128c46f4984140f0dd75d330c030c6b11e2`](https://www.oklink.com/xlayer/address/0x89648128c46f4984140f0dd75d330c030c6b11e2) |
| Deployed | [`0x2fdbb285…`](https://www.oklink.com/xlayer/tx/0x2fdbb28500a56c44357ea52910f9cee6021a31fb345da613adcc98a47a5be183), block 77,768,370 |
| Seeded with 0.003 OKB | [`0x5914f133…`](https://www.oklink.com/xlayer/tx/0x5914f133b8d8615e90c3559d98dda8d5dc7957afbb9480b6ff2da2f6a48c837c) |
| Payout | a member gets 0.00006 OKB, a VIP 0.00015 OKB (2% / 5% of the pot) |
| **First claim, decided by chip 13.2.101** | [`0x7abb7cbe…`](https://www.oklink.com/xlayer/tx/0x7abb7cbe97bd3f75b87bbd0d04f7c8307d52af8f2f700cb518203ef49bbcd66b), block 77,768,536: 2 circuits counted, chip said MEMBER, pot paid 0.00006 OKB. The `Claimed` event records the circuits, the chip's answer and the amount. |
| **Second claim, a second wallet** | [`0xf13eda9a…`](https://www.oklink.com/xlayer/tx/0xf13eda9ab16ba75d4002c4252747bb07ccc0c41fd8a89d2126297e256cef66c6), block 77,773,617: Khasi's official account [@Khasiontape](https://khasi.hoymick240.workers.dev/#u=Khasiontape) (wallet [`0xa168…c4c8`](https://www.oklink.com/xlayer/address/0xa1685e3c2a08adbce6015e2eaa1d27d6f6c5c4c8)) made its circuits with the in-app **Get a circuit** page (1 NAND, about 0.002 OKB each; it now holds 15–19.2.101), then claimed: chip said MEMBER, pot paid 0.0000588 OKB. |
| **Gift Chip v1, 21.2.101, taped out** (REFs 13.2.101 and 14.2.101) | [`0x758500b4…`](https://www.oklink.com/xlayer/tx/0x758500b462ba1351011882a51bc24a4178fb0070211ecc0584399929895c9574); netlist read back byte for byte and `eval` checked against the written rule on 169 inputs |
| **Gift Chip v2, 32.2.101** (instant: no age gate) | NAND [`0x4b49449a…`](https://www.oklink.com/xlayer/tx/0x4b49449a460d21b4f252531b9fc31251187ac6ee352c98808e9b421c79948e7f), tapeout [`0x5ad1e60a…`](https://www.oklink.com/xlayer/tx/0x5ad1e60a3a8765cd931d912c8098f6ee636521cc319672ec903b6c6f04df02c1); netlist read back byte for byte, `eval` checked on 269 inputs |
| **First free circuit, decided by the Gift Chip 32.2.101** | [@Favour](https://khasi.hoymick240.workers.dev/#u=Favour) received **22.2.101** from Khasi's gift wallet: transfer [`0xa4bbc2c6…`](https://www.oklink.com/xlayer/tx/0xa4bbc2c6e031a04492134daadbc4e3a91001a77ee03116bedc17eeeef5f501e7), gas money [`0xbebea38f…`](https://www.oklink.com/xlayer/tx/0xbebea38f5b75067f9382faf3e7b845ffe2f3500d6de1f08be0d440aa3cb96b7d), block 77,782,164. The chip said GIFT on X Layer; the server only signed what it decided. |
| **Third claim: a gifted circuit, paid by the chip** | [`0x7bfd848a…`](https://www.oklink.com/xlayer/tx/0x7bfd848af80186e7ff4613d107e5191df20f7b1cefb6f16ad583d0821cdfba3c), block 77,782,261: @Favour claimed with the free circuit 22.2.101 the Gift Chip had decided to send; chip 13.2.101 said MEMBER, pot paid 0.000057624 OKB. Joined → Trust Chip → Gift Chip → membership chip → paid, all on X Layer. |
| **Second free circuit and fourth claim** | [@Zara28](https://khasi.hoymick240.workers.dev/#u=Zara28) received **23.2.101** (transfer [`0xcfb1c7e3…`](https://www.oklink.com/xlayer/tx/0xcfb1c7e3471b34e0a51897f4eaf84b344db195e7f8164ebac8970809840bd208), gas [`0xcd364c24…`](https://www.oklink.com/xlayer/tx/0xcd364c2444984590100daef6701f108e847ddefecbca719faeba2e22e50fd14d)), then claimed from the pot: [`0x55d31ad6…`](https://www.oklink.com/xlayer/tx/0x55d31ad6f902e111dbbb061f1fbd2b196ef9b6aa99063100f8a513a443158358), block 77,784,650, chip said MEMBER, pot paid 0.0000565 OKB. |
| **Free circuit and pot claim: @Mateo** | received **24.2.101** (transfer [`0xc92fc32d…`](https://www.oklink.com/xlayer/tx/0xc92fc32de91d15ab57adbd5e2877c72f90e99bb0285118a7cd3f4cb9fe094988), gas [`0x2f88ef57…`](https://www.oklink.com/xlayer/tx/0x2f88ef573a5aca345b286d0b678c8d36eea411362f1e51c100eb8ff99329f726)), then claimed [`0xd498aa7e…`](https://www.oklink.com/xlayer/tx/0xd498aa7ea827c2173e026aa42a8597e832a0497dd9578155eebcad6ea748b471), block 77,786,909: chip said MEMBER, pot paid 0.0000553 OKB. |
| **Free circuit and pot claim: @Amina** | received **25.2.101** (transfer [`0x5a80a0a3…`](https://www.oklink.com/xlayer/tx/0x5a80a0a300cda23054ee3856e52d484c0495acfc133cbdc698178d22d678ab4d), gas [`0x1139956d…`](https://www.oklink.com/xlayer/tx/0x1139956d46af10622a744bb31bcacc72a55785935f6e43a65e4c4949da678747)), then claimed [`0x8364e12f…`](https://www.oklink.com/xlayer/tx/0x8364e12f9d82b535e7c0b6da032d9c7f18802d9d43afb884c77f80b773caf83e), block 77,787,208: chip said MEMBER, pot paid 0.0000542 OKB. |
| **Gift stock: 10 one-gate circuits, 22–31.2.101** | NAND bought in one transaction [`0xbbf7aee1…`](https://www.oklink.com/xlayer/tx/0xbbf7aee183d2bc54c513fee12291dbd90a6740225e3be85d63c7acbbca7aad27); tapeouts [22](https://www.oklink.com/xlayer/tx/0xd8c8dd1bad559c68435e44916ca03698a7f7678c81ceac3057f9569a055d51f9), [23](https://www.oklink.com/xlayer/tx/0xde7b28de24db1d64eb2bbf53f5901c5fca6b17c97ea88a9b3716ebba389e358d), [24](https://www.oklink.com/xlayer/tx/0x7705a06e3538d8f04bbf332851ea616cae8a814b451b682d1bc036f76636f273), [25](https://www.oklink.com/xlayer/tx/0xfa67ff56db1a00367693be19f0e868180d69b4b5602c339c82d857da9fd4fc52), [26](https://www.oklink.com/xlayer/tx/0x447f6625c178b9df557112601879bec19a991a685ea6ead197ac9030c47dd55f), [27](https://www.oklink.com/xlayer/tx/0x3f73535019bcde271ce6e536fbab04103ca5a7b0a84b29f1d9e11b1dcb2231a9), [28](https://www.oklink.com/xlayer/tx/0xae8cea21cea4d5c31fa68001a2a254b1d04ee6e7dd03e8834b53ca1ce80c47d8), [29](https://www.oklink.com/xlayer/tx/0x536588413f4d8502ca5d6d40af28fa44aac23947d96e5ae32335854a7784fd83), [30](https://www.oklink.com/xlayer/tx/0x66266f470060856b0a1a7589ddacdccf53f1c795c0d2b08d34f6717cd7b8734d), [31](https://www.oklink.com/xlayer/tx/0x721a95f8a54e8c247e167059a2ce4dfc95d307aec7fab68cfa95866439822ba0) |

## Use the Trust Chip in your own app

Any TapeOut app can ask circuit 14.2.101 the same questions Khasi asks, with one `eth_call` and no key: see [docs/TRUST-CHIP.md](docs/TRUST-CHIP.md).

## Features

### Social (Khasi server, Cloudflare D1)
- **Free accounts:** a username, a password and a repeated password. No wallet needed. Passwords are salted PBKDF2-SHA256 hashes (100,000 iterations). Sessions use random 256-bit tokens in `__Host-` HttpOnly, Secure, SameSite=Lax cookies; only their SHA-256 is stored. POSTs must be same-origin, and sign-ups, logins, posts, follows, messages, photos and payment checks are rate-limited.
- **Profiles:** a photo upload (type detected from the file's bytes), bio, "Follows you", and separate Posts and Comments tabs.
- **Followers and following lists:** tap either count on any profile to see the people, open their profiles, and follow back in one tap. The button says **Follow back** when someone follows you and you don't follow them.
- **Feed:** For you, Following, VIP and Communities tabs. Posts have likes, share links and a ••• menu.
- **Comments:** threads under each post, with their own likes and deletes; they never appear in feeds as posts.
- **Notifications:** for likes, comments and new followers.
- **Communities:** six official ones (🛠 TapeOut Builders, ⚡ X Layer Hub, 🌐 .tape Sites, 💎 Circuit Collectors, 🧩 DeWEB & TapeSend Devs, 👋 New to TapeOut), plus one for every TapeOut processor, where verified holders get a ⛓ Holder badge.
- **Direct messages** with unread counts.
- **Message requests, decided by the Trust Chip:** the chip decides whether a message from someone you don't follow reaches your inbox or waits in a **Requests** tab. **Accept** moves the chat to your inbox (replying also accepts); **Delete** hides it until that person writes again.
- **📷 Photos in chat:** shrunk in the browser, stored privately, and served only to the two people in the chat.
- **💸 Pay in chat:** OKB, USD₮0, USDT or USDC on X Layer, wallet to wallet; Khasi never holds funds.
  - It pays only to the recipient's signed, linked wallet, and is dry-run before the wallet opens.
  - It appears in the chat only after the server confirms the transfer on agreeing X Layer nodes, and each transaction can be shown once.
  - **Test money** sends free test OKB or test USDC on X Layer testnet (chain 1952) instead. Test USDC is Circle's official testnet USDC (`0xDec90b78111Ba2fc6FC6d84d8B9ec159A2d4b9B3`, checked on chain 1952). Test payments are checked against the testnet, labelled TEST, and kept apart from real ones. No official testnet USDT or USD₮0 is known, so those stay off in test mode.
  - Every chat links to the [X Layer testnet faucet](https://web3.okx.com/xlayer/faucet) so anyone can get free test OKB and practise.
- **Reports and the Trust Chip:** anyone can report an account (one report per person; accounts younger than a day don't count). Two reports in 30 days stop the account's messages reaching inboxes and stop it asking for money; three mute its posts. Every decision is shown in **How the Trust Chip sees @name**.
- **🧾 Request money in chat** (allowed when the Trust Chip says so): ask someone to pay you an amount in any supported token (or test token). They get a card with a one-tap **Pay** that opens the pay window already filled in. Nothing moves until they pay, from their wallet to your linked one.
- **Wallet stays connected:** Khasi remembers the wallet you chose and reconnects it silently after a reload (no popup), until you press Disconnect.
- **Start here:** a 6-step guide for newcomers, pinned in the menu and on Home.
- **Founding 50 and invite links:** the first 50 accounts get a numbered Founding badge; every user has an invite link, and a board shows the top inviters. Live numbers (people, posts, messages, follows, wallets, invites, pot claims read from X Layer) at `/api/stats`.
- **Change your username** in Settings, once every 30 days; posts, followers and badges stay.

### TapeOut (X Layer)
- **Chips as tools for AI agents (MCP):** `https://khasi.hoymick240.workers.dev/mcp` lets Claude or any MCP agent ask the Trust Chip, Membership Chip and Gift Chip on X Layer: "is @user trusted?", "is this wallet a member?", or a trust check for an account in any other app. Read-only, no key; tool definitions pinned by a SHA-256 digest in the spirit of TAP-15. See [docs/MCP.md](docs/MCP.md).
- **Rulebook (`#rules`):** every rule Khasi enforces with a chip, what it decides, its history, and a **Check on X Layer** button that reads each chip's netlist back from the chain and compares it with Khasi's copy byte for byte. Rules change only by taping out a new chip (Gift Chip v1 → v2 is shown with the reason); the old chip stays on X Layer.
- **Get a circuit:** **Explore TapeOut → Get a circuit** makes a one-gate TapeOut circuit in your own wallet (buy 1 NAND transistor, tape out; about 0.002 OKB, two approvals), links it to your profile and sends you to the pot. A wallet that already owns circuits is never sold another by accident.
- **Free first circuit, decided by the Gift Chip 32.2.101:** a circuit built with TapeOut's REF element from Khasi's membership chip and Trust Chip, plus 8 NAND gates. When its GIFT output says yes (the Trust Chip lets you reach inboxes and you own no circuit), Khasi's gift wallet sends you one of its stock circuits and a little OKB for your first pot claim. One per person and per wallet; demo accounts excluded; the server signs with a key held only as a Cloudflare secret.
- **Community Pot:** an ownerless OKB pot that only chip 13.2.101 can pay out of (see above).
- **Membership by circuit:** member (1+ circuits) and VIP (3+) are decided by **13.2.101**, the Khasi Membership circuit: 23 NAND gates in TAP-02 netlist format.
  - Before using an answer, Khasi checks that the circuit's stored netlist is byte for byte `MEMBERSHIP_NETLIST` (`src/membership.js`), then calls the processor's `eval()` at a pinned block.
  - If that read fails, the same netlist is evaluated locally, and the status page says which ran.
- **Verified badges:** link a wallet with one free `personal_sign`. The server recovers the signer and counts its circuits on every processor itself, so badges can't be claimed by editing a request.
- **`.tape` names in posts:** `5.2.12`, `5.2.12.tape` and `#5@2.12` become live cards (owner, processor, open state), resolved with strict agreement.
- **Onchain posts (TapeSend, TAP-10):** public posts sent from the holder's circuit container to the Onchain Square or VIP Lounge through the DeWEB hub. A feed post is marked "onchain" only after the server finds the matching hub `Sent` log in the confirmed receipt.
- **Explore:** every processor from the X Layer factory, with names, circuits, owners and open state, batched through Multicall3.
- **Site previews:** circuit profiles preview their onchain website, SHA-256 verified, shown only when activated.
- **TapeOut status page:** live checks of hub and factory code against TAP-10, plus which circuit decides Khasi's rules.
- **Onchain edition:** `npm run build:deweb` builds a server-free edition (Explore, Onchain Square, VIP Lounge, status). It is published in 13.2.101's container: 14 chunks, SHA-256 verified.
- **Launch page:** `/launch` walks an owner through buying transistors, tape-out, opening the container, upload and activation, in their own wallet. It dry-runs every step and resumes from chain state. See [`docs/LAUNCH.md`](docs/LAUNCH.md).

## Onchain proof (X Layer mainnet)

| Step | Transaction |
|---|---|
| Bought 23 NAND transistors | [`0x9fe534…bf5de90`](https://www.oklink.com/xlayer/tx/0x9fe53489fd4aabe7e632353bf4e00dea63b8a0d2afdefc8fa8335e7f8bf5de90) |
| Taped out 13.2.101 | [`0xaaa228…1510eba`](https://www.oklink.com/xlayer/tx/0xaaa228c49aa369245ff6b6dcd8079fa0961e0dfc17733400232f5b2c11510eba) |
| Bought 172 NAND for the Trust Chip | [`0x049ab1…c269706a`](https://www.oklink.com/xlayer/tx/0x049ab1a616cdb91fe461129d3bad7a0342a922d06c018b7eb7aba795c269706a) |
| Taped out the Trust Chip 14.2.101 (block 77,766,526; stored netlist matches byte for byte, `eval()` checked on 401 inputs across the whole range, 0 mismatches) | [`0xbdc476…4544b4ae`](https://www.oklink.com/xlayer/tx/0xbdc476add5deefc40de61b3057767ecf6f533e518cbe91b896768ad04544b4ae) |
| Opened its container | [`0xfcf065…2edef2d`](https://www.oklink.com/xlayer/tx/0xfcf06568bd58eb438cd04aaf518bb6e03aac0af2ebb123c104d2bccd12edef2d) |
| Uploaded Khasi, part 1 of 14 | [`0xa0e2a9…a1ba20`](https://www.oklink.com/xlayer/tx/0xa0e2a98ad3cae186b64d227b6cd0b9f115e88bb3f2faa25b7ad3285f12a1ba20) |
| Uploaded Khasi, part 2 of 14 | [`0xdca91a…2affc6`](https://www.oklink.com/xlayer/tx/0xdca91ad8539e76d2139471a15a3a67808df4ba1b6c4c2429db1343a6902affc6) |
| Uploaded Khasi, part 3 of 14 | [`0xdbd370…23d282`](https://www.oklink.com/xlayer/tx/0xdbd3708976105e059d00e07ab6413b15dbc5ac175c78417fb24d491fe123d282) |
| Uploaded Khasi, part 4 of 14 | [`0xddbbcc…bc199a`](https://www.oklink.com/xlayer/tx/0xddbbccd1f5e096b86c07919e4da0fed12a6e7a50e5aa2aa53d48880b58bc199a) |
| Uploaded Khasi, part 5 of 14 | [`0x79c6a8…fb1d4d`](https://www.oklink.com/xlayer/tx/0x79c6a8fde2e680d0828c1f4814dbb8ec455bf89eb54370cc5a067ad4d8fb1d4d) |
| Uploaded Khasi, part 6 of 14 | [`0xf01165…b6ad26`](https://www.oklink.com/xlayer/tx/0xf011658617f9298816acf4a6624800f06b5ba460638d5c4d4212fda26db6ad26) |
| Uploaded Khasi, part 7 of 14 | [`0xf38681…c37422`](https://www.oklink.com/xlayer/tx/0xf38681d009d92fb418987b085ba995158b01c2d8ddc6365ece1c74db41c37422) |
| Uploaded Khasi, part 8 of 14 | [`0x8f31b8…1a8b48`](https://www.oklink.com/xlayer/tx/0x8f31b8bf3b1e8fbdbc131f62ccc6a4b55bbeef3b30970b34b55520f1401a8b48) |
| Uploaded Khasi, part 9 of 14 | [`0xf772d6…5cf932`](https://www.oklink.com/xlayer/tx/0xf772d636948cc9d4cfb26e9ad7d462f575c80a8fb05698c61651e1fa395cf932) |
| Uploaded Khasi, part 10 of 14 | [`0x8502f3…e43d11`](https://www.oklink.com/xlayer/tx/0x8502f399573e9c1c8101e89f050c6df42d37ecf694ffb5a6d21fd41f4de43d11) |
| Uploaded Khasi, part 11 of 14 | [`0x3d8409…ae8f06`](https://www.oklink.com/xlayer/tx/0x3d8409c8ba90b2f287fb049b67dd768c742bac728576c7754a5f1661c3ae8f06) |
| Uploaded Khasi, part 12 of 14 | [`0x7d2966…032bd0`](https://www.oklink.com/xlayer/tx/0x7d2966ad44605f052b83fcd7efce31ec4953ceeb6172f3a7a53b056334032bd0) |
| Uploaded Khasi, part 13 of 14 | [`0x26e221…f86e1c`](https://www.oklink.com/xlayer/tx/0x26e221c861756654984632e65768f180bef49c8e2de3aa3a214c6245c9f86e1c) |
| Uploaded Khasi, part 14 of 14 | [`0x4d4945…2af9fd`](https://www.oklink.com/xlayer/tx/0x4d494586c08614c0a18f350bdc8b7a21215cc694c91dba24081d98779e2af9fd) |
| Activated `13.2.101.tape` | [`0xdb956f…c2e88`](https://www.oklink.com/xlayer/tx/0xdb956f1f977a9c412dafa5e71484d194476dc4a788d74770cb6faf11de9c2e88) |
| First onchain post, "Gm from Khasi's own circuit 13.2.101" | [`0x38103e…f89256`](https://www.oklink.com/xlayer/tx/0x38103ea22dfd47e701c173800bc7f5ae9e7adae040d689a91f827a4801f89256) |

Verified on mainnet:
- the stored netlist of 13.2.101 equals Khasi's;
- its `eval()` matches the rule on all 256 inputs;
- the container is open and live;
- the stored site matches its declared SHA-256.

## How it stays faithful to TAP-10

- **Reads** use [TapeKit](https://github.com/TapeOutProtocol/TapeKit) (MIT), vendored unmodified in `src/vendor/tapekit`. Identity, keys and hub reads use strict agreement across independent X Layer node operators. TapeKit's TAP-10 test vectors run in `npm test`.
- **Display rules:** content renders as plain text, bidi and invisible controls are made visible, repeats are shown once, and senders can be muted.
- **Sending** (§20): the sender must hold the circuit, the container must be open, and the hub must be accepted. A send whose outcome is unknown blocks further sends from that circuit until it resolves.
- **No TapeSend keys:** the §14.2 key-derivation signature is reserved for the official TapeSend client, so Khasi never asks for it.

## Safety findings

- **Unlisted hub code.** On 2026-11-18 (block 76218561) the X Layer hub was upgraded to `0xf6b8…9261`, which is not in TAP-10's accepted list or TapeKit.
  - TAP-10 §13.8 says clients must not send through an unaccepted hub. This deployment lists that implementation in `khasi.config.json` → `acceptHubs`, so users can post after acknowledging a warning.
  - Set `acceptHubs` to `[]` for strict mode, which pauses posting.
- **Unlisted factory implementation.** The X Layer processor factory now runs `0x336e9f0f4c3fee7c8c803377e4dea00293f4ae2a`, not the `0x74956236Ab64eD143933040B4137E8A352e4d17b` in TAP-10's deployment table.
- **Parked TapeSend domain.** `www.tapesend.com` is currently parked, so Khasi links to TapeKit's source instead.

Evidence: `deployments/xlayer-mainnet-checks.json`.

## Develop

```
npm ci
npm test               # 81 unit tests + TapeKit TAP-10 vectors + the circuit against TAP-02's reference (offline)
npm run test:mainnet   # read-only checks against X Layer mainnet
npm run build          # DeWEB edition, Cloudflare Worker and browser bundle
npm run dev            # local preview on :3000 (in-memory SQLite stand-in for D1)
npm run migrate        # apply D1 migrations
npm run deploy         # build and deploy with Wrangler
node circuit/build.mjs # regenerate the Khasi Membership netlist
```

**Layout:**
- `src/api.js`: the accounts and social API (D1, `migrations/`).
- `src/social.js`: the TapeOut layer (membership, boards, inbox, profiles, sending, payment verification).
- `src/membership.js`: the circuit.
- `src/app.js`: the UI.
- `src/launch.html`: the launch page.
- `src/server.js`: serves the page, the API and `/launch`.
- `khasi.config.json`: accepted hubs and the membership circuit.

## Business and what's next

### The problem
Online communities are run by admins and servers. Someone can quietly change who gets in, whose messages reach you and who gets rewarded, and members never see the rules. In crypto communities that is where spam, fake giveaways and insider rewards come from.

### What Khasi offers
**Community rules that nobody can quietly change.** On Khasi, membership, inbox access, payouts and gifts are decided by TapeOut chips on X Layer. Anyone can read the chip, run it on any input and check every decision. Khasi's own team can't override them.

### Who pays, and for what

| Customer | What they get | How Khasi earns |
|---|---|---|
| **Communities and DAOs** (TapeOut builders, X Layer projects, NFT groups) | Their own community on Khasi, with membership and VIP rules taped out as their own chip | Setup fee to design and tape out their chip; monthly plan for a branded community |
| **Projects running rewards or giveaways** | A Community Pot that only a chip can pay out of: no admin, no fake winners, every payout on X Layer | 2% of each sponsored pot |
| **Other apps and AI agents** | The Trust Chip as a spam and fraud check: should this message, payment request or user be trusted? Already available to any AI agent through Khasi's MCP server | Free today to drive adoption; paid plans for high-volume apps later |
| **Members** | A free social app, with optional extras | A small, clearly shown fee on in-chat payments; paid VIP communities |

Joining Khasi stays free, with no wallet needed. Money comes from communities and projects that want rules their members can trust.

### Why it grows, and why it grows TapeOut
- **Every free circuit creates a new TapeOut owner.** Khasi brings new people to TapeOut and X Layer, not just to itself.
- **Every community chip is a new tapeout,** using TapeOut transistors and fees. Khasi's growth is TapeOut's growth.
- **Chips are reusable.** The Gift Chip is built from Khasi's two other chips, and any app can call the Trust Chip today ([guide](docs/TRUST-CHIP.md)).

### Traction so far, all checkable on X Layer
- **4 chips taped out**, 3 of them making live decisions (13.2.101, 14.2.101, 32.2.101), one built from the other two.
- **73 mainnet transactions** from Khasi's wallets and members (as of 6 Dec, 16:00 Lagos time); 51 are linked one by one in [Onchain proof](#onchain-proof-x-layer-mainnet).
- **6 wallets paid by the Community Pot**, each decided by the membership chip (2 of them team wallets; the other 4 newcomers funded only by Khasi's gift, see [what's real so far](#whats-real-so-far-in-plain-words)).
- **5 free circuits given** by the Gift Chip; 4 were followed by a pot claim.
- **9 in-chat payments** with test money on X Layer testnet, between real users, each verified on chain.
- **14 members, all real, 7 with linked wallets**, an early community. The 48 Demo accounts were deleted, so every number here is real people.
- **The only social app** in X Layer TapeOut Accelerate.

### The next 90 days

| When | Goal |
|---|---|
| **30 days** | Custom chips for 3 partner communities; one sponsored pot for a partner giveaway; polish on phones |
| **60 days** | Trust Chip used by 2 other X Layer apps; payment fees switched on; 500 members |
| **90 days** | A self-serve "tape out your community's rules" builder; a sponsored-pots marketplace; more of Khasi served from TapeOut DeWEB; 2,000 members and 100+ new circuit owners onboarded through Khasi |

## Limits

- Onchain boards are public to anyone reading X Layer; the hub enforces who may post there.
- Circuit discovery scans IDs 1–300 on up to 12 processors where the wallet holds circuits. Other circuits can be typed by name.
- Khasi reads X Layer only. TAP-10 suggests reading inboxes on every active chain.
- Direct messages and photos are stored on Khasi's server, not onchain.
- No independent security audit.
