# Mateu server-side for .NET (C#)

A C# implementation of Mateu's **server side**: turn annotated C# classes into the Mateu component
tree and serve the `/mateu/v3/sync` API, so the **existing renderers** (web, React Native, IntelliJ plugin) render a
C# backend with **zero client changes**. See [`DESIGN.md`](DESIGN.md) for the full plan and roadmap.

> Status: **M1–M4 working & verified live** in the Compose renderer (desktop + iOS; since retired) against this server:
> - **M1** — `[UI]` form + `[Button]` action (e.g. `SimpleForm` → "Hello {name}" toast).
> - **M2** — field types (string/int/bool/date/enum→options), `[Required]`→required, `[Section]`→cards.
> - **M3** — `Crud<T>`: a searchable listing (table on desktop, cards on phone) **plus full
>   detail / edit / new** — row → read-only view, Edit/New → form, **Save** (with server-side
>   `[Required]` validation; untouched fields preserved), Delete, and back-to-list navigation, all via
>   the route flow (`/reservations`, `/{id}`, `/{id}/edit`, `/new`) the renderer already drives.
> - **Capability listings** — `IListing<TRow>` + `ISearchable`/`IFilterable<F>`/`INavigable`/
>   `IEditable`/`ICreatable`/`IDeletable`: a listing that grows by declaring capabilities
>   (mirror of the Java model; `Crud<T>` = all of them at once).
> - **M4** — `[App]` shell + a menu from `[MenuItem]` methods + route navigation between views.
> - **M5** — `Wizard` (multi-step, `[Step(n)]`, progress + Back/Next, state via componentState);
>   page decorations (`[Subtitle]`, `[Banner]`, `[HeaderBadge]`); **i18n** (`ITranslator`); **events**
>   (`[Emits]` → `emitsName`, `[SubscribeTo]` → OnCustomEvent trigger); **security** scaffolding
>   (`[EyesOnly]`, app login URLs).
> - **Tail features** — `[Tab]` (fields grouped into a `TabLayout`; `[Tab("Name", Open = true)]` makes
>   that tab the one selected on first render instead of the first-declared one); field stereotypes (`[Multiline]`
>   → textarea, `[Password]`, `[Money]` → `money` dataType, `[PlainText]` field/class → read-only text,
>   `[Stereotype("…")]`); `[LinkTo(href, Icon=…, Title=…, Target=…)]` → a nav-link icon on the field
>   (href/title travel as raw `${...}` templates, interpolated client-side; implement `ILinkSupplier`
>   on the view for programmatic links — it wins, null falls back to the attribute); `[Kpi]` methods
>   → page KPI cards; `[Fab]` methods → floating action buttons; `[Shortcut("ctrl+s")]` on action
>   methods; `[ConfirmOnNavigationIfDirty]` and `[Compact]` page flags.
> - **Layout inference (`[AutoLayout]`)** — the deterministic decision table ported 1:1 from the
>   Java reference (`LayoutInference`, same constants/thresholds): heavy unstructured editable
>   forms fold optional fields into a collapsed "More options" accordion (required stay visible);
>   heavy read-only views (`[ReadOnly]`) with ≥ 5 sections present them as tabs (id `_tabs`,
>   `groupRelationship=alternative`, `adaptable=true`); small enums (≤ 4 constants) render as radio
>   buttons (`[UseRadioButtons]` forces radio at any size); developer-declared `[Tab]` layouts
>   always carry `groupRelationship=alternative` and are `adaptable` when the class opts in.
> - **Fluent components & archetypes** — the nine dashboard/UX component types (`MetricCard`,
>   `Scoreboard`, `DashboardPanel`, `DashboardLayout`, `FoldoutLayout`, `HeroSection`, `EmptyState`,
>   `Skeleton`, `Gantt`) as fluent records a view can emit via `IComponentTreeSupplier`, plus the
>   declarative page archetypes (`Dashboard`, `Foldout`, `Welcome`, `ItemOverview`) that compose them
>   from component-holding properties (`[Panel]` carries title/subtitle/colSpan/rowSpan/icon/open).
>
> The Mateu server surface is covered (520+ tests on net10.0), and the shared wire-conformance corpus is a HARD gate (`WireConformanceTests`). Component adapters, embedded islands, the REST source/component catalogues, `layoutDelta:`, listing exports (the `IListingExporter` port; CSV built in), group actions and the grid-field row editor are in. The web renderer renders all of it; the Compose
> renderer (a subset) renders forms/CRUD/app-shell/wizards/banners/tabs.

