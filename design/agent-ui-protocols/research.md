# Research — the state of WebMCP, MCP Apps and A2UI (December 2026)

Done on 2026-12-04 from primary sources (links in each section). These specs change month to month:
check again before implementing anything.

## WebMCP

**Watch out, older descriptions are wrong**:
- the entry point is `document.modelContext`, not `navigator.modelContext`;
- `provideContext`, `clearContext` and `unregisterTool` no longer exist;
- `requestUserInteraction` is not in the current spec.

### Status
- Draft Community Group Report, W3C Web Machine Learning CG, **dated 2026-12-03**. Not on the standards track.
  Editors: Microsoft (Walderman, Dallstream) and Google (Sagar, Farolino).
  [spec](https://webmachinelearning.github.io/webmcp/) · [repo](https://github.com/webmachinelearning/webmcp) · [TAG review](https://tag-github-bot.w3.org/gh/w3ctag/design-reviews/1238)
- **Chrome**:
  - dev trial since M146, behind a flag;
  - [origin trial M149–M156](https://groups.google.com/a/chromium.org/g/blink-dev/c/gmYffo5WOE8); shipping estimated at M157, not committed;
  - the API keeps changing ([updates log](https://developer.chrome.com/docs/ai/webmcp/updates.md.txt)).
- **Edge**: experimental since [2026-09-21](https://blogs.windows.com/msedgedev/2026/09/21/new-in-edge-for-developers-create-better-components-and-make-your-site-agent-ready/), with an origin trial.
- **Firefox and Safari**: no implementation.

### API ([imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api.md.txt))
- **Register**: `await document.modelContext.registerTool(tool, { signal, exposedTo })`. The `tool` has:
  - `name`, `title?`, `description`;
  - `inputSchema?` (JSON Schema) and `outputSchema?`;
  - `execute(input, { signal }) → Promise<JSON>`;
  - `annotations` {`readOnlyHint`, `untrustedContentHint`, `consequentialHint`, `debugging`}.
- **No validation by the browser**: it neither validates `input` against the schema nor applies defaults. `execute` must do both.
- **Remove**: aborting the `signal`. **Update**: there is no update; abort the tool and register it again.
- **Events** on `document.modelContext`: `toolchange`, `toolactivated`, `toolcancel`.
- **Slow pages**: `waitForToolsUntil(promise)` (Chrome 160, capped at 10 s) asks agents to wait for asynchronous registration.
- **Declarative variant** ([doc](https://developer.chrome.com/docs/ai/webmcp/declarative-api.md.txt)):
  - attributes `toolname`/`tooldescription` on `<form>`, `toolparamdescription` on fields;
  - `SubmitEvent.agentInvoked` / `respondWith`;
  - not in the spec yet.

### Security ([secure tools](https://developer.chrome.com/docs/ai/webmcp/secure-tools.md.txt))
- **Default visibility**: the document itself, same-origin frames and the browser's built-in agents.
- **Permissions Policy `tools`** (default `self`); cross-origin needs `exposedTo` + `fromOrigins` + `allow="tools"`.
- **No confirmation imposed**: `consequentialHint` lets the agent or browser ask. The page must use its own confirmation.
- **Main threat**: prompt injection, in the tool metadata and in the output.
- **Chrome's recommended limits**: description ≤ 500 characters, parameter ≤ 150, name ≤ 30, output ≈ 1.5K.

### SPAs ([best practices](https://developer.chrome.com/docs/ai/webmcp/best-practices.md.txt))
- **One AbortController per screen**: abort it on navigation and register the new screen's tools.
- **Resolve late**: resolve a call only once the app's state reflects it.
- **Exact targets**: tie consequential actions to exact ids.
- **One path**: the UI and the tools use the same service.
- **Few tools**: avoid many overlapping tools.

### Polyfills and consumers
- **[@mcp-b/global](https://unpkg.com/@mcp-b/global@latest/README.md) v6**:
  - installs `document.modelContext` and defers to the native API when there is one;
  - bundles the W3C [webmcp-polyfill](https://github.com/w3c-oss/webmcp-polyfill) plus bridges to MCP clients;
  - its documentation lags behind the native API.
- **Consumers**: Chrome's browser agents, the Model Context Tool Inspector extension and DevTools.
  **Not confirmed** that Claude in Chrome, Gemini in Chrome or Copilot consume WebMCP tools.

### Open issues
- **Human in the loop / elicitation**: issue #165, PR #204 with `requestUserInput`; outcome unknown.
- **`toolchange` coalescing**: pending.
- **Declarative API**: still outside the spec.
- **Keyword `native-agent`**: pending.
- **Change cadence**: the API changed in almost every Chrome release from 147 to 160 → feature-detect and keep the integration isolated.

## MCP Apps

### Status
- **Official and Stable**: born as SEP-1865; spec version **2026-01-26** marked Stable, plus a `draft`. The first official MCP extension.
  [spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx) ·
  [blog](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/) · [extensions](https://modelcontextprotocol.io/extensions/overview)
- **Core MCP 2026-07-28** made the protocol stateless (no `initialize` or session) and made extensions formal and versioned.
- **SDK**: `@modelcontextprotocol/ext-apps` 2.x, with `/react`, `/app-bridge` and `/server`. The wire is the same as in 1.x.
- **Hosts**:
  - Claude (web, Desktop), VS Code Copilot, M365 Copilot, Goose, Postman, MCPJam, Archestra
    ([overview](https://modelcontextprotocol.io/extensions/apps/overview));
  - ChatGPT implements the standard, with `window.openai` on top
    ([OpenAI](https://developers.openai.com/apps-sdk/mcp-apps-in-chatgpt)).

### Server side
- **The tool**:
  - `_meta.ui.resourceUri` → a `ui://…` resource;
  - `_meta.ui.visibility` `["model","app"]`: without `model` the agent does not see the tool, and the View can only call tools that carry `app`.
- **Resource**:
  - MIME `text/html;profile=mcp-app`;
  - its `_meta.ui` carries `csp` {`connectDomains`, `resourceDomains`, `frameDomains`, `baseUriDomains`}, `permissions`, `domain` and `prefersBorder`.
- **Negotiation**: extension `io.modelcontextprotocol/ui`.
  - With core ≤ 2025-11-25 (our 2024-11-05 endpoint): `capabilities.extensions` in `initialize`.
  - With 2026-07-28: per request, in `_meta[...clientCapabilities]`, plus `server/discover`.
  - Without the extension: answer with meaningful text.
- **The HTML need not be self-contained**: it can load scripts and assets from origins listed in `resourceDomains`
  → the Mateu bundle can be served from the backend.

### iframe ↔ host protocol (JSON-RPC over postMessage)
- **View → host**:
  - requests: `ui/initialize`, `tools/call`, `resources/read`, `ui/message` (chat), `ui/open-link`,
    `ui/update-model-context`, `ui/request-display-mode` (inline/fullscreen/pip), `ping`;
  - notifications: `initialized`, `size-changed`, logging.
- **Host → View**:
  - notifications: `tool-input`, `tool-input-partial`, `tool-result`, `tool-cancelled`, `host-context-changed`;
  - requests: `ui/resource-teardown`.
- **`hostContext`**: theme, CSS variables, locale, timeZone, platform, sizes, displayMode, toolInfo.
- **SDK `App`**: `callServerTool`, `sendMessage`, `openLink`, `updateModelContext`, `requestDisplayMode`, size notifications, `registerTool`.
  [API](https://apps.extensions.modelcontextprotocol.io/api/classes/app.App.html)

### Network, security, authentication
- **Direct fetch to the backend is allowed** if the origin is in `connectDomains`. CORS is ours, and must allow each host's sandbox origin:
  - Claude: `{sha256(serverUrl)[0:32]}.claudemcpcontent.com`;
  - ChatGPT: `mcp-endpoint-{hash}` of the exact URL.
  [CSP & CORS](https://apps.extensions.modelcontextprotocol.io/api/documents/csp-and-cors.html) ·
  [Claude](https://claude.com/docs/connectors/building/mcp-apps/getting-started) ·
  [OpenAI](https://developers.openai.com/plugins/guides/widget-origin-migration)
- **Sandbox proxy on another origin**: the host builds the CSP from `ui.csp`.
- **Authentication**:
  - the host is the OAuth client and **does not hand the token to the iframe**;
  - a `callServerTool` that gets a 401 makes the host run OAuth and retry;
  - direct fetch needs its own credential (e.g. a short-lived token passed in the tool result).
  [authorization](https://apps.extensions.modelcontextprotocol.io/api/documents/authorization.html)
- **Two transport options for Mateu**:
  - **(a)** direct fetch to `/mateu/v3/sync`: CORS + its own token;
  - **(b)** every sync call through `callServerTool` to a Mateu tool: identity for free, a different transport.

### Limitations and open issues
- **`ui.domain`**: a different format in each host; ChatGPT is migrating origins.
- **Claude**: entry points and side panel need a remote server, organisation access and Verified status.
- **Claude Desktop bugs**:
  - it omits `_meta` from `tool-result` (#888);
  - no app renders with a folder attached (#825).
- **autoResize** stalls in throttled iframes (#887).
- **`ui/message`**: the spec and the SDK disagree (#851).
- **State**: no shared state primitive.

## A2UI

### Status
- **v1.0 is the current version** according to [`versions.json`](https://github.com/a2ui-project/a2ui/blob/main/specification/versions.json)
  ([spec](https://a2ui.org/specification/v1.0-a2ui/), announced [2026-11-11](https://developers.googleblog.com/en/a2ui-10-build-delightful-fast-reliable-agentic-experiences/)).
  The README still says 0.9.1. Version history:
  - v0.8 ([2025-12-15](https://developers.googleblog.com/en/introducing-a2ui-an-open-project-for-agent-driven-interfaces/)) is deprecated;
  - v0.9 came out on [2026-04-17](https://developers.googleblog.com/en/a2ui-v0-9-generative-ui/).
- **Repo and licence**: [`a2ui-project/a2ui`](https://github.com/a2ui-project/a2ui) (formerly google/A2UI), **Apache-2.0**, very active.
- **Renderers**:
  - official: React, Lit, Angular (`@a2ui/web_core`), Flutter, SwiftUI, Compose (still on 0.9.1);
  - community: Svelte, Vue, Lynx, Go.
- **Agent SDKs**: Python, TypeScript and Dart.
- **Adopters**: Atlassian, Bloomberg, Gemini Enterprise.

### Message model (v1.0)
- **Envelope**: `{"version":"1.0", <one key>}`.
- **Agent → renderer**: `createSurface`, `updateComponents`, `updateDataModel` (JSON Pointer `path`), `deleteSurface`, `callRendererFunction`, `agentFunctionResponse`.
  `surfaceUpdate`/`beginRendering` are the v0.8 names.
- **Components**: a **flat list** with `id` + `component`, children by id (`child`/`children`, or a template `{componentId, path}`); one `root` is required.
- **Basic catalog**, ~18 components
  ([catalog](https://github.com/a2ui-project/a2ui/blob/main/catalogs/basic/v1/catalog.json)):
  - Text, Image, Icon, Video, Audio, Divider;
  - Row/Column/List, Card, Tabs, Modal;
  - Button, TextField, CheckBox, ChoicePicker, Slider, DateTimeInput;
  - functions for validation and formatting.
  - **No table or listing.**
- **Binding**: `{"@path": "/x"}` against a separate data model. Inputs write locally; the agent hears only on an `action` (with `sendDataModel: true` the whole model goes too).
- **Streaming**: JSONL, ordered, incremental.
- **Actions**: `Button.action` = `event {name, context}` sent to the agent, or a local `functionCall`.
  The renderer sends `action {name, surfaceId, sourceComponentId, timestamp, context}`.
- **Catalogs**: per surface (`catalogId`); capabilities announced in transport metadata (`a2uiRendererCapabilities`).
  No fallback: a component from an unknown catalog is not drawn.

### Transports
- **A2A extension**: `DataPart` `application/a2ui+json`
  ([doc](https://a2ui.org/specification/v1.0-a2ui-extension-specification.md)).
- **MCP**: `a2ui://` resources + `tools/call` returning `updateDataModel` ([doc](https://a2ui.org/guides/mcp-overview.md));
  it can also coexist with MCP Apps.
- **AG-UI**: carries A2UI ("A2UI describes it, AG-UI carries it").
- **Others**: SSE, WebSocket and REST.

### Security
- **Data, not code**: only components from catalogs the client trusts.
- **Rejections**: unknown catalogs and functions are refused.
- **Functions**: declare `allowedCallers` and `requiresUserActivation`.

### Example (v1.0)
```jsonl
{"version":"1.0","createSurface":{"surfaceId":"login","catalogId":"https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json","dataModel":{"user":{"email":""}},"components":[{"id":"root","component":"Column","children":["email","go"]},{"id":"email","component":"TextField","label":"Email","value":{"@path":"/user/email"}},{"id":"go","component":"Button","variant":"primary","child":"goLabel","action":{"event":{"name":"submit","context":{"email":{"@path":"/user/email"}}}}},{"id":"goLabel","component":"Text","text":"Continue"}]}}
```

### Comparison
| | What it is | What it is for |
|---|---|---|
| A2UI | declarative payload, native components from a trusted catalog | portable and safe generative UI |
| AG-UI | agent ↔ app event protocol | carrying A2UI / MCP Apps |
| MCP Apps | free HTML/JS in a sandboxed iframe | free-form widgets ([Google](https://developers.googleblog.com/en/a2ui-and-mcp-apps/)) |

### Not confirmed
- **Spec status**: the README and versions.json disagree on whether 1.0 is final.
- **Shapes not checked**: `Tabs.tabs` and `ChoicePicker.options`.
- **AG-UI**: its documentation was not read.
