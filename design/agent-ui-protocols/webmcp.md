# Design — WebMCP in Mateu's web clients

Status: **proposal** (2026-12-04). Research: [research.md#webmcp](research.md#webmcp).

## What we want

When a Mateu screen is open in a browser that supports WebMCP, the agent in that browser can:
- read the screen;
- fill in its fields;
- press its actions.

It does this through **tools the page offers** (`document.modelContext.registerTool`), not by
driving the DOM. The page stays in charge: the same rules apply as when a user operates it.

## What already exists (and is reused as is)

`libs/mateu/src/mateu/ui/infra/ui/agentScreen.ts` already does exactly this for live UI push:

| Function | What it does | Rules it already applies |
|---|---|---|
| `describeScreen(app)` | summary of the screen from the wire state (`agentScreenSummary.ts`, with caps) | hidden fields left out, passwords as dots, truncation |
| `setFields(app, values)` | each value as the field's own `value-changed` | only ids that are editable on screen; validation, rules, dirty state |
| `runAction(app, owner, id, params, row, listing)` | a click on the action's control | only actions the screen offers and that are enabled; confirmation shown to the user; origin `agent` |

Redwood has its port in `apps/redwood/poc/agentScreen.mjs`.
**WebMCP is a new way in to those three functions**, not new logic.

## Proposal

### 1. Activation (opt-in)
- **Off by default.** A tool runs inside the user's session, so the app decides whether to offer it.
  - Java: `@App(webMcp = true)`;
  - .NET: `[App(WebMcp = true)]`;
  - Python: `@app(web_mcp=True)`;
  - YAML: `webMcp: true` on the shell.
- **Wire**: `AppDto.webMcp` (additive; `WireSchemaTest`).
- **Feature detection**: tools are only registered if `document.modelContext?.registerTool` exists.
  Not shipping a polyfill: an app that wants one loads `@mcp-b/global` itself.

### 2. Tools — a fixed set + the screen's own
The spec recommends few tools and no overlap, while also rewarding tools tied to exact ids. So:

**Fixed (registered once while the app is open):**

| Tool | Input | Annotations | Calls |
|---|---|---|---|
| `mateu_describe_screen` | — | `readOnlyHint`, `untrustedContentHint` | `describeScreen` |
| `mateu_set_fields` | `{values: object}` | — | `setFields` |
| `mateu_run_action` | `{actionId, parameters?, row?, listingId?}` | `consequentialHint` | `runAction` |
| `mateu_navigate` | `{route}` (must be a menu route) | — | the same path as a menu click (`route-changed` + `navigate-to-requested`) |

**The screen's own (re-registered on every screen change):**
- **One tool per action the screen offers** (`offeredAction`), named `action_<actionId>`, capped at 20.
  - Description: label + "on screen <title>".
  - `inputSchema`: the editable fields of the focused part (id → JSON Schema type from `dataType`,
    `enum` from the options, `required`).
  - Execute: `setFields` of whatever arrives + `runAction`.
- **Annotations**:
  - `consequentialHint` when the action carries `confirmationRequired`, or is not idempotent (`ActionDto.idempotent` / `retryPolicy.isIdempotentAction`);
  - `readOnlyHint` for `search` and the reads that are always safe.
- **Lifecycle**: one `AbortController` per screen. On every applied fragment, abort the previous
  controller and register again (debounced, the way `liveUpdates` re-reads). Wrapped in
  `waitForToolsUntil` when available.

### 3. Result and limits
- **Shape**: `execute` returns the summary afterwards (`describeScreen`), truncated to ~1.5K as Chrome advises.
- **When it is too big**: a short version (title, messages, validation errors, the ids of what changed)
  plus "call `mateu_describe_screen` for more".
- **Refusals**: the existing codes (`unknownField`, `unknownAction`, `disabledAction`…) come back as
  text from `chromeTexts` (in the page's language).

### 4. Security
- **Nothing new reaches the server**: the action comes in with origin `agent`, and strict mode, advertised
  actions, `CrudWriteGate`, `FieldAccess` and validation apply as always.
- **The user sees it**: every call goes through `noteAgentQuery` → the "An AI agent is operating
  this screen" strip with Stop (`agentOperating.ts`). Stop also aborts the WebMCP tools until the user
  reconnects.
- **Confirmation**: whatever the action declares is still shown to the user (WebMCP imposes none).
- **Visibility**: default `exposedTo` (same origin only). We never expose to other origins.
- **Prompt injection**: screen data is user content → `untrustedContentHint` on the tools that
  return it. Tool descriptions come from labels declared by the developer, never from data.

### 5. Renderers
| Renderer | How |
|---|---|
| Vaadin, Vaadin Aura | `libs/mateu` → new `infra/ui/webMcp.ts` (pure logic: tools from the summary) + `webMcpHost.ts` (DOM, registration). Mounted from `mateu-ui` next to `agentChannel` |
| Primer, UI5, SLDS | through the same lib if their summary is read the same way; otherwise a port over the RN core (`react-renderer`). To be checked |
| Redwood | `poc/webMcp.mjs` over `agentScreen.mjs`, installed from `loadMateuShell` |
| React Native, IntelliJ | N/A (no browser). The desktop already has its own MCP |

### 6. Tests
- **vitest**: tools built from a summary (names, schema, annotations, cap of 20) and the lifecycle
  against a fake `document.modelContext` (registration, abort when the screen changes, Stop).
- **Redwood**: `test-webmcp.mjs` with the same double.
- **Browser**: `e2e/webmcp-probe.mjs` injects a `document.modelContext` double with Playwright
  (`addInitScript`) and checks, against a SUT app, that the tools appear, change with navigation
  and operate a form. Optional, with Chrome + flag: manual check with the Model Context Tool Inspector.

### 7. Docs
`ux-patterns/webmcp.md` (or a section in `reference/agent-operability.md`): how to switch it on, which tools
there are, security, browser support (origin trial).

## Open decisions (for Miguel)
1. **Opt-in on `@App`**, or on by default once the API ships in stable Chrome?
2. **Per-screen tools** (one per action) on top of the 4 fixed ones, or only the fixed ones (less churn, less precise)?
3. **React renderers**: in this first round or later?
4. **`@experimental`**: yes, given how much the API changes (recommended).

## Estimate
Small/medium. Mostly client code (lib + Redwood), one wire flag in the three backends, and tests.
No server logic.
