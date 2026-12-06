# Khasi's chips as tools for AI agents (MCP)

Khasi runs a [Model Context Protocol](https://modelcontextprotocol.io) server, so any AI agent can ask
Khasi's TapeOut chips on X Layer the same questions Khasi asks. No key, no account, no fee; read-only.

**Server URL:** `https://khasi.hoymick240.workers.dev/mcp` (Streamable HTTP, JSON responses)

| Tool | Chip | What an agent can ask |
|---|---|---|
| `khasi_trust_check` | Trust Chip **14.2.101** | "Can @user reach inboxes, ask for money, post? Are they trusted?" |
| `khasi_trust_eval` | Trust Chip **14.2.101** | The same check for an account in **any** app: pass circuits, account age, posts, followers, reports, wallet, "follows you" |
| `khasi_membership` | Membership Chip **13.2.101** | "Is this wallet a MEMBER or VIP?" (the chip the Community Pot pays by) |
| `khasi_gift_check` | Gift Chip **32.2.101** | "Would Khasi gift @user a free TapeOut circuit?" |
| `khasi_rulebook` | all | "Which chips run Khasi's rules, and where are they on X Layer?" |

Every answer carries `decidedBy`: the chip, the X Layer block, and `onchain: true` when X Layer
answered (if it can't, Khasi runs the same netlist itself and says `onchain: false`).

Following the idea of TapeOut's TAP-15 (MCP tools as service methods), the server publishes a
SHA-256 digest of its tool definitions in `serverInfo.toolsDigest`, so an agent can tell if the
tools ever change.

## Connect

- **Claude (claude.ai or the desktop app):** Settings → Connectors → *Add custom connector* →
  paste the server URL.
- **Claude Code:** `claude mcp add --transport http khasi https://khasi.hoymick240.workers.dev/mcp`
- **Any MCP client:** point a Streamable HTTP transport at the URL.

Then ask, for example: *"Using Khasi, is @sisi trusted, and what decided it?"* or
*"Would Khasi's Trust Chip let a 2-day-old account with no followers message strangers?"*

## Try it with curl

```sh
curl -s https://khasi.hoymick240.workers.dev/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"khasi_trust_check","arguments":{"username":"sisi"}}}'
```

Source: [`src/mcp.js`](../src/mcp.js) · tests: [`tests/mcp.test.mjs`](../tests/mcp.test.mjs).
