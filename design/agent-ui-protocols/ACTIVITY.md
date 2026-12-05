# Work log — agent UI protocols

Newest entry first. Each entry: date, what was done, what comes next.

## 2026-12-05 (8) — WebMCP on every web renderer, same PR #1377

PR #1377 brought up to date with master (merge; bundles rebuilt from the merged sources) and finished:
- CI fixes: the API stability page and supported-components list regenerated (`webMcp`); SonarCloud
  issues of the new code fixed (complexity, a backtracking regex, nested templates, an unsorted sort).
- **React renderers** (Primer, UI5, SLDS): they import libs/mateu's `webMcp.ts` directly (its only
  non-summary import is now the dependency-free `infra/http/idempotentActions.ts`);
  `react-renderer/shell/webMcpHost.ts` registers the tools and answers each call with the RN core's
  `answerQuery` (a local requestId — no server round trip); navigate = `activate` of the menu entry.
  Found on the way: the React renderers never fed toasts/window title into the agent's summary (live
  push too) and the SLDS notice sat under the global header — both fixed.
- **Redwood**: what entry 7 asked for — `agentPush.mjs localAgentQuery` (local answer path in
  `answerAgentQuery`, `silent` = no band) + `poc/webMcp.mjs` (port, prefixed names), installed from
  `loadMateuShell`, refreshed from the after-reduce hook and the transport's onSettle.
- One rule for the tools: corpus `conformance/client/webmcp-tools.json` (libs writes it; Redwood checks it).
- Verified in a browser: `e2e/webmcp-probe.mjs` against the SUT's `/webmcp-lab` (`WebMcpLabApp`),
  mvc-app1 built per renderer with `-Dmateu.renderer=mateu-<r>`: 12/12 on all six web renderers.

Next: MCP Apps (mcp-apps.md; decisions in PLAN.md) — new branch from master once #1377 is merged.

## 2026-12-04 (7) — WebMCP implemented (Vaadin + Aura), PR #1377

Branch `feat/webmcp` (worktree ../mateu-webmcp), PR #1377:
- flag `webMcp` in Java/.NET/Python/YAML (wire `AppDto.webMcp`);
- libs/mateu `webMcp.ts` (pure) + `webMcpHost.ts` (registration), mounted by `appExtrasMount`;
- tests in every backend + vitest; `e2e/webmcp-probe.mjs` 12/12 against a scratch Python app
  (`@app(web_mcp=True)`, `add_mateu(..., ui=<vaadin-lit static>)`, port 8731);
- bundles rebuilt, docs + CHANGELOG + CLAUDE.md.

Redwood left for a follow-up PR. What it needs: its queries go through VB chains
(`application:mateuAgentQuery` → `agentQueryRun` → `agentPush.mjs runAgentQuery`) and answer the
server (`_agent-screen`). WebMCP needs (a) a LOCAL answer path (a requestId prefix resolved in
`answerAgentQuery` instead of posted) and (b) a SILENT describe for refreshing the screen tools
(no "agent operating" band). Then a `poc/webMcp.mjs` port of webMcp.ts + its test, installed from
`loadMateuShell`, refreshed from the after-reduce hook.

Next after that: MCP Apps (mcp-apps.md, decisions in PLAN.md).

## 2026-12-04 (6) — scope decided

Miguel asked me to decide ("aplica tu propio criterio"). Decisions recorded in PLAN.md › Decisions,
following each design's recommendation. Next: WebMCP on branch `feat/webmcp` (from master).

## 2026-12-04 (5)

- `a2ui.md` design:
  - Direction 1, **render** A2UI: an `a2ui` event in the chat stream, an optional `A2uiSurface` component,
    and a shared reducer with a corpus `conformance/client/a2ui.json`;
  - Direction 2, **emit** Mateu as A2UI: a time-boxed spike, because the basic catalog has no listings.
- **The three designs are done.** Each one ends with its open decisions.
- **Next:** review with Miguel → decide scope and order (proposal: WebMCP → MCP Apps → A2UI direction 1),
  then the implementation plan for the first one.

## 2026-12-04 (4)

- `mcp-apps.md` design:
  - tools `mateu_open_screen` (model+app, preloaded first paint) and `mateu_sync` (app only = `/v3/sync` through the MCP
    endpoint);
  - resource `ui://mateu/screen` (the renderer page with absolute assets);
  - recommended transport: through `callServerTool` (host identity, no CORS); streams collected into one answer;
  - `updateModelContext` with the screen summary.
  - 4 open decisions.
- **Next:** design `a2ui.md`.

## 2026-12-04 (3)

- `webmcp.md` design: WebMCP is a new way in to `agentScreen.ts` (describe/set/run), with no new
  logic. Opt-in `@App(webMcp)`. 4 fixed tools + one per action on screen, re-registered on every screen
  change. Same safeguards (origin `agent`, "agent operating" strip, server-side gates). 4 open decisions.
- **Next:** design `mcp-apps.md`.

## 2026-12-04 (2)

- `research.md` done for all three protocols, from primary sources (links per section). In short:
  - **WebMCP**: draft W3C CG (2026-12-03); Chrome origin trial M149–M156, shipping estimated for M157; Edge
    experimental. The API is `document.modelContext.registerTool(..., {signal})` and has changed in almost every
    release → feature-detect. It is unclear whether Claude in Chrome/Gemini consume it.
  - **MCP Apps**: an official, **Stable** extension (2026-01-26), supported by Claude, ChatGPT, VS Code, Goose…
    The HTML may load the Mateu bundle from the backend. The host's OAuth token **is not given to the iframe** →
    choose between direct fetch (CORS + its own token) and routing through `callServerTool`.
  - **A2UI**: v1.0 (2026-11), Apache-2.0, Google. A ~18-component basic catalog with **no listings**
    → Mateu emitting A2UI needs its own catalog. Rendering basic A2UI in our chat is easy.
- **Next:** design `webmcp.md`.

## 2026-12-04 (1)

- Line of work opened at Miguel's request: support for WebMCP, MCP Apps and A2UI.
  First research and one design document per protocol; implementation after review.
- Created the `design/agent-ui-protocols` branch with PLAN.md and this log.
- **Next:** research the current state of the three specs → `research.md`.
