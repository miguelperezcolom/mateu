# Agent UI protocols — WebMCP, MCP Apps, A2UI

Status: **designs done, awaiting review** (2026-12-04). Branch `design/agent-ui-protocols`.
The work log is [ACTIVITY.md](ACTIVITY.md): read it first to pick the work up again.

## Goal

Mateu supports the three emerging protocols that connect AI agents and UIs:

| Protocol | What it is | Where it touches Mateu |
|---|---|---|
| **WebMCP** | A browser API through which a page offers tools to the browser's agent | Web clients (libs/mateu, Redwood): the screen on display offers its actions and fields as tools |
| **MCP Apps** | An MCP extension: a tool returns an interactive UI (a `ui://` resource) that the host draws | The MCP endpoint of the three backends + a page that can be embedded in the host |
| **A2UI** | A declarative UI format that agents send | Translation to/from Mateu's wire; a renderer in the chat |

What already exists and must be reused: the MCP endpoint (Java/.NET/Python), live push and
screen operation (`describe-screen` / `set-fields` / `run-action`), the desktop MCP, `actionOrigin` `agent`.

## Phases

1. **Research** — the current state of each spec (version, maturity, who implements it,
   API, security), with links. → `research.md`
2. **Design, one document per protocol** — how it fits, what it touches (files), wire/API,
   security, tests, demo, open decisions. → `webmcp.md`, `mcp-apps.md`, `a2ui.md`
3. **Review with Miguel** — decide the scope and order (proposal: WebMCP → MCP Apps → A2UI).
4. **Implementation** — one protocol at a time, one branch and PR each (to be planned after 3).

## Checklist

- [x] research.md
- [x] webmcp.md
- [x] mcp-apps.md
- [x] a2ui.md
- [ ] Review and scope decision
