# Dense back-office components (design, for review)

Status: **proposal, nothing implemented**. Owner-approved feature request: the generic pieces needed
to rebuild dense, legacy GWT/GXT-style back-office screens (bookings, inventory, rates, allotments,
orders…) on Mateu without custom frontend code. Every example below uses neutral fixtures (a hotel
inventory, an order book); nothing here is specific to any one application.

Two cross-cutting sections come first because the components depend on them:

- **A. Deep nesting** — record › tabs › sub-tabs › calendar + action bar › dialog with tabs › editable
  table, with ONE Save at the top.
- **B. Hierarchical actions** — menu buttons, split buttons, sections, overflow, selection-aware
  enablement with a reason, declared once for every action surface.

Then the nine components (§1–§9), the waves, and the owner decisions.

Renderer legend used throughout:

| Short | What | Where |
|---|---|---|
| **Vaadin/Aura** | the Lit renderers; Aura depends on `mateu-vaadin`, so one implementation covers both | `libs/mateu` + `apps/vaadin` (+ `apps/vaadin-aura` skin) |
| **Redwood** | VB/JET renderer — rule: Spectra (`oj-sp-*`) / JET first, compose only when they have nothing | `apps/redwood/poc` |
| **React web** | Primer, UI5, SLDS — on RN's platform-free core plus `frontend/web/react-renderer` and per-DS overrides | `frontend/web/react-renderer`, `apps/{primer,ui5,slds}` |
| **RN** | React Native | `frontend/app/react-native` |
| **IntelliJ** | desktop / Swing | `frontend/app/intellij-plugin` |
| **Ports** | .NET + Python backends | `backend/dotnet`, `backend/python` |

Effort: **S** ≈ ≤ 3 days, **M** ≈ 1–2 weeks, **L** ≈ 3+ weeks, all backends + all renderers + tests.

---

## A. Cross-cutting: deep nesting

### Reference case (neutral)

A hotel record page:

```
Level 0  Record "Hotel 42"   [Save] [Reload]                     ← ONE save for everything below
Level 1  tabs: General | Billing | Conditions | Notes
Level 2    Conditions › sub-tabs: Prices | Offers | Allotment | Cancellation
Level 3      Prices: year calendar + legend of rates + its own action bar (Apply rate, Edit rate…)
Level 4        "Edit rate" → dialog with one tab per room type, each an editable table
```

Edits made at levels 1–4 are pending until the user presses Save at level 0; Reload discards them.

### What exists (verified)

| Need | Today | Where |
|---|---|---|
| Tabs in tabs | **Yes.** A `@Tab` field whose type has its own `@Tab` fields nests; fluent `Tab › TabLayout` nests; every strip has its own id (label collisions fixed) | `NestedTabsSyncTest`, `libs/mateu/.../tabIds.ts` |
| Cards / zones / sections in tabs | Yes, inside the same form | `SectionFormRenderer`, `FormTabArranger` |
| `@Section` inside an `@Inline` type | **No** — a nested type's fields group into tabs, not sub-sections (CLAUDE.md: "`@Tab→@Section` only works at the top level") | `FormLayoutBuilder` |
| Dialog with tabs | Yes — `Dialog.content` is any component; but the dialog is a **separate `mateu-component`** with its own state | `Dialog`, `OverlayComponentDispatcher` |
| Lazy tab content | **Only `@Subresource`** sub-listings (`Load.ON_OPEN` default, `EAGER` counts rows on the tab). A plain `@Tab` / fluent `Tab` is rendered eagerly | `Subresource`, `Subresources.java` |
| One edit state across levels | Within ONE form: nested POJOs/`@Inline` are one state (`WizardStateSerializer`/`FormViewSerializer` round-trip them). **Not** across islands (embedded `MultiView`/`AutoEditableView` fields) nor across dialogs — each is its own component with its own state and its own save | `EmbeddedOrchestratorFieldBuilder`, `MultiView` |
| Dirty warning | One flag per scope: page + one per open drawer/dialog (`dirtyGuard`) | `dirtyGuard.ts` |
| Validation focuses the field | `focusFirstInvalidField` walks shadow roots and `focus()`es the first `invalid` control — **it does NOT select the enclosing tab**: a field in a hidden `vaadin-tabsheet` panel (or a collapsed accordion/`@Details`) is found but cannot take focus, so nothing visible happens beyond the toast | `mateu-component.ts:1288` |
| Deep link to a tab | `@Tab(key)` → `Tab.routeKey`: selecting pushes `/record/7/<key>`; load reads it — but `tabIndexFromPath` only compares the **last** path segment, so `/record/7/conditions/prices` selects `prices` in the inner strip only if the outer strip is already on `conditions` (it is not on a fresh load: the outer strip sees `prices`, finds nothing, falls back to its default) | `libs/mateu/.../tabRoutes.ts` |
| Trail / levels | Approved design `design/navigation-in-depth.md` (URL = path of collection/record levels, `trail` on the wire). Tabs are not levels there | same |
| Deep-linked record toolbar | Fix on `fix/deep-linked-record-toolbar` (a48bc861ec, not merged yet): a record page opened by URL runs its own `@Toolbar` buttons via the crud mediator | `DeepLinkedRecordToolbarSyncTest` |

### Why "fields on a record page couldn't be edited" (the reported symptom)

Verified cause: **a crud/capability-listing record page is a DETAIL, always rendered read-only.**
`ViewRouteResolver.createViewComponent` builds the record's content with
`getView(..., readOnly = true, ...)`; editing exists only through the `Editable` capability, i.e. a
separate `/edit` route (or the edit drawer). So a developer (or agent) who puts editable fields on a
`Navigable.view(id)` page sees them as plain text, and the only Mateu-sanctioned way out today is
"move the form to the edit page" — which is what happened. Two secondary causes make it worse in
deep screens:

1. An embedded orchestrator field (an `AutoEditableView` island) owns its state and its Save; the
   host's Save does not see its edits.
2. A level-4 dialog is another component; its edits reach the host only if the dialog's action
   returns them (`closeModal(event, payload)` + `@SubscribeTo` on the host).

### Gaps and proposal

**A1. Editable record pages ("edit in place").** `Navigable` + `Editable` on the same type with the
same model may opt into `recordMode = EDIT_IN_PLACE`: the record route renders the edit form directly
(Save / Reload in the record toolbar, `confirmOnNavigationIfDirty` on), no `/edit` hop. Java
`@RecordPage(editInPlace = true)` on the listing (or `Crud.editInPlace()` default false, like
`editInDrawer()`); .NET `[RecordPage(EditInPlace = true)]`; Python `@record_page(edit_in_place=True)`;
YAML: a record route whose layout is a Form with `confirmOnNavigationIfDirty: true` already works and
needs nothing. Server: `ViewRouteResolver` delegates to the edit route resolver when set;
`CrudWriteGate` unchanged. **M.**

**A2. One edit state across levels ("unit of work").** Make nested containers *part of the host
form* instead of islands whenever they do not need their own server round trips:
- `@Tab`/`@Section`/`@Inline` nesting at any depth stays one state (exists) — lift the
  "`@Section` inside `@Inline`" limit so a level-2 sub-tab can hold titled sections (`FormLayoutBuilder`
  recursion). **S.**
- **Dialog bound to the host state**: `Dialog.bind("rates")` / `Drawer.bind(...)` — the overlay edits a
  *sub-tree of the host's state* (`rates.<roomType>[]`) instead of its own: the overlay's fields are
  rendered with the host's `mateu-component` as owner (state path prefix), "Apply" closes it and leaves
  the host dirty, "Cancel" restores the snapshot taken when it opened. Wire: `DialogDto.boundStatePath`
  (+ `DrawerDto`). Pure client mechanics (libs/mateu `ConnectedElement`, Redwood overlay registry
  context, RN overlay host, IntelliJ overlay views); the server validates the whole tree on Save.
  **M.** (Islands that DO need their own actions — a sub-listing with paging — stay islands.)
- **Pending edits of islands**: an island may declare `participatesInHostSave = true` (Java
  `@Inline(participatesInHostSave=true)` on the embedded field): its state is posted with the host's
  Save under `_islands.<fieldId>` and its own Save button is hidden. Decision D-A2 below — it is the
  riskiest part. **M.**