## Projects

| Project | Role |
|---|---|
| `src/Mateu.Uidl` | Public API — attributes (`[UI]`,`[Title]`,`[Button]`,`[Panel]`…), fluent components (`MetricCard`, `Gantt`, …), archetypes (`Dashboard`, `Foldout`, …) + data types (`Message`) |
| `src/Mateu.Dtos` | The wire model — `UIIncrementDto`, `ComponentDto` + metadata (System.Text.Json polymorphism on `type`) |
| `src/Mateu.Core` | The engine — route/type resolution, model→tree mapping, action dispatch (internal: see **Public API** below) |
| `src/Mateu.AspNetCore` | `AddMateu()` / `MapMateu()` — DI + the `POST /mateu/v3/sync/{route}` endpoint |
| `samples/Mateu.Demo` | A runnable ASP.NET app (`SimpleForm`, `Person`) |
| `test/Mateu.Tests` | Golden-JSON tests asserting wire compatibility with the Java backend |

## Public API

What an app compiles against is **`Mateu.Uidl`** (attributes, fluent components, archetypes, the SPIs
an app implements: `ITranslator`, `ISecretsProvider`, `IListingExporter`, `IComponentAdapter`, the
code-authoring suppliers…), **`Mateu.AspNetCore`** (`AddMateu` / `MapMateu`, `MateuOptions`,
`RumOptions`, `ClaimsIdentityMapper`) and **`Mateu.Dtos`** (the wire model). Since 3.0-alpha.429 the engine in
`Mateu.Core` — `SyncHandler`, `MateuRegistry`, `ReflectionMapper`, the route/YAML/MCP machinery — is
`internal` (visible only to `Mateu.AspNetCore` and the test suite); hosting it outside ASP.NET Core is
no longer a supported path. `Mateu.Core` exports only:

| Type | Why it is public |
|---|---|
| `DevSpecs`, `ISpecsCache` | live reload: an app's own cache of `specs/ui/**` registers with `DevSpecs.Register` |
| `PartialRegistry` | partials registered in code (`PartialRegistry.Default.Register(ref, nodes)`) |
| `DocumentStore` (+ `Parked`) | the documented `DocumentStore.InlineMaxBytes` knob / a shared store |
| `Export.BuiltInCsvExporter` | an `IListingExporter` an app's own exporter can delegate to |
| `InferenceSwitches` | the names of the inference `AppContext` switches |
| `RouteEntry`, `IRouteEntrySupplier`, `IMenuSupplier`, `IAppSupplier`, `AppShell`, `MateuForbiddenException` | type forwards to `Mateu.Uidl` (binary compatibility) |

The list is pinned by `PublicSurfaceTests` (`test/Mateu.Tests/api/*.txt`): growing it is a reviewed
change (`MATEU_API_WRITE=true dotnet test` rewrites the files).

### Real User Monitoring (opt-in)

