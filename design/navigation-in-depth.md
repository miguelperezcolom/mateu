# Navigating datasets in depth

Status: **approved 2026-12-05** — the owner accepted the four proposals below ("ok a todo"). Phase 1 done (#1389); phase 2 done (the trail: `_trail` on the wire, drawn by every renderer); phase 3 done (Back restoration + automatic prev/next, `conformance/client/sideways.json`); phase 4 done (the level switcher, `conformance/client/level-switcher.json`, every renderer); phase 5 done (a GeneralOverview that is a level hands its records to the trail as `siblings`; CollectionDetail/TodoList/SmartSearch/HeroSearch got no archetype-specific change — a listing inside them goes deeper with the phase-1 relative `rowRoute` like any other); phase 6 done (UX task in `e2e/tests/ux/ux-tasks.spec.ts`).

## The problem

The owner's framing: Mateu is not "listing → detail". A user **navigates through datasets**, with or
without a hierarchy, across **several levels**:

> Customers → ACME's orders → order 1234's lines → line 3's product → its stock movements

Each level is either a **collection** (a list or a tree; see PR #1385, "any listing can be a list or a
tree") or a **record**. From a record the user keeps going down into its related collections. At any
level they must be able to:

- **see where they are** — every level they went through, with the record's name;
- **go back** to any level, finding it as they left it (filters, page, sort, the row they opened);
- **move sideways** — the next or previous record of the collection they came from;
- **share or reload** the URL and land at the same place.

All of this must work the same way from Java, YAML, .NET and Python, on every renderer.

## What exists today (inventory of 2026-12-05; references in the appendix)

| Need | Today | Gap |
|---|---|---|
| Row → next level | `rowRoute: customers/${row.id}` (YAML), `@RowRoute` (Java), `Navigable.view(id)`. The target can be any route, including another listing. | Templates are **absolute**: a row of an embedded "orders of ACME" listing goes to a top-level route, and the chain is lost. Redwood resolves only `${row.x}`. |
| Parent → child context | Path params land in same-named Java fields and in YAML `state` (`${state.id}`); `@Subresource` listings get their parent from the route chain, host fields or `context=` bindings, shown as a fixed chip. | No explicit **route scope**: path params are mixed into `state`, so a form field called `id` collides with the route's `id`. |
| Nested routes | `routes.yaml` `children`/`parent` + `RouteChains`: the outermost missing ancestor renders and draws the rest **in its slot** — only under an `@App` (TABS master). Tested 2 levels deep. | No "drill" mode: a child that should be its **own page** while keeping its ancestors' context and trail. |
| Records inside a record | `@Subresource` tabs, `@Composition` + `CompositionCrudStore`, MasterDetailView, ItemOverview/Foldout panels. | A row of an embedded listing opens in place or jumps to a top-level route; going deeper from there loses where you came from. |
| Trail | Declared `@Breadcrumbs`/`BreadcrumbsSupplier` (static) or the client's automatic trail = **menu path + one record level** (title cached only if visited). | No trail of the levels actually navigated with each record's name. RN shows only server-declared breadcrumbs. |
| Back | Listing filters, search, page and sort live in the URL (web + Redwood); saved views per pathname. | **Scroll position and the row you opened are lost**; the selection resets. Java CollectionDetail/GeneralOverview selection is not in the URL. |
| Sideways | `PeerNavigationSupplier` / `peerNav:` — the developer computes prev/next. | Nothing automatic from the collection the user came from (its filters/sort/page). |
| Switching record at a level | `recordSwitcher` on a Form header; the "breadcrumb switcher" idea (GitHub-style `owner / repo ▾`). | Not designed yet. |

## Proposal: one model — the navigation path

**The URL is the path.** Each segment pair is a level:

```
/customers                      collection   "Customers"
/customers/acme                 record       "ACME Corp"
/customers/acme/orders          collection   "Orders"
/customers/acme/orders/1234     record       "Order 1234"
/customers/acme/orders/1234/lines/3   record "Line 3"
```

A level is declared once, as a route, and says what it is (`collection` | `record`) and how to name
itself. Everything else — the trail, Back, sideways navigation, the switcher — is derived from the
path, in every renderer, by one rule.

### 1. Declaring levels

**YAML** — nested routes, with a new `display` on a child:

```yaml
routes:
  - route: customers
    layout: customers            # a Listing (list or tree)
    children:
      - route: ":customerId"
        layout: customer         # a record page
        title: ${data.customer.name}
        children:
          - route: orders
            layout: customer-orders   # a Listing; its source reads ${route.customerId}
            display: page        # NEW: own page (drill). default "slot" keeps today's TABS behaviour
            children:
              - route: ":orderId"
                layout: order
                title: Order ${route.orderId}
```

**Java** — the same with annotations on the classes the routes bind (no new routing annotation:
`routes.yaml` / `RouteEntrySupplier` stay the routing door, as decided in 2026-09):

```java
@Level(collection = true, title = "Orders")          // or LevelSupplier for a dynamic title
public class CustomerOrders implements Listing<OrderRow> { String customerId; … }
```

.NET `[Level]`, Python `@level(...)`, same wire.

### 2. Context: a `route` scope

Path params of **every ancestor** are exposed as `${route.<name>}` in YAML (sources, titles,
`rowRoute`, rules) and keep landing in same-named Java/.NET/Python fields. `state` keeps working (no
break), but `route` is the documented scope and never collides with form fields.

### 3. Relative row routes

`rowRoute: ./${row.id}` and `rowRoute: orders/${row.id}` (no leading `/`) resolve **under the current
route**. An embedded "orders of ACME" listing inside the ACME page then opens
`/customers/acme/orders/1234` — one level deeper — instead of a top-level `/orders/1234`. Absolute
templates keep their meaning.

### 4. The trail

The wire gains a **`trail`** on the page: one entry per level of the current path,
`{route, label, kind}`. The server builds it from the route chain it already resolves
(`RouteChains`); each level names itself:

- a collection: its declared title;
- a record: its `title` — cheap hooks only (`LevelSupplier.title(id)`, a YAML expression over data
  the page already loads). If a deep link would need an ancestor's title that is not cheap, the
  client fills it from what the user saw on the way down (the cache that exists today), else the id.

Renderers draw it as their breadcrumb (Vaadin, Redwood's `oj-sp` breadcrumb, Primer/UI5/SLDS, RN,
IntelliJ). Declared `@Breadcrumbs` still win. The menu-path prefix stays when the first level is a
menu entry.

### 5. Back finds the level as you left it

Already in the URL: filters, search, page, sort. **New:** when a row is opened, the client remembers
(sessionStorage, keyed by the collection's URL) the scroll position and the row id; Back restores the
scroll and focuses/highlights that row. Java CollectionDetail/GeneralOverview move their selection to
the URL, like the YAML template.

### 6. Sideways: automatic prev/next

When a row is opened from a collection, the client remembers that collection's **ordered ids** of the
loaded page (sessionStorage, keyed by the collection URL incl. filters/sort). A record level whose
page declares no `PeerNavigationSupplier` gets prev/next from it, crossing page boundaries by asking
the collection's own search for the next page. Declared peer navigation still wins.

### 7. The switcher on a record level

A record entry of the trail can open a **switcher** (GitHub's `owner / repo ▾`): the siblings
remembered in §6, a search box that runs the parent collection's search, and recent records of that
level. Choosing one replaces that level's segment and **keeps the deeper path when it still exists**
(ACME/orders → Globex/orders). This is the breadcrumb switcher design that was pending.

### 8. Archetypes

- CollectionDetail: the collection is the generic listing (PR #1385); selection in the URL; its
  detail can go deeper (relative routes).
- GeneralOverview: the switcher of §7 replaces its own context switcher on renderers that have it.
- MasterDetailView / ItemOverview / Foldout: their parts stay in-page; an embedded listing in a part
  navigates with relative routes.
- TodoList / SmartSearch / HeroSearch: their rows open the next level with relative routes.

## Phases

1. **Model + context**: `display: page`, `route` scope, relative `rowRoute` (server, web, Redwood
   incl. `state`/`data` in templates, RN, IntelliJ, ports). Demo: a three-level path in demo-space or
   a new `demo-drilldown`. Conformance cases for the route scope and relative templates.
2. **Trail** on the wire + every renderer.
3. **Back** restoration (scroll, row) + automatic sideways navigation.
4. **Switcher** on record levels.
5. **Archetypes** aligned (after #1385).
6. A cross-renderer UX task (PR #1386 suite): customers → ACME → orders → order → line, Back to each
   level with its state, prev/next, switcher.

## Decisions (approved 2026-12-05: every proposal as written)

1. **`display: page` as the default for children of a record route?** (proposal: yes for children of
   a record that is not under an `@App` master; `slot` stays the default under a TABS master, so
   nothing that exists changes.)
2. **A new `@Level` annotation, or extend `@UI`/existing title suppliers?** (proposal: reuse
   `TitleSupplier`/`@Title` for the title and add only `collection`/`record` as a small
   `@Level(kind)`; YAML gets `title:` and `kind:` on the route.)
3. **Trail titles of ancestors on a deep link**: accept "id until visited" when no cheap title hook
   exists? (proposal: yes; a hook is opt-in.)
4. **Automatic prev/next on by default?** (proposal: yes, when the record was opened from a
   collection; nothing is shown on a cold deep link.)

## Appendix — where today's pieces live

- Row routes: `uidl/annotations/RowRoute.java`; server `crud/routeresolvers/ListRouteResolver.java`,
  `componentmapper/PageListingBuilder.java`; web `libs/mateu/.../infra/ui/rowRoute.ts`
  (+ `rowRouteFields`); Redwood `poc/core/content.mjs` (only `${row.x}`).
- Param precedence: `uidl/data/RouteEntry.java`, `application/runaction/RouteSegmentUtils.java`.
- Nested routes: `RouteEntry` (`parent`/`children`/`defaultChild`), `application/runaction/RouteChains.java`
  (renders the outermost missing ancestor; only under an `@App`); tests `RoutedMasterTabsSyncTest`;
  examples `demo/demo-vb/.../specs/ui/routes.yaml`, core test `shop-routes.yaml`.
- Records inside a record: `uidl/annotations/Subresource.java`, `componentmapper/Subresources.java`
  (context from chain/host fields/`context=`), `EmbeddedOrchestratorFieldBuilder.java`
  (`_embeddedMediator`, `_scope`), `MultiView.java` (island `_componentRoute`),
  `uidl/interfaces/CompositionCrudStore.java`; YAML example `demo/demo-space/.../launch-site.yaml`.
- Trail: `componentmapper/PageSectionExtractor.java` (declared breadcrumbs); web
  `infra/ui/breadcrumbTrail.ts`, Redwood `poc/breadcrumbs.mjs` (menu path + one record level);
  `uidl/annotations/BackLink.java`.
- Back: `libs/mateu/.../mateu-table-crud.ts` (filters/search/page/sort in the URL; selection reset),
  `listingUrlScope.ts`, `savedViewsStore.ts`; Redwood `poc/core/listing.mjs` (`listingUrlOf`),
  `poc/mount.mjs` (`scrollToTopOnNavigate`).
- Sideways: `PeerNavigationSupplier`, `PeerNav`, YAML `peerNav:`.
- Interpolation scopes: `libs/mateu/.../interpolation.ts` (`state`, `data`, `appState`, `appData`;
  `row` in rowRoute).
- Ports: Python `RouteEntry` has no `children` (flat entries with `parent`); .NET has no Composition;
  RN draws only declared breadcrumbs.
