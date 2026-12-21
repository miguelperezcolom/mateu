---
title: Collection detail
description: Navigation through a dataset — a list, or a tree when it has a hierarchy — on the left, the selected item's detail on the right; the Redwood "Collection Detail" template as a Mateu archetype.
---

The Redwood **Collection Detail** template shows a list of objects and, beside it, the details of the
one the user picked — so the user can go through a collection, read or act on one item, and move to
the next without ever leaving the page. In Mateu it is the `CollectionDetail<Row>` archetype: a
**searchable collection on the left** and the **selected item's detail on the right**, re-rendered in
place on every selection — no navigation, no page reload.

## A dataset to navigate — flat or hierarchical

The collection side is **navigation through a dataset, which may or may not have a hierarchy**. It is
not a component of its own: it is the one [listing](/ux-patterns/filters-and-listing/) every
renderer already draws, with the same contract whether the data is flat or not — rows, each with its
optional `children` — drawn in the listing's `list` layout for a flat dataset and in its `tree`
layout as soon as a row has children. Opening a row is the listing's ordinary row open (`view`, or a
`rowRoute`); a group that is only there to hold others (`viewable: false`) expands and collapses
and opens nothing.

```java
@Override
protected List<Node> childrenOf(Node node) { return node.children(); }   // a hierarchy → a tree

@Override
protected boolean selectable(Node node) { return node.children().isEmpty(); }   // groups only expand
```

With `childrenOf`, `rows(...)` returns the top-level rows; the search keeps every row that
`matches(row, searchText)` (by default: every word in its title or caption) **and the ancestors of
each match**, so a hit deep in the tree is shown where it lives. The tree opens fully expanded,
keeps the selected node visible, and follows the WAI-ARIA treegrid keyboard pattern (↑/↓ move, →
expands or goes in, ← collapses or goes out, Enter opens).

![A collection detail page on Redwood: a list of hotels with one selected, its record card on the right](/images/docs/redwood-templates/collection-detail-1.png)

## When to use it

- The user works **through a set of items one at a time** — reviewing, triaging, comparing — and wants
  the list in view while reading each one.
- The detail is **rich enough to deserve a pane** (a record card, tabs, a chart), but not a page of
  its own the user has to go to and come back from.
- Typical variations: **read only** (the detail is a summary, tabs, an accordion, visualizations),
  **inline editing** (the detail is edited where it stands), and **create** (a new item is added
  through a create-and-edit drawer).

