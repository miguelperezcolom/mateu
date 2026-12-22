# Mateu for Python — declare the model, get the UI

[Mateu](https://mateu.io) is a model-driven UI system for business apps. You write plain Python
classes decorated `@ui`; Mateu derives the forms, CRUD screens (list, search, create, edit, delete,
validation), menus, wizards, dashboards and the whole app shell. **No frontend code, no JavaScript
build** — FastAPI serves the screens and a ready-made web renderer draws them.

![A Products CRUD declared in one Python class](https://raw.githubusercontent.com/miguelperezcolom/mateu/master/doc/public/images/docs/first-app/products-crud.png)

▶ 10-minute tour: [Mateu deep dives · 17 · Python](https://youtu.be/ci8FjPJ4zBE) ·
[docs](https://mateu.io/python-user-manual/) ·
[starter project](https://github.com/miguelperezcolom/mateu/tree/master/starters/python)

## Five minutes, from an empty folder

```bash
mkdir my-app && cd my-app
python3 -m venv .venv && . .venv/bin/activate
pip install "mateu-ui[server]"
```

`views.py` — the model, where its rows live, the CRUD and the app shell:

```python
from enum import Enum
from typing import Annotated
from mateu_ui.uidl import ui, title, app, menu_item, Crud, EditableOnlyWhenCreating, Required, Money


class ProductStatus(Enum):
    AVAILABLE = "AVAILABLE"
    OUT_OF_STOCK = "OUT_OF_STOCK"


class Product:
    id: Annotated[str, Required(), EditableOnlyWhenCreating()] = ""
    name: Annotated[str, Required()] = ""
    price: Annotated[float, Money()] = 0.0
    status: ProductStatus = ProductStatus.AVAILABLE


store: dict[str, Product] = {}   # shared: the view models are created fresh on every request


@ui("products")
@title("Products")
class Products(Crud[Product]):
    def fetch(self, search):
        return [p for p in store.values() if not search or search.lower() in p.name.lower()]

    def get(self, id): return store.get(id)
    def save(self, entity): store[entity.id] = entity
    def delete(self, id): store.pop(id, None)


@app("My app")
class Shell:
    @menu_item("Products")
    def products(self) -> Products: return Products()
```

`main.py`:

```python
from fastapi import FastAPI
from mateu_ui.fastapi import add_mateu
import views

app = FastAPI()
add_mateu(app, views)
```

The package answers the Mateu API; the web page is the renderer, a jar on Maven Central (same
version as `mateu-ui`). Download it and point `MATEU_UI` at it:

```bash
V=3.2.0
curl -LO https://repo1.maven.org/maven2/io/mateu/mateu-vaadin/$V/mateu-vaadin-$V.jar
MATEU_UI=mateu-vaadin-$V.jar uvicorn main:app --port 8080      # → http://localhost:8080
```

**New** creates, a row opens the record, **Edit** edits; `Required()` is checked in the browser and
on the server. Python 3.11+.

The same model also runs on Java (Spring Boot, Quarkus, Micronaut, Helidon) and C# (ASP.NET Core,
NuGet `Mateu.AspNetCore`) — all three emit the same wire (`POST /mateu/v3/sync`), pinned by a shared
conformance corpus, so every Mateu renderer (web, React Native, desktop) draws a Python backend
unchanged. Coming from Java? Every annotation side by side:
https://mateu.io/reference/language-rosetta/

## How this package is built

A Python implementation of Mateu's **server side**: annotate plain Python classes and serve the
`/mateu/v3/sync` API, so the **existing renderers** render a Python backend with **zero client
changes**. See [`DESIGN.md`](https://github.com/miguelperezcolom/mateu/blob/master/backend/python/DESIGN.md)
for the plan and the [C# port](https://github.com/miguelperezcolom/mateu/tree/master/backend/dotnet)
for the sibling implementation. It is not a port of the Java framework: it **emits the same JSON**,
held to the Java reference by the shared wire-conformance corpus.

## What works

- **Forms** — `@ui` classes; public type-hinted fields become fields (type inferred: `str`,
  `int`→integer, `float`/`Decimal`→number, `bool`→boolean, `date`/`datetime`→date, `Enum`→dropdown);
  `Required()` → required (enforced server-side); `Section("…")` → cards; `@button` → action + toast.
- **CRUD** — `Crud[T]`: searchable listing (table on desktop, cards on mobile) **plus** full
  detail / edit / new (routes `/x`, `/x/{id}`, `/x/{id}/edit`, `/x/new`), save with validation,
  delete, back-to-list navigation.
- **Capability listings** — `Listing[Row]` + mixins `Searchable`/`Filterable[F]`/`Navigable`/
  `Editable`/`Creatable`/`Deletable`: a listing that grows by declaring capabilities as base
  classes (mirror of the Java model; `Crud[T]` = all of them at once).
- **App shell** — `@app` + a menu from `@menu_item` methods + route navigation.
- **Wizards** — `Wizard` base, `Step(n)` fields, progress + Back/Next, state round-trip.
- **Decorations** — `@subtitle`, `@banner`, `HeaderBadge`.
- **Tail features** — `Tab` → tab strip (`Tab("Name", open=True)` makes that tab the one selected on
  first render instead of the first-declared one); field stereotypes (`Multiline`, `Password`, `Money`,
  `PlainText`, `Stereotype`); `LinkTo(href, icon, title, target)` → a nav-link icon on the field
  (href/title travel as raw `${...}` templates, interpolated client-side; implement `LinkSupplier`
  on the view for programmatic links — it wins, `None` falls back to the marker); `@kpi` → KPI
  cards; `@fab` → floating action buttons; `@shortcut`; `@compact`;
  `@confirm_on_navigation_if_dirty`.
- **i18n / events / security** — `Translator`; `@emits` / `@subscribe_to`; `EyesOnly` /
  `ReadOnlyUnless` / `DisabledUnless` on fields, `@eyes_only` on classes and methods.
- **Layout inference** — `@auto_layout` (opt-in, `@auto_layout(False)` opts out) ports the Java
  `LayoutInference` decision table (same constants/thresholds): heavy unstructured editable forms
  fold optional fields into a collapsed "More options" accordion panel; heavy `@read_only` views
  with ≥ 5 sections become an adaptable `TabLayout` (id `_tabs`, `groupRelationship="alternative"`);
  enums with ≤ 4 members render as radio buttons (`UseRadioButtons()` forces radio always);
  developer-declared tabs always carry `groupRelationship="alternative"` and are `adaptable` when
  the class opted in. Explicit layout markers always win.
- **UX-pattern components** (`mateu_ui.uidl.components`, same wire JSON as the Java
  `MetricCardDto`…`GanttDto`) — `MetricCard` (+ `MetricTrend`), `Scoreboard`, `DashboardPanel`,
  `ResponsiveGrid`, `DashboardLayout`, `FoldoutPanel`/`FoldoutLayout` (overview slotted `overview`, panel contents
  slotted `panel-N`), `HeroSection`, `EmptyState`, `Skeleton` (+ `SkeletonVariant`), `Gantt` /
  `GanttTask`, plus fluent `Text` and `Button`. `PlanningBoard` (tape chart: `PlanningResource`
  rows × days, `PlanningBlock`s) also carries the OPERA Room Diary extras — `attribute_columns`
  + per-resource `attributes`/`icon`, block `icon`/`summary` (hover text), and
  `resize_action_id` / `open_action_id` (double click) / `range_select_action_id` (drag across
  empty cells) next to `move_action_id`/`select_action_id`. `Map` / `MapMarker` (street map: `position`
  "lat, lon", `zoom`, `markers`; a marker click runs `marker_action_id` with `_markerId`).
- **Declarative archetypes** — subclass `Dashboard` / `Foldout` / `ItemOverview` / `Welcome` and
  declare type-hinted fields holding components; `Panel(title, subtitle, col_span, row_span, icon,
  open)` in `Annotated[...]` marks titled panels/tabs/tiles (the analogue of Java's `@Panel`).
  Or subclass `ComponentTreeSupplier` and return any fluent component tree from `component()`.

- **Validation** — `Required()`, `Min`/`Max`/`Length`/`Pattern`, `@validation`, `ValidationSupplier`
  → the component's client-side `validations` (Java's conditions and messages), re-checked on save.
- **Grid fields** — a `list[Row]` field is a grid with a row editor (add / edit / save / prev /
  next / remove / move), `InlineEditing()` for in-place cells; wide fields span the row.
- **Catalogues** — named REST sources (`@rest_source`, `sources.yaml`, `source=` on every surface;
  `RestSourceSupplier` for runtime proxy views) and business components (`@business_component`,
  `components.yaml`, `ComponentRef`).
- **Field types** — the app's vocabulary (`OrderStatus`, `Money`…) declared once in
  `specs/ui/types.yaml` (or a `FieldTypeCatalogSupplier`; the file wins by id) and referenced by
  `fieldType:` on a YAML `FormField`/`GridColumn` or `Annotated[..., FieldType("X")]` on a listing
  row field: the type supplies defaults (incl. status `tones` on columns), the field's own win.
- **Sample data** — a source in `sources.yaml` may carry `sample:` (the response) or `sampleFile:`
  (JSON/YAML, relative to `specs/ui`). It is used **only in sample mode**, an explicit opt-in:
  set `MATEU_SOURCES_MOCK=true`. Then the app metadata says `mockSources: true` (the browser
  answers its direct fetches from the samples), the samples travel in the catalogue, and the
  proxied `__restfetch__` answers reads with the sample and writes with `{}` without calling the
  endpoint. Without it, samples never reach the wire and endpoints are called for real.
- **Component adapters** (`ComponentAdapter` + `AdaptedView`), **embedded islands** (a field holding
  a routed view), **`layoutDelta:`** pages, **group actions** (`@group_action`), **wizard
  completion actions**, **listing exports** (CSV built in; Excel/PDF through your own `ListingExporter`), class/method-level **`@eyes_only`**.
- **Progress reporting** (EXPERIMENTAL; design `design/progress-and-notifications.md`) — an action
  returns `LongTask.create("Importing").background().cancellable().retryable().done(…)
  .result_action(MessageAction.open("Open report", "/r/1")).notify_when_done().run(work)`, where
  `work(progress)` is a generator yielding `progress.step(text[, title][, fraction])` or
  `progress.step(text, done=i, total=n)`. Over `/mateu/v3/sse` every update streams as a `Progress`
  command (the whole task state, same JSON as Java's `ProgressDto`); over `/mateu/v3/sync` the task
  runs to the end and answers its merged increments. `_progress-cancel {taskId}` cancels a task of
  THE SAME CALLER (owner = hash of the identity name + grants; anything else answers an empty
  increment), the browser closing the stream cancels it too (`on_cancel` runs); a failing step ends
  the task `failed` with the error boundary's text. Differences from Java: a cancel stops the work
  BETWEEN two steps (a Python generator cannot be interrupted mid-step), and the starting text
  `"Starting..."` is not translated (the port has no built-in text catalogue for it).
- **Notifications** (EXPERIMENTAL) — `Message(...)` gains `persistence` (`MessagePersistence`:
  toast / sticky / inbox; an error is sticky), `actions` (`MessageAction.run/open`, the undo is one of
  them with style `undo`) and a dedup `key` (`with_action` / `with_persistence` / `with_key`).
  `AppNotification` gains `category`, `variant`, `resolved`, `actions`, `has_detail`;
  `NotificationsSupplier` gains `on_notification_action` (`_notifications-act`),
  `dismiss_notifications` (`_notifications-dismiss`) and `notification_detail`
  (`_notifications-open`). `LiveNotifications.publish(principal, item)` / `publish_to_all` /
  `remove` / `refresh` push `NotificationsChanged` on the `_live-updates` stream of
  `@app(live_updates=True)`, only to sessions whose identity name is `principal`.

The shared wire-conformance corpus is a hard gate here: see `tests/test_wire_conformance.py`.

## Projects

| Package | Role |
|---|---|
| `mateu_ui.uidl` | Public API — decorators (`@ui`, `@app`, `@button`, …) + field markers + `Message`, `Crud`, `Wizard`, `Translator`. One module per concern (`markers`, `security`, `suppliers`, `class_decorators`, `method_decorators`, `listing`, `views`, `archetypes`, …), all re-exported from `mateu_ui.uidl` |
| `mateu_ui.dtos` | The wire model in Pydantic — `UIIncrement`, `Component` + metadata (polymorphism on `type`); split by concern (`app`, `layout`, `fields`, `components`, `envelope`, …), re-exported from `mateu_ui.dtos` |
| `mateu_ui.core` | The engine — `MateuRegistry`, `ReflectionMapper` (package `mapper/`: one mixin per concern — app, view, archetypes, components, crud, layout, fields…), `SyncHandler` (package `sync_handler/`: dispatch, wizard, listing, crud, search, proxy…) |
| `mateu_ui.fastapi` | `add_mateu(app, …)` — the `POST /mateu/v3/sync/{route}` endpoint |
| `samples/demo` | A runnable FastAPI app |
| `tests` | Golden-JSON tests asserting wire compatibility with the Java/C# backends |

## Install

```bash
pip install "mateu-ui[server]"          # the package + uvicorn
pip install "mateu-ui[all]"             # the FastAPI server extras
```

The distribution is **`mateu-ui`** (the PyPI name `mateu` belongs to an unrelated project);
the wheel installs ONE top-level package, `mateu_ui`: import `mateu_ui.uidl` (authoring API),
`mateu_ui.dtos` (wire model), `mateu_ui.core` (engine) and `mateu_ui.fastapi` (adapter). Versions move in
lockstep with the Java artifacts: the `v3.0.19` release publishes `3.0.19` (a pre-release `v3.1-rc.1` is `3.1.0rc1`).

## Run the demo from a checkout of the repository

```bash
cd backend/python
python3 -m venv .venv && . .venv/bin/activate
pip install -e ".[dev,all]"
uvicorn samples.demo.main:app --host 0.0.0.0 --port 8594   # serves the sync API
pytest                                                     # golden tests
```

To open it in a browser, tell the server where a web renderer is — `add_mateu(app, views, ui="<path>")` or `MATEU_UI=<path>`: the `io.mateu:mateu-vaadin` (or `mateu-redwood`) jar from Maven Central, or its extracted `static/` folder (e.g. `MATEU_UI=mateu-vaadin-3.2.0.jar uvicorn samples.demo.main:app --port 8594` → http://localhost:8594). It then serves the page at the mount and its deep links and the assets at the origin root, like a Java app; `mateu-ui` does not package the renderer. Without it the server answers the sync API only (a browser opening the mount gets a short hint page, with status 404, saying so) — point a renderer served elsewhere at it, e.g. the React Native app (`cd frontend/app/react-native && EXPO_PUBLIC_MATEU_BACKEND_PORT=8594 npx expo start --web`; the server must list that origin in its CORS settings).
The server binds to `0.0.0.0`, so the iOS simulator (`localhost:8594`) and Android emulator
(`10.0.2.2:8594`) reach it too.

## Serving: `add_mateu`

```python
from fastapi import FastAPI
from mateu_ui.fastapi import add_mateu
from mateu_ui.core.identity import identity_from_claims

app = FastAPI()
add_mateu(
    app, views,
    cors_origins=["https://app.example.com"],            # CORS is OFF unless you list origins
    secrets_provider=lambda key: vault.read(key),        # ${secret.KEY} in proxied REST sources
)

@app.middleware("http")                                  # YOUR authentication, not Mateu's
async def authenticate(request, call_next):
    claims = verify_with_your_idp(request.headers.get("authorization"))   # e.g. PyJWT + JWKS
    if claims is not None:
        request.state.mateu_identity = identity_from_claims(claims)
    return await call_next(request)
```

- **Identity.** `EyesOnly` / `ReadOnlyUnless` / `DisabledUnless` (and `disabled_unless`) match the
  caller's `Identity(roles, groups, scopes, permissions)`. **Mateu does not authenticate**: the
  default provider, `framework_identity_provider()`, takes the identity your app established for
  the request — an `Identity` your dependency or middleware put in `request.state.mateu_identity`,
  else Starlette's `AuthenticationMiddleware` (`request.user`'s `roles`/`groups`/`permissions` +
  `request.auth.scopes`). A Bearer token is never decoded: verify it in your app and hand Mateu the
  result (`identity_from_claims(claims)` maps Keycloak `realm_access`/`resource_access` roles +
  `roles`, `groups`, `scope`/`scp`, `permissions`). No identity → every gate denies. A custom
  `identity_provider` (parameterless, reading `mateu_ui.core.request_context.current_request()`)
  replaces the default.
- **Secrets.** `secrets_provider(key) -> str | None` resolves `${secret.KEY}`; unset → the
  environment variable `MATEU_SECRET_<KEY>` (never an arbitrary one). Only the proxy channel (`__restfetch__`) ever sees them.
- **CORS (breaking).** `add_mateu` used to install `allow_origins=["*"]` by default. CORS is now
  off unless `cors_origins=[...]` lists the allowed origins (`["*"]` still works if you mean it);
  `cors=True` without origins raises. A renderer served by the same app needs no CORS.
- **Errors.** An unhandled exception answers an error toast, never a raw 500 — the same texts as
  Java and .NET: "Something went wrong" / "An unexpected error occurred. Reference: <id>", the
  reference being the request's correlation id (also in the `X-Mateu-Correlation-Id` header and in
  the ERROR log line with the traceback, logger `mateu.errors`). `dev=True` (or `MATEU_DEV=true` /
  `MATEU_ERRORS_DETAILED=true`) shows the exception instead; raise
  `mateu_ui.uidl.UserFacingException("…", title="…")` (alias `UserFacingError`) for a message written
  for the user, always shown; a pydantic validation error shows its messages. A denied action
  still answers 403.
- **Real User Monitoring (opt-in).** `add_mateu(app, views, rum=RumConfig(enabled=True))` (or
  `MATEU_RUM_ENABLED=true`; `sample_rate` 0.1, `trace_propagation`, `spans`,
  `max_measurements_per_minute` 600, `max_series` 500 — env `MATEU_RUM_<NAME>`) stamps
  `X-Mateu-Rum: sample=<rate>;traces=<0|1>` on every Mateu answer and serves
  `POST <base>/mateu/v3/client-metrics`: what the user waited (action latency, Web Vitals, long
  tasks), recorded through OpenTelemetry as `mateu.rum.*` histograms in the browser click's trace,
  plus a `mateu.rum <action> <route>` span. Off: no header, a 404. No PII, no free text
  ([deploy/real-user-monitoring](https://mateu.io/deploy/real-user-monitoring/)).
- **Concurrency.** The handler runs in Starlette's threadpool, so a slow proxied upstream
  (`proxy_timeout_seconds`, default 30) never blocks the event loop; per-request state (the
  request, the matched route seed, the audience) lives in `ContextVar`s, never on the shared
  handler.
- **Audience is a projection, not security.** `Audience()` / `@audience` read the client-controlled
  `appState["audience"]`; any caller can send any value. Use it to tailor a screen to a persona, and
  `EyesOnly` (identity) for anything that must stay hidden.

## Static bundle: `python -m mateu_ui.bundle`

The UI can also ship as plain files to a CDN, with no Python process behind it — the same static
bundle Java's `mateu-bundle:bundle` writes ([deploy/static-ui](https://mateu.io/deploy/static-ui/)).
Every route is rendered IN PROCESS through this port's own `SyncHandler` (no server is started):

```bash
python -m mateu_ui.bundle my_app.views --ui mateu-vaadin.jar --out dist --static
python -m http.server 8000 --directory dist            # any static host; deep links need its SPA fallback
```

The sources are what `add_mateu(app, …)` takes (modules or `module:Class`; none for a YAML-only app
with `--specs specs/ui`). Options: `--specs`, `--base-url`, `--title`, `--static` (fail when a route
still needs a server — a `@button` without `@rest_action`, a `Listing` without `@rest_listing`, a
`Crud`, a proxied source, `${secret.…}` in a direct one, `@eyes_only`), `--specs-only` (ship
expandable YAML definitions raw for the browser's expander), `--include-param-routes`,
`--environment`, `--mock`, `--route` (repeatable), `--no-pwa`, `--fail-on-empty`,
`--fail-on-skipped`. Programmatic: `mateu_ui.bundle.BundleExporter(handler).export_all(…)` +
`mateu_ui.bundle.writer.write(…)`. Sample: `samples/static_bundle`. Pinned against Java's output by
`tests/test_bundle_conformance.py` (`conformance/bundle`).

## Define views

```python
from typing import Annotated
from mateu_ui.uidl import ui, title, section, button, Required, Section, Message, app, menu_item, menu_group, MenuDisplay, Crud

@ui("person")
@title("Person")
class Person:
    name: Annotated[str | None, Required(), Section("Identity")] = None
    age: int = 0

    @button()
    def save(self) -> Message:
        return Message(f"Saved {self.name}")

@ui("reservations")
@title("Reservations")
class Reservations(Crud[Reservation]):
    def fetch(self, search): ...

@app("My Python Mateu app")
class DemoApp:
    @menu_item("Person")
    def person(self) -> Person: return Person()

# A card menu (like the product dropdowns of a docs site): @menu_group(display="cards") opens a
# folder as a panel of cards; @menu_item(description=, icon=, image=) / @menu_group on a nested
# folder ("Bookings/Reservations") give each card its look, and a nested folder's entries are its
# actions. Code-authored menus (MenuSupplier / AppSupplier) set MenuItem.display/description/icon/image.
@app("PMS")
@menu_group("Bookings", display=MenuDisplay.cards)
@menu_group("Bookings/Reservations", description="Search, create and modify",
            icon="vaadin:calendar", image="/img/res.png")
class PmsApp:
    @menu_item("Search", group="Bookings/Reservations")
    def search(self) -> Reservations: return Reservations()

    @menu_item("Room diary", group="Bookings", description="Rooms by day")
    def diary(self) -> Person: return Person()
```

Dashboards, foldouts and Gantt charts use the fluent components + archetypes:

```python
from datetime import date
from mateu_ui.uidl import ui, title, Dashboard, Panel
from mateu_ui.uidl.components import MetricCard, MetricTrend, Gantt, GanttTask

@ui("dashboard")
@title("Sales dashboard")
class SalesDashboard(Dashboard):
    revenue: MetricCard = MetricCard(title="Revenue", value="1.2", unit="M€",
                                     trend=MetricTrend.up, action_id="openRevenue")
    incidents: MetricCard = MetricCard(title="Incidents", value="3", trend=MetricTrend.down)
    plan: Annotated[Gantt, Panel("Rollout plan", col_span=2)] = Gantt(tasks=(
        GanttTask(id="t1", title="Design", start=date(2026, 7, 1), end=date(2026, 7, 20),
                  progress=80.0),
    ))

    def open_revenue(self): ...   # runs when the Revenue tile is clicked
```

## Note for Python 3.14+

Under [PEP 649](https://peps.python.org/pep-0649/) annotations are evaluated lazily and are no longer
eagerly stored in `__dict__['__annotations__']`. The reflection layer reads them via
`inspect.get_annotations(...)`, so the field markers work on 3.11 through 3.14+.
