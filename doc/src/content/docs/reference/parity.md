---
title: Feature parity matrix
description: What each server (Java, .NET, Python) and each renderer supports today.
---

Mateu's contract is the wire: any server can serve any renderer. Coverage differs by
implementation — this page is the honest snapshot, and the single place to update when something
is ported. ✅ full · 🟡 partial (see note) · — not yet.

## Servers

The Java server is the reference implementation. In 3.0 the .NET and Python servers are
**supported with documented gaps** ([what that means](/reference/support-policy/#how-mature-each-part-is-in-30)):
they get the same fixes and API rules, and this page is where their gaps are documented. They emit the same wire
for the surface below (verified by golden-JSON tests in `backend/dotnet/test` and
`backend/python/tests`, and by the shared [conformance corpus](#the-conformance-gate)). A 🟡 row
names what the ports lack; the gaps that are not features of their own — wire component types,
envelope members, authoring annotations — are listed after the table, in
[What is still Java-only](#what-is-still-java-only). When something is ported, flip its row here
in the same change.

| Feature | Java | .NET | Python |
|---|---|---|---|
| Forms, sections, field types, validation. Field help (`[Help]` / `Help()` → `description`), `[SliderMin]`/`[SliderMax]` (`SliderMin()`/`SliderMax()`) and the fluent `FormField`'s `placeholder`/`autofocus`/`step` are in both ports (conformance cases `field-help`, `field-hints`). `@Section(sticky, columns, style)`, `@MainFilter` and `@HiddenInList/View/Editor/Create` are in both ports since 3.0 GA (.NET `[Section(Sticky, Columns, Style)]`, `[MainFilter]`, `[HiddenIn*]`; Python `Section(sticky=, columns=, style=)`, `MainFilter()`, `HiddenIn*()`; cases `section-options`, `crud-hidden-in`, `-edit`, `-new`). Validation: .NET checks `[Required]`, `[Range]`, `[StringLength]`/`[MinLength]`/`[MaxLength]` (= `@Size`) and `[RegularExpression]` (= `@Pattern`) on both legs with Java's conditions and messages (translated); a pattern is matched with find semantics on every server and must be a JavaScript-compatible regexp; a field the crud form hides with `HiddenIn*` is not checked, a `@ReadOnly`/`@PlainText`/`@ReadOnlyUnless`-locked field or a read-only view still is, as in Java (cases `validation-text`, `crud-hidden-constraints-new`/`-edit`, `validation-locked`, `validation-unless`, `validation-read-only-view`) | ✅ | ✅ | ✅ |
| CRUD (list / detail / edit / new / save / delete) | ✅ | ✅ | ✅ |
| App shell + menus + navigation. `@App(layout, accentColor, askLabel, askIcon)` is in both ports (case `app-branding`); Both ports also set `logo`/`favicon`/`drawerClosed`/`style`/`cssClasses` from the app class (.NET `[Logo]`/`[FavIcon]`/`[DrawerClosed]`/`[Style]`/`[CssClasses]`, Python `@logo`/`@favicon`/`@drawer_closed`/`@style`/`@css_classes`), `noBreadcrumbs` and the header widgets (`@Widget`/`WidgetSupplier` · `[Widget]`/`IWidgetSupplier` · `Widget()`/`WidgetSupplier`, slot `widgets`; cases `app-widgets`, `app-widget-supplier`). App-level `@Fab`s and `@Fab(buttonStyle)` are in both ports (cases `app-fabs`, `fab-style`). `@App(backLink)` is in both ports (`[App(BackLink = BackLink.Parent)]`, `@app(back_link=BackLink.PARENT)`, and on a code `AppShell`; case `app-back-link`): `noBreadcrumbs` plus `backRoute`/`backLabel`, the parent screen's title resolved on the server. Page breadcrumbs — `@NoBreadcrumbs` on a page or app class, a declared trail (`@Breadcrumbs`/`BreadcrumbsSupplier` · `[Breadcrumb(label, url)]`/`IBreadcrumbsSupplier` · `@breadcrumbs(...)`/`BreadcrumbsSupplier`), an embedded view's page, and pages under an `@App(backLink = PARENT)` ancestor of their route chain, including pages inside overlay or card content (a code shell's `backLink` shows the link but keeps the trail, as in Java) — emit `PageDto.breadcrumbs`/`noBreadcrumbs` identically (cases `page-no-breadcrumbs`, `page-breadcrumbs`, `page-back-link-chain`, `-nested`, `page-back-link-code-shell`) | ✅ | ✅ | ✅ |
| App shell + menus authored IN CODE (Java `AppSupplier`/`MenuSupplier` returning a fluent `AppShell`; .NET `IAppSupplier`/`IMenuSupplier` + `AppShell`; Python `AppSupplier`/`MenuSupplier` + `AppShell`) — the whole shell (or just the menu) computed at request time, overriding the static `@App`/`@Menu` declarations. Every member a code shell carries is in both ports: title, subtitle, variant, layout, menu, home (route, base url, server-side type, uri prefix, consumed route), logo, favicon, drawerClosed, style, cssClasses, accentColor, widgets, flows (`actions`), themeToggle, commandCenter, chromeless, accessKeys, mobileQr, shortcuts, headerValues, liveUpdates, the idle warning, contextSelectors, headerActions, notifications and global search over REST sources, the AI chat, presence and backLink — lowered through the same path as a YAML `type: AppShell` (case `app-in-code-full`) | ✅ | ✅ | ✅ |
| [App shell as data](/define/yaml/app-shell/) (`type: AppShell` definition bound to a mount route) with its FLOWS — `actions:` with `steps:` that a menu `RuleLink` (`RunAction` rule) runs client-side, no round-trip — plus `widgets:` and the header switches `themeToggle`/`commandCenter`/`chromeless`/`accessKeys`. Code-built shells carry the same (`AppShell.builder().action(...)`). Both ports read `type: AppShell` since 3.0 GA (menus incl. card menus, rule and remote leaves, `homeRoute` > the mount's `home:` > the first leaf, flows, widgets, switches, `ai:`, shortcuts, header values, idle session, context selectors, header actions, notification/search sources, `access:` per caller), held to the three Java goldens (`app-shell`, `app-shell-extras`, `app-shell-card-menus`; .NET differs only in the shell's own generated id). Both ports also read `backLink` and `pageTitle` (`pageTitle` names the mobile/PWA manifest of a YAML mount without `title`) and a `RemoteMenu`'s `shellLabel`/`routePrefix` (golden `app-shell-back-link`) | ✅ | ✅ | ✅ |
| Wizards (incl. branching, cross-step state, `@WizardProgress` BAR/STEPS/RAIL). `@WizardLayout` ACCORDION / ACCUMULATIVE is in both ports (`[WizardLayout("accordion")]`, `@wizard_layout("accumulative")`; cases `wizard-accordion`, `wizard-accumulative`): one panel per step that applies — the current one open, completed ones read-only, upcoming ones disabled and empty — or the current step under a "Previous answers" recap of the completed steps that apply | ✅ | ✅ | ✅ |
| CRUD create/edit in a drawer (`editInDrawer` — save closes + refreshes the listing in place) | ✅ | ✅ | ✅ |
| Collection-detail / general-overview archetypes (`CollectionDetail<Row>`, `GeneralOverview<Row>`) + fluent `FormField` | ✅ | ✅ | ✅ |
| Guided import wizard (`ImportWizard<Row>`: CSV upload/paste, auto-mapping grid, validation report, typed import) | ✅ | ✅ | ✅ |
| Page decorations (subtitle, banners, badges, KPIs, FABs). The page avatar, header and footer (`@Avatar`/`@Header`/`@Footer` and `AvatarSupplier`/`HeaderSupplier`/`FooterSupplier`) are in both ports (cases `page-decorations`, `page-decorations-supplied`); Python's `@banner` takes `closeable=`/`timeout_seconds=` (case `banner-options`) | ✅ | ✅ | ✅ |
| Action-returned banners with an explicit mode (`PageBanners.replace`/`append`; .NET `PageBanners.Replace(...)`/`.Append(...)`, Python `PageBanners.replace(...)`/`.append(...)`; a bare `PageBanner`/list replaces everywhere) | ✅ | ✅ | ✅ |
| Fluent `Card` with component slots (title, subtitle, media, header…, content, footer) | ✅ | ✅ | ✅ |
| An app with no declared home lands on its first menu item; an app under a sub-path accepts mount-absolute routes; the chrome language follows `Accept-Language`; an error toast stays until dismissed; a `List<Enum>` with no stereotype is a multi-select | ✅ | ✅ | ✅ |
| Page suppliers — `TitleSupplier`, `SubtitleSupplier`, `ToneSupplier` (case `tones`), `PageTitleSupplier` (+ `@PageTitle`), `BannerSupplier`, `HeaderBadgesSupplier`, `ToolbarSupplier`, `ButtonsSupplier`, `PageWidthSupplier` (the page width also on `PageDto`), `CommandSupplier` — and field suppliers — `LabelSupplier`, `DescriptionSupplier`, `StyleSupplier`, `StereotypeSupplier`, `ColspanSupplier`, `DisabledSupplier` (a field rule and the buttons), `RequiredSupplier`, `ReadOnlySupplier`, `VisibilitySupplier`; plus the `Hydratable` / `PostHydrationHandler` hooks (cases `page-suppliers`, `page-title`, `field-suppliers`) | ✅ | ✅ | ✅ |
| Header overline + title placeholder (`@Overline`/`@TitlePlaceholder` and their suppliers `OverlineSupplier`/`TitlePlaceholderSupplier`, in both ports) | ✅ | ✅ | ✅ |
| App-wide page width (`@App(pageWidth)` / `AppShell.pageWidth` → `AppDto.pageWidth`; .NET `[App(PageWidth)]`, Python `@app(page_width=)`, TypeScript `@app({ pageWidth })`, Rust `app(page_width = …)`), between a page's own width and the inference; a record page (crud view/edit/new, editable view) carries the record's `@Toc` / `@PageWidth` (case `app-page-width`) | ✅ | ✅ | ✅ |
| App-wide density (`@App(density = COMPACT, densityToggle)` / `AppShell.density` → `AppDto.density`, `densityToggle`; .NET `[App(Density, DensityToggle)]`, Python `@app(density=, density_toggle=)`, TypeScript `@app({ density, densityToggle })`, Rust `app(density = …, density_toggle)`) (case `density-app`) | ✅ | ✅ | ✅ |
| Tabs, stereotypes, shortcuts, compact, dirty guard. An action's shortcut is in both ports (`[Shortcut]`, `@shortcut`), and so is a tab's (`@Tab(shortcut = "alt+1")` → `[Tab(Shortcut = …)]` / `Tab(shortcut=…)`; case `tab-shortcuts`) | ✅ | ✅ | ✅ |
| Redwood pattern gaps (2026-10-10): display records (`Toggle` + `WizardDisplay`/`CrudDisplay`/`GeneralOverviewDisplay`), wizard drafts/skip/early completion/`beforeStepNavigate` (ports: steps by number), edit-drawer save-and-next + error banner, `GeneralOverview` info slot, foldout `summary`, `DataManagement` docked panels, header `RecordSwitcherSupplier`, `@Section` edit/add/view-more, hero tone, `Announce` command, smart-search pre-search content — see [Page templates](/ux-patterns/page-templates/#display-options-one-tri-state-grammar) | ✅ | ✅ | ✅ |
| Adaptive layout inference (radios, folding, tabs) | ✅ | ✅ | ✅ |
| Nav links (`@LinkTo` / link supplier) | ✅ | ✅ | ✅ |
| [Route registry](/concepts/routes-and-mounts/) (`specs/ui/routes.yaml`: definition + view model + fixed/default params per route, merged over the derived table). Both ports mirror the model, the matching, the precedence and the definition lookup, and their bundle exporters ship the authored table in `manifest.json` like Java's | ✅ | ✅ | ✅ |
| Routed tabs: a record master — an app with no menu of its own bound in the route registry — offers its visible registry `children:` as tabs (label = the child's title, else its segment), opens the tab its URL names or its `defaultChild` (else the first visible one); a tab whose `show:` flag is off leaves the bar while its route still answers; a routed tab's page or listing does not repeat the tab's label or the master's title. Feature flags: `FeatureFlags` (Java, Python) / `IFeatureFlags` (.NET) answer `show`, an unknown flag is on, `!` negates. In-page tabs that are URLs: `@Tab(key, show)` / `[Tab(Key, Show)]` / `Tab(key=, show=)` travel as `routeKey` and the key the route ends with opens that tab. A fresh deep link to a routed tab (no type yet) renders its record master; a CRUD inside a routed tab is resolved at its mount and scoped to the chain's path parameters (its route-fixed filters read-only), and a new child record starts with them filled in (cases `routed-tabs-*`). `@Subresource` / `[Subresource]` / `Subresource()`: sub-listings placed in the tabs they name and stacked in order, lazy or eager (row count on the tab), the parent as context and scope (cases `subresource-*`); an embedded orchestrator with no route of its own and no `@Subresource` fails with a configuration error instead of reloading forever | ✅ | ✅ | ✅ |
| Route registry authored IN CODE (Java `RouteEntrySupplier`, .NET `IRouteEntrySupplier`, Python `RouteEntrySupplier` → `List<RouteEntry>`): the programmatic half of the authored side — a route binding a definition/view model/pinned params independently, or a route with NO view model — discovered per backend (a bean in Java, an assembly/module type in the ports). Precedence: `routes.yaml` > code supplier > derived. (Python's `RouteEntry` has no nested `children`: author flat entries with `parent` set) | ✅ | ✅ | ✅ |
| [Permissions in YAML](/define/yaml/permissions/) — `access:` on routes (403, nested routes included), app-shell menu items (hidden; a `RouteLink` inherits its route's) and declared actions (not advertised, buttons disabled, 403 if called); `eyesOnly`/`readOnlyUnless`/`disabledUnless` on components; locked fields' client values dropped. Evaluated server-side by the same authorizer as the annotations. Both ports apply `access:` to a YAML shell's menu items and actions. Both ports read a definition's `actions:` (restricted ones are not advertised). In a static bundle the rules are cosmetic, as in Java | ✅ | ✅ | ✅ |
| [Translations in YAML](/define/yaml/translations/) — `type: Translations` / `specs/ui/translations/<locale>.yaml`, `${i18n.key}` resolved server-side per request locale (exact → language → fallback → key + one warning), code producer (`TranslationsSupplier` / `ITranslationsSupplier`), authored wins; static bundles resolve in the browser (all three exporters leave `${i18n.…}` raw for it) | ✅ | ✅ | ✅ |
| [Environments](/deploy/environments/) — `type: Environment` / `specs/ui/environments/<name>.yaml` overlaying `baseUrl`/`url`/`headers`/`proxy` on the REST source catalogue for `MATEU_ENVIRONMENT`; Java also `-Dmateu.environment` and the bundle goal's `environment` | ✅ | ✅ | ✅ |
| Dashboard / Foldout / Welcome / ItemOverview archetypes | ✅ | ✅ | ✅ |
| UX components (MetricCard, Gantt, EmptyState, Skeleton…) | ✅ | ✅ | ✅ |
| Planning board (tape chart: resources × days, colored blocks, move/select actions) | ✅ | ✅ | ✅ |
| High-level UX components (Kanban, Timeline, Stat, Calendar, PricingTable, OrgChart, Heatmap, Funnel, TrendChart, FeatureGrid, Testimonials, Faq, CalloutCard, CommentThread, FileList, ComparisonCard, Checklist, ProgressSteps) | ✅ | ✅ | ✅ |
| Front-office components (EntityHeader, Meter, TaskProgress, StatusList, TaskQueue, ResourceGrid, OfferCard incl. toggle state, AddOnPicker, Ledger, PaymentPicker, ProcessMonitor, Notice incl. status/noIcon/content, BulletedList) | ✅ | ✅ | ✅ |
| Section polish (`@SeparatorBefore`, text sizes, `@Section(propertyList/frameless)`, responsive zones) | ✅ | ✅ | ✅ |
| Dense header + grid bulk bar (`@Section(dense)`, `@Button(forGrid)`, listing `bulkBar`) | ✅ | ✅ | ✅ |
| A listing that scrolls without end (`Listing.infiniteScrolling()`; .NET `[InfiniteScrolling]`, Python `infinite_scrolling()`, TypeScript `infiniteScrolling()`, Rust `ListLook { infinite_scrolling }`), and one that waits for the query (`searchesOnOpening()` false; .NET `[SearchFirst]`, Python `searches_on_opening()`, TypeScript `searchesOnOpening()`, Rust `ListLook { waits_for_search }`) | ✅ | ✅ | ✅ |
| A component held by a field is hidden by its rule (`@Hidden("…")` → the `CustomField` carries the field's name) | ✅ | ✅ | ✅ |
| `Code` viewer and its line action (`lineActionId`; case `code`; also in the TypeScript and Rust servers) | ✅ | ✅ | ✅ |
| `Code` under review: `notes` under its lines, `sideBySide` (case `code-review`), and `_endLine` in its line action (also in the TypeScript and Rust servers) — drawn by the Vaadin renderer only for now | ✅ | ✅ | ✅ |
| A Kanban column's `limit` (case `kanban-column-limit`) | ✅ | ✅ | ✅ |
| `MessageList` as a whole conversation (`input`, items with `content`/`actions`/`writing`; case `conversation`) and an action that streams the view, then only its state (`new State(this)`; Python `yield State(self)`, TypeScript `yield new State(this)`, Rust `Effect::stream`) (also in the TypeScript and Rust servers) | ✅ | ✅ | ✅ |
| `Anchor` (external links, `target` + rel=noopener) | ✅ | ✅ | ✅ |
| Card menus (`@Menu(display = cards)` / `MenuGroup` / `menu_group`) | ✅ | ✅ | ✅ |
| `ActionPanel` (categorised "I want to…" actions) | ✅ | ✅ | ✅ |
| `MatrixGrid` (rows × dates, collapsible sections, link/editable cells) | ✅ | ✅ | ✅ |
| `RecordMerge` (compare and merge: records side by side, a pick per field, `_merged`/`_choices`) | ✅ | ✅ | ✅ |
| App shortcuts + quick-launch codes (`@AppShortcut` → `AppDto.shortcuts`) | ✅ | ✅ | ✅ |
| Live header values (`HeaderValuesSupplier`, `UpdateHeaderValue`, `LiveHeaderValues.publish` + `liveUpdates` stream on `/mateu/v3/sse/…`) | ✅ | ✅ | ✅ |
| Idle-session warning (`@App(idleTimeoutMinutes…)` → `AppDto.idleSession`, `_keep-alive`) | ✅ | ✅ | ✅ |
| `Map` with markers (`MapMarker`, `markerActionId` → `_markerId`; fits the markers when no position) | ✅ | ✅ | ✅ |
| Calendar views (`Calendar.view`/`views`: month, week, day, list), per-date cells (`days`), clickable dates (`dayActionId`); `CalendarPage` `views()`/`days()`/`actionOnDay()` | ✅ | ✅ | ✅ |
| Access keys mode (`@App(accessKeys)` → `AppDto.accessKeys`) | ✅ | ✅ | ✅ |
| Header light/dark switch (`@App(themeToggle)` / `[App(ThemeToggle)]` / `@app(theme_toggle)` → `AppDto.themeToggle`; the Redwood renderer is light only and ignores it) | ✅ | ✅ | ✅ |
| [Mobile app](/ux-patterns/mobile-app/) (experimental): the manifest `GET <baseUrl>/mateu/v3/manifest` (Java `@MobileApp` + `mateu.mobile.*` settings, .NET `[MobileApp]`, Python `@mobile_app`; env vars `MATEU_MOBILE_*` everywhere) and "Open on mobile" (`@App(mobileQr)` / `[App(MobileQr)]` / `@app(mobile_qr)` → `AppDto.mobileQr`). When `MobileApp`, the env vars and a YAML shell name none, all three take the manifest's `icon` from the app's logo, else its favicon, and its `themeColor` from the app's accent colour | ✅ | ✅ | ✅ |
| [Installable app (PWA)](/deploy/install-as-app/): `GET <baseUrl>/mateu/v3/pwa/{manifest.webmanifest,sw.js,register.js,icon-*.png}` and the page's manifest link + worker registration, the manifest derived like the mobile one; off with `mateu.pwa.enabled=false` / `MATEU_PWA_ENABLED=false` (.NET also `MateuOptions.Pwa`) and in dev mode | ✅ | ✅ | ✅ |
| `Popover.trigger` (click/hover) + `@Tooltip("field")` → `GridColumn.tooltipPath` | ✅ | ✅ | ✅ |
| `@DragRows` → `CrudlDto.dragType` + `DropZone` | ✅ | ✅ | ✅ |
| Row tones (`@RowStatus` → `CrudlDto.rowStatusField`) and listing export buttons on `AutoCrud` | ✅ | ✅ `[RowStatus]` + Export CSV / Excel / PDF (`CsvExportable`/`ExcelExportable`/`PdfExportable` on `Crud<T>`, `Listing<F,R>` or any `ICrudExports` listing; built-in CSV writer, Excel / PDF through the app's `IListingExporter` services — no exporter, no button) | ✅ `RowStatus()` + Export CSV / Excel / PDF (`csv_exportable()` / `excel_exportable()` / `pdf_exportable()`; built-in CSV writer, Excel / PDF through the app's `ListingExporter` subclasses — no exporter, no button, as in Java) |
| i18n, events (emit/subscribe), security scaffolding. `[SubscribeTo]` / `@subscribe_to` carry the scopes (`source`/`from`/`condition`, `DOCUMENT` by default) in both ports (conformance case `triggers`). A class-level read-only gate is in both ports (.NET `[ReadOnlyUnless]` on a class, Python `@read_only_unless(...)` as a class decorator — `test_class_read_only_unless.py`) | ✅ | ✅ | ✅ |
| Application context selector (`@AppContext`), with a `defaultValue` while the user has picked none (case `app-context-default`; .NET `[AppContext(DefaultValue = …)]`, Python `@app_context(default_value=…)`, TypeScript `@appContext(label, options, default)`, Rust `app_context(default_value = …)`) | ✅ | ✅ | ✅ |
| App header actions (`AppActionsSupplier` → buttons + dropdown groups) | ✅ | ✅ | ✅ |
| `@Audience` persona projection (audience app-context + projection filter) | ✅ | ✅ | ✅ |
| Capture fields (`@Signature`, `@PhotoCapture`) | ✅ | ✅ | ✅ |
| Generic file upload field (`@FileUpload`, accept filter in the field attributes) | ✅ | ✅ | ✅ |
| Large file uploads through a storage port (`FileStorage` / `IFileStorage` / `FileStorage`: `POST /mateu/v3/upload`, signed tickets, size/type limits, pre-signed targets) — experimental | ✅ | ✅ | ✅ |
| Tree selects (`@TreeSelect` + hierarchical options) | ✅ | ✅ | ✅ |
| Smart-search listing filters (enums as multi-select, date/number ranges) | ✅ | ✅ | ✅ |
| Declarative listings (`Listing<Row>` + capabilities) | ✅ | ✅ | ✅ |
| — typed `DateRange`/`NumberRange`/`Set` filter fields | ✅ | ✅ | ✅ |
| — DB pushdown (override `find`: one query, real total, in-memory pipeline skipped) | ✅ | ✅ | ✅ |
| Tree lookup selectors (`GridLayout.tree` + `Selector`) | ✅ | ✅ | ✅ |
| Lookup fields (`@Lookup` remote combobox + `search-<field>` action) | ✅ | ✅ | ✅ |
| — `@Searchable` full selector dialogs (`Selector` + `codesearch`) | ✅ | ✅ | ✅ |
| External REST options (`@RestOptions`/`[RestOptions]`/`RestOptions()` → select; options fetched client-side from an arbitrary endpoint via `FormField.optionsSource`) | ✅ | ✅ | ✅ |
| External REST listing rows (`@RestListing`/`[RestListing]`/`@rest_listing` on a listing → rows fetched client-side from an arbitrary endpoint via `Crudl.rowsSource`; columns from the Row type) | ✅ | ✅ | ✅ |
| External REST button action (`@RestAction`/`[RestAction]`/`@rest_action` on a button → calls an arbitrary endpoint client-side via `Action.restAction`; response toast + merge into form state) | ✅ | ✅ | ✅ |
| External REST screen data (`@RestData`/`[RestData]`/`@rest_data` on a view → initial data fetched client-side on load and merged into the form state; reuses the `restAction` machinery via a synthetic `__restdata__` action + OnLoad trigger) | ✅ | ✅ | ✅ |
| — Proxy mode (`proxy = true` on any of the four → the fetch is routed through the Mateu server via the reserved `__restfetch__` action: no CORS, and `${secret.X}` auth injected server-side from a secrets provider / `MATEU_SECRET_*` env var; url values percent-encoded by position on both legs; the server resolves the DECLARED source only) | ✅ | ✅ | ✅ |
| — Proxy mode for views with no annotation to read (`RestSourceSupplier`: a view assembled at runtime declares its sources programmatically, and they gate `__restfetch__` and resolve a proxy fetch exactly as annotations do) | ✅ | ✅ | ✅ |
| [REST source catalogue](/concepts/data-sources/) (`specs/ui/sources.yaml` + `@RestSource`/`RestSourceCatalogSupplier` → a named endpoint referenced by `ref`; two producers, authored wins). Java and .NET carry the registry (catalogue reader + `ref` resolution + `AppDto.restSources`); Python carries it too (`@rest_source` / `RestSourceCatalogSupplier` / `sources.yaml`, `AppMetadata.restSources`, refs resolved server-side for proxy fetches) | ✅ | ✅ | ✅ |
| [Action catalogue](/concepts/action-catalogue/) (`specs/ui/actions.yaml` + any `type: Actions` file + `ActionCatalogSupplier` → named client-runnable actions — flows / `restAction` — run by id from the shell menu or any page; two producers, authored wins; owner first, then the catalogue, then the server; non-runnable entries rejected with a warning). `AppDto.actionCatalogue` lowered on all three; a page carries the entries its tree names. .NET (`IActionCatalogSupplier`) and Python (`ActionCatalogSupplier`); both read a YAML shell's `actions:` and a page definition's `actions:` (a definition-only page advertises only its declared actions, never `*`, and serves its proxied ones through `__restfetch__`); the bundle exporters ship the catalogue in `manifest.json` | ✅ | ✅ | ✅ |
| [Field types](/java-ui-definition/field-types/) (`specs/ui/types.yaml` + `FieldTypeCatalogSupplier` → a named domain type a `FormField`/`GridColumn` references by `fieldType:`; the type's attributes are defaults, the field's own win, unknown → warn + render as declared; `GridColumn.tones` per-value badge tones). Resolved by the Java YAML loader, the browser expander and the .NET/Python YAML loaders (same rule); .NET/Python also add a `[FieldType]`/`FieldType()` marker for listing row fields for listing row classes (a YAML `type: Listing` resolves `fieldType:` on its columns like Java) | ✅ | ✅ | ✅ |
| [Sample data on REST sources](/concepts/data-sources/#sample-data-designing-without-an-api) (`sample:`/`sampleFile:`, answered instead of calling the endpoint ONLY in sample mode: visual editor, `-Dmateu.bundle.mock=true` bundles, or an app opted in with `mateu.sources.mock=true`/`MATEU_SOURCES_MOCK=true` → `AppDto.mockSources`; reads get the sample, writes succeed without persisting; proxied and direct legs agree). Renderers: Vaadin/libs, React Native and IntelliJ honour it; .NET/Python short-circuit their proxy leg (no bulk/bundle there) | ✅ | ✅ | ✅ |
| [Business components](/java-ui-definition/component-catalogue/) (`specs/ui/components.yaml` + `@BusinessComponent`/`ComponentCatalogSupplier` + `ComponentRef` → a named, BOUND composition of existing pieces referenced by name; ports for free, resolves with no backend). Same two-producers/authored-wins registry as the source catalogue; .NET and Python carry it too (`ComponentRef` expanded server-side, `AppDto.components`; Python `@business_component` / `fluent.ComponentRef`) | ✅ | ✅ | ✅ |
| [Custom components](/java-ui-definition/custom-components/) (`CustomComponent(name, props, content)` — a genuinely NEW rendering as data; the per-renderer escape hatch). The WIRE is data and identical across backends; the RENDERING is per-renderer (`registerCustomComponent`, degrading to `<mateu-unsupported>`) | ✅ | ✅ | ✅ |
| Sizing intent (`hug`/`fill`/`fixed:<len>` as portable data on the component; a listing infers `fill`) | ✅ | ✅ | ✅ |
| Editable grids / inline CRUD editing (`@InlineEditing` + update-row) | ✅ | ✅ | ✅ |
| A list of at most five plain fields edited in its rows by default (one rule per backend: `RowEditing` / `row_editing` / `rowEditing`; `@DetailFormCustomisation`/`DetailForm` keeps the form) | ✅ | ✅ | ✅ |
| Bulk list actions (`@ListToolbarButton` + typed selection) | ✅ | ✅ | ✅ |
| Listing aggregates & grouping (`@Aggregate`/`@GroupBy` + summaries) | ✅ | ✅ | ✅ |
| Listing cells by value and by rule (`@IconFor`, `@ToneWhen` on a field and on the row class — .NET `[IconFor]`/`[ToneWhen]`, Python `IconFor`/`ToneWhen` markers + `@tone_when`) and parent rows drawn once per group (`@GroupBy(display = SPAN, columns)`) (cases `cell-icons-tones`, `group-span`) | ✅ | ✅ | ✅ |
| Summary band per key that follows the filters (`@Summary(by, position)` → `ListingData.summary`; .NET `[Summary]`, Python `@summary`) (case `summary-band`) | ✅ | ✅ | ✅ |
| Group header actions (`@GroupAction` buttons on group rows, `_groupValue` parameter; Python `@group_action` + `GroupActionVisibility`) | ✅ | ✅ | ✅ |
| Group summaries synthesized for custom `Listing`s (`ListingData.withSynthesizedGroups`) | ✅ | ✅ | ✅ |
| Optimistic locking (`@Version` → conflict dialog on save/update-row, `_forceOverwrite`); also the editor of an `Editable` listing. TypeScript (`@version()`) and Rust (`#[field(version)]`) too, on save: they have no row edited in place | ✅ | ✅ | ✅ |
| Notification inbox (`NotificationsSupplier` → header bell + `_notifications-*` actions) | ✅ | ✅ | ✅ |
| Undoable toasts (`Message.undoable` → undo action id + parameters on the wire) | ✅ | ✅ | ✅ |
| Global entity search (`GlobalSearchSupplier` → `globalSearchEnabled` + `_globalsearch`) | ✅ | ✅ | ✅ |
| Dialog/Drawer overlays from actions + `closeModal`/`dispatchEvent` (pinned by the `drawer` conformance case), incl. a placed `Dialog`: `draggable`, `resizable`, `top`/`left` (case `dialog-placement`) | ✅ | ✅ | ✅ |
| Structure ETag / template-ref (`structureHash` + request `knownStructureHash` → omit the component when unchanged) | ✅ | ✅ | ✅ |
| ModelView bindable contract (`__contract__` sync action → fields + actions on `appData._contract`, for the visual-builder tooling) | ✅ | ✅ | ✅ |
| Visual-builder live preview (`__preview__` sync action → renders arbitrary YAML page text; the plugin's preview pane) | ✅ | ✅ | ✅ |
| YAML validation (`__validate__` sync action → the authoring report on `appData._validation`; MCP `mateu_validate_uidl`) | ✅ | ✅ | ✅ |
| MCP authoring plane (resources `mateu://…`, `mateu_list_components` / `get_component_schema` / `validate_uidl` / `preview_uidl`, dev-only `mateu_save_spec`) | ✅ | ✅ | ✅ |
| [Live UI push](/reference/agent-operability/#drive-a-live-ui) (`_agent-channel` SSE + pairing code, `mateu_list_sessions` / `mateu_push_ui` / `mateu_dispatch_event` / `mateu_get_session_screen` / `mateu_set_session_fields` / `mateu_run_session_action`… → `AgentPush` commands, the UI answering queries through `_agent-screen`; `AppDto.agentPush`; off unless both `mateu.mcp.enabled` and `mateu.mcp.push.enabled`; pinned by `conformance/mcp/push.json`) | ✅ | ✅ | ✅ |
| [`layoutDelta:`](/define/yaml/pages/) (what a human changed about the INFERRED layout, anchored to field ids and re-applied every request, so a screen touched in the visual editor keeps following its model). The editor writes it and falls back to a `layout:` snapshot — visibly — when an edit cannot be a delta. Java, .NET and Python apply it (same three rules) | ✅ | ✅ | ✅ |
| [Partials](/define/yaml/partials/) (`specs/ui/partials/<ref>.yaml`; spliced into the parent's content, resolved server-side so they never reach the wire). All three splice, stack where there is no list, drop a missing ref and break a cycle; a `ref` may name a class in all three (Java a class name, .NET a loaded type's full name, Python `module.QualName` of an imported class — never imported for the ref): a component-tree supplier contributes its tree, a component itself | ✅ | ✅ | ✅ |
| YAML pages bound to a ModelView (`specs/ui/<route>.yaml` with `viewModel:` → the file supplies the layout, the class supplies state + actions; on the classpath in Java, under the cwd — `MATEU_SPECS_DIR` — in the ports). The ports' YAML component builder covers the whole fluent catalogue generically (the YAML keys are the component's attributes), `Form` pages incl. `template:`, partials, `ComponentRef`, `ContentSlot`, a `type: Listing` over a REST source (`rowsSource`/`columns`/`filters`, `rowRoute`, the table flags) and a `Button` navigating by `actionable: RouteLink`. A definition-only page's `actions:` (beside `layout:`) are served by all three: the page is wrapped and advertises only its declared actions (an action restricted by `access:` is not advertised to a caller who fails it), each keeps `validationRequired`, `successRoute` and its body template, a proxied one runs server-side through `__restfetch__` with its source resolved off the catalogue `ref` and `${secret.X}` only from a secrets provider or `MATEU_SECRET_<X>`, a direct one is refused when proxied on request; the page carries its required-field validations and `confirmOnNavigationIfDirty` (case `definition-actions`). Its `triggers:` (OnLoad, OnCustomEvent, OnValueChange, OnSuccess, OnError, AutoSave) reach the wire too (case `definition-triggers`), and a listing `rowsSource`, select `optionsSource` or live kanban rows from a proxied catalogue entry are served through `__restfetch__` (case `definition-proxied-listing`); a wrapped page that fills a `template:` takes the template's page type. Under a `:param` route a definition-only page answers its bare layout unless the route seeds something (state, data, fixed/default params, a query) or the definition declares actions/triggers/a proxied source — a path parameter alone is no seed (cases `definition-path-params`, `-seeded`) | ✅ | ✅ | ✅ |
| Static-view skip (`@StaticView`/`[StaticView]`/`@static_view` → `staticView` flag; client caches the full response for the session and skips the round-trip on return) | ✅ | ✅ | ✅ |
| Sticky sections index (`@Toc`) | ✅ | ✅ | ✅ |
| Client-side rules (`@Hidden(expr)`/`@Disabled`/rule supplier) | ✅ | ✅ | ✅ |
| Grid form fields + `@OnRowSelected` row-click actions (incl. add/create/select on plain forms outside wizards). All three servers emit `onItemSelectionActionId` | ✅ | ✅ | ✅ |
| Fluent `Grid` with column groups (`GridGroupColumn`: a header spanning several columns, its columns in `metadata.columns`; authorable in code and in YAML) — in both ports since 3.0 GA (case `more-components`) | ✅ | ✅ | ✅ |
| Wide-field auto-colspan (grid/textarea/richText span the full row of a multi-column section) | ✅ | ✅ | ✅ |
| Inline-editing grid "+" appends an in-place row (the detail-form response targets a container inline grids never render) | ✅ | ✅ | ✅ |
| Multi-state embedded islands (`@Inline` orchestrator fields, host-seeded initialData; Python: a field holding a routed view + `Inline()`) | ✅ | ✅ | ✅ |
| Nested data objects in forms (`@Inline` sub-form expanded into the section, or a card sub-form without it; .NET `[Inline]` on a POCO property, Python `Inline()` on a plain-class field — the field's type tells it from an island): prefixed ids, nested toolbar/buttons dispatched as `nested-form-action-<field>-<method>`, nested + flattened state round trip, the nested object's constraints on both legs (cases `inline-form`, `inline-form-action`); a crud entity's plain nested object advertises and runs its nested actions too (`crud-nested-form`, `-action`). Client rules (`@Hidden(expr)`, `@Disabled`) apply to a view's own fields only, so a nested object's fields get none — in all three (`inline-form-rules`) | ✅ | ✅ | ✅ |
| [Static bundle](/deploy/static-ui/) export: Java `mateu-bundle:bundle`, Python `python -m mateu_ui.bundle`, .NET `dotnet mateu-bundle` (the `Mateu.Bundle` tool, or `MateuBundle.Run` from the app). Each renders every route through its own sync handler and writes the same bundle — `manifest.json` with both loads under an app shell, `:param` templates, the authored route table and catalogues, `specsOnly`, `staticOnly` with the same static-safety rules, `environment`, `mock`; a YAML-only app's `mateu/v3/manifest` and PWA manifest come from the root mount's `type: AppShell` (title, logo, accent) — held to one golden, `conformance/bundle`. `specsOnly` (raw definitions expanded in the browser) needs the Vaadin renderer for the bundle's own app: a Redwood bundle is always pre-rendered (the goal warns and ignores `specsOnly`; see [Choosing the renderer](/deploy/static-ui/#choosing-the-renderer)); both renderers expand a `specsOnly` bundle mounted as a static remote of their shell (`RemoteMenu` → its `manifest.json`), with the same expander. The `openapi`/`server` goals stay Java-only (they derive a Java/Spring server) | ✅ | ✅ | ✅ |
| Multi-column layouts (`@Zones`, `@FoldedLayout`) | ✅ | ✅ | ✅ |
| AI chat (`@AI`/`[AI]`/`@ai` → `sseUrl`, `followLabel`, `followingLabel`; the SSE endpoint is developer-provided) | ✅ | ✅ | ✅ |
| Semantic (composed) annotations | ✅ | ✅ | ✅ (an `Annotated` alias) |
| Federation (remote menus + `MicroFrontend` islands) | ✅ | ✅ | ✅ |
| [Micro frontends resolved in the server](/java-ui-definition/components/micro-frontend/#resolving-it-in-the-server-resolve--server) (`resolve = SERVER`: the host asks the remote while building the view and embeds its fragments; remote registry, identity strategies, fragment cache decided by the remote, correlation id), [`@ContentSlot`](/java-ui-definition/components/content-slot/) (.NET `[ContentSlot]` + `Mateu.Core/MicroFrontends`, Python `ContentSlot()` + `core/microfrontends.py`; slot keys checked at registration instead of compile time; a YAML `type: ContentSlot` in all three, its key unchecked as in Java) and the embedded chrome (`MicroFrontend.chrome` NONE/COMPACT/PAGE + `RunActionRqDto.embeddedChrome`: an embedded island's answers lose SetWindowTitle/SetFavicon/PushStateToHistory; .NET `EmbeddedChrome`, Python `EmbeddedChrome`). `mateu.remotes=a,b` + `mateu.remotes.<id>.base-url|timeout-ms|identity` in all three (.NET from the app configuration, else the env twins `MATEU_REMOTES`/`MATEU_REMOTES_<ID>_*`; Python the env twins), the remotes set in code winning on the same id | ✅ | ✅ | ✅ |
| [Version skew](/deploy/versions-across-teams/) (`X-Mateu-Build` on every Mateu response, the renderer's "this app has been updated" band; .NET `VersionSkewMiddleware`, Python `core/version_skew.py` / `add_mateu(build_id=…)`) | ✅ | ✅ | ✅ |
| [Oracle CDN mirror](/deploy/oracle-cdn-mirror/) for the Redwood page (`mateu.oracle-cdn.url`; .NET `MateuOptions.OracleCdnUrl`, Python `add_mateu(oracle_cdn_url=…)`) | ✅ | ✅ | ✅ |
| [Inferred form column count](/java-ui-definition/forms/#how-many-columns) (one column up to 6 visible fields, two from 7 on; a declared count wins — conformance case `form-columns`) | ✅ | ✅ | ✅ |
| [Page templates in YAML](/define/yaml/pages/#page-templates--template) (`template:` on a `type: Form`: Item overview, Welcome, Dashboard landing, General overview, Collection detail, Foldout, Multimedia content, Advanced create/edit, Guided process, Data management, Hero search). Both ports lay the slots out like Java's `PageTemplates`, held to the 13 Java goldens of the browser expander (`libs/mateu/.../expander/__fixtures__`): Python matches all 13 exactly; .NET 12, the multimedia page differing only in a `Card`'s title (the .NET fluent `Card` title is a string, Java's a component) | ✅ | ✅ | ✅ |
| Component adapters | ✅ | ✅ `IComponentAdapter<T>` SPI | ✅ (`ComponentAdapter` + `AdaptedView`) |
| Hero search archetype. .NET also has `HeroSearch<TFilters, TRow>` (a read-only hero page whose filters type is the facet bar); Python's `HeroSearch[T]` takes its facets from the row's fields and the experimental `HeroSearchListing[F, R]` takes them from a separate filters type (both ports emit Java's `HeroSearch<Filters, Row>` wire, case `hero-search-filters`) | ✅ | ✅ | ✅ |
| [Button groups and split buttons](/java-ui-definition/components/button-group/) (`ButtonGroup` — a dropdown, or with a `primary` a split button; `@Toolbar(group, groupPrimary)`). .NET `Button.Group`/`Button.Split` + `[Toolbar(Group, GroupPrimary)]`, Python `Button.group`/`Button.split` + `@toolbar(group=, group_primary=)`; YAML `type: ButtonGroup` in all three (case `button-groups`). Java's `@Button(group, groupPrimary)` has no port twin: the ports' `[Button]`/`@button` take a label only | ✅ | ✅ | ✅ |
| Page toolbar from methods (`@Toolbar`, `@ViewToolbarButton`). Both in both ports (.NET `[Toolbar]`/`[ViewToolbarButton]`, Python `@toolbar`/`@view_toolbar_button`; cases `page-toolbar`, `view-toolbar-button`) | ✅ | ✅ | ✅ |
| Record page of a navigable listing: the detail's `@Toolbar` / `@Button` methods drawn and run (only those; roles, hidden and disabled apply). .NET `[Toolbar]` / `[Button]`, Python `@toolbar` / `@button` | ✅ | ✅ | ✅ |
| Row buttons (`ColumnAction` / `ColumnActionGroup`) in the lists of a form, run as `action-on-row-<method>` with the clicked row. C# a settable `ColumnAction` property of the row's class, Python a `ColumnAction` field of the row. On the rows of a listing: Java only | ✅ | ✅ | ✅ |
| Focus from an action (`UICommand.focus(id)`, .NET `UICommandDto.Focus`) and [free values in a combobox](/java-ui-definition/annotations/field-types/#free-values-in-a-combobox) (`@AllowCustomValue`, `[AllowCustomValue]`, `AllowCustomValue()`); in TypeScript and Rust too (cases `focus-command`, `allow-custom-value`) | ✅ | ✅ | ✅ |
| A [list field](/java-ui-definition/grids/) with the rows it has (`@NotCreatable` / `@NotDeletable`: no add or remove action, and a forced one is refused); in TypeScript and Rust too (case `fixed-rows-field`) | ✅ | ✅ | ✅ |
| A record page with its banners and, with no edit form, its buttons; a `@SplitCrud` listing without "Back to list"; a bulk button that needs rows brings the row boxes; in TypeScript and Rust too (cases `record-page-banner-buttons`, `split-listing`, `bulk-actions-unlabeled`). In the ports a `@Button` of an editable listing's record also stays on its view page | ✅ | ✅ | ✅ |
| [Not-found page](/ux-patterns/not-found/) for a record that does not exist | ✅ | ✅ | ✅ |
| Triggers (`@Trigger`: `OnLoad` with `timeoutMillis`/`times`, `OnSuccess`, `OnError`, `OnValueChange` — periodic refresh, chained actions). .NET `[Trigger(TriggerType…)]`, Python `@trigger(TriggerType…)`; the actions they name are advertised and runnable (conformance case `triggers`) | ✅ | ✅ | ✅ |
| Class-level `@AutoSave` (debounced save on every change): .NET `[AutoSave(DebounceMillis, Action)]`, Python `@auto_save(debounce_millis=, action=)` (case `auto-save`) | ✅ | ✅ | ✅ |
| Editable views (`EditableView` / `AutoEditableView`, `MasterDetailView` orchestrators: a read view with an Edit toolbar that flips to an editor and back; read-only → 403 on `edit`/`save`/`/edit`; save re-checks the constraints). Same toolbar ids, routes and pages (cases `editable-view`, `editable-view-edit`); after a save Java pushes history from its mediator, .NET navigates and Python re-renders in place (a port idiom, the same screen). A master-detail part is one `@Inline` section field in Java and the properties sharing a `[DetailPart]`/`DetailPart` key in the ports (their forms are flat) | ✅ | ✅ | ✅ |
| [CRUD write gates on the server](/java-user-manual/advanced/security/) (`@ReadOnly`, `@NotCreatable`/`@NotEditable`/`@NotDeletable`, `canCreate/canEdit/canDelete`, `display()` toggles off/disabled: a forced write answers 403 and the refused actions are not advertised) | ✅ | ✅ | ✅ |
| [Kanban moves](/ux-patterns/kanban/) (`moveActionId` with `_cardId`/`_fromColumnId`/`_toColumnId`/`_toIndex`, live boards from `rowsSource`, `orderField` keeping the manual order; corpus `conformance/client/kanban-order.json` for the renderers) | ✅ | ✅ | ✅ |
| [Route-parameter precedence](/concepts/routes-and-mounts/#precedence) `fixed > client state > path > query > defaults` (a null client value is no value), also in static bundles — corpus `conformance/client/route-params.json` | ✅ | ✅ | ✅ |
| [Proxied source templates](/concepts/data-sources/#proxy-mode) evaluated with the browser's expression subset (corpus `conformance/client/source-templates.json`), the validator's `proxy_unsafe_template` warning, and a proxied source's headers/body never sent to the client | ✅ | ✅ | ✅ |
| [The service's message on a failed REST call](/concepts/data-sources/#when-a-call-fails), on the direct and the proxied leg | ✅ | ✅ | ✅ |
| Hub manifest version fields for the [apps' compatibility check](/ux-patterns/mobile-app/) (`wireVersion`, `mateuVersion` on a release) and `devEvents` in development mode ([live reload on desktop and phone](/java-user-manual/build/live-reload/)) | ✅ | ✅ | ✅ |
| Access keys and `${i18n.…}` inside a YAML `type: Partial` applied on the server like inline content — the partial is inlined as source before the per-caller passes, in pages and in a `type: AppShell` (Java `YamlPartialAccessSyncTest` + `YamlShellPartialAccessSyncTest`, .NET `YamlAccessTests`, Python `test_yaml_access.py`) | ✅ | ✅ | ✅ |
| Proxied REST leg: the browser's expression subset (`ProxyExpression`, corpus `source-templates.json`), the action's parameters over the state, `forEachSelectedRow` one call per row, a refused direct source (403), a route's `fixedParams` over the state | ✅ | ✅ | ✅ |
| Deep links to a dotted id (`/people/ana.perez`): a FILE is an asset extension, anything else is a route (Java `SpaFallback.ASSET_EXTENSIONS`, .NET `UiPage.IsAsset`, Python `ui_page.is_asset`); pinned on the five Java adapters by `AdapterParityITFoundation.answersADottedIdDeepLinkWithTheIndex` | ✅ | ✅ | ✅ |
| [Undo a delete](/java-user-manual/build/capability-listings/) (`Restorable<Id>` on the listing, .NET `IRestorable<TId>`, Python `Restorable`: the delete loses its confirmation, answers an undoable "N records deleted" toast and `restore-deleted` calls `restoreAllById`; 403 without it) | ✅ | ✅ | ✅ |
| CRUD history (`Auditable` on a crud or listing, .NET `IAuditable`, Python `Auditable`: a History button opening a dialog that lists `history(…)` — searchable, filtered by `AuditFilters`, grouped by save moment; conformance `audit-history*`) | ✅ | ✅ | ✅ |
| A listing whose rows open by click leaves out the reflected column of the row's declared id (`@PrimaryKey`, else `id`; .NET `[Id]`/`Id`; Python `id`) unless it is labelled (cases `crud`, `crud-grouped`, `listing-navigable`) | ✅ | ✅ | ✅ |
| `MetricCard.lowerIsBetter`, `Stat.lowerIsBetter` (a metric that is good when it falls: the trend swaps its colour; .NET `LowerIsBetter`, Python `lower_is_better`) | ✅ | ✅ | ✅ |
| `MetricCard.timeframe` (the period a number covers, under the value; .NET `Timeframe`, Python `timeframe`) | ✅ | ✅ | ✅ |
| [Long-running tasks](/ux-patterns/long-running-jobs/): the ETA computed by the server from the progress it streams (corpus `conformance/progress/eta.json`) and re-attaching to a task after a reload (`_progress-tasks` / `_progress-resume`, a grace period before an unfollowed task is cancelled; `MATEU_PROGRESS_REATTACH_GRACE_SECONDS` everywhere) | ✅ | ✅ | ✅ |
| [Stored inbox + OS notifications](/ux-patterns/notification-inbox/) (`InboxStore` / .NET `IInboxStore` / Python `InboxStore`, in memory by default; `@App(inbox)`, `@App(osNotifications)` → `AppDto.osNotifications`) | ✅ | ✅ | ✅ |
| [Remote push to phones](/deploy/push-notifications/) (`PushSender` / `PushTokenStore` / `PushNotifications.send`, `_push-register` / `_push-unregister`, optional Expo sender → `AppDto.pushNotifications`) | ✅ | ✅ | ✅ |
| [Untrusted screens](/reference/agent-operability/) (a screen an agent authored renders through `__preview__` with `_untrusted: true`, every script-capable construct stripped; Java `UntrustedDefinition`, .NET `UntrustedDefinition`, Python `core/untrusted.py`; shared cases `conformance/untrusted/cases.json`) | ✅ | ✅ | ✅ |
| CRUD write gates: a forced write, New/Edit or `/new`·`/{id}/edit` the crud does not offer is refused (403) — `canCreate/canEdit/canDelete` (.NET `CanX`, Python `can_x()`), read-only, display toggles incl. a disabled Save and next | ✅ | ✅ | ✅ |
| Reflected listing columns: `@Priority`, `@ColumnWidth`, `@Line`, a column's `@Style` and its tooltip (case `listing-column-options`); `@Status(mappings)` and `@MappedValue` on listing rows (case `listing-mapped-values`) | ✅ | ✅ | ✅ |
| Frozen listing columns `@Frozen` / `@Frozen(FrozenEdge.END)`, moved to their edge (.NET `[Frozen]`, Python `Frozen()`; case `listing-frozen-columns`) | ✅ | ✅ | ✅ |
| CRUD fields `@GeneratedValue` (with a `ValueGenerator`: .NET `IValueGenerator`, Python the `GeneratedValue` generator argument) and `@EditableOnlyWhenCreating`; a generated id is not client-writable (cases `crud-generated-new`, `crud-generated-edit`) | ✅ | ✅ | ✅ |
| `@WizardLabels(back, next)` (case `wizard-labels`) | ✅ | ✅ | ✅ |
| An embedded island's own `data` (`ServerSideComponentDto.data`: its lookup labels and selector options; case `island-data`) | ✅ | ✅ | ✅ |
| Field and class decorations: `@OptionsLayout`, field `@Style`, `@DivStyle`, class `@Style`/`@CssClasses`, the `@Notice` field marker (case `field-decorations`); class-level `@Rule` and `@Validation` (.NET `[FormValidation]` — `[Validation]` clashes with `System.ComponentModel.DataAnnotations`; case `class-rules`) | ✅ | ✅ | ✅ |
| A route seed (`state:`, `defaultParams:`, `fixedParams:`) of a YAML field hidden from the caller (`eyesOnly:`/`access:`, in a page or a business component) is dropped before it reaches them (case `yaml-eyes-only`) | ✅ | ✅ | ✅ |
| Project settings: a warning at startup when the renderer served differs from `type: Project`'s `renderer:` (Java `ProjectRendererCheck`) | ✅ | ✅ | ✅ |

Import wizard on .NET/Python: same step flow (upload/paste → auto-mapped column grid with a
select-editable target-field cell → per-line validation report → typed import + result counts)
and the same CSV semantics (`,`/`;` autodetect, RFC-4180-ish quoting, data-URI uploads), on the
ports' `[Step(n)]` wizard machinery, and both ports now have the full flow (2026-10-10). On .NET the
validation step's forward button is the **Import** completion action, the result step is final (no
navigation, a re-sent back/next cannot import twice), steps are named Upload / Mapping / Validation /
Result, the heading defaults to `Import <Row>` and `TimeOnly`/`DateTimeOffset`/`Guid` columns
convert; its validation surface is DataAnnotations (`[Required]`, `[Range]`…). On Python the import
is the wizard's completion action (`@wizard_completion_action("Import")`, Java's `doImport`, then a
read-only result step) and its report checks `Required()`, `Min`/`Max`/`Length`/`Pattern` — the same
constraints that travel as client-side `validations` and are re-checked when a form is saved.

Smart-search filters on .NET/Python: the Crud entity's fields become the same filter widgets
(enums → multi-select IN, temporals → date ranges, `[RangeFilter]`/`RangeFilter()` numerics →
min–max), applied in-memory over `Fetch()` by default — same as Java's default repository — or
pushed to the database by overriding `Find`/`find`. Since 3.0 GA an override also receives the
range and multi-select conditions as typed criteria, like Java's `FilterCriterion` (.NET
`Crud<T>.Find(searchText, filters, criteria, pageable)`, Python `find(..., criteria=())`:
`between`/`gte`/`lte`/`in`); the older overloads keep working and get the raw state.

**Recent .NET/Python parity gains (2026-07-17)**: CRUD create/edit in a drawer
(`Crud<T>.EditInDrawer` virtual / `@edit_in_drawer` decorator — new and row clicks answer the
entity form inside a `Drawer` Add partial over the listing; cancel closes it; save persists and
answers `CloseModal` carrying the `mateu-crud:saved-in-drawer` event plus a `RunAction search`
command, so the listing refreshes in place with no navigation), the wizard RAIL progress style
(`[WizardProgress("rail")]` / `@wizard_progress("rail")` — the step form on the left, a sticky
right band with a big `current | total` counter over the vertical step list; `ProgressSteps`
carries `vertical` in all three backends), and — closing the day's last gap — the **fluent
`FormField` primitive** (a live field composed into any fluent tree, bound to componentState by
`fieldId`; with options it renders as a select) plus the `CollectionDetail` and `GeneralOverview`
archetypes built on it: tree-supplier views seed their scalar properties into `initialData` (so
search/selection round-trip) and emit an `AutoSave` trigger so typing/switching re-renders the
page in place.

**Recent .NET/Python parity gains (2026-07-11)**: inline CRUD editing
(`[InlineEditing]`/`@inline_editing` — editable columns with typed in-place editors +
the update-row action rebuilding and saving the row), lookup fields (`[Lookup]`/`Lookup()` →
combobox + remoteCoordinates, the handler answers `search-<field>` from the options supplier,
filtered and paged), Dialog/Drawer overlays returned from actions (Add partials on the initiator,
with `CloseModal`/`DispatchEvent` command factories carrying `{eventName, detail}`), `[Toc]`/`@toc`,
the full HeroSearch archetype (hero header + cards listing, starts empty), client-side rules
(`[Hidden(expr)]`/`[Disabled]` + `IRuleSupplier`/`RuleSupplier` → `ServerSideComponent.rules`),
grid form fields (list-of-rows properties → dataType `array` + stereotype `grid` + columns) with
`[OnRowSelected]`/`OnRowSelected()` injecting the clicked row into the handler method, and the
`[Zone]`/`@zones` + `[FoldedLayout]`/`@folded_layout` multi-column layouts. Earlier (2026-07-10):
CRUD search sorts and paginates; actions can return page banners, a `/route` or a UICommand.
Declarative listings (Java `Listing<Row>` + capabilities / Python `Listing[F, R]`) landed the same day with the
typed `DateRange`/`NumberRange`/`Set` filters, the `_from`/`_to` state assembly, and the
`Selector` contract on top: `@Searchable` fields open their selector listing in a modal
(`codesearch-<field>` → Dialog; row pick → value-changed/data-changed/close-modal-requested),
including TREE-shaped selectors (`gridLayout()` override → `"tree"`, rows carrying nested
`children` arrays). Semantic annotations and the AI chat landed too: .NET resolves composed
attributes transitively (`Meta.Find`, attributes decorating attribute classes) while in Python a
reusable `Annotated` alias needs no machinery at all; `[AI]`/`@ai` emit `sseUrl` and both manuals
document the SSE endpoint contract (POST `{message, sessionId, menuContext?}` → `data:` chunks).
The final gaps closed the same day: DB pushdown (`Find`/`find` override — one query with the real
total, the in-memory pipeline skipped), federation (`[RemoteMenu]`/`@remote_menu` federated menu
entries — the frontend fetches the remote menu itself — and the `MicroFrontend` island component),
and component adapters resolved as a documented idiom: both ports render plain classes
reflectively, so a thin wrapper view over the foreign object (fields exposing its data, an action
writing back) replaces Java's `ComponentAdapter` SPI — see "Adapting foreign classes" in each
manual. The four depth tails inside ✅ rows closed too: pre-existing `@Lookup`/`@Searchable`
values resolve their display label (`ILookupLabelSupplier`/`LookupLabelSupplier` →
`<fieldId>-label` partial data), grid form fields edit in place (`@InlineEditing` on the
property, rows binding back into the typed list), permission-driven field states
(`@EyesOnly`/`@ReadOnlyUnless`/`@DisabledUnless` against an adapter-supplied Identity), and the
full `@App(AUTO)` variant decision table (explicit wins; menu folders via `Group`/`group` →
TILES/HAMBURGER_MENU/MENU_ON_TOP; flat menus → TABS). (That closed the feature rows of the time;
the component adapters were later given a real SPI in both ports — `IComponentAdapter<T>` /
`ComponentAdapter`, 2026-10-10 — and what is still Java-only today is listed in
[What is still Java-only](#what-is-still-java-only).)

**2026-07-16 parity pass**: the front-office dogfooding wave (OfferCard toggle state, StatusItem
avatar, StatusList compact/frameless, Notice status/noIcon/content, `@Audience`) landed on all
three backends in the same commits; the two features that had slipped through Java-only — app
header actions with dropdown grouping (`AppActionsSupplier`) and `Anchor.target` — were ported the
same day (.NET `IAppActionsSupplier`/`Anchor { Target }`, Python `AppActionsSupplier`/`Anchor`),
each pinned by golden-JSON tests. (At the time the remaining Java-only rows were in-page
orchestration behaviors — embedded islands, inline-grid "+", wide-field auto-colspan —; the ports
closed them on 2026-10-10, below.)

**2026-07-17**: optimistic locking (`[Version]`/`Version()` — stale saves and inline row updates
answer the same reload/overwrite conflict dialog as Java, byte-identical texts; `_forceOverwrite`
adopts the stored version then bumps) and the notification inbox
(`INotificationsSupplier`/`NotificationsSupplier` → `AppMetadata.notificationsEnabled` +
`_notifications-list`/`_notifications-read` with ids list or `"all"`) landed on .NET and Python,
each pinned by golden-JSON tests mirroring the Java sync suites.

### What the ports closed (2026-10-10)

Both ports closed every server row above on 2026-10-10, each pinned by its own tests and the
wire by the hard conformance gate:

- **.NET**: `IRestSourceSupplier` proxy sources, the source and component catalogues,
  `layoutDelta:`, group actions and synthesized group summaries, wide-field auto-colspan, the
  inline-grid "+" row and the whole grid-field row editor, multi-state embedded islands, the
  `IComponentAdapter<T>` SPI, listing exports (the `IListingExporter` port) and the import wizard's completion action.
- **Python**: the same list (`RestSourceSupplier`, `@rest_source`/`sources.yaml`,
  `@business_component`/`ComponentRef`, `layoutDelta:`, `@group_action`, the grid row editor,
  embedded islands, `ComponentAdapter`, listing exports (the `ListingExporter` port), `@wizard_completion_action`), plus
  `Min`/`Max`/`Length` (formerly `Size`)/`Pattern` validation and class- and method-level `@eyes_only`.

Proxy mode for views assembled at runtime stays the SSRF-sensitive path on every server: the
endpoint is taken from what the server holds (the view's own declarations), never from the request.

The shared wire-conformance corpus is a HARD gate on Python: every case must match the Java golden
except an explicit, strictly-xfailed allow-list whose every entry is a defect of the golden itself
(today none: the Python, .NET and Java runners all run with empty allow-lists).

### What the ports closed for 3.0 GA

The documented gaps were closed for 3.0 instead of deferred, on both ports, each pinned by port
tests and — where it changes the wire — by a conformance case Java, .NET and Python match exactly:

- **Wire component types**: the 24 that were Java-only — `BoardLayout` (+ `BoardLayoutRow`,
  `BoardLayoutItem`), `CarouselLayout`, `Chat`, `Container`, `ContextMenu`, `CookieConsent`,
  `Directory` (the C# record is `DirectoryMenu`: `System.IO.Directory` is in every project's implicit
  usings), `FormEditor`, `FormItem`, `FormSubSection`, `FullWidth`, `Grid` (+ `GridColumn`,
  `GridGroupColumn`), `MasterDetailLayout`, `MenuBar`, `MessageInput`, `MessageList`, `NotFound`,
  `Scroller`, `VirtualList`, `Workflow` (case `more-components`). The ports' registries now carry
  every type a server produces.
- **YAML**: `template:` page templates, `type: AppShell` definitions (incl. `backLink`, `pageTitle`, a
  `RemoteMenu`'s `shellLabel`/`routePrefix`), a listing's `rowRoute`, the `ContentSlot` type, a
  definition's `actions:`, `triggers:` and proxied listing/select sources.
- **Static bundles**: `python -m mateu_ui.bundle` and `dotnet mateu-bundle`, held to the Java golden
  `conformance/bundle`.
- **Orchestrators**: `EditableView`, `AutoEditableView`, `MasterDetailView`, class-level `@AutoSave`,
  `@ViewToolbarButton`, `GeneralOverview.recordLabel`, `HeroSearch` with a separate filters type
  (.NET `HeroSearch<TFilters, TRow>`, Python `HeroSearchListing[F, R]`), `@App(backLink)`.
- **Authoring**: `@MainFilter`, `@HiddenIn*`, `@Section(sticky, columns, style)`, the `@Action` knobs
  (`sse`, `background`, confirmation texts, `href`, `js`, `customEvent` — .NET `[ActionOptions]`,
  Python `@action_options`; a bare `[Action]`/`@action` method is now advertised like Java's, case
  `action-extras`), Python's class-level `read_only_unless`, `@Inline` nested data-object forms, page
  breadcrumbs (`@NoBreadcrumbs`, declared trails), the fluent listing's grid options (case
  `fluent-crudl-options`) and a grid field's row detail (.NET `[Details]` + `[DetailForm]`, Python
  `Details()`; case `grid-field-detail`), .NET length/pattern validation.
- **Bulk actions and streamed completions**: list-toolbar (bulk) buttons take `[Toolbar]`/`@toolbar`
  style, colour, size, order and separator and `[ActionOptions]`/`@action_options` confirmation texts
  (cases `bulk-actions`, `bulk-actions-listing`); a wizard's completion can stream a task (Python a
  `LongTaskRun` from `@wizard_completion_action`, .NET `Wizard.StreamedCompletion()`): progress over
  SSE, then the result step, an error stays on the step.
- **Runtime**: `MicroFrontend.chrome` + `embeddedChrome`, typed filter criteria, a route's
  `fixedParams` on the proxied leg, `Dialog` placement, lookup labels on editable-view pages; .NET
  renders a component-typed view property (it used to be a junk field) and Python no longer drops
  the fields of a user class named like a framework base (`Crud`, `Wizard`…).

### What is still Java-only

Measured against the generated [wire schema](/reference/wire-specification/#the-machine-readable-schemas).
The renderers handle all of these; it is the PORTS that cannot produce them.

**Wire component types.** None: since 3.0 GA the .NET and Python registries carry all 114 types a
server produces.

#### Envelope members

Members of a type the ports DO emit that a port never sets: none. Every member Java sets from a
declaration is set by both ports too. (Members that Java
itself never emits — `ActionDto.modalStyle`, `FormFieldDto.bold`/`rightAligned`/
`observed`/`badges`, `AppDto.icon`/`welcomeMessage`/`apps`/`home`, `PageDto.status`/`icon`, `CrudlDto.child`/`showCards`/
`selectionListened`/`hasActionOnSelectedRow`/`multipleRowSelectionEnabled`,
`ServerSideComponentDto.containerId`, a reflected listing's `GridColumnDto.frozen`/`frozenToEnd`/
`sortingProperty`/`filterable`/`cssClasses` (only the fluent `Grid` sets those, in all three) and
`FormFieldDto.cssClasses` from a field's `@CssClasses` — are not listed: no server sets them from a
declaration Java has.)

Since 3.0 GA the fluent listing (Java `Listing`, .NET/Python `ListingComponent`, YAML
`type: Listing`) carries every grid option in both ports — listing type, toolbar, size, initial
page, header/footer/pre-search, row detail path + button, lazy column rendering, lazy loading,
infinite scrolling, grid cell colours, row-selection action, content height, search switches,
filters layout, grouping + group actions, row tones, drag type, row selection (case
`fluent-crudl-options`) — and a grid field's row detail is in both (.NET `[Details]` on the row
property + `[DetailForm(...)]`, Python `Details()` + `DetailForm(...)`; case `grid-field-detail`).
A fluent listing's `triggers` are not on the wire in Java either.

#### Authoring

Declarations Java has and the ports do not (beyond the [port idioms](#port-idioms-same-wire-different-declaration)):
none. The last ones — `@WizardLayout` ACCORDION / ACCUMULATIVE, `@FoldoutDetail` with
`@Section(panelWidth)`, `@SplitCrud`, `WidgetSupplier`, `Auditable` and the .NET `ColspanSupplier` /
`StereotypeSupplier` — reached both ports in 3.0, each pinned by a conformance case.

The 2026-11-10 parity review had closed the rest of this list in both ports (page avatar/header/footer
and their suppliers, `@Tab(shortcut)`, reflected column options, `@GeneratedValue`/
`@EditableOnlyWhenCreating`, `@WizardLabels`, island `data`, app FABs and `@Fab(buttonStyle)`,
`@MappedValue`/`@Status(mappings)`, `@OptionsLayout`, field and class styles, the `@Notice` marker,
class-level `@Rule`/`@Validation`, Python's banner options, the project renderer warning,
`OverlineSupplier`/`TitlePlaceholderSupplier`, `ValueGenerator`), each pinned by a conformance case
(see the server table above); the remaining suppliers are triaged in the port idioms.

The bundle goals `mateu-bundle:openapi` / `server` stay Java build goals: they derive a contract and
a Spring Boot server module, which is Java tooling, not UI — a port's bundle can be fed to them
(`from=bundle`).

### The conformance gate

`conformance/cases/*` (first loads and second requests — an action's messages and
commands, an overlay, a rejected save, an error-boundary answer, a wizard's second step, a CRUD's
search and new/edit/view forms) must match EXACTLY in Java, .NET and Python, with empty allow-lists.
It pins what the ports DO produce; the gaps above are the part of the wire it cannot pin until a
port emits it.

### Port idioms: same wire, different declaration

The three servers emit the same wire; they do not always declare it the same way. The differences
below are **deliberate port idioms** — each language declares the concept the way its developers
expect, and the wire (pinned by the conformance corpus) is identical. They are documented here
rather than converged, because converging would rename stable port API for no change on screen. The
last column says where the review (3.0-alpha.412) did converge, and why.

| Concept | Java | .NET | Python | Decision |
|---|---|---|---|---|
| Menu entries | `@Menu` on a **field** whose type is the target page (`Menu` / `RouteLink` records for submenus and links) | `[MenuItem]` / `[MenuGroup("A/B")]` on **methods** returning the target | `@menu_item` / `@menu_group` on methods | Idiom. A C# property / Python attribute typed as the page would be bound and serialised as form state; a method is the natural "go there" declaration. Same `MenuOptionDto` tree on the wire. |
| Header KPI | `@KPI` (no argument; the label comes from the field / `@Label`) on a field or method | `[Kpi("Title")]` (title required) on a property or method | `kpi("Title")` — one lowercase class used both as a method decorator and as an `Annotated[...]` marker | Idiom. The ports carry the label in the declaration because they have no per-member `@Label` on methods; same `KPIDto`. |
| Wizard steps | `WizardStep` **fields** of a `Wizard`, in declaration order | `[Step(n)]` on the wizard's properties (1-based) | `Step(n)` marker in `Annotated[...]` | Idiom: named steps in Java, numbered steps in the ports. A step's title (the progress bar's text, the steps/rail bullets) is the step field's label in Java and the `StepTitle(n)` / `step_title(n)` override in the ports. Python's top-level `Step` is that marker; the `ProgressSteps` item (Java/.NET `Step` record) is `mateu_ui.uidl.components.ProgressStep` (the old `components.Step` is deprecated). |
| Wizard completion | `@WizardCompletionAction(label, availableFromStep = "stepField")` on a method — the button dispatches the method's name | override `CompletionActionLabel` + `OnNext`, `CompletionAvailableFromStep` (`int?`); the button dispatches `CompletionActionId` (default `next`; set it to Java's method name for an identical wire) | `@wizard_completion_action(label, available_from_step=n)` — the button dispatches the method's name, camelCased | Idiom. `availableFromStep` names a step **field** in Java and a step **number** in the ports, because that is how each one names its steps. |
| Wizard branching | override `stepApplies(String stepFieldName)` | override `StepApplies(int step)` | override `step_applies(step: int)` | Idiom (a step field in Java, a step number in the ports); same semantics everywhere: a step that does not apply is skipped by Next and Back, left out of the progress, and when the penultimate step does not apply the completion moves to the last step that does (ports since 2026-11-08). |
| Wizard progress style | `@WizardProgress(WizardProgressStyle.STEPS)` (enum) | `[WizardProgress("steps")]` | `@wizard_progress("steps")` | Idiom (a string where Java has an enum); values `bar` / `steps` / `rail` everywhere. |
| Wizard layout | `@WizardLayout(WizardLayoutMode.ACCORDION)` (enum) | `[WizardLayout("accordion")]` | `@wizard_layout("accordion")` | Idiom (a string where Java has an enum); values `steps` / `accumulative` / `accordion` everywhere. Java refuses two steps declaring the same field name (they would share one flattened state key); in the ports every step's fields live on the wizard itself, so the clash cannot be written. |
| Edit in a drawer | override `Crud.editInDrawer()` | override the `EditInDrawer` property | `@edit_in_drawer` class decorator | Idiom. |
| Foldout detail view | `@FoldoutDetail(overview, folded, orientation)` + `@Section(panelWidth = PanelWidth.WIDE)` | `[FoldoutDetail(Overview = […], Folded = […], Orientation = "vertical")]` + `[Section(PanelWidth = PanelWidth.Wide)]` | `@foldout_detail(overview=[…], folded=[…], orientation="vertical")` + `Section(panel_width=PanelWidth.WIDE)` | Idiom; same `FoldoutLayout` on the record's read view (a crud's view page, an editable view in view mode), pinned by case `foldout-detail`. |
| Split crud | `@SplitCrud` — the crud mediator's content area is split: list left, form right | `[SplitCrud]` | `@split_crud` | **Different shape, same experience.** Java splits its crud MEDIATOR (and a `@SplitCrud` capability listing opens the record beside the list in every backend); the ports have no mediator, so the form opens in a MODELESS edit-in-drawer beside the listing (both usable at once). Everywhere: no Cancel on the creation form, no Back to list on the view, the listing refreshes after a save. Not in the corpus (the wires differ by construction); covered by each port's tests. |
| Action timeout / idempotency / busy label / shortcut | attributes of `@Action(timeoutMillis, idempotent, busyLabel, shortcut)` | `[ActionOptions(TimeoutMillis, Idempotent, BusyLabel)]`, `[Shortcut("ctrl+s")]` | `@action_options(timeout_millis, idempotent, busy_label)`, `@shortcut("ctrl+s")` | Idiom: the ports have no `@Action` equivalent, so each knob is its own composable attribute / decorator. |
| Toast variants | `NotificationVariant { success, warning, error, primary, contrast }` | `MessageVariant { Success, Info, Warning, Error, Contrast }` | `MessageVariant` (same as .NET) | Idiom; each maps to the wire's variant string. |
| Length constraint | Bean Validation `@Size(min, max)` | — (not ported: `[Size]` is the sizing intent) | `Length(min=, max=)` | **Converged (3.0-alpha.412)**: Python's `Size` is now `Length`, because in Java and .NET `Size` is a component's *sizing intent* — the same name meaning two things across ports was a real trap. The old `Size` name was removed for 3.0.0. |
| View-level permission | `@EyesOnly(permissions = …)` on the class | `[EyesOnly(Permissions = …)]` | `@eyes_only(permissions=[…])` | **Converged**: the same check in the three backends (the view and its actions refused with 403, the menu entries leading to it hidden). It covers that class only, not the other pages of a UI nor the forms and lists it shows; classes nested in it inherit it in Java and not in .NET or Python, and classes that extend it inherit it in .NET and Python and not in Java. In YAML, `access:` on a route also covers its nested routes in the four backends ([Permissions in YAML](/define/yaml/permissions/)). See [Give permissions](/deploy/sign-in/#give-permissions). |
| Code-authored routes and shells | `RouteEntrySupplier`, `AppSupplier`, `MenuSupplier`, `AppShell` in `mateu-uidl` | `IRouteEntrySupplier`, `IAppSupplier`, `IMenuSupplier`, `AppShell`, `RouteEntry` — **in the `Mateu.Uidl` package since 3.0-alpha.412** (they used to live in `Mateu.Core`) | `RouteEntrySupplier`, `AppSupplier`, `MenuSupplier`, `AppShell` in `mateu_ui.uidl` | **Converged** on the package: a UI-only .NET module can author routes and shells referencing just `Mateu.Uidl`. Their full names stay `Mateu.Core.*` and `Mateu.Core` type-forwards them, so existing code and binaries keep working (a same-named copy in the `Mateu.Uidl` namespace would make every file importing both namespaces ambiguous). |
| Global inference switches | `mateu.layout.inference.enabled` / `mateu.page.inference.enabled` (system property or `MATEU_…` env var) | AppContext switches `Mateu.LayoutInference.Enabled` / `Mateu.PageInference.Enabled` | env vars `MATEU_LAYOUT_INFERENCE_ENABLED` / `MATEU_PAGE_INFERENCE_ENABLED` | **Converged (3.0-alpha.412)** on one name and one polarity per switch; the old names keep working with a warning. See [Layout inference](/ux-patterns/layout-inference/#global-switches). |
| CollectionDetail composition | a reflected form whose detail is an embedded island (its own `ServerSide` component, round-tripping alone) | a `VerticalLayout` + `ResponsiveGrid` tree built by the archetype | same as .NET | Idiom (2026-10-17 decision). Same screen, same actions (`selectCollectionItem`, `filterCollection`); the ports have no island machinery and nothing on screen needs one. Not a conformance case. |
| Crud create/edit form actions | the form's Save/Cancel bubble to the crud MEDIATOR above it (the form advertises `*`) | the form advertises and answers `create`/`save`/`cancel-*` itself | same as .NET | Idiom. The ports have no mediator component above the form; the buttons, labels and outcome are identical. |
| Wizard action advertising | a `*` catch-all (the wizard mediator claims every action) | `next` / `back` / `skip` / the completion action, listed | same as .NET | Idiom; the web client dispatches the same ids either way. |
| CRUD detail navigation off | `@NotNavigable` | don't implement `INavigable`, or `CanView => false` | don't implement `Navigable`, or `display()` | Idiom: the capability is declared by implementing it. |
| No injected CRUD navigation | `@NoCrudNavigation` | — | — | Not applicable: the ports never inject CRUD navigation into an overridden sub-screen. |
| Page and field suppliers (`TitleSupplier`, `SubtitleSupplier`, `ToneSupplier` (case `tones`), `PageTitleSupplier`, `BannerSupplier`, `HeaderBadgesSupplier`, `ToolbarSupplier`, `ButtonsSupplier`, `PageWidthSupplier`, `CommandSupplier`; `LabelSupplier`, `DescriptionSupplier`, `StyleSupplier`, `StereotypeSupplier`, `ColspanSupplier`, `DisabledSupplier`, `RequiredSupplier`, `ReadOnlySupplier`, `VisibilitySupplier`) | `(memberName, HttpRequest)` / `(HttpRequest)` methods | `I…Supplier` interfaces taking the PROPERTY name (`nameof(Email)`); `Stereotype` answers a wire name (`"textarea"`), `Commands()` returns `UICommandDto`s | `…Supplier` base classes taking the attribute name (`field_name`), no request argument (it is in a ContextVar); `stereotype` answers a wire name | **Converged (2026-12-06)**: same precedence (each supplier wins over its annotation; `@PageWidth` on the class wins over the supplier), same wire (cases `page-suppliers`, `page-title`, `field-suppliers`). `@PageTitle` is `[PageTitle]` / `@page_title`. |
| After-hydration hooks | `Hydratable.hydrate(rq)` then `PostHydrationHandler.onHydrated(rq)` | `IHydratable.Hydrate()` then `IPostHydrationHandler.OnHydrated()` | `Hydratable.hydrate()` then `PostHydrationHandler.on_hydrated()` | **Converged (2026-12-06)**: both run right after the state is bound, in that order. |
| Class-level validation | `@Validation` | `[FormValidation]` | `@validation(...)` | Name only: `[Validation]` clashes with `System.ComponentModel.DataAnnotations`. |
| Component route of the root (`""`) | `_empty` | `_empty` | `_empty` | Not a divergence: the three servers answer the mount root's component route as `_empty` (the conformance goldens carry it and the runners compare it as written — none equates the two spellings). A request may name the root either way, and every renderer accepts both. |

### TypeScript (preview)

A fourth server, [TypeScript / Node](/typescript-user-manual/) (`@mateu-io/server`, `backend/typescript`),
emits the same wire and runs the same conformance corpus. It is a **preview**: it is not a column of
the table above yet. What it supports today: forms (sections, tabs, zones, field types, stereotypes,
validation on both legs, client rules, nested and inline forms, grid fields); actions with their
messages, commands, drawers and dialogs, `@action` options and the error boundary; page decorations
(subtitle, overline, banners, badges, KPIs, FABs, timestamp, peer navigation, toolbar, triggers,
auto save, compact, TOC); `Crud` (list / view / edit / new / save / delete, in-memory search, filters,
sort and paging, bulk and record-view buttons, hidden-in surfaces); capability listings; app shells
and menus (declared or built in code, context selectors, header actions, app FABs, back link); the
security defaults (CORS off, strict actions, `eyesOnly` / `readOnlyUnless` / `disabledUnless`
against the identity the host authenticated); `X-Mateu-Build`; serving a renderer jar with gzipped
assets; adapters for node:http, Express, Fastify, Hono and Web `fetch`; wizards and the page
archetypes — Dashboard, Welcome, CollectionDetail, Foldout (and `@foldoutDetail` record pages),
ItemOverview, GeneralOverview (record switcher, info panel, `?record=` in the URL), TodoList,
CalendarPage (month/week/day views, day cells, event and day clicks), SmartSearchPage, HeroSearch /
HeroSearchListing, GanttPage, DataManagement (docked end/bottom panels) and the CSV ImportWizard —
page inference (a plain class with MetricCard fields composes a dashboard, one made only of buttons
and presentational components a welcome landing; `@autoPage(false)` /
`MATEU_PAGE_INFERENCE_ENABLED=false` opt out) and the long tail of fluent components; routed tabs, route chains
authored in code, feature flags, back-link chains and `@subresource` sub-listings; `specs/ui` (mounts,
`routes.yaml`, YAML pages with actions/triggers/partials/business components, field types, page
templates, `type: AppShell` shells), the REST source catalogue with environments and the
`__restfetch__` / `_appsource` proxy; the page and field suppliers (`@pageTitle` too), the wizard's
accordion / accumulative layouts, every member of a code `AppShell`, header widgets (`@widget` fields
or a `widgets()` supplier), `@logo` / `@favicon` / `@drawerClosed`, and the audit trail (a view
answering `history(...)`); long-running `LongTask`s with progress, ETA (corpus
`progress/eta.json`), cancel and reattach over SSE; live header values and the idle keep-alive; the
OpenTelemetry span and metrics (optional `@opentelemetry/api`) and audit listeners; idempotency keys
(`Idempotency-Key`, `offline: "queue"`), file uploads through a `FileStorage` (tickets,
`/mateu/v3/upload`, `/upload/target`); record presence; the MCP endpoint (operate, the authoring plane with
`__validate__` / `__preview__` and `mateu_save_spec`, untrusted previews, and live UI push over a
streamed `_agent-channel`), matching `conformance/mcp` and `conformance/untrusted` exactly; micro frontends resolved in the server (registered remotes,
budget and cancellation, identity strategies, the fragment cache both sides, content slots with
their keys checked at registration, embedded chrome). The mobile UI manifest
(`GET …/mateu/v3/manifest`, `@mobileApp`, `@app({ mobileQr })`), every page as a Progressive Web App
(the same manifest bytes, worker, registration script and icons as the other servers), the sign-in
providers (the manifest's `auth` and `<meta name="mateu-auth">`, all of `conformance/client/sign-in.json`
byte for byte), the public base path (`MATEU_PUBLIC_BASE_PATH`, a trusted `X-Forwarded-Prefix`) and
the public test harness (`@mateu-io/server/testing`); CSV / Excel / PDF export of lists (PDF and Excel through a
`ListingExporter`), documents and single-use downloads (`Document`, the `DocumentRenderer` contract), `@dragRows`
and `DropZone`, wizard drafts, saved views kept on the server, REST sources declared in code, `@splitCrud`,
`@linkTo`, `@groupAction`, remote menus in code, remote push to phones and live inbox delivery, step-up
authentication (`@stepUp`, sources with `stepUp`), the context selector search and development live reload
(`liveReload` / `MATEU_DEV`, off by default). It matches the whole conformance corpus. Not yet: the
offline sync protocol (the bundle exporter is Java-only).

Port idiom (TypeScript): a supplier is a METHOD the view declares, found on the instance (the
interfaces in `suppliers.ts` are for the compiler only), with no request argument
(`currentRequest()` carries it). Field suppliers answer through `…Of(fieldName)` — `labelOf`,
`descriptionOf`, `styleOf`, `stereotypeOf`, `colspanOf` — and `isDisabled` / `isRequired` /
`isReadOnly` / `isHidden`, because a bare `label(field)` would collide with a lookup's
`label(field, id)` and `style()` with a component tree's. `Auditable` likewise: a view is audited by
declaring `history(searchText, filters, pageable)`.

### Rust (preview)

A fifth server, [Rust](/rust-user-manual/) (crate `mateu`, `backend/rust`), emits the same wire and
runs the same conformance corpus: every case passes except the six of the parts that load later
(`deferred-*`), which are pending. It is a **preview**: it is not a column of the table above yet.
What it supports today: forms (sections, tabs, zones, field types, validation on both legs, nested and
inline forms, grid fields); actions with their messages, commands, drawers and dialogs; page
decorations (subtitle, banners, badges, KPIs, FABs, toolbar, triggers); `Crud` and capability
listings, lists inside a page, routed tabs and the audit trail; the date matrix; app shells and menus;
wizards, editable views, foldouts, collections with their detail and dashboards; pages, routes, menus
and data sources written in YAML, with the REST proxy (the application gives the HTTP client); the
security defaults (CORS off, only declared actions run, `eyes_only` / `read_only_unless` /
`disabled_unless` against the identity the host authenticated); the inbox and the global search of an
app; file uploads to a storage; `Idempotency-Key`; live updates and record presence; list exports,
documents answered by actions, drop zones, wizard drafts, saved views on the server, REST sources
declared in code, split CRUDs, group actions, remote menus the browser resolves, push to phones and
step-up authentication; an axum adapter.
Not yet: MCP, micro frontends, the static bundle exporter, server-side sign-in, offline data and
screens, the test harness, parts that load later, long-running tasks with progress, the PWA / mobile
manifest and observability. YAML definitions are read once, at start-up, unless live reload is on.

Port idiom (Rust): a screen is a struct read by macros at compile time; what it decides while it runs
is a trait it implements (`Page`, `Crud`, `List`, `Wizard`, `EditableView`, `CollectionDetail`), and
routes with tabs are `Route` values given to the builder.

## Renderers

Every renderer speaks the same wire; the depth of widget support varies. Each one is gated in CI
against the generated `wire-schema.json` on the 114 produced component types: web (the libs/mateu dispatch test, plus a `RENDERERS` map typed
exhaustively over the wire's types, so a missing renderer does not compile), React Native,
IntelliJ and Redwood. The gates exercise the real dispatcher or projection with a minimal component
of each type and fail on a placeholder — not a string match on the source.

**GitHub Primer, SAP Fiori and Salesforce Lightning** (web, preview since 3.0.8) are not columns
here: they share one set of React views over the React Native core, so they draw the whole wire
catalogue between them, gated by the same exhaustive wire-type test, and each passes the Core,
Standard and Full conformance fixtures. What one of them does not draw yet is listed under "Known
gaps" on its page: [Primer](/design-systems/github-primer/), [SAP Fiori](/design-systems/sap-fiori/),
[Salesforce Lightning](/design-systems/salesforce-lightning/).

| Feature | Vaadin (web) | Redwood (web) | IntelliJ plugin | React Native |
|---|---|---|---|---|
| `Code` under review (`notes`, `sideBySide`, several lines with Shift) | ✅ | — (the code and its difference together, one line at a time) | — (no `Code` yet) | — (as Redwood) |
| Forms, CRUD, navigation | ✅ | ✅ | ✅ | ✅ |
| Redwood pattern gaps (2026-10-10): header record/context switcher, `Announce`, hero tone, foldout `summary-N`, crud `preSearch`, a `Drawer` re-sent with an open drawer's id refreshing in place | ✅ shared DS-neutral elements | ✅ oj-sp header data switcher, `dark-<tone>` banner, `oj-sp-foldout-panel` summary slot | ✅ combo + speed search | ✅ bottom-sheet switcher |
| Smart-search filter bar (chips, ranges, multi-select) | ✅ | ✅ | ✅ (native panel) | ✅ panel (ranges, multi-select, date pickers) |
| Sorting, cards/list/tree layouts, empty states | ✅ | ✅ | ✅ (tree = JTree; cards/list adapt to the table) | ✅ |
| A listing's `rowRoute` that resolves to a whole URL (`${row.imageLarge}`, `https://…`) opens outside the app — only http(s)/mailto/tel | ✅ new tab | ✅ new tab | ✅ system browser | ✅ system browser |
| Inline editing (@InlineEditing, update-row) | ✅ | ✅ | ✅ (row form) | ✅ (row form) |
| A form's list of few plain columns edited in its rows by default ("+" focuses the new row, errors in the cell, Enter/Escape, stacked rows on a phone) | ✅ | ✅ | ✅ (in-cell editors; errors come from the server) | ➖ keeps its row form (no in-row editor) |
| Date picker | ✅ | ✅ | ✅ (calendar popup) | ✅ (own calendar) |
| Remote lookup select (@Lookup / searchable) | ✅ | ✅ | ✅ | ✅ |
| Full field-stereotype set (radio, multiSelect, slider, stepper, stars, color, image upload, money, markdown…) | ✅ | ✅ radio, multi-select, checkboxes, toggle, number (`oj-input-number`), money/`Amount` (`oj-sp-input-currency`), email/link (`oj-sp-input-email`/`-url`), textarea, dates, lookups, file/image/signature/photo, slider (`oj-slider`), stars (`oj-rating-gauge`), color, rich text (Spectra `oj-sp-input-rich-text-2`, CKEditor-based: HTML, legacy Quill Delta read), markdown/html read-only | ✅ | ✅ |
| Client-side rules (visible/disabled/state) + \${...} interpolation | ✅ | ✅ CSP-safe engine (visible/disabled/required/value + `OnValueChange`) on every surface: the page, embedded islands and the open drawer/dialog | ✅ (shared engine) | ✅ (no-eval engine) |
| Page banners (@Banner + action-returned) | ✅ | ✅ | ✅ | ✅ |
| FABs, header badges, KPIs, charts | ✅ | ✅ header badges, KPIs, `MetricCard`/`Scoreboard` tiles and charts on any page (`oj-chart`: bar, line, area, pie, doughnut, polar, funnel, several series); page and app `@Fab`s stacked above the shell FAB | ✅ (FABs as header buttons) | ✅ |
| @AutoSave / @SubscribeTo scopes / @OnRowSelected | ✅ | ✅ (also inside embedded islands: their triggers, autosave and row selection run against the island) | ✅ | ✅ |
| Periodic refresh (`OnLoad` with `timeoutMillis` + `OnSuccess` loop, `background`) | ✅ | ✅ (stops when the screen changes) | ✅ (stops when the view changes or its tab closes) | ✅ (stops when the screen changes or unmounts) |
| Keyboard shortcuts (`@Action(shortcut)`, `@Tab(shortcut)`) + access keys mode (`@App(accessKeys)`: hold Alt, Alt+letter) | ✅ | ✅ | ✅ (Swing mnemonics) | 🟡 shortcuts on the web build (react-native-web); none on iOS/Android, which give an Expo app no key events; no access keys mode |
| "Open on mobile" (`mobileQr`: a header button whose dialog shows the QR of the `mateu.io/add` link, a link instead on a phone) | ✅ | ✅ | N/A (desktop IDE) | N/A (it is the app) |
| Hover details (`Popover` with `trigger = hover`, `@Tooltip("otherField")` on listing cells) | ✅ | ✅ (shared `oj-popup`) | ✅ | 🟡 press / long-press (no hover on touch) |
| Drag rows to a destination (`@DragRows` + `DropZone`: origin and destination in one action) | ✅ | ✅ (`oj-table` dnd) | ✅ | ✅ long press lifts the row (or the selection it is in) onto a zone; "Move to…" picker for a screen reader |
| AI chat (sseUrl) / theme toggle | ✅ | ✅ AI chat at parity with the web panel (header button + left drawer: streaming, agent progress and tool steps, token usage, markdown answers with in-app links, screen context + projection, `mcpUrl`, `@AI(upload)` attachments, local agent, dictation, wide mode, `render-screen`/navigation events); light only: `@App(themeToggle)` is ignored (no switch) and neither a stored dark choice nor the OS preference applies | ✅ chat (theme = the IDE's own) | ✅ |
| [Live UI push](/reference/agent-operability/#drive-a-live-ui) (`@App` `agentPush`: "Connect AI" pairing dialog, the `_agent-channel` stream, agent status, pushed screens/navigation/events) | ✅ | ✅ | ✅ | ✅ |
| App context selector | ✅ | ✅ | ✅ (navigator combos) | ✅ |
| — searchable picker w/ remote search | ✅ | ✅ | ✅ (`@AppContext` with more than 7 options: search box, `_appcontext-search-<field>`) | ✅ |
| Signature capture | ✅ canvas | ✅ canvas (own element: JET has no signature pad) | ✅ mouse canvas | ✅ svg + view-shot |
| Photo capture | ✅ getUserMedia | ✅ | 🟡 file picker (no pure-Java camera library: every one ships native code) | ✅ expo-camera |
| Tree select dropdown | ✅ | ✅ | ✅ (JTree popup) | ✅ |
| Tree lookup selector (dialog) | ✅ | ✅ | ✅ (tree layout) | ✅ (tree layout) |
| Custom components (`registerCustomComponent`; unknown → visible placeholder) — the per-renderer escape hatch, each renderer with its own registry + graceful degradation (placeholder + slotted children) | ✅ | ✅ registry (`bridge.registerCustomComponent(name, mount)`) + placeholder and slotted children | ✅ registry (`CustomComponentRegistry.register`) + placeholder and slotted children | ✅ registry (`registerCustomComponent`) + placeholder and slotted children |
| Dashboards, Gantt, foldouts, skeletons | ✅ | ✅ foldouts (`oj-sp-foldout-layout`, an `open=false` panel starts as a strip the layout's selection unfolds; collapsible panels inside a tab), dashboards (KPI band, tiles by `colSpan`, `oj-chart`), `Gantt` and `PlanningBoard` on `oj-gantt`, `Skeleton` | ✅ | ✅ |
| High-level UX components (Kanban, Timeline, Stat, Calendar… + the front-office set) | ✅ | ✅ every type — Oracle components where they exist (oj-chart funnel, oj-avatar, oj-action-card, oj-rating-gauge, oj-checkboxset, oj-menu-button, oj-collapsible, oj-dialog…), Redwood-token atoms where JET has none (board, timeline, heatmap, org outline, BPMN); see the coverage table below | ✅ | ✅ |
| App header actions (buttons + dropdown groups) | ✅ | ✅ | — (sidebar shell, no top bar) | 🟡 in an embedded app's bar (a `MicroFrontend` or island answering an `App`: its context selectors, header actions and bell above its content); a full-screen app has a drawer shell, no top bar |
| Bulk row selection + selection-required toolbar actions | ✅ | ✅ | ✅ (native multi-select) | ✅ (checkbox column) |
| Saved views (named filter sets, default view) | ✅ | ✅ | ✅ (Views menu: apply/save/default/delete, persisted) | ✅ apply/save/default/delete (persisted on the device per UI, route and listing) |
| Column chooser (per-user show/hide/reorder) | ✅ | ✅ | ✅ (header menu show/hide + native drag-reorder, persisted) | ✅ show/hide + ↑/↓ reorder (persisted on the device per UI, route and listing) |
| Listing totals footer + group subtotal rows | ✅ | ✅ | ✅ | ✅ |
| Column groups (`GridGroupColumn`: a header spanning several columns, in a `Grid`, a listing or a grid field) | ✅ `vaadin-grid-column-group` | ✅ flattened, the group label prefixing its columns (`Occupancy · Adults`: `oj-table` has no grouped headers) | ✅ flattened, `Group · Column` headers (a Swing header is flat) | ✅ a group header row over its columns |
| Notification bell (inbox, unread count) | ✅ | ✅ (header bell + `oj-popup` with an `oj-list-view`) | ✅ (sidebar popup with the All / Unread / Resolved filters and category groups) | ✅ (drawer row) |
| Undoable toasts (Undo button) | ✅ | ✅ (JET `oj-message` with the Undo `oj-button` in its detail slot — `oj-sp-messages-toast` has no actions) | ✅ (balloon action) | ✅ (toast button) |
| Entity search (GlobalSearchSupplier: ⌘K palette / search box) | ✅ palette | ✅ the Ask palette: destinations + GlobalSearchSupplier entity results by category | ✅ sidebar search | ✅ drawer search |
| Planning board (tape chart) | ✅ drag+select | ✅ `oj-gantt`: move, resize, double click, range selection, hover summary | ✅ drag+select (MouseListener + pure PlanningDrag) | ✅ drag+select (PanResponder + pure planningDrag) |
| Session-expiry re-auth + retry (`onSessionExpired`) | ✅ | ✅ | ✅ (SessionGuard, sync re-auth) | ✅ (sessionGuard, retry once) |
| Card menus (`@Menu(display = cards)`: a group opening as a panel of cards) | ✅ | ✅ (`oj-popup`) | ✅ | ✅ |
| Action panel ("I want to…": categorised actions, show more, hide unpopulated, shortcut) | ✅ | ✅ (`oj-dialog` + `oj-switch`) | ✅ (dialog; IDE keymap wins on a shared shortcut) | ✅ (modal; its shortcut works on the web build) |
| Matrix grid (rows × dates, collapsible sections, link cells, in-place editing) | ✅ | ✅ (`oj-data-grid`) | ✅ (`JBTable` + row header) | ✅ |
| Compare and merge records (`RecordMerge`) | ✅ | ✅ | ✅ (Swing grid, a button group per row) | ✅ (one card per field) |
| App shortcuts (`@AppShortcut`), `?` list, quick-launch codes | ✅ (⌘K palette + command center) | ✅ (Ask palette) | ✅ (view key bindings, dialog, "Go to code…") | 🟡 codes (drawer field); the keys on the web build only |
| Live header values + `liveUpdates` stream (one per browser, tabs share it) | ✅ | ✅ | ✅ (navigator; one stream per session) | ✅ (drawer; foreground only, `expo/fetch`) |
| Idle-session warning (countdown, stay / sign out, activity shared across tabs) | ✅ | ✅ | ✅ (IDE activity; one session) | ✅ (touches; background counts as idle) |
| Row tones (`@RowStatus`) | ✅ | ✅ | — | — |
| Embedded chrome of a `MicroFrontend` (`chrome` NONE/COMPACT/PAGE: the island sends `embeddedChrome` and drops its own title/favicon/history commands and header) | ✅ | ✅ | ✅ | ✅ |
| A route clicked inside a `MicroFrontend` of ANOTHER mount of the same app is that mount's (a browser load of it) | ✅ | ✅ | — (not checked; resolved against the host) | — (resolved against the host: "Page not found") |
| Banner close button and timeout (`@Banner(closeable, timeoutSeconds)` → `BannerDto.hasCloseButton`/`timeoutSeconds`) | ✅ | 🟡 the banners of an embedded island's page; the page header's own banners have neither | ✅ | ✅ |
| Labels aside (`FormLayoutDto.labelsAside`, inferred or `@FormLayout(labelsAside)`) | ✅ | ✅ (`label-edge="start"`) | ✅ | N/A by design (an outlined field carries its label; see [phone layouts](#react-native-phone-layouts)) |
| Select a grid row by keyboard (`@OnRowSelected(shortcut)` → `FormFieldDto.rowSelectionShortcut`) | ✅ | ✅ (top row and keypad digits) | — | N/A (no hardware-key model) |
| Page level: `@Toc` index, `@Compact`, page width (fixed / full / edge-to-edge) | ✅ | ✅ | ✅ (`@Toc` with Ctrl+Alt+N) | 🟡 `@Toc` as a row of section chips, `@Compact`; no page width (the screen is the width) |
| Drawer extras: subtitle, `size`, maximize, peer arrows, bottom position, collapsible, modeless | ✅ | ✅ (Spectra drawer templates) | ✅ (bottom dock) | 🟡 every drawer is a bottom sheet |
| Browser-page commands: `PushStateToHistory` | ✅ | ✅ | N/A (ignored: no browser history) | N/A (ignored) |
| Browser-page commands: `SetFavicon`, `AddContentToHead`/`AddContentToBody` | ✅ | — (ignored) | N/A (ignored: no page) | N/A (ignored: no page) |
| Dockable multi-tab workspace | — | — | ✅ (IDE editor tabs/splits) | — |
| App registry boot (installable → registry → backend) | — | — | ✅ (+ min IDE build gate) | ✅ |

### Redwood component coverage

What the Redwood/VB renderer does with each component type of the wire. A type it does not
render shows a visible "Unsupported component" placeholder (its children, if it is a container, still
render), so this table — not the feature rows above — is the authority on what Redwood paints.

<!-- redwood-coverage:start -->
Generated from `frontend/web/monorepo/apps/redwood/poc/coverage.mjs` and checked in CI against the
wire catalogue and the renderer's code (`node poc/parity-check.mjs`): 95 rendered, 11 layout
containers, 2 partial, 0 not rendered. A type the renderer does not know
(one added to the wire later) shows a visible "Unsupported component" placeholder, like the web
renderers, and its children still render.

| Component | Redwood | How |
|---|---|---|
| `AccordionLayout` | ✅ | oj-collapsible per panel |
| `ActionPanel` | ✅ | oj-dialog + oj-switch ("I want to…"); inline: a nav link cloud of borderless oj-buttons |
| `AddOnPicker` | ✅ |  |
| `Anchor` | ✅ | link / file download |
| `App` | ✅ | oj-sp shell: navigation drawer / top tabs / card menus |
| `Avatar` | ✅ | oj-avatar |
| `AvatarGroup` | ✅ | oj-avatar per person, +N beyond maxItemsVisible |
| `Badge` | ✅ | oj-badge classes |
| `Bpmn` | ✅ | an SVG drawn from its BPMN-DI (or laid out by its flows): bpmn-js is not under a permissive licence |
| `Breadcrumbs` | ✅ | a breadcrumb nav in the content (the shell keeps its own trail) |
| `BulletedList` | ✅ |  |
| `Button` | ✅ | oj-button |
| `Calendar` | ✅ | Spectra's oj-sp-calendar (fed locally: ArrayDataProvider): month/week/day/list, a CalendarPage's ‹ › Today/views/Create run from its toolbar, per-date tone+label and clickable dates on its cells; the Redwood-token grid stays as fallback |
| `CalloutCard` | ✅ | oj-panel band with its theme, icon and CTA oj-button |
| `Card` | ✅ | oj-panel |
| `CarouselLayout` | ✅ | an image gallery is an oj-film-strip; other slides one at a time with a ‹ › pager and dots (client-side) |
| `Chart` | ✅ | oj-chart: bar, line, pie, doughnut, radar/polar area, scatter; several series |
| `Chat` | ✅ | an inline conversation streamed from its sseUrl (poc/chat.mjs) in Spectra's oj-sp-chat-message-block + oj-sp-chat-input; the app-level assistant is the shell panel (same pieces) |
| `Checklist` | ✅ | oj-checkboxset per item (sends {_item, _done}) + oj-progress-bar |
| `Code` | ✅ | our own <mateu-code>: line numbers, Copy, difference, colours (highlight.js from cdnjs) |
| `CommentThread` | ✅ | replies indented under their comment, oj-avatar per author |
| `ComparisonCard` | ✅ | oj-panel: both values and the delta with its trend |
| `ConfirmDialog` | ✅ | oj-dialog, open while its openedCondition holds; Confirm / Reject / Cancel send their actions |
| `ContextMenu` | ✅ | its content, then an oj-menu-button with the menu; a right click on the content opens it too |
| `CookieConsent` | ✅ | a band fixed to the top/bottom; hidden once its cookie exists, dismissing sets it |
| `Crud` | ✅ | oj-table + smart search; groups, totals, tones, columns, saved views, export |
| `CustomComponent` | ✅ | a registry the app fills (bridge.registerCustomComponent); without a view, a visible placeholder + its children — same contract as the web |
| `DashboardLayout` | ✅ | oj-flex columns, each panel its colSpan |
| `DashboardPanel` | ✅ | the Dashboard archetype: oj-sp-dashboard-panel (panelTitle/panelSubtitle) on oj-sp-dashboard-grid inside oj-sp-dashboard-landing-page; elsewhere an oj-panel tile (title, subtitle, content) |
| `Details` | ✅ | oj-collapsible (client-side state) |
| `Dialog` | ✅ | oj-dialog (overlay stack) |
| `Directory` | ✅ | a column per group with its links (in-app routes navigate inside the shell) |
| `Drawer` | ✅ | oj-drawer-popup (overlay stack) docked at its edge + Spectra drawer template (general / create-edit / bottom, tree.mjs spectraDrawerOf): size, maximize, peers, close, Save and next, error banner, unsaved changes |
| `DropZone` | ✅ | drop target for @DragRows listing rows (oj-table dnd); its content as text lines |
| `Element` | ✅ | third-party web component, events wired back; a REMOTE screen's root-relative import loads from the remote's origin |
| `EmptyState` | ✅ | oj-sp-empty-state: the page-level one, and any other in the content with its call to action as the component's own `primaryAction` |
| `EntityHeader` | ✅ | projected to the page header (sticky business card); a fact with an action gets its icon button after the value |
| `Faq` | ✅ | oj-collapsible per question (client-side state), the answer as Markdown |
| `FeatureGrid` | ✅ | oj-panel / oj-action-card tiles on an oj-flex grid of its columns |
| `FileList` | ✅ | Spectra's oj-sp-attachment-chip per file, fed locally (no attachments REST): a click opens the url, its menu downloads it, an actionId runs on the click |
| `FoldoutLayout` | ✅ | oj-sp-foldout-layout (an open=false panel starts as a strip the layout selection unfolds); inside a tab, collapsible panels |
| `Form` | ✅ | oj-form-layout |
| `FormField` | ✅ | oj-input-*, oj-select-*, oj-radioset, oj-checkboxset, oj-input-number, oj-sp-input-currency/-email/-url, capture fields |
| `FormLayout` | ✅ | oj-form-layout |
| `Funnel` | ✅ | oj-chart type funnel |
| `Gantt` | ✅ | oj-gantt: a row per task, progress fill, task click → onTaskSelectionActionId |
| `Grid` | ✅ | oj-table (list display): tree rows with disclosure, client-side paging by its size |
| `Heatmap` | ✅ | JET has none: a calendar heatmap (a column per week), 4 levels + legend, values on hover |
| `HeroSection` | ✅ | the Welcome archetype: oj-sp-welcome-page (every CTA, heroImage as its texture); in the content, a hero band (title, subtitle, background image) over its children |
| `HorizontalLayout` | ✅ | oj-flex row |
| `Icon` | ✅ | the Redwood icon font (oj-ux-ico-*), an emoji as text |
| `Image` | ✅ | JET has no image component: an <img>; relative sources are served by the backend |
| `Kanban` | ✅ | JET has no board: oj-panel columns, cards as oj-action-card when they act (_clickedCard); cards move by drag or each card's ⋯ Move menu, every move painted until its action answers (two quick moves both stay), a live board loads from `rowsSource`; a live card's texts are its row's data, never evaluated |
| `Ledger` | ✅ |  |
| `Map` | ✅ | Leaflet + OSM tiles (JET has no street map; oj-sp-map has no markers API and its tiles are Oracle Maps): markers, fit, markerActionId |
| `Markdown` | ✅ | formatted (headings, lists, quotes, code, tables, bold, italics, links, allowed inline HTML) as allowlist-sanitized HTML |
| `MasterDetailLayout` | ✅ | list + detail panes |
| `MatrixGrid` | ✅ | oj-data-grid |
| `MenuBar` | ✅ | oj-buttons, links and oj-menu-buttons for submenus |
| `MessageInput` | ✅ | oj-input-text + Send oj-button; Enter or Send sends {message} |
| `MessageList` | ✅ | oj-avatar + name, time and text per message; with an input, a conversation (sides, content, actions, attachments) |
| `Meter` | ✅ | oj-progress-bar |
| `MetricCard` | ✅ | an oj-sp-scoreboard card exactly as Spectra draws it (pure KPI: value, trend, timeframe, description — no icon), the whole card drills in |
| `MicroFrontend` | ✅ | loaded from its baseUrl into a surface of its own and painted in place; its actions go back to it; with a chrome (embedded) it applies no window title/history/favicon, marks its requests (embeddedChrome) and keeps none (NONE), only the toolbar (COMPACT) or all (PAGE) of its page header |
| `NotFound` | ✅ |  |
| `Notice` | ✅ | oj-sp-message-banner style band + actions |
| `Notification` | ✅ | an info band (title — text); action messages show as toasts |
| `OfferCard` | ✅ |  |
| `OrgChart` | ✅ | display tree: every level as an indented outline (VB templates cannot recurse) with oj-avatar and node accents; display focus: Spectra's hierarchy viewer; nodes with an action are oj-action-cards (_clickedNode) |
| `Page` | ✅ | oj-sp header (title, subtitle, KPIs, toolbar, banners, status badge, peer arrows, timestamp; overline + title placeholder drawn over it) |
| `PaymentPicker` | ✅ |  |
| `PlanningBoard` | ✅ | oj-gantt (move, resize, double click, range selection) |
| `Popover` | ✅ | trigger + the content WITH its structure (headings, lists, links, badges, markdown) as sanitised HTML in a shared oj-popup (hover/focus or click) |
| `PricingTable` | ✅ | oj-panel plans (the featured one highlighted), CTA oj-button |
| `ProcessMonitor` | ✅ | a row per process: systems, ok/warning/error badges, status, action |
| `ProgressBar` | ✅ | oj-c-progress-bar coloured by tone (value or the state at valueKey, indeterminate); a wizard shows its progress as the guided process |
| `ProgressSteps` | ✅ | oj-train |
| `RecordMerge` | ✅ | compare & merge: a table of radios per field (differences highlighted), oj-switch «only differences», result summary, merge button |
| `ResourceGrid` | ✅ |  |
| `ResponsiveGrid` | ✅ | fixed tracks → oj-flex columns by their fr weights and spans; auto-fill/auto-fit → as many per row as fit at each breakpoint; reorderable tiles drag (and Alt+←/→) |
| `Scoreboard` | ✅ | KPI band = oj-sp-scoreboard |
| `Separator` | ✅ |  |
| `Skeleton` | ✅ | the shell skeleton bones (JET has no skeleton), text/card/grid/form × count |
| `SplitLayout` | ✅ | two panes |
| `Stat` | ✅ |  |
| `StatusList` | ✅ |  |
| `TabLayout` | ✅ | oj-tab-bar (nested strips flattened) |
| `TaskProgress` | ✅ |  |
| `TaskQueue` | ✅ | the TodoList archetype: inside oj-sp-task-organizer-page |
| `Testimonials` | ✅ | oj-panel quotes, oj-avatar, oj-rating-gauge (read only) |
| `Text` | ✅ |  |
| `Timeline` | ✅ | oj-timeline is deprecated: a Redwood list with markers whose events are Spectra's oj-sp-timeline-event-template; an item's action is its template action menu (_clickedItem) |
| `Tooltip` | ✅ | the wrapped component keeps its view; the text opens in the shared oj-popup on hover/focus (on the button itself, or an info marker) |
| `TrendChart` | ✅ | oj-chart line/area |
| `VirtualList` | ✅ | a long or sized list is JET's virtualised oj-list-view in its declared height (each row as its texts and badges); a short one goes through the same projection as any content |
| `BoardLayout` | ✅ layout | rows of column-blocks by boardCols |
| `Container` | ✅ layout |  |
| `ContentLayout` | ✅ layout |  |
| `CustomField` | ✅ layout | its component in place |
| `Div` | ✅ layout |  |
| `FormItem` | ✅ layout |  |
| `FormSection` | ✅ layout |  |
| `FormSubSection` | ✅ layout |  |
| `FullWidth` | ✅ layout |  |
| `Scroller` | ✅ layout |  |
| `VerticalLayout` | ✅ layout |  |
| `FormEditor` | 🟡 | read only: the defined form previewed with the real field widgets; the web designer edits it |
| `Workflow` | 🟡 | read only: the definition as a numbered flow of steps; the web designer edits it |
| `AccordionPanel` | ↳ | of AccordionLayout |
| `BoardLayoutItem` | ↳ | of BoardLayout |
| `BoardLayoutRow` | ↳ | of BoardLayout |
| `FormRow` | ↳ | of FormLayout |
| `GridColumn` | ↳ | of Grid / Crud |
| `GridGroupColumn` | ↳ | of Grid / Crud: oj-table has no grouped headers, so the group label prefixes its columns ("Occupancy · Adults") |
| `Tab` | ↳ | of TabLayout |
<!-- redwood-coverage:end -->

### React Native component coverage

What the React Native renderer (iOS / Android, `frontend/app/react-native`) does with each
component type of the wire. Since 2026-10-10 **every** type has a native renderer — CI fails the
build if a new wire type is added without one (`scripts/parity-check.mjs`), so a screen never shows
"Unsupported component" on a phone. 🟡 marks a deliberate mobile adaptation (no hover or
right-click on touch → press / long-press). The phone layouts that are design, not gaps, are listed
in [React Native: phone layouts](#react-native-phone-layouts).

<!-- rn-coverage:start -->
Generated from `frontend/app/react-native/scripts/coverage.mjs` and checked in CI against the
wire catalogue and the renderer's switch (`node scripts/parity-check.mjs`): every wire type has a
native renderer — 92 rendered, 11 layout containers, 6 parts of another component,
6 with a documented mobile adaptation. None is dropped.

| Component | React Native | How |
|---|---|---|
| `AccordionLayout` | ✅ |  |
| `ActionPanel` | ✅ | modal; its `shortcut` opens it from a hardware keyboard on the web build; inline: a link cloud in the page (LinkCloudRenderer) |
| `AddOnPicker` | ✅ |  |
| `Anchor` | ✅ | in-app route or OS browser |
| `App` | ✅ | drawer / tabs shell (AppRenderer); nested App = own island at its home route |
| `Avatar` | ✅ | image or initials |
| `AvatarGroup` | ✅ | overlapping, +N overflow |
| `Badge` | ✅ |  |
| `Bpmn` | ✅ | diagram from the BPMN DI section (react-native-svg); read only, like the web's viewer |
| `Breadcrumbs` | ✅ |  |
| `BulletedList` | ✅ |  |
| `Button` | ✅ |  |
| `Calendar` | ✅ | month / week / day / list |
| `CalloutCard` | ✅ |  |
| `Card` | ✅ |  |
| `CarouselLayout` | ✅ | paging swipe, dots, prev/next, auto-advance, loop |
| `Chart` | ✅ |  |
| `Chat` | ✅ | opens the assistant panel (same contract as the app chat FAB) |
| `Checklist` | ✅ |  |
| `CommentThread` | ✅ |  |
| `ComparisonCard` | ✅ |  |
| `ConfirmDialog` | ✅ |  |
| `ContentLayout` | ✅ | main / aside / footer; aside beside main ≥ 768 px, stacked on a phone |
| `CookieConsent` | ✅ | dismissible banner, dismissal persisted on the device |
| `Crud` | ✅ | table / list / cards / tree, smart-search panel, selection, totals, groups, inline edit, saved views; `@DragRows` rows lift with a long press |
| `CustomComponent` | ✅ | registry (registerCustomComponent); unregistered → a visible placeholder that still renders the slotted children |
| `DashboardLayout` | ✅ |  |
| `DashboardPanel` | ✅ |  |
| `Details` | ✅ | collapsible panel |
| `Dialog` | ✅ | overlay fragments open as a modal sheet |
| `Directory` | ✅ |  |
| `Drawer` | ✅ | overlay fragments open as a modal sheet; a Drawer in the tree is drawn in place |
| `DropZone` | ✅ | a row lifted with a long press drops on it (it lights up); the listing's "Move to…" picker is the screen-reader way |
| `EmptyState` | ✅ |  |
| `EntityHeader` | ✅ | a fact with an action gets a tappable icon after its value |
| `Faq` | ✅ |  |
| `FeatureGrid` | ✅ |  |
| `FileList` | ✅ |  |
| `FoldoutLayout` | ✅ | overview card + accordion of panels |
| `Form` | ✅ |  |
| `FormEditor` | ✅ | editor: settings, fields added / duplicated / moved up-down / edited (in a dialog) / deleted |
| `FormField` | ✅ | every stereotype, date picker, lookups, capture fields |
| `FormSection` | ✅ |  |
| `FormSubSection` | ✅ |  |
| `Funnel` | ✅ |  |
| `Gantt` | ✅ |  |
| `Grid` | ✅ | horizontal-scroll table, tree rows indented, action cells |
| `Heatmap` | ✅ |  |
| `HeroSection` | ✅ |  |
| `Image` | ✅ |  |
| `Kanban` | ✅ | live boards from `rowsSource`; a long press drags a card (the board scrolls near its edges), its "Move…" picker does the same; a refused move puts it back |
| `Ledger` | ✅ |  |
| `Map` | ✅ |  |
| `Markdown` | ✅ |  |
| `MasterDetailLayout` | ✅ | side by side ≥ 768 px, stacked on a phone |
| `MatrixGrid` | ✅ |  |
| `MenuBar` | ✅ | horizontal strip; submenus as an action sheet |
| `MessageInput` | ✅ |  |
| `MessageList` | ✅ |  |
| `Meter` | ✅ |  |
| `MetricCard` | ✅ |  |
| `MicroFrontend` | ✅ | own island (own session when it has its own baseUrl) |
| `NotFound` | ✅ |  |
| `Notice` | ✅ |  |
| `Notification` | ✅ | inline status strip |
| `OfferCard` | ✅ |  |
| `OrgChart` | ✅ |  |
| `Page` | ✅ | header (title, subtitle, badges, KPIs, toolbar, banners), FABs |
| `PaymentPicker` | ✅ |  |
| `PlanningBoard` | ✅ | drag + select (PanResponder) |
| `PricingTable` | ✅ |  |
| `ProcessMonitor` | ✅ |  |
| `ProgressBar` | ✅ |  |
| `ProgressSteps` | ✅ | vertical by design |
| `RecordMerge` | ✅ | one card per field (records as rows of radios) |
| `ResourceGrid` | ✅ |  |
| `ResponsiveGrid` | ✅ | declared tracks + col spans; stacks below stackBelow (600 px default) |
| `Scoreboard` | ✅ |  |
| `Separator` | ✅ |  |
| `Skeleton` | ✅ |  |
| `SplitLayout` | ✅ |  |
| `Stat` | ✅ |  |
| `StatusList` | ✅ |  |
| `TabLayout` | ✅ |  |
| `TaskProgress` | ✅ |  |
| `TaskQueue` | ✅ |  |
| `Testimonials` | ✅ |  |
| `Text` | ✅ |  |
| `Timeline` | ✅ |  |
| `TrendChart` | ✅ |  |
| `VirtualList` | ✅ |  |
| `Workflow` | ✅ | editor: settings, steps added / edited (in a dialog) / deleted, a layered diagram overview; Export shares the JSON |
| `BoardLayout` | ✅ container |  |
| `Container` | ✅ container |  |
| `CustomField` | ✅ container | its component in place |
| `Div` | ✅ container |  |
| `FormItem` | ✅ container |  |
| `FormLayout` | ✅ container |  |
| `FormRow` | ✅ container |  |
| `FullWidth` | ✅ container |  |
| `HorizontalLayout` | ✅ container |  |
| `Scroller` | ✅ container |  |
| `VerticalLayout` | ✅ container |  |
| `Code` | 🟡 | lines, marks, two versions, Copy; without colours |
| `ContextMenu` | 🟡 | long-press (no right-click on touch) opens an action sheet |
| `Element` | 🟡 | HTML tags map to native text / image / rule, on.click runs its action; custom elements (web components) show their text content |
| `Icon` | 🟡 | emoji / glyphs and common icon names; other design-system icons show a dot |
| `Popover` | 🟡 | opens on press (no hover on touch) |
| `Tooltip` | 🟡 | long-press shows it (no hover on touch); also the accessibility hint |
| `AccordionPanel` | ✅ part | of AccordionLayout |
| `BoardLayoutItem` | ✅ part | of BoardLayout |
| `BoardLayoutRow` | ✅ part | of BoardLayout (items side by side ≥ 768 px) |
| `GridColumn` | ✅ part | of Grid / Crud |
| `GridGroupColumn` | ✅ part | of Grid / Crud: its columns, headed "Group · Column" |
| `Tab` | ✅ part | of TabLayout |
<!-- rn-coverage:end -->

### React Native: phone layouts

On a phone (narrower than 600 dp) the React Native app lays some things out for the screen and the
finger rather than copying the web. These are design decisions, not gaps:

- there is no hover: popovers and tooltips open on press or long press;
- a `Drawer` is a bottom sheet whatever its position (`size` sets its starting height,
  `maximizable` takes it to full height, `modeless` keeps the screen behind usable);
- a horizontal `SplitLayout` stacks its panes, with no drag handle;
- the `@Toc` index is a row of section chips above the page, which stays on screen, instead of a
  sticky side index, and `@Section(sticky = true)` cards are not pinned (a pinned card would cover
  most of the screen; the index lists them first);
- labels stay above the fields (`labelsAside` is not applied: an outlined field carries its label
  in its outline);
- a `masterDetail` listing shows the pressed row's detail under it;
- a row (`HorizontalLayout`) wraps rather than running off the screen;
- `@FileUpload` offers the photo library on a device (any file in the web build); an `accept`
  list with no image or video type says so instead of offering a picker;
- the `Workflow` and `FormEditor` editors open a step's or field's properties in a dialog, reorder
  fields with up/down buttons instead of a drag handle, and share the JSON instead of downloading it.

### IntelliJ plugin component coverage

The IntelliJ plugin has a case for **every** wire component type in `ComponentMetadataDto` (114 as
of 2026-11-10). This is enforced, not just claimed: `WireTypeParityTest` reads the backend's
`@JsonSubTypes` list and fails the plugin build when a type has no branch in
`ui/ComponentRenderer.kt`, and `WireTypeRenderTest` renders each of them headlessly and checks for
exceptions, the "Unsupported component" fallback and accessible names on every control. The types
below were the last to arrive, so this is how each one maps to Swing:

| Wire type | IntelliJ rendering |
|---|---|
| `Grid` / `GridColumn` | `JBTable` over the page rows (read-only); a stray column shows its header |
| `GridGroupColumn` | a Swing header is flat: the group's columns are table columns headed `Group · Column` (in a Grid, a Crud and a grid field) |
| `VirtualList` | `JBList`, one line per row |
| `MasterDetailLayout` | `Splitter` (master / detail) |
| `CarouselLayout` | one slide at a time, ‹ › buttons and `n / total` |
| `BoardLayout` / `BoardLayoutRow` / `BoardLayoutItem` | rows stacked, equal-width columns |
| `ContentLayout` | `main-*` centre, `aside-*` start/end column (`asideWidth`), `footer-*` below |
| `ResponsiveGrid` | grid with the column count of `gridTemplateColumns` |
| `FormItem`, `Tab`, `AccordionPanel` met outside their container | a row / titled group / stack of their children |
| `Breadcrumbs` | link trail, current item in bold |
| `MenuBar` | row of buttons; groups open a popup menu (submenus nest) |
| `ContextMenu` | the wrapped component with a popup (right click, or left click when asked) |
| `Directory` | sitemap of links under group headings |
| `Avatar` / `AvatarGroup` | round initials badge (name as tooltip and accessible name); `+N` overflow |
| `Icon` | the platform icon for known names, else the name |
| `Image` (and hero backgrounds, card and menu-card media, image fields) | the image; an SVG (a `.svg` URL, an `image/svg+xml` data URI, or SVG content under another name) rasterised with the bundled JSVG library (MIT) |
| `Details` | disclosure toggle (▸/▾) over its content |
| `Tooltip` | tooltip + accessible description on the wrapped component |
| `Notification`, `NotFound` | inline strip / not-found page with a way back |
| `CookieConsent` | dismissible strip (the IDE has no cookies; dismissal lasts the session) |
| `Element` | the element as HTML text; an `on.click` runs its action |
| `Bpmn` | the process as an ordered list of its named flow nodes (start → tasks → end) |
| `Workflow`, `FormEditor` | editors: settings, a list of the steps / fields with a properties form underneath (add, delete; fields also duplicate and move up or down), each edit written to the state as the definition's JSON |
| `Chat`, `MessageList`, `MessageInput` | inline assistant (mateu-chat SSE, with the project's token), message list, input + Send (`{message}`) |
| `Dialog`, `Drawer` met inline | opened as the usual overlay window, once per id |
| `ConfirmDialog` | modal confirm / reject / cancel when `openedCondition` holds |
| `MicroFrontend` | an embedded island with its own context; another origin gets its own session **without** the project's token |

Since 2026-07-12 (DS-native rule) the non-Vaadin web renderers render crud layouts
(table/list/cards/masterDetail/tree), toolbar buttons and grid-stereotype form fields with their
OWN design-system components, and since 2026-07-16 the shells render the app header actions
(plain buttons + dropdown groups) with their own widgets too.

MessageList/MessageInput (Vaadin): as of 2026-07-10 these carry a real data model
(`List<MessageListItem>` / an `actionId` that fires on submit) — they were previously stubs that
rendered hardcoded demo data.

**Retired renderers (2026-08-12 reconciliation).** SAP UI5, Redwood-OJ (OJET), Red Hat/PatternFly
and SLDS were **retired**, and their `apps/sapui5`, `apps/redhat` and `apps/slds` directories have
since been deleted. They had a column here long after they stopped
existing — which is the worst failure mode for this page, since a matrix that promises a renderer
nobody can use is worse than one that admits a gap. **The supported web renderers are Vaadin and the
Redwood/VB line**, with GitHub Primer, SAP Fiori and Salesforce Lightning in preview since 3.0.8 —
new renderers built on a shared core, not the retired code (see the note above the table).

`frontend/app/vscode-extension` is **not** a renderer: it hosts the visual editor (the same web
bundle the IntelliJ JCEF host runs), so it belongs with the tooling, not in this table.

**Authoring tooling.** The IntelliJ plugin (renderer, visual editor, specs/ui schema validation,
binding checks, **New | Mateu** file templates, per-project settings with bearer/OIDC
authentication) and the VS Code extension (the same visual editor bundle, `yamlValidation` for
`specs/ui/**`, **Mateu: New File…** with the same skeletons) are supported tooling. The Figma
design-to-code pipeline remains *preview*: it is not covered by the support promise above.

**Fetch-plan edges.** The client-side fetch plan (`optionsSource`,
`rowsSource`, `restAction`, `restData` — see [the renderer contract](/design-systems/renderer-contract/))
is honoured; two notes:

- **Multi-value `optionsSource`.** Since 3.0 GA a multi-value field (`multiSelect`, `listBox`,
  checkbox group, multi-select `combobox`, `choice` — a record pointing at *many*) reads its options
  from a REST source like a single select, on every renderer: Vaadin (one libs loader,
  `sourcedOptionsOf`), Redwood (the page form, the row editor and the listing filters), React Native
  and IntelliJ — by `ref` or inline, direct or proxied, the picks written back as the options' own
  values.
- **VB/Redwood REST sources.** Since 2026-10-10 the Redwood/VB core (`poc/restSources.mjs`) consumes
  the catalogue like the web: listing `rowsSource`, field `optionsSource`, route `data:` and
  `restAction`s, resolved by `ref` against `AppDto.restSources` / the bundle manifest, direct or
  proxied (`__restfetch__`), with sample data under the same opt-in rule and column `tones`. Its
  `${…}` interpolation evaluates the same expression language as the web (`content.mjs`), over
  `state` and `data` (not `appState`).

Update this page whenever parity moves — it is referenced from the language manuals and the
[Rosetta](/reference/language-rosetta/).