Pick something else when the list is the point and the detail is short — a
[listing](/ux-patterns/filters-and-listing/) with row navigation or an
[edit drawer](/ux-patterns/drawer/#crud-editing-in-a-drawer-editindrawer); when the user acts on each
item and moves on without reading a detail — a [to-do list](/ux-patterns/to-do-list/); when there is
one record with several facets — a [general overview](/ux-patterns/general-overview/).

## Anatomy

| # | Region | What it holds | Mateu piece |
|---|---|---|---|
| 1 | **Header** | page title and the page's actions | `@Title` / `@Subtitle`, `@Toolbar` methods on the class |
| 2 | **Search** | narrows the list as the user types | built in: the archetype's search box, passed to `rows(searchText, rq)` |
| 3 | **Collection** | the listing — a list, or a tree with `childrenOf` — one row per item: title, secondary text, badges; the selected one highlighted | `rows(...)`, `idOf`, `titleOf`, `captionOf`, `badgesOf`, `childrenOf`, `selectable`; `listLabel(count)` counts it |
| 4 | **Detail** | the selected item, any content | `detail(Row, HttpRequest)` |
| 5 | **No selection** | what the detail pane shows before a pick | `emptyDetail()` |

The list column's width comes from `listWidth()` (default `24rem`); the detail takes the rest.

![Before any selection: the list and the empty detail pane](/images/docs/redwood-templates/collection-detail-2.png)

## Responsive behaviour

- **Wide screens** — list and detail side by side; the list keeps its column, the detail fills the
  rest.
- **Narrow screens** — Vaadin stacks the two: the list on top, the detail of the picked item under
  it. Redwood uses its template's own behaviour: below the large breakpoint the list takes the page
  and the picked item's detail slides in as a drawer.
- Picking an item and typing in the search box re-render the page in place, so the scroll position
  and the rest of the page stay put.

![At phone width the list stacks over the detail](/images/docs/redwood-templates/collection-detail-3.png)

## What you can configure

**Legend:** ✅ the Redwood renderer paints it · 🟡 partly / differently · ❌ not available.

| Element | Mateu piece | Redwood | Note |
|---|---|---|---|
| Title, subtitle | `@Title`, `@Subtitle` | ✅ | |
| Page actions (e.g. *Create*) | `@Toolbar` methods on the class | ✅ | in the page header, not over the list |
| Actions on the open item (e.g. *Approve*) | `@Toolbar(selection = ActionSelection.ONE)` | ✅ | disabled until an item is open |
| Search | built in, debounced 400 ms | 🟡 | a plain text box, not Redwood's smart filter bar; no filter chips |
| Item title / secondary text / badges | `titleOf`, `captionOf`, `badgesOf` (`Chip`) | ✅ | the listing's row |
| Hierarchy (a tree) | `childrenOf`, `selectable`, `matches` | ✅ | the listing's tree layout |
| List label | `listLabel(count)` — default "1 item" / "N items", through your `Translator` | ✅ | |
| List width | `listWidth()` | 🟡 | Redwood uses its template's column (5/12 large, 3/12 extra large) |
| Detail | `detail(Row, rq)` — any component | ✅ | |
| Empty detail | `emptyDetail()` | ✅ | |
| Selection | single, kept in the URL (`?item=<id>`) | ✅ | Back and Forward move between the items picked |
| Multi-selection, list toolbar, avatar per item | — | ❌ | |
| Inline editing of the detail | return an editable embedded view from `detail()` | 🟡 | composition, not built in |
| Create through a drawer | a `@Toolbar` action returning a `Drawer` | 🟡 | composition; the button sits in the header |
| Page width | `@PageWidth` (default fixed) | ✅ | all three widths are allowed |
| Density | `@Compact` | ✅ | |

## Building it with Mateu

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
@UI("/hotel-directory")
@Title("Hotel directory")
public class HotelDirectory extends CollectionDetail<HotelDirectory.Hotel> {

  public record Hotel(String id, String name, String city, int rooms, double occupancy) {}

  static final List<Hotel> HOTELS = List.of(
      new Hotel("h1", "Palace Palmeras", "Palma", 350, 0.93),
      new Hotel("h2", "Plaza España", "Madrid", 585, 0.97));

  @Override
  protected List<Hotel> rows(String searchText, HttpRequest rq) {   // filtered, in display order
    var needle = searchText == null ? "" : searchText.toLowerCase();
    return HOTELS.stream()
        .filter(h -> (h.name() + " " + h.city()).toLowerCase().contains(needle))
        .toList();
  }

  @Override
  protected String idOf(Hotel h) { return h.id(); }

  @Override
  protected String titleOf(Hotel h) { return h.name(); }

  @Override
  protected String captionOf(Hotel h) { return h.city() + " · " + h.rooms() + " rooms"; }

  @Override
  protected List<Chip> badgesOf(Hotel h) {
    return List.of(new Chip(Math.round(h.occupancy() * 100) + "%",
        h.occupancy() > 0.95 ? "success" : "contrast"));
  }

  @Override
  protected Component detail(Hotel h, HttpRequest rq) {
    return Card.builder()
        .title(new Text(h.name()))
        .content(new Text(h.city() + " — " + h.rooms() + " rooms"))
        .build();                                           // any component
  }
}
```

Optional hooks: `captionOf`/`badgesOf` enrich each row, `childrenOf` turns the list into a tree
(with `selectable` and `matches`, above), `listLabel(count)` counts the collection
(default `"1 item"` / `"N items"`, the built-in texts `item` and `items` through your `Translator`),
`emptyDetail()` customizes the right pane before any selection, `listWidth()` sizes the list column
(default `24rem`).

The search box filters as the user types (debounced 400 ms — the archetype declares the auto-save
trigger itself, no annotation needed). The detail pane can be any component tree; when the detail
needs its own actions or lifecycle (the *inline editing* variation), return an embedded routed view
— an island with its own server-side component — instead of a plain card.

**An action on the open item** says so with `selection`: the button is disabled, with the reason
"Select an item", until an item is open, and the server refuses the call too.

```java
@Toolbar(selection = ActionSelection.ONE)
public Message approve(HttpRequest rq) { … }   // disabled while nothing is open

@Toolbar
public Drawer create(HttpRequest rq) { … }     // always available
```

`ONE` and `MANY` mean the same here (one item is open at a time); `NONE` enables the button only while
nothing is open. Without `selection` the button is always enabled: Mateu cannot know that an action
needs an item. The same in .NET, Python and TypeScript.

**The selection is in the URL.** Picking an item writes it to the address bar as `?item=<id>`
(`CollectionDetail.URL_PARAMETER`), one history entry per pick: a reload or a shared link opens that
item, and Back / Forward move between the items picked. Other query parameters are kept. Without the
parameter the page opens with nothing selected, as before. Same in .NET and Python.


### In YAML

A YAML page fills the template with `template: {type: CollectionDetailPage}` on its `type: Form` —
see [Page templates](/define/yaml/pages/#page-templates--template). Selection lives in the URL: the
collection's page (`species`) has no content, so the template shows its `noSelection` slot; the
item's page (`species/:id`, with `data:` fetching the record) is the SAME list beside the item's
detail (the form's content). Put the list in a partial so both pages share it; a `Listing` in the
`list` slot is painted by Redwood inside the template's collection, with its own search box.

```yaml
# species.yaml (route species)
type: Form
title: Species
template:
  type: CollectionDetailPage
  list: [{type: Partial, ref: species-list}]     # a Listing with rowRoute: species/${row.id}
  noSelection:
    - {type: EmptyState, title: Pick a species}
---
# species-record.yaml (route species/:id, data: the species)
type: Form
title: Species
template:
  type: CollectionDetailPage
  list: [{type: Partial, ref: species-list}]
content:
  - {type: Text, container: h2, text: "${state.name}"}
```

## Redwood parameter and slot reference

What the Redwood `collection-detail-page` template (and its `collection-detail-stacker`) exposes,
and what Mateu gives you for it. The canonical page-header elements shared by every template are
documented once in [Page templates](/ux-patterns/page-templates/).

**Legend:** ✅ supported · 🟡 partial · — not supported · ⚪ deliberately out of scope

| Redwood prop / slot | Mateu | |
|---|---|---|
| **Slot** default (the list) | the listing (list or tree): `rows(searchText, HttpRequest)` + `idOf`/`titleOf`, enriched by `captionOf`/`badgesOf`, nested by `childrenOf` | ✅ |
| **Slot** `detailTemplate` (receives the item's `data`) | `detail(Row, HttpRequest)` — server-side, so it receives the row itself rather than a client-side template binding | ✅ |
| **Slot** `noSelection` | `emptyDetail()` | ✅ |
| **Slot** `search` | the list's own search box (debounced 400 ms, declared by the archetype) | ✅ |
| **Slot** `announcement` (aria-live) | live regions are installed client-side for a11y, but the backend cannot declare announcement content | 🟡 |
| `selectedItems` (**plural** — multi-selection) | selection is single: the listing's row open (`view`) sets one row | — |
| `selectContext` switcher | — the record switcher is only available inside `GeneralOverview` | — |
| List column sizing | `listWidth()` (default `24rem`), `listLabel(count)` — Mateu additions | ✅ |
| `displayOptions.mobileMenu` | Redwood: the template's own small-screen drawer for the detail; Vaadin stacks | ✅ |
| `displayOptions.density: standard \| compact` | `@Compact`, set on the view rather than as a template option | 🟡 |
| `displayOptions.goToParent` + `spGoToParent` | the page's back affordance (a back toolbar button, else the trail's parent) | ✅ |
| `displayOptions.inFlowBack` + `spInFlowBack` | — | — |
| `spSecondaryAction` | — page-level secondary actions come from the toolbar, not from the template | 🟡 |

On Redwood the page **is** the `oj-sp-collection-detail-page` component: its header, its collection
area (the search form and the listing, in its default slot) and its detail. The template's
`detailTemplate` is a client-side template it stamps for the selected item; Mateu's detail is built
by the server per selection, so the item handed to the template is only `{ id }` and the stamp paints
the detail the server sent. Picking an item is the listing's row open (`view`) round trip; nothing
selected shows `emptyDetail()` in the `noSelection` slot. The search stays a text box (not the smart
filter bar).

## Demo

`demo/demo-redwood-showcase` (Redwood renderer, port 8597) and `demo-admin-panel` (Vaadin) —
`HotelDirectory`, route `/collection-detail-demo`. Tests: `CollectionDetailSyncTest`,
`CollectionDetailTreeSyncTest`; the e2e fixtures `/arch/collection-detail-tree` (Java) and
`/yaml/collection-detail-tree` (YAML) with the renderer-agnostic `collection-detail-tree.spec.ts`.

## Known gaps

On the Redwood renderer (details and code references in [collection-detail review](https://github.com/miguelperezcolom/mateu/blob/master/design/redwood-templates/collection-detail.md)
in the repository):

- inside the template, the search is a plain text box, not the smart filter bar;
- no list toolbar, no multi-selection, no avatar per item;
- the *inline editing* and *create with a drawer* variations are composition, with no demo yet.

**See it live in the Explorer:** [Collection detail](https://explorer.mateu.io/archetypes/collections/collection-detail) · [Collection detail page](https://explorer.mateu.io/page-templates/templates/collection-detail-page)