**A3. Validation opens the tab holding the error.** `focusFirstInvalidField` becomes
`revealFirstInvalid`: walk up from the invalid control (crossing shadow roots via `getRootNode().host`)
and, for each `vaadin-tabsheet`/`mateu-adaptive-tabs`/`vaadin-details`/accordion panel/`mateu-foldout`
panel on the way, select/open it; then focus. Plus a badge with the error count on each tab that
holds errors (`Tab.badge` exists on the record — fill it client-side from `data.errors` via the field
→ tab map the strip already knows). Server errors for fields not rendered (lazy tab never opened) are
listed in the toast and open their tab on click. Redwood: `oj-tab-bar` selection + `oj-sp` section
expand (poc `a11y.mjs`); RN: tabs are state in `TabLayoutRenderer`; IntelliJ: `JTabbedPane.setSelectedComponent`.
Pure frontend, no wire change. **S–M.**

**A4. Deep links to a tab path.** `tabIndexFromPath` → `tabPathFromUrl`: the route keys of every strip
on the page, outermost first, matched against the URL's trailing segments **as a sequence**
(`/hotels/42/conditions/prices` → outer `conditions`, inner `prices`). Selecting an inner tab pushes
the full path. Consistent with `navigation-in-depth.md`: tab keys are a *suffix inside a record level*,
never levels of the trail (the trail stops at the record; the selected tab path is drawn after it,
non-clickable, only when ≥ 2 deep). Server: `RouteSegmentUtils` already tolerates trailing segments on
a record route (tab keys) — pin it for 2+ segments. Ports: same key rule. **S.**

**A5. Lazy tabs.** `@Tab(load = ON_OPEN)` / fluent `Tab.lazy(true)` (record field `lazy`, wire
`TabDto.lazy`): the server sends the tab's content as a `ServerSideComponent` placeholder resolved on
first selection — the mechanism `@Subresource` already uses, generalised. State of a never-opened
lazy tab is not posted (and A2's Save validates only what was loaded + the server's own rules).
**M.**

**A6. Actions scoped to their level.** Today an action bubbles to the first `mateu-component` that
advertises it. Rule to document and pin: an action declared on a level's model (a sub-tab's `@Inline`
type, a dialog) runs with that level's state slice and selection (nested-form action ids
`nested-form-action-<path>-<method>` already carry the path; extend to depth > 1 — verify
`RunMethodActionRunner` resolves a multi-segment path). Selection of a grid inside a level is
`<fieldPath>_selected_items`. **S.**

