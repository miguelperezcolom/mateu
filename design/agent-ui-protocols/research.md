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
