# Mateu server side for TypeScript / Node — `@mateu/server`

A TypeScript implementation of Mateu's **server side**: declare classes with decorators and serve the
`/mateu/v3/sync` API, so every existing Mateu renderer (web, React Native, the desktop app) renders a
Node backend with **zero client changes**. Siblings: the Java reference, [.NET](../dotnet) and
[Python](../python). Design: [`DESIGN.md`](DESIGN.md).

> Status: **preview** (v1). The wire is held to the shared conformance corpus
> (`conformance/cases`): all 142 cases match the Java goldens (`test/conformance.test.ts`).

## Quickstart

```ts
import { Crud, MateuHttp, Message, button, required, title, ui } from "@mateu/server";
import { mateuNodeServer } from "@mateu/server/node";

class Product {
  id = "";
  @required() name = "";
  price = 0;
}

@ui("/products") @title("Products")
class Products extends Crud(Product) {
  fetch() { return STORE; }
  get(id: string) { return STORE.find((p) => p.id === id); }
  save(p: Product) { /* … */ }
  delete(id: string) { /* … */ }
}

@ui("/hello") @title("Hello")
class Hello {
  @required() name = "Ada";
  @button() greet() { return Message.success(`Hello ${this.name}`); }
}

mateuNodeServer(new MateuHttp([Products, Hello])).listen(8080);
```

TypeScript ≥ 5.2 with **standard (TC39) decorators** — do NOT set `experimentalDecorators`; no
`reflect-metadata`. ESM, Node ≥ 22, `useDefineForClassFields` (the ES2022 default).

## The authoring surface

- **A class is a screen**: `@ui(route)`; its fields are the form, in declaration order; its methods
  are actions (`@button()`, `@toolbar()`, `@action()`, `@fab()`).
- **Field types** are inferred from the initial value — `"x"` string, `36` integer, `1.5` number,
  `true` bool, a `Date` dateTime, an array of rows a grid, an object a nested form — and declared
  with a decorator when the value cannot say: `@decimal()`, `@integer()`, `@date()`, `@time()`,
  `@enumOf(Colour)`, `@listOf(Row)`, `@objectOf(Address)`, `@text()` (a `string | null = null`).
- **Field markers**: `@required()`, `@min()`, `@max()`, `@length()`, `@pattern()`, `@label()`,
  `@help()`, `@section("…")`, `@tab("…")`, `@stereotype()`, `@money()`, `@password()`,
  `@plainText()`, `@readOnly()`, `@hidden(expr)`, `@disabled()`, `@inline()`, `@kpi()`…
- **Page**: `@title`, `@subtitle`, `@overline`, `@zones`, `@compact`, `@toc`, `@banner`,
  `@autoLayout`, `@trigger`, `@subscribeTo`, `@autoSave`…
- **CRUD**: `class X extends Crud(Entity)` (`fetch`/`get`/`save`/`delete`) — list, view, edit, new,
  delete, search/filter/sort/page in memory.
- **Capability listings**: `class X extends Listing(Row, { searchable, filters })` with `search()`;
  a `view(id)` method makes rows open, `edit(id)`+`save()` edits, `creationForm()`+`create()`
  creates, `deleteAllById(ids)` deletes.
- **App shell**: `@ui("") @app("My app")` with `@menuItem({ label, view })` methods, or an
  `AppSupplier` (`getApp()` returns the shell built in code).
- **Fluent components**: `Text`, `Button`, `Card`, `MetricCard`, `Drawer`, `Dialog`, layouts… — a
  `ComponentTreeSupplier` (`component()`) returns a tree.
- **Action methods** receive one argument, the `ActionRequest` (parameters, component state,
  the clicked row / selected rows); they return a `Message`, a route string (navigates), a
  `UICommand`, a component (a `Drawer`/`Dialog` opens over the page), `this` (re-render) or a list.

## HTTP: one neutral core, thin adapters

`MateuHttp` is framework-neutral: `handle({ method, path, headers, body, principal })` →
`{ status, headers, body }`. It answers `POST …/mateu/v3/sync/{route}` and `…/mateu/v3/sse/{route}`
(the same increment as one SSE event), the renderer's page and assets, the error boundary (the same
texts as the other servers, with an `X-Mateu-Correlation-Id`), `X-Mateu-Build`, and the JSON-body
guard (415). **CORS is off** unless `corsOrigins` / `MATEU_CORS_ALLOWED_ORIGINS` lists origins.

| Host | Import | Use |
|---|---|---|
| node:http | `@mateu/server/node` | `mateuNodeServer(mateu).listen(8080)` or `createMateuRequestListener(mateu)` |
| Express | `@mateu/server/express` | `app.use(mateuExpress(mateu))` |
| Fastify | `@mateu/server/fastify` | `await app.register(mateuFastify(mateu))` |
| Hono | `@mateu/server/hono` | `app.use("*", mateuHono(mateu))` |
| Web `fetch` (Bun, Deno, workers) | `@mateu/server/fetch` | `mateuFetchHandler(mateu)` |

**Identity**: Mateu never authenticates and never decodes a token. Every adapter takes
`{ identity: (req) => ({ name, roles, groups, scopes, permissions }) | null }` — what YOUR
authentication middleware established (`req.user`, `c.get("user")`…). Anonymous otherwise.

Options of `new MateuHttp(classes, options)`: `baseUrl` (the mount), `corsOrigins`, `buildId`
(`MATEU_BUILD_ID`), `ui` (`MATEU_UI`), `title`, `dev` (`MATEU_ERRORS_DETAILED=true` shows raw errors),
`mcp` (`MATEU_MCP_ENABLED`), `mcpPush` (`MATEU_MCP_PUSH_ENABLED`), `translator`, `logger`, `signIn` / `loginOnStart` / `logoutUrl` (the ways to sign in the clients
offer; `MATEU_AUTH_PROVIDERS` wins), `publicBasePath` (`MATEU_PUBLIC_BASE_PATH`) and
`forwardedPrefixTrusted` (`MATEU_FORWARDED_PREFIX_TRUSTED`) for a prefix-stripping proxy.