**A7. A permanent 4-level reference screen.** Fixture in `e2e/sut` (`/backoffice/hotel/42`, neutral
data): the reference case above, built with the Java declarative API (and a YAML twin). Tests:
`DeepNestingSyncTest` (core, wire shape + one-save semantics), Playwright
`e2e/tests/shared/deep-nesting.spec.ts` on every adapter (edit at levels 1–4 → one Save persists all;
Reload discards; invalid field in a hidden sub-tab → that tab opens; deep link to the sub-tab; dirty
prompt on leave), and a task in the UX suite (`e2e/ux/tasks.mjs`: "change the price of a double room
on 3 May, save") run by every profile on every renderer. Redwood `test-pms.mjs` fixture of the wire.
**M** (fixture + specs), then grows with each wave.

Effort for A as a whole: **L** (A1 M, A2 M–L, A3 S–M, A4 S, A5 M, A6 S, A7 M).

---

## B. Cross-cutting: hierarchical actions

### What exists (verified)

| Need | Today | Where |
|---|---|---|
| Menu button | `ButtonGroup(id, label, …, buttons, primary)` / `@Toolbar(group = "Documents")` / `@Button(group)` → wire `Button` with `children` | `ButtonGroup.java`, `ButtonDto.children` |
| Split button | `ButtonGroup.primary` / `@Toolbar(groupPrimary = true)` → `ButtonDto.split = true`; every renderer checks `isSplitButton` first | `button-group.md` |
| Separators | `Button.separatorBefore`, `@Toolbar(separatorBefore)`; `MenuSeparator` exists for menus | `Button`, `MenuSeparator` |
| Nested submenus | **No** — `ButtonGroup.buttons` is `List<Button>`, one level | |
| Section headings inside a menu | **No** | |
| Overflow "…" | **Page header only** (`mateu-content-header`: primaries inline, secondaries move to "…" when they don't fit; `actionsOverflow`). Listing toolbars, dialog footers, row action columns: no | `mateu-content-header.ts` |
| Bulk enablement by selection | `@ListToolbarButton(rowsSelectedRequired = true)` → `Button.rowsSelectedRequired` → disabled while nothing is selected (`selectionGate.ts`, used by Vaadin and React web) | `selectionGate.ts` |
| Enablement by state | `@DisabledUnless` (permissions, server), `disabled` flag; field rules (`Rule` with `RuleFieldAttribute.disabled/hidden`) target **fields**, not buttons | `Rule.java` |
| Disabled reason | **No** | |
| Confirmation | `Action.confirmationRequired` + `ConfirmationTexts`; `@ListToolbarButton(confirmationRequired)` | |
| Row actions | `ColumnAction(methodNameInCrud, label, icon, disabled)` / `ColumnActionGroup(actions[])` — a **different** model from `Button` (no children, no separators, no reason) | `ColumnAction*.java` |
| App header menus | `AppHeaderAction.menu(...)` — a third model | `AppActionsSupplier` |
| Keyboard | Split ▾ is named "More actions"; Vaadin `vaadin-menu-bar` gives the menu-button ARIA pattern; others per renderer | `renderButton.ts` |

### Gaps

Three action models (Button/ButtonGroup, ColumnAction, AppHeaderAction) with different abilities;
one level of nesting; no sections; no reason; no selection rule beyond "≥ 1 row"; overflow only in
the page header.

### Proposal — one action tree, every surface

**B1. One model.** `Button` stays the leaf and the node: `ButtonGroup` gains
`List<UserTrigger> items` (Button | ButtonGroup | `ActionSection(label, items)` | `MenuSeparator`),
so groups nest to any depth (renderers cap the visible depth at 3; deeper is a modelling smell the
validator warns about). Declarative: `@Toolbar(group = "Documents/Print")` — a `/` path nests (same
convention Python's `@menu_group` already uses), `section = "Export"` puts it under a heading.
Row actions: `ColumnAction`/`ColumnActionGroup` are **mapped onto the same wire `Button` tree**
(`GridColumnDto` row-actions → `ButtonDto` children), so a row's "⋮" is a menu button like any other;
the old records stay (japicmp) as builders of it. Dialog footers and `AppHeaderAction` emit the same
tree. **M.**

**B2. Enablement and visibility, client-evaluated, with a reason.** On `Button`:
`enabledWhen` / `visibleWhen` (expression strings for the existing sandboxed engine
`infra/ui/expression.ts` — scope `state`, `data`, `appState`, `appData`, plus **`selection`** (the
listing's/grid's selected rows) and `selectionCount`), `disabledReason` (text, `${…}` interpolated),
and `selection = NONE | ONE | MANY | ANY` sugar (compiled to an `enabledWhen`). Java:
`@Toolbar(enabledWhen = "state.status == 'OPEN'", disabledReason = "Only open orders can be invoiced",
selection = MANY)`, likewise `@ListToolbarButton`, `@Button`; .NET `[Toolbar(EnabledWhen=…)]`, Python
`@toolbar(enabled_when=…)`; YAML keys of the same names on `Button`. The server re-checks (strict
action mode already refuses unadvertised ids; add: evaluate `enabledWhen` server-side with the
`ProxyExpression` evaluator the three backends share, refusing with the `disabledReason`). The reason
is shown as the tooltip of the disabled item AND announced (it is the item's accessible description).
Conformance: cases in `conformance/client/expressions.json` for `selection.*`. **M.**

**B3. Per-item confirmation** — exists on the action; make it reachable from the leaf `Button`
(`confirm = "Delete {selectionCount} rows?"`) so a menu item confirms without its own `Action` entry.
**S.**

**B4. Overflow everywhere.** Extract the page header's overflow (`actionsOverflow`) into a shared
`actionBar` helper used by page toolbars, listing toolbars, bulk bars (§4), dialog footers and
calendar/matrix action bars: primaries inline, then by declared `order`, the rest into "More ▾"
(a menu button of the same tree, sections kept). **S–M.**

**B5. Keyboard / ARIA.** Menu-button pattern (WAI-ARIA APG): `aria-haspopup="menu"`, `aria-expanded`,
arrows move, Enter/Space activate, Esc closes and returns focus, type-ahead by first letter, submenus
on →/←. Vaadin: `vaadin-menu-bar` (nested items native). Redwood: `oj-c-menu-button` /
`oj-menu-button` with `oj-c-menu-*` submenus and `oj-option` dividers; split = `oj-c-split-menu-button`
(Spectra/JET first). React web: Primer `ActionMenu`/`ActionList` (groups, dividers, descriptions,
inactive items with reason), UI5 `ui5-menu` + `ui5-split-button`, SLDS `slds-dropdown` +
button-group. RN: bottom sheet (`ui/controls.tsx`) with section headers; IntelliJ: `JPopupMenu` with
`JMenu` submenus, `ActionGroup`-like separators, disabled tooltip. **M** across renderers.

Tests: `HierarchicalActionsSyncTest` (tree shape from annotations, fluent, YAML; server refusal with
reason), libs/mateu vitest (`actionBar.test.ts`, `enabledWhen` evaluation), Redwood `test-pms.mjs`,
RN + IntelliJ unit tests, e2e `hierarchical-actions.spec.ts` (keyboard walk of a 3-level menu,
disabled reason read by the screen reader profile), wire-schema regen.

Effort for B: **M–L**.

### B — implementation contract (wave 0, 2026-12-06)

What every backend emits and every renderer honours. The wire stays the three models (D-B1); each
gains the same abilities. All new members are additive ("absent == default").

**Wire `ButtonDto`** (also reached by YAML `Button`/`ButtonGroup`, fluent `Button`/`ButtonGroup`):

| Member | Meaning |
|---|---|
| `children` | unchanged shape, now NESTS: a child with `children` is a submenu (depth ≤ 3 drawn, see menu model) |
| `section` | heading of the section this item belongs to inside its menu. Consecutive siblings with the same non-blank `section` form one section |
| `enabledWhen` | expression; falsy → the item is disabled |
| `visibleWhen` | expression; falsy → the item is not drawn |
| `disabledReason` | `${…}` text shown when the item is disabled (any cause): tooltip AND accessible description |
| `confirm` | `${…}` text; the client asks it (OK/Cancel) before dispatching; Cancel sends nothing |

Expression scope (client): `state`, `data`, `appState`, `appData`, `selection` (rows), `selectionCount`.
`selection` = `state[<listingId>_selected_items]` for a button of a listing/grid toolbar, else
`state.crud_selected_items`, else the first (by sorted key) `*_selected_items` array, else `[]`.
Evaluation errors fail OPEN (visible / enabled), the server re-check is the backstop.

`enabled = !disabled && (!rowsSelectedRequired || selectionCount > 0) && truthy(enabledWhen ?? true)`;
`reason = enabled ? null : interpolate(disabledReason) || null`.

**Selection sugar** (`selection = ANY | NONE | ONE | MANY` on `@Toolbar`/`@Button`/
`@ListToolbarButton`, .NET `Selection`, Python `selection=`) is compiled by the SERVER into
`enabledWhen` (`selectionCount == 0` | `selectionCount == 1` | `selectionCount >= 1`, ANDed before a
declared `enabledWhen`: `(selectionCount == 1) && (<declared>)`) and, when no `disabledReason` is
declared AND no `enabledWhen` is declared, the default reason `Clear the selection first` /
`Select one row` / `Select at least one row`. `MANY` also sets `rowsSelectedRequired`. No `selection`
member on the wire.

**Declarative nesting**: `group = "Documents/Print"` — `/` nests (the outer group "Documents", inside it
the submenu "Print"); `section = "Export"` sets `section`. The first member marked `groupPrimary`
makes the OUTER-most group a split button (unchanged rule, applied per level).

**Fluent**: `Button.section/enabledWhen/visibleWhen/disabledReason/confirm`; `ButtonGroup` gains
`items` (`Button | ButtonGroup | ActionSection | MenuSeparator`, appended after `buttons`) and
`section/visibleWhen/enabledWhen/disabledReason`; `ActionSection(label, items)` flattens into its
items carrying `section = label`; a `MenuSeparator` in `items` sets `separatorBefore` on the next item.

**Row actions (`ColumnAction`, row data — no DTO)**: gains `section`, `separatorBefore`,
`disabledReason`, `confirm`, `children` (`List<ColumnAction>`, submenu). Enablement stays per row,
decided by the server (`disabled`). A row's ⋮ (`ColumnActionGroup`) is drawn with the menu model.

**App header (`AppHeaderAction` → `AppHeaderActionDto`)**: gains `section`, `separatorBefore`,
`disabled`, `disabledReason`, `confirm`, `enabledWhen`, `visibleWhen` (scope: `appState`, `appData`,
`state = {}`, `selection = []`).

**Menu model** (pure, pinned by `conformance/client/action-enablement.json` `menus`): a menu's
entries from its `children` + scope → `[{kind: "heading", label} | {kind: "separator"} |
{kind: "item", label, actionId, route, enabled, reason, confirm, children?}]`:
hidden items dropped; a group whose children are all hidden dropped; a separator before an item with
`separatorBefore`, and when the `section` changes (a heading follows when the new section is
non-blank); never a leading, trailing or doubled separator; menu level 1 = the trigger's menu, an
item with children opens a submenu up to level 3; at level 3 an item with children is replaced by a
heading (its label) followed by its children inlined (recursively flattened).

**Overflow** (pure, `overflow` in the corpus): `overflowSplit(buttons, capacity)` — hidden dropped;
if `count ≤ capacity` all inline; else `capacity - 1` slots (one for "More ▾") are filled first by the
`buttonStyle == "primary"` items, then the rest, both in declared order; inline drawn in declared order,
the remainder becomes the "More ▾" menu's children (in declared order, sections kept). Capacity is
measured by each renderer (width / platform).

**Server re-check (D-B2)**: before an action method / fluent button handler runs, the server finds the
button that dispatches it (annotation on the method; the fluent tree of a `ComponentTreeSupplier`)
and, when it declares `enabledWhen` (incl. compiled selection), evaluates it with the proxy expression
evaluator over `state` (componentState), `appState`, `selection`/`selectionCount` (rule above, no
listing id). An expression naming a client-only root (`data`, `appData`) or outside the subset is NOT
checked. Falsy → refused with `UserFacingException(<interpolated disabledReason>)`, else
`This action is not available.`, never run. Same texts in Java/.NET/Python.

**Keyboard/ARIA (B5)**: menu button pattern — `aria-haspopup="menu"`, `aria-expanded`, ↑/↓ move,
Enter/Space activate, Esc closes and returns focus to the trigger, type-ahead by first letter, →/←
open/close submenus; a disabled item stays focusable and reads its reason (`aria-disabled` +
description). Natives: platform idioms (RN bottom sheet with section headers, IntelliJ `JPopupMenu`
+ `JMenu`, disabled items with tooltip).

---

## 1. Compact density per app

**Exists.** `@Compact` (TYPE) on a page → `StyleConstants.COMPACT` (Lumo `--lumo-size-*`,
`--lumo-space-*`, form-layout and card spacing; font size deliberately unchanged) injected on the page
container; `compact-changed` makes `mateu-app` drop content padding; grids get Vaadin's `compact`
row theme; `CrudlDto.compact`; ports have `CompactCrudTests` / `test_compact_crud.py`. Redwood has
compact handling in `tables.mjs`/`pageProjection.mjs`; UI5 tokens/ListingTable/PageFrame; SLDS
`structure.tsx`; RN `controls.tsx`/`FormFieldRenderer`.

**Gap.** Per page only; no app-wide choice; no user choice; font size never shrinks; listings and
shell chrome (menu, header) unaffected; renderers implement "compact" ad hoc.

**Proposal.**
- `@App(density = Density.COMPACT)` — enum `Density { DEFAULT, COMPACT, DENSE }`. `COMPACT` = today's
  preset; `DENSE` adds smaller font (`--lumo-font-size-*` one step down, row height ~28px, cell padding
  4px) for GXT-like grids. `@Compact` on a page stays and still wins locally. Fluent `AppShell.density`,
  YAML `type: AppShell` `density:`, .NET `[App(Density = Density.Compact)]`, Python
  `@app(density="compact")`.
- Wire `AppDto.density` ("default" | "compact" | "dense"). Optional `@App(densityToggle = true)` →
  user switch next to the theme toggle, stored in `localStorage['mateu-density']` (same layering as
  the theme).
- Renderers set **one root attribute** `data-mateu-density` on the shell and each DS maps it to its
  own density system: Vaadin/Aura Lumo/Aura size tokens; Redwood — Spectra has no global density
  switch, JET tables have `display="grid"` + scroll policies; use the JET "compact" variants where they
  exist (`oj-c-button size="sm"`, table `layout="contents"`) and tighten app.css spacing **without
  overriding Spectra page templates** (Redwood rule); UI5 `ui5-content-density-compact` (native);
  SLDS `slds-table_compact`/density tokens; Primer `size="small"` + `--base-size-*`; RN theme scale
  in `src/theme.ts`; IntelliJ `JBUI.scale` + smaller row height.

**Tests.** `AppDensitySyncTest`, ports, vitest for the attribute, UX suite contact sheet at both
densities. **Effort S–M.** Reuses `StyleConstants.COMPACT` verbatim for `COMPACT`.

---

## 2. Grid cell rendering + one row per child item

**Exists (more than expected).**
- Status cells coloured by value: `dataType=status` + `@Status(mappings)` and `GridColumn.tones`
  (value → success|warning|danger|info|neutral, usually from `types.yaml`), `valueLabels`
  (`renderStatusCell`; React web `cellTone`).
- Row colour by rule: `@RowStatus` (experimental) on a row field → `CrudlDto.rowStatusField` →
  coloured left edge + light wash (`mateu-table.ts` `cellPartNameGenerator`); Python port has it.
- Icon cells: `stereotype=icon` renders a comma-separated list of icon names from the value
  (`iconColumnRenderer.ts`). Boolean cells render ✓/✗.
- Link cells: `stereotype=link` (`href`, or `column.text` + `actionId` → link-styled button);
  `@LinkTo` on a field.
- Grouping: `@GroupBy` + `@Aggregate` → `CrudStore.summaries` → `ListingData.groups` → interleaved
  group rows with per-group aggregates; multi-line rows `@Line`; `@Details` expandable row.

**Gap.**
- Icon **by value** (type `HOTEL` → bed icon, `confirmed` → ✓ green) — today the value must *be* the
  icon name. No tone on icons, no tooltip per icon.
- Row colour by **rule** — `@RowStatus` reads one field's value; no expression (`overdue && amount > 0`).
- Cell tone by **rule** (negative numbers red, threshold).
- "One row per child item grouped by a parent key": `@GroupBy` gives a header row per group, but GXT
  screens show the **parent's columns once** (row-spanned/blanked on repeated rows) with child columns
  per row, and actions/selection act on the parent.

**Proposal.**
- `GridColumn.icons` — `Map<String, IconSpec(icon, tone, label)>` value → icon (+ tone, + accessible
  label); annotation `@IconCell({@IconFor(value="HOTEL", icon=BED, label="Hotel"), …})`, or reuse field
  types: `types.yaml` entries gain `icons:` beside `tones:`. Wire `GridColumnDto.icons`. Renderers:
  Vaadin/Aura `renderIconCell` (look up, fall back to today's behaviour); Redwood `oj-c-icon` / Redwood
  icon font in the cell template; React web DS icons; RN `wireIcons.ts`; IntelliJ icons.
- `GridColumn.toneWhen` / `RowStyle.toneWhen` — list of `(expression, tone)` evaluated client-side by
  the sandboxed engine with scope `row` (add `row` to the scope for listing contexts). Java
  `@ToneWhen(expr="row.amount < 0", tone="danger")` on a field (cell) and on the row class (row);
  `@RowStatus` stays and is sugar for `toneWhen` on equality. YAML on `GridColumn`/`Listing`. Ports same.
- `@GroupBy(display = GroupDisplay.SPAN)` (default `HEADER` = today) + `@GroupColumns({"ref","customer",
  "arrival"})` on the row class: rows arrive flat (one per child), the renderer blanks repeated parent
  cells and draws a thicker separator between groups; selection/row click resolve to the parent key
  (`groupKey` path). `CrudlDto.groupDisplay`, `groupColumns`. Vaadin: `cellPartNameGenerator` + blank
  renderer (no real rowspan in vaadin-grid — accepted); Redwood: `oj-table` has no rowspan either →
  same blanking via cell template class; React web/RN/IntelliJ same rule (pure helper in RN core
  `crudListing.ts` + libs/mateu `listingGroups.ts`).

**Tests.** `CellRenderingSyncTest` (wire), conformance expressions for `row.*`, vitest/RN/IJ helper
tests, e2e `cell-rendering.spec.ts` on an orders fixture. **Effort M.** Reuses tones, field types,
`listingGroups`, expression engine.

---

## 3. Always-visible summary band above a listing

**Exists.** `@Aggregate` → `ListingData.aggregates` (whole filtered set) drawn as a **footer**
(`mateu-table.ts` totals footer) + group rows; `CrudStore.summaries(searchText, filters, criteria,
aggregates, groupBy)` (overridable for DB); `HeaderSupplier.header(rq)` puts components above a
listing page — but it is built with the page, **not re-run on search**, so it does not follow filters.

**Gap.** A band (not a footer) with **one line per key** (e.g. totals per currency), recomputed with
every search; footer totals across mixed currencies are meaningless.

**Proposal.**
- `ListingData.summary` — `ListingSummaryBand(List<SummaryLine>)` where
  `SummaryLine(label, List<SummaryValue(label, value, dataType, tone)>)`; returned by `search(...)`
  together with the page, so it ALWAYS follows the filters (same request, same criteria).
- Declarative sugar: `@Summary(by = "currency")` on the row class + `@Aggregate` columns → the core
  computes one line per distinct `currency` through `CrudStore.summaries` with `groupByField =
  "currency"` (existing machinery, a second grouping just for the band). Override
  `Listing.summary(SearchRequest, rq)` for custom lines.
- Wire `ListingDataDto.summary` (data, not metadata); `CrudlDto.summaryPosition` (`top` default,
  `bottom`). Renderers: Vaadin/Aura a light band in `mateu-table-crud` between filter bar and grid;
  Redwood — a compact `oj-sp-scoreboard`-like row is too heavy; use plain text in the listing's
  header slot of the page template (`@listing-body`), Redwood type tokens; React web a muted bar;
  RN under the search bar; IntelliJ a label row.

**Tests.** `ListingSummaryBandSyncTest` (lines follow a filter), e2e on an orders fixture with two
currencies. **Effort S–M.** Reuses `summaries`, `AggregateFunction`, money formatting.

---

## 4. Detail page: 4-column header + child grid with selection + bulk bar

**Exists.** `@FormLayout(columns = 4)` and `@Section(columns = 4)` (explicit N wins), `@Zones`,
`@Section(propertyList, frameless)`, header `@KPI` facts, `EntityHeader`. Grid fields
(`@Stereotype(grid)`) have multi-row selection written to `<field>_selected_items` (shift-range
included, `mateu-grid.ts`), `@OnRowSelected` (single), editable columns, `@Subresource` sub-listings
with their own toolbars and `@ListToolbarButton(rowsSelectedRequired)`.

**Gap.**
- Dense header: label-aside in 4 columns wraps badly; property rows are single-column by design.
- A **grid field** (not a sub-listing) has no toolbar of its own: buttons acting on its selection
  must be page toolbar methods reading `HttpRequest.getSelectedRows` by convention; no bulk bar that
  appears with the selection, no count, no "clear selection".

**Proposal.**
- `@Section(columns = 4, dense = true)` → read-only property cells in a 4-col grid (label above value,
  small caps) — a `propertyList` variant (`PropertyGrid` layout id) reusing `asPropertyList`. **S.**
- `@GridActions` on a grid field's type, or `@Button(forGrid = "rooms", selection = MANY)` methods
  on the page: a **bulk action bar** bound to that grid — hidden/collapsed until a row is selected,
  then "3 selected · [Confirm] [Cancel] [More ▾] · Clear". Uses B's tree (+ `selection` rule) and B4's
  overflow. Typed `List<Row>` parameter hydrated from `<field>_selected_items` (the crud path does it
  for listings; extend `RunMethodActionRunner` to grid fields). Wire: `FormFieldDto.bulkActions`
  (List<ButtonDto>). Same bar for listings (`@ListToolbarButton` items move into it when
  `bulkBar = true` on the listing). Renderers: Vaadin bar above the grid; Redwood — Spectra has no
  bulk bar component; `oj-table` selection + an `oj-toolbar` that appears (Redwood "Table with
  selection" guidance puts actions in the table toolbar); React web Primer "selection bar" pattern /
  UI5 table toolbar / SLDS list header; RN bottom action bar in selection mode; IntelliJ toolbar.
  **M.**

**Tests.** `BulkBarSyncTest`, e2e on an order-with-lines fixture, UX task "confirm two lines".
**Effort M** (S + M). Depends on B.

---

## 5. Workspace tabs (MDI)

**Exists.** Nothing app-level: `AppLayout.SPLIT` (two panes), `AppVariant.TABS` (menu as tabs, one
screen at a time), recents in the command center, per-tab dirty scopes only for overlays.

**Gap.** Open several screens/records side by side as closable tabs inside the shell, each keeping
its state (filters, scroll, unsaved edits) while another is in front.

**Proposal.**
- `@App(layout = AppLayout.WORKSPACE)` (new `AppLayout` value; fluent/YAML `layout: workspace`,
  .NET/Python same). Wire `AppDto.layout = "workspace"` + optional `maxWorkspaceTabs` (default 12).
- Client-only mechanics: the shell keeps a list of `{id, route, title, dirty}`; each tab is its own
  **`mateu-ux` kept mounted** (hidden, not destroyed — that is what keeps state; Lit re-render
  identity rules apply: `guard`/stable ids, see "Re-render identity"). Opening: menu click = replace the
  current tab; Ctrl/⌘-click, middle click, a row's "Open in new tab" (row action), or
  `NavigateTo(..., target = "tab")` command = new tab. The URL is the active tab's route; the tab list
  persists in `sessionStorage` (routes only — never content, same rule as the route-structure cache),
  restored as unloaded tabs that load on selection. Close with unsaved changes asks (`dirtyGuard` gains
  one scope per workspace tab). `SetWindowTitle` from a tab's answer names the tab; a record's trail
  label (navigation-in-depth) too.
- Renderers: Vaadin/Aura `vaadin-tabs` + closable tab template; Redwood — Spectra has no MDI; JET
  `oj-c-tab-bar` with `removable` items (JET supports remove) in the shell's content header, each tab a
  VB content context — **largest cost**, the VB shell assumes one content page; React web DS tab bars
  (Primer `UnderlineNav` lacks close → custom; UI5 `ui5-tabcontainer`; SLDS tabs with close);
  RN: a phone has no room for a tab strip, so the workspace is an **"Open screens" switcher** (a
  count chip in the top bar → bottom sheet listing the open screens, swipe to close), each screen kept
  mounted in its own stack — same model, same close-asks rule; IntelliJ: **native** — views already
  open as editor tabs (`MateuViewManager`), map `workspace` to it.
- Memory guard: tabs beyond N are unmounted to "unloaded" (state lost only if clean; dirty tabs are
  never evicted — refuse to open the N+1th instead, with a message).

**Tests.** vitest workspace model (pure: open/replace/close/evict/restore), e2e `workspace-tabs.spec.ts`
(two records open, edit one, switch, come back, state intact; close dirty asks), Redwood chains test.
**Effort L** (Redwood dominates). Reuses mateu-ux, dirtyGuard, SetWindowTitle, IntelliJ editor tabs.

---

## 6. Month × day calendar strip

**Exists.** `MatrixGrid` — rows (in collapsible `MatrixSection`s) × `MatrixColumn`s (with `group`
header spanning, column `tone`) of `MatrixCell(value, tone, link)`; `cellActionId`/`editActionId` with
`{_rowId, _columnId, _value}`; Redwood on `oj-data-grid`; Vaadin `mateu-matrix-grid`; RN/IntelliJ/ports.
`PlanningBoard.rangeSelectActionId` (drag across empty cells → `_resourceId, _start, _end`).
`Calendar.days` (`CalendarDay(date, label, tone)`) + `dayActionId` in the month view.

**Gap.** Rows = months, columns = 1–31 is a MatrixGrid shape, but cells lack a **glyph**, a
**tooltip**, a **disabled** state (31 Feb), and there is **no cell selection** (click, drag rectangle,
shift-extend) nor actions on the selection.

**Proposal — extend MatrixGrid (no new component).**
- `MatrixCell` gains `icon` (glyph token), `tooltip`, `disabled`.
- `MatrixGrid` gains `selection` (`NONE` | `CELL` | `RANGE` | `ROW_RANGE`) and `selectionActions`
  (List<Button> — B's tree, with `selection` rules), plus `selectionActionId` (fires on change, optional).
  Selection is client state `<id>_selection = [{rowId, columnIds[]}…]`, sent with any action;
  Java helper `MatrixSelection.from(rq, id)` → typed list of (rowId, columnId).
- Sugar builder `MatrixGrid.monthDayStrip(id, YearMonth from, YearMonth to, Function<LocalDate,
  MatrixCell>)` → rows per month, columns `d1…d31`, disabled impossible days, weekend column tone per
  row is impossible in a column model → use cell tone (`weekend` tone).
- YAML: same keys on `MatrixGrid`; .NET/Python ports extend their MatrixGrid.
- Renderers: Vaadin `mateu-matrix-grid` (pointer drag rectangle, Shift+arrows, aria-selected);
  Redwood `oj-data-grid` **native** `selection-mode="{cell:'multiple'}"` (JET first) → selection
  translated in `poc/matrix.mjs`; React web own grid in core; RN long-press + drag (pattern of
  `core/kanban.ts`); IntelliJ `JTable` cell selection (native).

**Tests.** `MatrixSelectionSyncTest`, vitest selection model (pure: rectangle, extend, toggle),
Redwood `test-pms.mjs`, e2e `month-day-strip.spec.ts` (inventory fixture: stop-sell a range).
**Effort M.**

---

## 7. Matrix editor (rows with sub-rows × dates, editable numbers)

**Exists.** MatrixGrid editable rows (`MatrixRow.editable` → `editActionId`), sections as one level of
grouping, `emphasis` rows, column tone (weekend shading possible via `MatrixColumn.tone`), cell tone
(server-decided).

**Gap.** Rows with **sub-rows** (room type › allotment / release / sold) beyond one section level;
**numeric** editing (input type, min/max, step, no free text); negatives highlighted **live** after an
edit (today tone comes from the server only); editing many cells then saving once (today each edit
fires `editActionId`); keyboard grid editing (type to edit, Enter/Tab move); paste a range.

**Proposal — extend MatrixGrid.**
- `MatrixRow.children` (List<MatrixRow>, collapsible; sections stay as the top level) — tree rows.
  Redwood: `oj-data-grid` over the `FlattenedTreeDataProviderView` it already uses for sections →
  nesting is free.
- `MatrixRow.editor` = `MatrixEditor(type: number|integer|text, min, max, step)`.
- `MatrixGrid.toneRules` — `(expression over value, tone)` client-evaluated (`value < 0` → danger),
  same engine as §2.
- `MatrixGrid.editMode` = `IMMEDIATE` (today: each edit runs `editActionId`) | `BATCH`: edits stay in
  client state `<id>_edits = {rowId: {colId: value}}`, the grid participates in the host form's
  dirty/Save (cross-cutting A2), `MatrixEdits.from(rq, id)` reads them.
- Paste: TSV from clipboard into the selected rectangle (§6 selection) in BATCH mode.

**Tests.** `MatrixEditorSyncTest`, vitest edit model + paste parsing, Redwood/RN/IJ tests, e2e
(allotment fixture: edit 5 cells, one negative turns red, Save once). **Effort M.** Shares the
selection model with §6 — do 6 and 7 together.

---

## 8. Colour calendar painter

**Exists.** `Calendar` month/week/day/list with `CalendarDay(date, label, tone)` and `dayActionId`
(Redwood draws its own grid — Spectra `oj-sp-calendar` is event-oriented); `MatrixGrid` (§6) could
draw a year as a strip but not as mini-calendars.

**Gap.** A **year view** of 12 month mini-calendars; multi-day selection (click, drag, weekday
filter "all Mondays", range); a **legend of brushes** (each colour = a rate/season with a summary
line); "apply brush to selection"; open/edit a brush in a dialog.

**Proposal — extend Calendar.**
- `CalendarView.year` (12 mini-months, `month` anchor = first month; `months` count, default 12).
- `CalendarDay` gains `color` (any CSS colour, for brushes beyond the tone palette) and `tooltip`.
- `Calendar.selection` (`NONE` | `DAYS`) + `selectionActions` (B's tree) + selection helpers in the
  toolbar: weekday filter chips (Mon…Sun), "select range", "clear". Client state
  `<id>_selectedDays = [ISO dates]`; `CalendarSelection.from(rq, id)`.
- `Calendar.legend` = `List<CalendarBrush(id, label, color, summary, actionId)>`; the painter flow:
  select a brush (client state `<id>_brush`), select days, press "Apply" (an action receiving
  `_brush` + `_days`) — or `paintMode = true`: clicking a day with a brush selected applies it at
  once (`paintActionId`). Brush `actionId` opens the brush's dialog (a normal action returning a
  `Dialog`, bound to host state per A2 when edits must wait for Save).
- Renderers: Vaadin/Aura new year layout in the calendar element (CSS grid of mini-months); Redwood
  — no Spectra/JET year calendar (`oj-sp-calendar` = FullCalendar views; no year grid) → composed
  grid in `poc/calendar.mjs` (already owns month/week/day), legend as `oj-c-list-view` of swatches;
  React web/RN/IntelliJ: their calendar renderers gain the year layout (RN: one month per screen
  width, swipe; legend as chips).

**Tests.** `CalendarPainterSyncTest`, vitest selection (weekday filter, drag across months), e2e
(rates fixture: select all weekends of July, apply "High season"). **Effort M–L.**

---

## 9. Editable spreadsheet grid (dynamic columns, row filters, add column)

**Exists.** Grid fields with editable columns (static, from the row class); `@InlineEditing` listings
(one row saved per cell commit, `update-row`); fluent `Listing`/`Grid` with a `List<GridColumn>` built at
runtime (dynamic columns possible, editable via `GridColumn.editable/editorType`); MatrixGrid editable
rows.

**Gap.** Dynamic columns **plus** editing **plus** batch save in one piece; column groups (rates per
board basis…) as editable; row filters on the grid itself (not a listing search); "Add column" by
the user.

**Proposal — MatrixGrid again, not a new spreadsheet.** With §6–7 the MatrixGrid already has dynamic
columns, column groups, editable cells, batch edits, selection and paste. Add:
- `MatrixGrid.rowFilter` (client-side text + per-column value filter over row labels/`MatrixRow.attributes`),
  `MatrixRow.attributes` (Map, like `PlanningResource.attributes`) + `attributeColumns` (frozen left
  columns, the PlanningBoard idea).
- `MatrixGrid.addColumnActionId` → "+" column header; the action returns a `Dialog` (column form) and
  answers the grid with the new column (re-render; batch edits preserved by id).
- Column-level `MatrixColumn.editor` (overrides the row's) for typed columns.
**Effort M** (after 6–7). Decision D-9 below: whether to instead make `@InlineEditing` grids batch.

---

## Summary table

| # | Item | Status today | Effort |
|---|---|---|---|
| A | Deep nesting (edit-in-place record, one save, reveal invalid tab, tab-path deep links, lazy tabs, 4-level regression screen) | partial | L |
| B | Hierarchical actions (one tree, nesting, sections, enabledWhen + reason, overflow everywhere, ARIA) | partial | M–L |
| 1 | App-wide density | partial (`@Compact` per page) | S–M |
| 2 | Cell rendering (icon by value, tone/row by rule, parent-span grouping) | partial (status tones, `@RowStatus`, icon/link stereotypes, `@GroupBy`) | M |
| 3 | Summary band per key, following filters | partial (footer totals, `summaries`) | S–M |
| 4 | Dense 4-col header + grid-field bulk bar | partial (`columns=4`, grid selection) | M |
| 5 | Workspace tabs (MDI) | new | L |
| 6 | Month × day strip | partial (MatrixGrid, PlanningBoard range) → extend MatrixGrid | M |
| 7 | Matrix editor | partial (MatrixGrid editable rows) → extend MatrixGrid | M |
| 8 | Colour calendar painter | partial (Calendar days) → extend Calendar | M–L |
| 9 | Editable spreadsheet grid | partial → extend MatrixGrid | M |

## Waves

- **Wave 0 — foundations (first):** A3 reveal-invalid-tab, A4 tab-path deep links, A6 scoped actions,
  A7 the 4-level reference screen (empty levels filled as later waves land), B1–B5 hierarchical
  actions. Everything after needs them (bulk bar, matrix/calendar action bars, dialogs in deep screens).
- **Wave 1 — dense lists and records:** §1 density, §2 cell rendering, §3 summary band, §4 header +
  bulk bar, A1 edit-in-place record pages, A2 one-save (dialog bound to host state; island
  participation per D-A2), A5 lazy tabs.
- **Wave 2 — date matrices:** §6 + §7 (one MatrixGrid selection + batch-edit model), then §9 on top.
- **Wave 3 — painters and workspace:** §8 calendar painter, §5 workspace tabs (Redwood last).

Each wave = one release; each item lands with its sync test, ports, every renderer listed and the
e2e/UX additions to the reference screen. Nothing ships Vaadin-only — see "Parity" below: a wave is
done only when its rows of the parity matrix are green in every column.

Wave effort **including parity** (all 8 renderers × all backends, tests below):

| Wave | Items | Core + first renderer | Parity (other renderers, ports, TS backend, corpora, UX suite) | Total |
|---|---|---|---|---|
| 0 | A3, A4, A6, A7, B | M | L | L |
| 1 | §1–§4, A1, A2, A5 | L | L | L+ (largest) |
| 2 | §6, §7, §9 | M | M–L | L |
| 3 | §8, §5 | M | L (Redwood workspace, RN switcher) | L |

Rule of thumb from past waves (MatrixGrid, PlanningBoard, Calendar views): the first renderer + Java
is ~40% of the work; the other seven renderers, two (three with TS) ports and the corpora are ~60%.

## Parity (owner requirement)

Every item — A, B, §1–§9 — is supported in **all renderers** (Vaadin, Aura, Redwood, Primer, UI5,
SLDS, React Native, IntelliJ) and **all backends** (Java on Spring MVC, WebFlux, Micronaut, Quarkus,
Helidon MP; .NET; Python; the TypeScript backend `@mateu-io/server`, PR #1398, from the wave after it
merges — if it merges mid-wave, the open wave adds it before closing). Nothing is "done" in one
renderer or one backend.

### Parity matrix

✔ = required for the wave to close. Notes name the renderer-specific form where it differs from the
web table/grid shape (same behaviour, platform idiom).

| Item | Vaadin | Aura | Redwood | Primer | UI5 | SLDS | RN | IntelliJ | Java (5 adapters) | .NET | Python | TS |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A1 edit-in-place record | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| A2 one save / bound dialog | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| A3 reveal invalid tab | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ (JTabbedPane) | — (client) | — | — | — |
| A4 tab-path deep links | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ (link → screen + tabs) | ✔ | ✔ (route tolerance) | ✔ | ✔ | ✔ |
| A5 lazy tabs | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| A6 scoped actions | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| A7 reference screen | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ (Java + YAML) | ✔ | ✔ | ✔ |
| B hierarchical actions | ✔ menu-bar | ✔ | ✔ oj-c-menu-button | ✔ ActionMenu | ✔ ui5-menu | ✔ dropdown | ✔ bottom sheet | ✔ JPopupMenu | ✔ | ✔ | ✔ | ✔ |
| §1 density | ✔ Lumo | ✔ Aura tokens | ✔ JET sizes, no Spectra override | ✔ | ✔ content-density | ✔ | ✔ theme scale | ✔ JBUI | ✔ | ✔ | ✔ | ✔ |
| §2 cell rendering | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ (list rows) | ✔ | ✔ | ✔ | ✔ | ✔ |
| §3 summary band | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| §4 header + bulk bar | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ selection mode | ✔ | ✔ | ✔ | ✔ | ✔ |
| §5 workspace | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ "Open screens" | ✔ editor tabs | ✔ | ✔ | ✔ | ✔ |
| §6 month × day strip | ✔ | ✔ | ✔ oj-data-grid cell selection | ✔ | ✔ | ✔ | ✔ long-press drag | ✔ JTable | ✔ | ✔ | ✔ | ✔ |
| §7 matrix editor | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| §8 calendar painter | ✔ | ✔ | ✔ composed | ✔ | ✔ | ✔ | ✔ month-per-page | ✔ | ✔ | ✔ | ✔ | ✔ |
| §9 spreadsheet grid | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |

"Java (5 adapters)" means Spring MVC, WebFlux, Micronaut, Quarkus and Helidon MP all serve it — any
item that adds HTTP behaviour (none planned beyond actions on `/mateu/v3/sync`) goes through
`AdapterParityITFoundation`.

### Tests that enforce it

| Layer | Mechanism | What it pins for these items |
|---|---|---|
| Wire, all backends | `conformance/cases` goldens — identical JSON from Java, .NET, Python (and TS once merged), empty allow-lists | one case per item: `density-app`, `cell-icons-tones`, `group-span`, `summary-band`, `dense-header-bulk-bar`, `action-tree` (nested groups, sections, enabledWhen, reason), `record-edit-in-place`, `bound-dialog`, `lazy-tab`, `nested-tab-keys`, `matrix-selection`, `matrix-editor`, `matrix-spreadsheet`, `calendar-year-painter`, `workspace-app`; plus second-request cases (action on a selection, batch edits posted with Save, refused `enabledWhen` with its reason) |
| Wire schema | `WireSchemaTest` / `UidlSchemaTest` (+ `uidl-catalog.json`) regenerated per wave | every new DTO member and authorable YAML key |
| Adapters | `AdapterParityITFoundation` (5 Java adapters) | the 4-level reference screen loads and saves on each adapter; a bulk action on a selection runs; workspace deep link + reload |
| Shared client logic | `conformance/client/` corpora, run by libs/mateu (reference), Redwood (`test-conformance.mjs`), RN and IntelliJ | new `tab-paths.json` (URL ↔ nested tab keys), `action-enablement.json` (`enabledWhen`/`selection`/reason), `matrix-selection.json` (click/drag/shift/weekday filter → selected cells), `matrix-paste.json` (TSV → edits), `tone-rules.json` (row/cell/value tone rules), `workspace.json` (open/replace/close/evict/restore), `group-span.json` (which cells blank); expressions over `row`/`selection` added to `expressions.json` |
| Drawing, web | cross-renderer UX suite `e2e/tests/ux` (catalogue + tasks; renderers.ts covers Vaadin, Aura, Redwood, Primer, UI5, SLDS) | a catalogue entry per component and tasks: "edit a price 3 levels deep and save", "confirm two lines from the bulk bar", "stop-sell 10–14 May", "paint all weekends of July", "open two orders in tabs and come back"; every profile (mouse, phone, keyboard, sr) |
| Drawing, native | RN: `rn-a11y-probe` + expo-web UX run of the same tasks; IntelliJ: `./gradlew renderProbe` over the corpus increments (accessible names, selection, tab reveal) | same tasks, measured natively |
| Behaviour, e2e | Playwright shared suite on all adapters: `deep-nesting.spec.ts`, `hierarchical-actions.spec.ts`, `cell-rendering.spec.ts`, `bulk-bar.spec.ts`, `month-day-strip.spec.ts`, `matrix-editor.spec.ts`, `calendar-painter.spec.ts`, `workspace-tabs.spec.ts` | user-visible behaviour against the SUT fixtures |
| Ports | .NET + Python (+ TS) sync tests per item and public-surface pins (`PublicSurfaceTests`, `public-exports.json`/`public-signatures.json`) | API spelled per idiom, same wire |

### Definition of done

A wave is **done** only when every row it contains is green in **every** column of the matrix: the
conformance cases match byte for byte in all backends, the client corpora pass in libs/mateu, Redwood,
RN and IntelliJ, the UX suite tasks complete on all six web renderers and the native measurement
passes for RN and IntelliJ, and `AdapterParityITFoundation` passes on the five Java adapters. A
red cell blocks the release of the wave — the item is not released "for Vaadin first".

## Open decisions for the owner

- **D-A1** Edit-in-place record pages: opt-in per listing (`editInPlace`) as proposed, or the default
  when `Navigable` and `Editable` share the model class?
- **D-A2** Islands in the host's Save: allow `participatesInHostSave` (islands post their state with the
  host), or keep the rule "an island owns its save" and push developers to plain nested types/bound
  dialogs?
- **D-A4** Tab keys in the URL: suffix of the record level (proposed, not trail levels), and is a
  sub-tab path drawn after the trail?
- **D-A5** Lazy tabs default: eager (today) or `ON_OPEN` for tabs holding listings/matrices only?
- **D-B1** Merge `ColumnAction`/`AppHeaderAction` into the `Button` tree on the wire (old records kept
  as builders), or keep three models and only align abilities?
- **D-B2** Server-side re-check of `enabledWhen` (the proxy expression evaluator in all three
  backends) — required, or client-only + strict action mode as today?
- **D-1** A third level `DENSE` (smaller font) — wanted, or `COMPACT` only? User toggle on by default?
- **D-2** Parent-span grouping without real rowspan (blanked repeated cells) acceptable on Vaadin and
  Redwood, whose grids have no rowspan?
- **D-5** Workspace tabs: the parity rule puts Redwood (one VB content context per tab) in the same
  release — accept wave 3 being the longest, or split §5 into its own release? RN as an "Open screens"
  switcher (proposed) rather than a tab strip — OK?
- **D-7/9** Matrix batch edits join the host's single Save (A2) — yes? And for §9, extend MatrixGrid
  (proposed) or make `@InlineEditing` listings batch-editable instead?
- **D-8** Calendar painter `paintMode` (click applies immediately) in addition to select-then-apply?

## Decisions (2026-12-06)

The owner approved this design in advance ("por mi estará bien") and delegated the open decisions;
taken on the conservative side (nothing existing changes behaviour unless it opts in):

- **D-A1** Edit-in-place is **opt-in** per listing (`editInPlace`), never the default.
- **D-A2** Islands may **opt in** to the host's Save (`participatesInHostSave`); the default stays
  "an island owns its save".
- **D-A4** Tab keys are a **suffix of the record level** in the URL, drawn after the trail.
- **D-A5** Tabs stay **eager** by default; `ON_OPEN` is offered (and is the advice for tabs holding
  listings/matrices).
- **D-B1** **Keep the three wire models** (`Button` tree, `ColumnAction`, `AppHeaderAction`) and align
  their abilities (sections, separators, nesting, `disabledReason`, confirmation, enablement) — no wire
  removal or merge.
- **D-B2** `enabledWhen` is **re-checked on the server** in every backend (same evaluator as the proxy
  expressions), on top of strict action mode.
- **D-1** `COMPACT` only (no third level for now); the user density toggle is **off by default**, an app
  turns it on.
- **D-2** Parent-span grouping as **blanked repeated cells** is accepted where the grid has no rowspan.
- **D-5** Redwood workspace tabs ship **in the same release** (wave 3); React Native gets the "Open
  screens" switcher.
- **D-7/9** Matrix batch edits **join the host's single Save**; §9 **extends MatrixGrid**.
- **D-8** The painter gets **`paintMode`** (click applies at once) besides select-then-apply.

Tentative releases: wave 0 → 3.0.22, wave 1 → 3.0.23, wave 2 → 3.0.24, wave 3 → 3.0.25 (3.0.21 is the
fixes release now in progress). A wave ships only when its parity rows are green.

## Additions from field use (2026-12-07)

Found while rebuilding real back-office screens on 3.0.19 (neutral restatement; same parity rule):

- **Patch release (3.0.21/3.0.22), small:**
  - **Quick filters** — `@MainFilter` reaches the wire but no renderer draws it: draw the main filters as
    inline fields above the grid (+ Search), beside the smart search bar.
  - **Default page size** — a listing declares its default page size (e.g. 100); the user's choice
    (pager / URL) still wins over it.
  - **Default colour scheme** — an app declares its default scheme (`light`/`dark`/`system`) used until the
    user flips the toggle; app-wide density is wave 1 §1.
  - **Record page width, app-wide** — `@PageWidth` (FIXED | FULL_WIDTH | EDGE_TO_EDGE) exists per page,
    but nothing sets it for the whole app, so list (full) → record (fixed ≈680–900 px column + section
    index) → list jumps all day. Add an app default (`@App(pageWidth)`, YAML `AppShell.pageWidth`, ports'
    `[App(PageWidth)]`/`@app(page_width=)`) between the page's own declaration and the inference; default
    unchanged. FULL_WIDTH record pages lift the reading-column cap and let the form infer 3–4 columns.
  - **Record page header band** — on a record page the breadcrumb + title + toolbar sit in a white box
    narrower than the page, over the grey background (looks like an empty strip). Draw it like the
    listing page header: no separate band, or spanning the full content width. A visual fix; checked by
    the UX suite on every web renderer.
- **Wave 1 additions:**
  - **Multi-line rows — parity/polish only**: `@Line(n)` already exists (`GridColumn.line`: line 1 = the
    ordinary columns, lines 2+ as «Label: value» pairs spanning the row; libs/mateu `listingLines.ts`,
    Redwood `core/listing.mjs`). Wave 1 checks every renderer draws it (React renderers, RN, IntelliJ,
    the ports emit it), secondary lines smaller/muted, optionally a two-row header, and the narrow-screen
    card list from the same declaration.
  - Owner priority inside wave 1: **§4** (dense header + child grid + bulk bar — master–detail records such
    as an invoice with lines) together with B (a record with ~15 actions + a bulk bar for child rows).
- **Wave 2 (§6/§7) additions:**
  - Strip: two independent per-day states (ring and fill), legend, per-day tooltip, range selection.
  - MatrixGrid: nested shaded sub-rows; a cell MARK (underline/marker colour) independent of the fill;
    greyed past days; free-text header per section; per-cell tooltips; multi-cell selection driving
    bulk actions.

## Wave 2 — as built (2026-12-08)

§6, §7 and §9 are one extension of `MatrixGrid` (no new component). Every member is `@Experimental`;
records keep their previous constructors; absent == default on the wire.

**Wire (`MatrixGridDto` and friends):**

| Member | Type | Meaning |
|---|---|---|
| `MatrixCell.mark` | tone | a second, independent per-cell state drawn as a RING (inset outline) in that tone — the fill is `tone` |
| `MatrixCell.icon` | glyph token | drawn beside the value (`star`, `lock`… — the renderer's icon set, else the text) |
| `MatrixCell.tooltip` | text | shown on hover/focus and read with the cell's accessible name |
| `MatrixCell.disabled` | bool | the cell does not exist (31 Feb): blank, never selected, never edited |
| `MatrixCell.past` / `MatrixColumn.past` | bool | greyed (a day already gone): shown, never edited |
| `MatrixColumn.editor` / `MatrixRow.editor` | `MatrixEditorDto{type: integer\|number\|text, min, max, step}` | how a cell is edited; the column's wins |
| `MatrixRow.children` | rows | nested sub-rows, drawn indented and SHADED under their parent, folded by a toggle on the parent; `MatrixRow.collapsed` = starts folded |
| `MatrixRow.attributes` | map | values shown in `attributeColumns`, matched by the row filter |
| `MatrixSection.header` | text | free text on the section's header line, after its title |
| `MatrixGrid.selection` | `cell\|range\|rowRange` (absent = none) | cell selection; `rowRange` = reading order across rows (a date range on a strip) |
| `MatrixGrid.selectionActions` | `[{actionId, label, icon}]` | a bar shown while cells are selected ("N selected", the actions, Clear); an action runs with `parameters._selection` |
| `MatrixGrid.selectionActionId` | action | runs on every selection change with `_selection` |
| `MatrixGrid.editMode` | `batch` (absent = immediate) | edits stay in the host state `<id>_edits` (dirty, posted with the host's Save — D-7/9) |
| `MatrixGrid.toneRules` | `[{when, tone}]` | client-evaluated per cell with `value` (a number when it reads as one), `row`, `column`; first match wins over the cell's tone; live while typing |
| `MatrixGrid.legend` | `[{label, tone, kind: fill\|mark}]` | drawn under the grid: a swatch (fill) or a ring (mark) + label |
| `MatrixGrid.rowFilter` | bool | a filter box above the grid (rows by label/attribute; ancestors and descendants kept) |
| `MatrixGrid.attributeColumns` | columns | frozen columns after the row header, values from `row.attributes[column.id]` |
| `MatrixGrid.addColumnActionId` / `addColumnLabel` | action / text | a "+" header cell after the last column; the action answers the grid |

**Client state (host `mateu-component`/context):**
- `<gridId>_selection` = `[{rowId, columnIds[]}]` (rows in display order, columns in column order) —
  written as a SEED (never makes the page dirty), sent with every action of the host.
- `<gridId>_edits` = `{rowId: {columnId: value}}` (batch mode) — an ordinary state change (dirty when
  the page tracks it); an edit back to the server's value removes the entry. Paste (Ctrl/⌘+V, batch
  mode only) writes TSV from the selection's top-left cell.
- The shared rules (selection gestures, editor acceptance, paste, edit bookkeeping, tone rules, row
  filter) are pinned by `conformance/client/matrix-selection.json` and `matrix-editing.json`;
  reference `libs/mateu/.../infra/ui/matrixModel.ts`.

**Server helpers:** Java `MatrixGrid.monthDayStrip(id, from, to, cellOf[, locale])` (rows `yyyy-MM`
"May 2026", columns `d1…d31`, impossible days disabled, `selection = rowRange`), `MatrixSelection.from
(rq, id)` / `.dates(rq, id)` (the `_selection` parameter, else the state), `MatrixEdits.from(rq, id)`;
ports spelled per idiom (.NET `MatrixGrid.MonthDayStrip`, `MatrixSelection.From/Dates`,
`MatrixEdits.From`; Python `MatrixGrid.month_day_strip`, `MatrixSelection.from_request/dates`,
`MatrixEdits.from_request`; TypeScript as Java).

**Corpus:** `matrix-selection`, `matrix-selection-action`, `matrix-editor`, `matrix-editor-save`,
`matrix-spreadsheet` (fixtures `MatrixConformanceFixtures`).

**Deviation from the proposal:** selection actions are `MatrixSelectionAction(actionId, label, icon)`
records, not the wave 0 B `Button` tree (not merged when wave 2 started); they can become buttons when B
lands without a wire break (the record stays, a `buttons` member can be added).

**Drawing contract (every renderer — the UX suite drives it by role + name):**
- The matrix is a `grid` (web `role="grid"`, Redwood `oj-data-grid`, IntelliJ `JTable`, RN list of
  rows); a data cell is a `gridcell` named `"<row label>, <column label>: <value>"`, plus
  `", <tooltip>"` when it has one and `", changed"` when it carries a batch edit; `aria-selected`
  while selection is on; `aria-disabled` when disabled; a past/disabled cell is greyed.
- Fill = `tone` background; mark = an inset ring (2 px) in the mark tone, drawn OVER the fill (both
  visible at once); icon before the value; the edited value shows in italics/with a dot.
- Selection: click = one cell; Shift+click / drag = range (per mode); Ctrl/⌘+click toggles; keyboard:
  arrows move, Shift+arrows extend, Space selects the focused cell, Ctrl+Space toggles, Escape clears.
  While something is selected a `toolbar` named "Selection" shows "N selected", one button per
  selection action (its label) and "Clear selection". (RN: long-press starts selecting, then taps/
  drags extend; IntelliJ: JTable's own cell selection.)
- Editing: Enter / F2 / double-click (RN: tap) opens the editor (`spinbutton` for integer/number,
  `textbox` otherwise, named like the cell); typing a character on a focused editable cell starts the
  edit with it; Enter commits and moves down, Tab commits and moves right, Escape cancels; a refused
  value keeps the editor open with `aria-invalid`. Immediate mode runs `editActionId` (as before);
  batch mode writes `<id>_edits`. Ctrl/⌘+V pastes TSV in batch mode from the selection's top-left (or
  the focused cell).
- Sub-rows: the parent's row header holds a toggle `button` with `aria-expanded`, named the parent's
  label; children are indented and shaded (a light contrast background).
- Section header: title + the free `header` text on the same line.
- Row filter: a `textbox` named "Filter rows" above the grid. Add column: a `button` named
  `addColumnLabel` (default "Add column") in the header after the last column.
- Legend: a list named "Legend" under the grid, each entry a swatch (fill) or ring (mark) + its label.