`o.Rum.Enabled = true` (or `Mateu:Rum:Enabled` in the app configuration, or `MATEU_RUM_ENABLED=true`)
turns on Real User Monitoring (`design/rum.md`): every `/mateu/` answer carries
`X-Mateu-Rum: sample=<rate>;traces=<0|1>` (exposed to CORS next to `X-Mateu-Build`), and sampled browser
tabs post Web Vitals, per-action latency and long tasks to `POST {mount}/mateu/v3/client-metrics`
(404 while off, 413 above 16 KiB, 429 past the per-client minute). They are recorded on the `Mateu`
Meter (`mateu.rum.action.duration`, `mateu.rum.web_vital.duration`, `mateu.rum.long_task.duration`,
`mateu.rum.cls`) in the browser's trace, plus a `mateu.rum <action> <route>` Client activity. Options
(`MateuOptions.Rum` / `Mateu:Rum:*` / `MATEU_RUM_*`): `Enabled` (false), `SampleRate` (0.1),
`TracePropagation` (true), `Spans` (true), `MaxMeasurementsPerMinute` (600), `MaxSeries` (500).

## Install (NuGet)

```bash
dotnet add package Mateu.AspNetCore   # brings Mateu.Core, Mateu.Uidl, Mateu.Dtos
```

```csharp
builder.Services.AddMateu(o =>
{
    // defaults shown: identity from HttpContext.User claims (roles/groups/scope/permissions),
    // secrets from an ISecretsProvider service or env vars, error detail only in Development
    // o.Identity = ctx => …;  o.Secrets = key => …;  o.DetailedErrors = …;
}, typeof(Program).Assembly);
app.MapMateu();
```

Packages: `Mateu.Uidl`, `Mateu.Dtos`, `Mateu.Core`, `Mateu.AspNetCore` — one version for all four,
in lockstep with the Maven artifacts (`v3.0-alpha.N` → `3.0.0-alpha.N`), targeting
**net10.0**. Released by the `nuget` job of `.github/workflows/buid-and-publish.yml`
(needs the `NUGET_API_KEY` secret). Local packages: `dotnet pack src/Mateu.AspNetCore -c Release
-p:MateuVersion=3.0.0-local`.

An exception escaping an action becomes an error toast: a `UserFacingException` shows its message,
anything else a generic message + correlation id (details in the log; on screen only in Development).

## Run

```bash
# .NET 10 SDK required
dotnet build
dotnet run --project samples/Mateu.Demo        # serves on http://0.0.0.0:8593
dotnet test                                     # golden tests
```

