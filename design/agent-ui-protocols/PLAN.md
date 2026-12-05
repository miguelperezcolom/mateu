# Agent UI protocols — WebMCP, MCP Apps, A2UI

Status: **WebMCP done on every web renderer (PR #1377, awaiting merge); next: MCP Apps** (2026-12-05). Branch `design/agent-ui-protocols`.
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
- [x] Review and scope decision (2026-12-04: Miguel delegated it — "aplica tu propio criterio"; see Decisions)
- [x] WebMCP, Vaadin + Aura — PR #1377 (branch `feat/webmcp`)
- [x] WebMCP, Redwood + the React renderers (Primer, UI5, SLDS) — same PR #1377 (ACTIVITY 8)
- [ ] MCP Apps
- [ ] A2UI direction 1 (chat)
- [ ] A2UI direction 2 spike

## Decisions (2026-12-04)

Order: WebMCP → MCP Apps → A2UI direction 1 → direction 2 spike.

**WebMCP**
1. Opt-in with `@App(webMcp = true)` (and the ports' equivalents). Revisit "on by default" once the API is stable in Chrome.
2. The 4 fixed tools plus one per action on screen (max 20): an agent picks a named action far more reliably than an id it must read first.
3. Vaadin + Redwood first; the React renderers in a later round (they share the RN core's agentScreen).
4. `@Experimental` on the annotation, the wire flag and the docs.

**MCP Apps**
1. Transport (b): through the host's tools (`callServerTool` → `mateu_sync`). The host's identity is inherited, no CORS, no token in the iframe.
2. Only the routes the caller may already open (same access checks as `/v3/sync`), no extra allowlist; an app can narrow it with a setting later.
3. Vaadin first; Redwood and the React renderers later.
4. Keep protocol 2024-11-05 and declare the extension under `capabilities.extensions`; migrating the endpoint to the newer MCP core is a separate piece of work.

**A2UI**
1. Direction 1 (render) now; direction 2 (emit Mateu as A2UI) only as a time-boxed spike.
2. In the chat first (`{"event":"a2ui"}`); the `A2uiSurface` component afterwards.
3. Vaadin: the official `@a2ui/lit` renderer, lazily loaded — fast to ship; our own look can come later if it clashes.
4. Accept A2UI 1.0 only; 0.9.x is a moving target and 1.0 is what new agents will speak.
