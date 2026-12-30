# Mateu server side for TypeScript / Node — `@mateu-io/server`

A TypeScript implementation of Mateu's **server side**: declare classes with decorators and serve the
`/mateu/v3/sync` API, so every existing Mateu renderer (web, React Native, the desktop app) renders a
Node backend with **zero client changes**. Siblings: the Java reference, [.NET](../dotnet) and
[Python](../python). Design: [`DESIGN.md`](DESIGN.md).

> Status: **preview** (v1). The wire is held to the shared conformance corpus
> (`conformance/cases`): all 142 cases match the Java goldens (`test/conformance.test.ts`).

> On npm since 3.4: `npm install @mateu-io/server`. Steps: [TypeScript manual](https://mateu.io/typescript-user-manual/#install).

## Quickstart

```ts
import { Crud, MateuHttp, Message, button, required, title, ui } from "@mateu-io/server";
import { mateuNodeServer } from "@mateu-io/server/node";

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
(the same increment as one SSE event — or, for a `LongTask`, `_progress-resume` and `_live-updates`,
many: the body is then an `AsyncIterable<string>` every adapter streams, and the client going away
ends it), the renderer's page and assets, the error boundary (the same
texts as the other servers, with an `X-Mateu-Correlation-Id`), `X-Mateu-Build`, and the JSON-body
guard (415). **CORS is off** unless `corsOrigins` / `MATEU_CORS_ALLOWED_ORIGINS` lists origins.

| Host | Import | Use |
|---|---|---|
| node:http | `@mateu-io/server/node` | `mateuNodeServer(mateu).listen(8080)` or `createMateuRequestListener(mateu)` |
| Express | `@mateu-io/server/express` | `app.use(mateuExpress(mateu))` |
| Fastify | `@mateu-io/server/fastify` | `await app.register(mateuFastify(mateu))` |
| Hono | `@mateu-io/server/hono` | `app.use("*", mateuHono(mateu))` |
| Web `fetch` (Bun, Deno, workers) | `@mateu-io/server/fetch` | `mateuFetchHandler(mateu)` |

**Identity**: Mateu never authenticates and never decodes a token. Every adapter takes
`{ identity: (req) => ({ name, roles, groups, scopes, permissions }) | null }` — what YOUR
authentication middleware established (`req.user`, `c.get("user")`…). Anonymous otherwise.

Options of `new MateuHttp(classes, options)`: `baseUrl` (the mount), `corsOrigins`, `buildId`
(`MATEU_BUILD_ID`), `ui` (`MATEU_UI`), `title`, `dev` (`MATEU_ERRORS_DETAILED=true` shows raw errors),
`mcp` (`MATEU_MCP_ENABLED`), `mcpPush` (`MATEU_MCP_PUSH_ENABLED`), `translator`, `inboxStore` (where `inbox` messages of signed-in callers are kept; in memory by default), `locale` (`MATEU_LOCALE`: pins the language of `${i18n.…}`, else `Accept-Language`; `MATEU_I18N_FALLBACK`, default `en`), `logger`, `signIn` / `loginOnStart` / `logoutUrl` (the ways to sign in the clients
offer; `MATEU_AUTH_PROVIDERS` wins), `publicBasePath` (`MATEU_PUBLIC_BASE_PATH`) and
`forwardedPrefixTrusted` (`MATEU_FORWARDED_PREFIX_TRUSTED`) for a prefix-stripping proxy.

**Phone, desktop and installable app**: `GET …/mateu/v3/manifest` is the UI manifest the Mateu
mobile app and the desktop hub read (name, icon, colour, wire version, sign-in; `@mobileApp({...})`
on the app class, `MATEU_MOBILE_*` settings win; `@app({ mobileQr: true })` adds the "Open on
mobile" button). Every served page is a Progressive Web App (`…/mateu/v3/pwa/manifest.webmanifest`,
`sw.js`, `register.js`, icons — the same bytes as the other servers); `MATEU_PWA_ENABLED=false` turns
it off, and it is off with `MATEU_DEV=true`.

## Testing your UIs (`@mateu-io/server/testing`)

The public test harness (experimental): it drives a UI like a renderer, with no browser and no
server — open a route, read fields, buttons and listing rows, type, press, follow the shell to its
home, a crud to `/new` and `/{id}/edit`, stack dialogs and drawers. Every gesture is async.

```ts
import { MateuTest } from "@mateu-io/server/testing";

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

## Micro frontends resolved in the server (EXPERIMENTAL)

A `new MicroFrontend({ baseUrl, route, resolve: "SERVER", timeoutMs })` is asked by the HOST while it
builds the view and embedded in the answer (`resolved`); everything after the first paint still goes
to the remote. The host only calls remotes it was told about — `remotes: [{ id, baseUrl, timeoutMs?,
identity? }]`, `MATEU_REMOTES` + `MATEU_REMOTES_<ID>_BASE_URL` / `_TIMEOUT_MS` / `_IDENTITY`, or a
`RemoteCatalogSupplier` class — anything else is a configuration error, nothing is asked. The calls
run in parallel within the view's budget (`defaultTimeoutMs` 500, `maxBudgetMs` 2000); a slow or
failing remote degrades to the renderer asking. Each call carries the caller's identity as the
remote's `RemoteIdentityStrategy` says (`forward-authorization` by default, `none`, or your own token
exchange) and `X-Mateu-Correlation-Id`. A remote view may let hosts cache it:
`@cacheableFragment(60, "user")` or a `fragmentCachePolicy(request)` method (`key` = one entry per
audience). `chrome: "NONE" | "COMPACT" | "PAGE"` embeds it as a block: its server sends no window
commands.

