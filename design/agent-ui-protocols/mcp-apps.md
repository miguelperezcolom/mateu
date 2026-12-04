# Design — MCP Apps: a live Mateu screen inside the chat

Status: **proposal** (2026-12-04). Research: [research.md#mcp-apps](research.md#mcp-apps).

## What we want

An MCP host (Claude, ChatGPT, VS Code, Goose…) connected to a Mateu app's MCP endpoint can show
a Mateu screen **live** inside the conversation: a form, a listing, a wizard. The user operates it
there, and the agent sees what happens.

## What already exists

- **MCP endpoint** `POST /mateu/mcp` in Java (`core/application/mcp/McpJsonRpc`, `McpService`), .NET (`Mateu.Core/Mcp`)
  and Python (`core/mcp.py`), identical and pinned by `conformance/mcp/*.json`.
  - Operation tools (`mateu_list_routes`, `mateu_navigate`, `mateu_describe_screen`, `mateu_run_action`, `mateu_search`).
  - Authoring tools.
  - Resources `mateu://…`.
  - Off unless `mateu.mcp.enabled`.
- **The web renderer as a bundle** (`static/assets/…`) that talks to `/mateu/v3/sync`.
- **One interception point in the client**: `AxiosMateuApiClient.runAction`. It already serves the offline
  hook (`viaOffline`) and the static bundle (`bundleStore`). A third transport plugs in there.
- **Preloaded first paint**: `mateu-ux.preloaded` / `preloadedIncrement.ts` (micro frontends resolved
  on the server). Lets the first screen arrive with the tool result, with no round trip.
- **Screen summary** (`agentScreenSummary.ts`). Gives the model a text of what the user is seeing.

## Proposal

### 1. Server (Java reference, ported to .NET and Python)
- **Switch**: `mateu.mcp.apps.enabled` (needs `mateu.mcp.enabled`).
  - .NET `MateuOptions.McpApps`; Python `add_mateu(mcp_apps=True)`.
- **Tool `mateu_open_screen`** `{route, parameters?}`:
  - `_meta.ui.resourceUri = "ui://mateu/screen"`, visibility `["model","app"]`;
  - result: the text summary of the screen (fallback for hosts without the extension)
    + `structuredContent` with the screen's first `UIIncrementDto` (a load, like `mateu_navigate`)
    and the route, so the View paints with no round trip.
- **Tool `mateu_sync`** `{route, actionId, componentState, parameters, serverSideType, …}` = `RunActionRqDto`:
  - visibility `["app"]`: only the View can call it, never the model;
  - runs EXACTLY what `/mateu/v3/sync/{route}` runs, with the identity of the MCP request.
- **Resource `ui://mateu/screen`**, MIME `text/html;profile=mcp-app`:
  - the renderer page (`IndexPage`) made absolute: assets from the backend origin
    (`PublicBase` + origin), plus a `<meta name="mateu-transport" content="mcp-app">`;
  - `_meta.ui.csp.resourceDomains = [backend origin]`;
  - `connectDomains = []` under the recommended option (b) below;
  - `prefersBorder: true`.
- **Negotiation**: our endpoint speaks 2024-11-05.
  - Read `capabilities.extensions["io.modelcontextprotocol/ui"]` in `initialize` and answer `{}`.
  - The endpoint holds no session, so the tool always returns the text summary, which is the
    fallback the spec asks for.
  - Moving to core 2026-07-28 is a separate topic.

### 2. Transport between the View and the backend — option (b), recommended
| | (a) direct fetch to `/mateu/v3/sync` | **(b) through `callServerTool("mateu_sync")`** |
|---|---|---|
| Identity | needs its own token (the host does not hand over its OAuth) | **the host's: 401 → the host signs in and retries** |
| CORS | allow each host's sandbox origin (a different format per host, and changing) | **none** |
| Streams (SSE/LongTask) | work | do not (a tool answers once) → collect the stream into one answer |
| Latency | direct | one extra hop through the host |

Choosing **(b)** avoids the two hard parts (credentials and origins).
- **Client**: an `McpAppTransport` behind `runAction`, chosen by the `mateu-transport` meta, using
  the SDK's `App` (`@modelcontextprotocol/ext-apps`, MIT, loaded as a **lazy chunk** only in this mode).
- **REST sources**: always through the `__restfetch__` proxy (no direct fetch in this mode).
- **Uploads**: refused with a clear message (first version).

### 3. The View (the page inside the iframe)
- **Startup**: `ui/initialize` → `hostContext`. Applies the theme (`theme`), the locale (→ `Accept-Language`/chrome) and
  the CSS variables when the renderer exposes them.
- **First paint**: `tool-result` → paints the `UIIncrementDto` it brings (preloaded), on the route of `tool-input`.
- **Sizing**: `setupSizeChangedNotifications` (the content sets the height). `requestDisplayMode('fullscreen')`
  for wide pages (listings, gantt) — later.
- **Model context**: after every answer, `updateModelContext` with the screen summary (the same caps
  as `describeScreen`), so the agent knows what the user did without asking.
- **Links and navigation**:
  - a NavigateTo outside the mount → `ui/open-link`;
  - inside → the same View.
- **No chrome**: no app shell or menu; it is an embedded screen.
  Reuse `MicroFrontend.chrome = COMPACT` (`embeddedChrome`), which already drops title/favicon/history.

### 4. Security
- **Same gates**: `mateu_sync` applies everything sync applies (strict mode, `CrudWriteGate`, `FieldAccess`, validation,
  idempotency). It adds nothing.
- **Allowed routes**: which routes `mateu_open_screen` may open — the ones the caller may access (the route's own check)
  plus an allowlist `mateu.mcp.apps.routes` (empty = all accessible).
- **Data scope**: `structuredContent` goes to the View, and the summary text to the model. Neither carries more than
  the screen already shows (same `FieldAccess`).
- **No `runJs`** and no third-party scripts: the CSP allows only the backend origin.
- **Origin**: actions keep the `origin` the client sends (the user's click is `click`).

### 5. Renderers
- **First version**: the **project's** renderer (Vaadin by default; Aura is the same).
- **React (Primer/UI5/SLDS)**: they go through the RN core, which has its own `runAction` → a second port.
- **Redwood**: excluded at first (VB runtime from Oracle's CDN: the CSP would have to allow
  static.oracle.com and the page is heavy).
- **Desktop/RN**: N/A.

### 6. Tests
- **Corpus**: `conformance/mcp/apps.json`. `initialize` with the extension, `tools/list` with `_meta.ui`,
  `resources/read` of `ui://mateu/screen` (normalised HTML), `mateu_open_screen` and `mateu_sync`.
  Run by Java, .NET and Python.
- **vitest**: `McpAppTransport` against a double of `App`, covering the round trip, the collected stream,
  the 401 retried by the host, `updateModelContext`, and theme/locale.
- **Browser**: `e2e/mcp-app-probe.mjs` hosts the resource in an iframe with the SDK's `AppBridge` (the host side)
  against a SUT. It opens a form, fills it in, saves, and checks the round trip through `mateu_sync`.
- **Manual**: MCPJam / VS Code against the demo; Claude when we have a remote server.

### 7. Docs
`deploy/mcp-apps.md`: switching it on, routes, what the user sees, limits (streams, uploads), hosts tried.

## Open decisions (for Miguel)
1. **Transport**: (b) through tools (recommended) or (a) direct fetch?
2. **Routes**: allowlist or everything the caller may access?
3. **React renderers and Redwood**: later?
4. **MCP core 2026-07-28**: migrate the endpoint first, or keep 2024-11-05 + `capabilities.extensions`?

## Estimate
Medium/large:
- tools + resource in 3 backends, with a corpus;
- a third transport in the client;
- the View (SDK integration);
- a browser probe with AppBridge.