To open it in a browser, tell the server where a web renderer is — `app.MapMateu(ui: "<path>")` or `MATEU_UI=<path>`: the `io.mateu:mateu-vaadin` (or `mateu-redwood`) jar from Maven Central, or its extracted `static/` folder (e.g. `MATEU_UI=mateu-vaadin-3.2.0.jar dotnet run --project samples/Mateu.Demo` → http://localhost:8593). It then serves the page at the mount and its deep links and the assets at the origin root, like a Java app; the NuGet packages do not include the renderer. Without it the server answers the sync API only (a browser opening the mount gets a short hint page, with status 404, saying so) — point a renderer served elsewhere at it, e.g. the React Native app (`cd frontend/app/react-native && EXPO_PUBLIC_MATEU_BACKEND_PORT=8593 npx expo start --web`; the server must list that origin in its CORS settings).
The server binds to `0.0.0.0` so the iOS simulator (`localhost:8593`) and Android emulator
(`10.0.2.2:8593`) reach it too.

## Static bundle: `dotnet mateu-bundle`

The UI can also ship as plain files to a CDN, with no .NET process behind it — the same static
bundle Java's `mateu-bundle:bundle` writes ([deploy/static-ui](https://mateu.io/deploy/static-ui/)).
Every route is rendered IN PROCESS through the port's own sync handler (no host is built):

```bash
dotnet tool install --global Mateu.Bundle
dotnet build && dotnet mateu-bundle --ui mateu-vaadin.jar --out dist --static   # in the app's project dir
dotnet mateu-bundle --app bin/Release/net10.0/MyApp.dll --ui mateu-vaadin.jar --out dist
```

The tool (`src/Mateu.Bundle`) is only a launcher: it loads the BUILT app with its own `deps.json`
and calls `Mateu.Core.Bundle.MateuBundle.Run` of the app's OWN Mateu.Core, so the exporter always
matches the version the app runs (the app's `Program` is not executed). An app can also export
itself — `if (args is ["bundle", ..]) return MateuBundle.Run(args[1..], typeof(Program).Assembly);`
before building the web host (`samples/Mateu.StaticBundle`). Options: `--specs`, `--base-url`,
`--title`, `--static` (fail when a route still needs a server — a `[Button]` without
`[RestAction]`, an `IListing` without `[RestListing]`, a `Crud<T>`, a proxied source,
`${secret.…}` in a direct one, `[EyesOnly]`), `--specs-only`, `--include-param-routes`,
`--environment`, `--mock`, `--route` (repeatable), `--no-pwa`, `--fail-on-empty`,
`--fail-on-skipped`. Pinned against Java's output by `BundleConformanceTests` (`conformance/bundle`).

## Define views

```csharp
// A form with sections + an action
[UI("person"), Title("Person")]
public class Person
{
    [Required, Section("Identity")] public string? Name { get; set; }
    public int Age { get; set; }
    [Section("Preferences")] public bool Subscribed { get; set; }
    public Role Role { get; set; }            // enum → dropdown
    [Button] public Message Save() => new($"Saved {Name}");
}

// A CRUD listing
[UI("reservations"), Title("Reservations")]
public class Reservations : Crud<Reservation>
{
    public override IEnumerable<Reservation> Fetch(string? search) => /* your query */;
}

// The app shell + menu
[App("My C# Mateu app")]
public class DemoApp
{
    [MenuItem("Reservations")] public Reservations Reservations() => new();
    [MenuItem("Person")] public Person Person() => new();
}

// A card menu (like the product dropdowns of a docs site): [MenuGroup(Display = "cards")] opens a
// folder as a panel of cards; [MenuItem(Description, Icon, Image)] / [MenuGroup] on a nested folder
// ("Bookings/Reservations") give each card its look, and a nested folder's entries are its actions.
// Code-authored menus (IMenuSupplier / IAppSupplier) set MenuItemDto.Display/Description/Icon/Image.
[App("PMS")]
[MenuGroup("Bookings", Display = MenuDisplay.Cards)]
[MenuGroup("Bookings/Reservations", Description = "Search, create and modify", Icon = "vaadin:calendar", Image = "/img/res.png")]
public class PmsApp
{
    [MenuItem("Search", Group = "Bookings/Reservations")] public Reservations Search() => new();
    [MenuItem("Room diary", Group = "Bookings", Description = "Rooms by day")] public Person Diary() => new();
}

// A declarative dashboard: consecutive MetricCard properties form a Scoreboard KPI band,
// [Panel] component properties become titled tiles on a responsive grid.
[UI("dashboard"), Title("Sales dashboard")]
public class SalesDashboard : Dashboard
{
    public MetricCard Revenue { get; } = new()
        { Title = "Revenue", Value = "1.2", Unit = "M€", Trend = MetricTrend.Up, TrendLabel = "+12%" };

    [Panel(Title = "Delivery plan", ColSpan = 2)]
    public Gantt Plan { get; } = new() { Tasks = [ new GanttTask
        { Id = "t1", Title = "Build", Start = new(2026, 7, 1), End = new(2026, 8, 20), Progress = 40 } ] };

    [Panel(Title = "Alerts")]
    public EmptyState Alerts { get; } = new() { Icon = "🎉", Title = "No alerts" };
}

// A Redwood-style foldout record page: overview on the left + lateral fold-out panels.
[UI("booking"), Title("Booking")]
public class BookingFoldout : Foldout
{
    public Text Overview { get; } = new("Booking 2026/0042 — 2 nights, Deluxe room");
    [Panel(Title = "Guests", Icon = "👥")] public Text Guests { get; } = new("…");
    [Panel(Title = "Payments", Open = false)] public Text Payments { get; } = new("…");
}
```

### Fluent components

Beyond reflected forms, any view can implement `IComponentTreeSupplier` and return a fluent
component tree (`Mateu.Uidl` records). Supported types: `MetricCard`, `Scoreboard`,
`DashboardPanel`, `DashboardLayout`, `FoldoutLayout`/`FoldoutPanel`, `HeroSection`, `EmptyState`,
`Skeleton`, `Gantt`/`GanttTask`, `PlanningBoard`/`PlanningResource`/`PlanningBlock` (tape chart;
with the OPERA Room Diary extras — `AttributeColumns` + per-resource `Attributes`/`Icon`, block
`Icon`/`Summary` hover text, and `ResizeActionId` / `OpenActionId` (double click) /
`RangeSelectActionId` (drag across empty cells) next to `MoveActionId`/`SelectActionId`), `Map`/`MapMarker`
(street map: `Position` "lat, lon", `Zoom`, `Markers`; a marker click runs `MarkerActionId` with
`_markerId`), plus the
generic `Text`, `Button`, `Card`, `HorizontalLayout`, `VerticalLayout` and `TabLayout`/`TabPanel`. They serialize to the exact wire shape of the Java
DTOs (same `type` discriminators, field names and `slot`s), so every renderer that supports them
renders the C# output unchanged. `MetricCard.ActionId` / `EmptyState.ActionId` / `Button.ActionId`
dispatch the method of the same name on the view (drill-in navigation, CTAs).

### Page archetypes

`Dashboard`, `Foldout`, `Welcome` and `ItemOverview` (C# analogues of the Java declarative
orchestrators) reflect over the subclass's public component-holding properties and compose the
layout for you — `[Panel(Title, Subtitle, ColSpan, RowSpan, Icon, Open)]` marks tiles / fold-out
panels / tabs. See `samples/Mateu.Demo/SalesDashboard.cs`.

### Progress and notifications (EXPERIMENTAL)

The two UX patterns of `design/progress-and-notifications.md`, on the same wire as Java:

- **Long-running tasks.** An action returns `LongTask.Create("Importing…")…Run((progress, ct) => …)`
  (a `LongTaskRun`): over `POST …/mateu/v3/sse/{route}` each `progress.Step(...)` streams a
  `Progress` command carrying the whole task state (`Step(text, done, total)` = "12 of 300");
  `Background()`, `Backgroundable()`, `Cancellable()` / `OnCancel(…)`, `Retryable()`,
  `ResultAction(MessageAction.Open(…))`, `NotifyWhenDone()`, `WithProgressBar()`, `Done(…)`,
  `CloseAfter(…)`, `WithCommand(…)`. `_progress-cancel {taskId}` cancels the work's
  `CancellationToken` — only for the caller that started it (owner = hash of the principal and its
  grants; another caller or an unknown id gets an empty answer); closing the stream cancels it too.
  A task that ends without `done` gets a `failed` (with the error message the user saw) or
  `cancelled` Progress. On the sync endpoint the whole stream is run and merged into one answer.
- **Messages** carry `Persistence` (toast | sticky | inbox; an error is sticky), any number of
  `Actions` (`MessageAction.Run/Open`, the undo is one with style `undo`) and a dedup `Key`.
- **Inbox**: `AppNotification` gains `Category`, `Variant`, `Resolved`, `Actions`, `HasDetail`;
  `INotificationsSupplier` gains `OnNotificationAction` (`_notifications-act`),
  `DismissNotifications` (`_notifications-dismiss`) and `NotificationDetail` (`_notifications-open`)
  as default members. `LiveNotifications.Publish(principal, item)` / `PublishToAll` / `Remove` /
  `Refresh` reach, as `NotificationsChanged`, only the live-updates streams
  (`[App(LiveUpdates = true)]`) of that authenticated user.