**Content slots**: `@contentSlot({ key: "shop.home.banner", fallback: "Welcome" })` on a field (or
`new ContentSlot({...})`, or `type: ContentSlot` in YAML) is resolved against the `content` remote at
`/content-slots/{key}`; an empty, slow or failing slot paints its fallback. Keys are checked when the
view is registered; `contentSlotsDescriptorEnabled` serves the `__content_slots__` descriptor.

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

## Long-running tasks, live updates, observability

- **`LongTask`** (EXPERIMENTAL): an action returns `LongTask.create("Importing").withProgressBar()
  .run(function* (p) { … yield p.step("Row 2", { done: 2, total: 3 }); })` (sync or async
  generator). Over `…/mateu/v3/sse` every update streams as a `Progress` command carrying the whole
  state of the task (with the server's ETA, conformance `progress/eta.json`); over `sync` it runs to
  the end. `background()`, `backgroundable()`, `cancellable()`/`onCancel(...)`, `retryable()`,
  `resultAction(...)`, `notifyWhenDone()`, `closeAfter(s)`, `withCommand(...)`. The work runs hot:
  a closed stream leaves it running for `progressReattachGraceSeconds` (env
  `MATEU_PROGRESS_REATTACH_GRACE_SECONDS`, default 60) so a reload resumes it (`_progress-resume`);
  `_progress-cancel` and `_progress-tasks` answer only the caller that started it.
- **Live updates** (`@app({ liveUpdates: true })`): `LiveHeaderValues.publish(id, value)` reaches
  every open session through `_live-updates` (heartbeat 20 s, closes after 5 min); `@app({
  idleTimeoutMinutes })` declares the idle warning, whose "Stay signed in" calls the app's
  `keepAlive()` (`_keep-alive`).
- **Observability**: one span `mateu <action> <route template>` and the metrics
  `mateu.request.duration` / `mateu.request.errors` through `@opentelemetry/api` when the app has it
  (an optional peer dependency, loaded dynamically; `MATEU_TELEMETRY_ENABLED=false` switches it
  off); `auditListeners: [{ onAction(event) {…} }]` hear every request once it ended (who, route,
  action, view, record ids, outcome — never values).

## Offline queue, uploads, presence

- **Idempotency keys**: a sync request carrying `Idempotency-Key` runs once per caller, view, action
  and key; a repeat replays the first answer (joining a run still in flight). The key is claimed only
  where the action is about to run, after its checks, so a refused request is never answered from
  memory. In memory, per process: in-flight runs never evicted ("Too many pending requests" when
  full), finished answers LRU + TTL (`MATEU_IDEMPOTENCY_MAX_ENTRIES` 2000, `…_TTL_SECONDS` 24 h,
  `…_MAX_ENTRIES_PER_CALLER` 100, `…_JOIN_SECONDS` 60); the same key with another request →
  "Idempotency key reused". `@actionOptions({ offline: "queue" })` → `ActionDto.offline`.
- **Uploads** (EXPERIMENTAL): implement `FileStorage` and pass `fileStorages: [store]`; a
  `@fileUpload({ accept, maxBytes, multiple, storage })` field then carries `uploadUrl` /
  `uploadTicket` (HMAC-signed, caller-bound, 8 h; `uploadsSecret` / `MATEU_UPLOADS_SECRET`, which a
  multi-instance deployment must set) / `uploadDirect`, and its value is a `mateu-file:` reference.
  `POST /mateu/v3/upload` takes the raw bytes — node:http, Express and `fetch`/Hono stream them into
  the store (Fastify's body parser buffers them, under its own `bodyLimit`) — and `…/upload/target`
  hands out a store's pre-signed target.
- **Presence** (EXPERIMENTAL, `@app({ presence: true })`): the `_presence` action and the changes
  pushed on `_live-updates`; `presenceStore` replaces the bounded in-memory store.

## Not in v1 yet

The static bundle exporter, the offline sync protocol
(`conformance/offline/sync.json`). See [`reference/parity.md`](../../doc/src/content/docs/reference/parity.md).

Since the parity round of 2026-12: the page and field supplier interfaces (`title()`, `subtitle()`,
`pageTitle()`, `banners()`, `headerBadges()`, `toolbar()`, `buttons()`, `pageWidth()`, `commands()`;
`labelOf`, `descriptionOf`, `styleOf`, `stereotypeOf`, `colspanOf`, `isDisabled`, `isRequired`,
`isReadOnly`, `isHidden`) and `@pageTitle`; `@wizardLayout("accordion" | "accumulative")`; every
member of a code `AppShell` (home target, presentation, header switches, idle warning, shortcuts,
header values, context selectors, header actions, AI chat, widgets); `@logo` / `@favicon` /
`@drawerClosed` / `@widget` and a `widgets()` supplier on an `@app` class; `@favicon` on a page; the
audit trail (`history(...)` → History button + dialog); the filters-layout rule (inline / popover /
drawer).

Since the second batch of 3.10:

| What | How |
|---|---|
| Export a list | `csvExportable()` / `excelExportable()` / `pdfExportable()`; Excel and PDF need a `ListingExporter` (`exporters`) |
| Download a generated document | return a `Document`; `DocumentRenderer` is the contract for HTML → PDF |
| Drag rows | `@dragRows(type)`, dropped on a `DropZone` |
| Wizard drafts | implement `Draftable` |
| Saved views on the server | on by default; `savedViewStore`, `savedViews: "browser"` |
| REST in code | `@restSource`, `@restListing`, `@restData`, `@restAction`, `RestSourceSupplier`, `RestSourceCatalogSupplier` |
| `@splitCrud()`, `@linkTo(href)`, `@groupAction(label)` | list beside form; field link; button on each group header |
| Remote menu in code | `@menuItem({ remote: { baseUrl } })`, or `remote` on a code shell's entry |
| Push to phones | `pushSender` / `expoPush`, `pushTokenStore`, `PushNotifications.send`; `LiveNotifications` for open sessions |
| Step-up authentication | `@stepUp()`, a source's `stepUp:`; `totpSecrets` or `stepUpProviders`; `MATEU_STEP_UP_SECRET` with several instances |
| Live reload (development only) | `liveReload: true` or `MATEU_DEV=true`; call `close()` to stop watching |