**Phone, desktop and installable app**: `GET …/mateu/v3/manifest` is the UI manifest the Mateu
mobile app and the desktop hub read (name, icon, colour, wire version, sign-in; `@mobileApp({...})`
on the app class, `MATEU_MOBILE_*` settings win; `@app({ mobileQr: true })` adds the "Open on
mobile" button). Every served page is a Progressive Web App (`…/mateu/v3/pwa/manifest.webmanifest`,
`sw.js`, `register.js`, icons — the same bytes as the other servers); `MATEU_PWA_ENABLED=false` turns
it off, and it is off with `MATEU_DEV=true`.

## Testing your UIs (`@mateu/server/testing`)

The public test harness (experimental): it drives a UI like a renderer, with no browser and no
server — open a route, read fields, buttons and listing rows, type, press, follow the shell to its
home, a crud to `/new` and `/{id}/edit`, stack dialogs and drawers. Every gesture is async.

```ts
import { MateuTest } from "@mateu/server/testing";

const mateu = MateuTest.start([Shell, Products]);
const products = await mateu.open("/products");
expect(products.listing().total).toBe(4);
await products.button("New").press();
await products.field("name").set("Tamper");
await products.button("Save").press();
expect((await mateu.open("/greeting", MateuTest.user("admin"))).hasField("note")).toBe(true);
```


## MCP: agents operate, author and push UI

`mcp: true` (or `MATEU_MCP_ENABLED=true`) serves `POST <base>/mateu/mcp`, a JSON-RPC 2.0 MCP endpoint
(protocol `2024-11-05`), **off by default**. Every tool runs the sync handler AS THE CALLER, so the
identity, access rules and error boundary are the sync endpoint's:

- **Operate**: `mateu_list_routes`, `mateu_describe_screen`, `mateu_run_action`, `mateu_search` —
  a flat projection of each screen (fields, actions, listing rows, messages).
- **Author**: resources `mateu://guide`, `mateu://catalog`, `mateu://schema/specs`,
  `mateu://schema/uidl` (copies of `backend/shared/uidl`, shipped in the package's `authoring/`), and
  the tools `mateu_list_components`, `mateu_get_component_schema`, `mateu_validate_uidl` (every
  problem with its JSONPath and line/column, plus the semantic warnings against this app's
  catalogues), `mateu_preview_uidl` and — in development mode only (`MATEU_DEV=true`) —
  `mateu_save_spec`, which writes into the specs directory (symlink-safe; never a catalogue file,
  a request override, a secret or anything that would run code in the browser).
- **Live UI push**: with `mcpPush: true` (or `MATEU_MCP_PUSH_ENABLED=true`) an agent sends UI to a UI
  that is OPEN — `mateu_pair_session` (the one-time code the user sees after "Connect AI"),
  `mateu_list_sessions`, `mateu_push_ui`, `mateu_navigate`, `mateu_dispatch_event`, and
  `mateu_get_session_screen` / `mateu_set_session_fields` / `mateu_run_session_action` to read and
  operate what the user sees. The tab listens on `_agent-channel` (a real SSE stream on
  `…/mateu/v3/sse`, 20 s heartbeat, reopened every 5 minutes). An agent reaches only a session bound
  to it (its pairing, or the in-app chat's `X-Mateu-Agent-Key`). Limits:
  `MATEU_MCP_PUSH_RATE_PER_MINUTE` (30), `MATEU_MCP_PUSH_MAX_SESSIONS` (1000),
  `MATEU_MCP_PUSH_MAX_SESSIONS_PER_OWNER` (20), `MATEU_MCP_PUSH_ANSWER_TIMEOUT_MS` (10000).

An agent-authored screen rendered through `__preview__` with `_untrusted: true` comes back with
everything script-capable taken out (`conformance/untrusted`). The tool lists, texts and the push
scenario match `conformance/mcp` exactly.

## Serving the web page (`MATEU_UI`)

Like the .NET and Python ports, the renderer is not bundled: point `MATEU_UI` (or the `ui` option)
at the `io.mateu:mateu-vaadin` jar of your Mateu version (or `mateu-redwood`, `mateu-primer`…), or
at its extracted `static/` folder. The jar is read in place. The server then answers the page at the
mount and at every deep link (browser navigations), the assets gzipped with ETag / 304, and never the
renderer's CDN page (`/index.html`). Without it, a browser opening the mount gets a short hint (404).

```bash
curl -LO https://repo1.maven.org/maven2/io/mateu/mateu-vaadin/<version>/mateu-vaadin-<version>.jar
MATEU_UI=mateu-vaadin-<version>.jar npm run demo     # http://localhost:8080
```

## Develop

```bash
npm ci
npm run demo        # samples/demo: an app shell + a CRUD + a form on node:http (:8080)
npm test            # vitest: conformance corpus + HTTP/adapters
npm run typecheck && npm run lint && npm run build
npm run wire        # regenerate src/dtos/wire.ts from backend/shared/uidl/wire-schema.json
```

## Not in v1 yet

Most archetypes beyond what the corpus exercises (GeneralOverview, Foldout, CalendarPage, TodoList…), the static bundle
exporter, micro frontends, offline queue / idempotency keys, uploads,
presence, observability, long-running SSE streams
(a streamed action answers one event; only the agent channel streams). See [`reference/parity.md`](../../doc/src/content/docs/reference/parity.md).
