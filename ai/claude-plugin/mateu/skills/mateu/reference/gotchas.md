# Mateu gotchas & common mistakes

Read this before generating; each line is a trap and its fix.

- **Navigation has no type.** To navigate, return `URI.create("/path")` or **return the
  target Java object** (it opens as a view). `new State(this)` updates without navigating.
  There is no `Navigation` class.

- **Required fields need validation.** Without `@NotNull` / `@NotEmpty` Mateu will *not*
  block the user — add Bean Validation to anything mandatory.

- **CRUD entity must `implement Identifiable`** (`String id()`), and `save` must **return
  the id** (generate a UUID when null/blank), or new rows won't persist correctly.

- **`@Section(zone="…")` only works with `@Zones(...)` on the class.** Without `@Zones`
  the `zone` attribute is silently ignored.

- **`@Badge` ≠ `@BadgeInHeader`.** `@Badge` is a coloured chip **inside the form body**
  (shorthand for `@Stereotype(FieldStereotype.badge)`); `@BadgeInHeader` is the status
  chip in the **page header strip**, and goes on a field (not a method).

- **Wizard shape:** each step **field type implements `WizardStep`**; the
  **penultimate** step shows the `@WizardCompletionAction` button; the **last** step is
  the read-only result (`@PlainText`), auto-instantiated if left null.

- **Don't split one tab strip with per-tab `@Section`.** Tabs are grouped by consecutive
  fields sharing the same `@Tab` name *within a section*; a `@Section` per tab breaks them
  into separate one-tab strips. Use one strip = no per-tab `@Section`.

- **`@Inline` + actions placement:** on an inlined nested type, `@Toolbar` buttons land on
  the section title row, `@Button` buttons below the section content. The nested class
  must carry its own class-level annotations (`@PlainText`, `@Compact`) — they are not
  inherited from the parent.

- **Routing annotations are not composable.** You can build composed/semantic annotations
  from any field/method/class Mateu annotation, but **not** from `@UI`
  (resolved at compile time by the annotation processor). `@Route`/`@Routes`/`@HomeRoute` no
  longer exist — inner routes go in `specs/ui/routes.yaml`; never generate them.

- **`ComponentAdapter.deserialize` must guard every assignment** with
  `state.containsKey(...)` — it also builds the initial instance from an *empty* state, so
  unguarded reads wipe the model's field initializers.

- **`@Stereotype(FieldStereotype.money)` formats in read-only / `@PlainText` contexts.**
  For an editable money field you still get a numeric input; the formatting (thousands
  separator + 2 decimals in the UI's locale) shows in plain-text/read-only rendering
  (`Amount`-typed fields carry their own currency/locale and format automatically).

- **Labels accept `${state.field}` / `${data.field}`** in titles, sections, tabs, columns,
  buttons, banners, KPIs — use it instead of concatenating strings in code where possible.

- **Never degrade structured data to a `String`.** Search results, listings and any tabular
  data go in a `List<Pojo>` field with `@Stereotype(FieldStereotype.grid)` — not concatenated
  into a `@ReadOnly String`. If the user must pick a row, add `@OnRowSelected("method")`.

- **Never model an editable collection as delimited text.** "One name per line" / `"a; b"`
  string fields are a smell: use `@InlineEditing` + `@Stereotype(FieldStereotype.grid)` on a
  `List<MutablePojo>` (no-args constructor + accessors) so the user adds/removes rows.

- **Selects whose options come from data use `@Lookup`, not free text.** Declare
  `@Lookup(search = MyOptionsSupplier.class, label = MyLabelSupplier.class)`; suppliers
  implement `LookupOptionsSupplier` / `LookupLabelSupplier`. A page implementing `OptionsSupplier` is
  asked for EVERY field with options, enums included: override `supports(fieldType, fieldName, formType)`
  to name the ones it answers for (an empty list also leaves the enum's own). Enums need nothing: they render as a
  select (radio buttons when ≤ 4 constants under `@AutoLayout`), labels humanized from the
  constant name (`CHECK_OUT` → "Check out"; `@Label` on a constant overrides).

- **Actions that mutate fields must return `new State(this)`.** Mutating a ViewModel field
  and returning only a `Message` does **not** refresh the client — return
  `List.of(new Message("…"), new State(this))`. Same applies to `@OnRowSelected` handlers.

- **`new State(this)` sends values; `this` draws the screen again.** A `Callable<Component>` or
  `Component` field, a description or a read-only state that depends on what the action changed stays
  as it was with `new State(this)`: return `this` (or `List.of(new Message("…"), this)`). The screen then
  loads again: its `OnLoad` action runs too, so it must not read over what the person is typing.

- **A component tree of your own inside a `Drawer` / `Dialog` is passed as it is; a class with fields
  (a form) goes in `new ModelViewComponent(new MyForm())`.**

- **A `Navigable` listing opens its records at `<listing route>/:id`.** Don't give the detail page a
  second `@UI` address of its own.

- **`@KPI` goes to the page header, wherever the field is.** For a figure inside a form section use
  `@PlainText`, or a `MetricCard`.

- **A page opened from the menu has no `@UI` of its own.** Its address is the menu's: with a second
  `@UI("/board")` a link straight to `/board` draws the page alone, without the app's menu and header. Keep
  `@UI` for the app (and for screens meant to stand alone).

- **`OptionsSupplier` is two methods:** `supports(Class<?> fieldType, String fieldName, Class<?> formType)` and
  `List<Option> options(String fieldName, HttpRequest httpRequest)`.

- **`confirm = "Delete it?"` belongs to `@Toolbar`/`@ListToolbarButton`;** on `@Action` it is
  `confirmationRequired = true` with `confirmationMessage`.

- **A hidden field that must travel is `@Hidden("true")`; `@Hidden("!state.urgent")` follows a field.**
  It works on components too, and a section whose fields are all hidden hides its title.

- **`@AutoSave` sends the whole form:** an old tab puts back what somebody else changed. Keep a hidden
  revision and refuse the save when it is not the record's.

- **An uploaded file without a `FileStorage` is a data URI with its name:**
  `data:application/pdf;name=offer.pdf;base64,…`.

- **`Text` is HTML in its default container (`div`).** For data somebody typed or sent name another:
  `Text.builder().container(TextContainer.span).text(subject)`, or a `@PlainText` field.

- **A tab in the address: `@Tab(value = "Commits", key = "commits")`** (and `Tab.key` in the fluent API). Without a
  `key` a reload comes back to the first tab.

- **An assistant or a chat is one `MessageList` with an `input`**: bubbles (`mine`), what a message holds
  (`content`), its buttons (`actions`), `writing`, Stop, files. Its height, its scroll and the box at the bottom
  are its own. `MessageInput.text` puts a question back in the
  box. The list of conversations goes beside it: a `SplitLayout` with `masterLabel("Conversations")` and
  `masterWidth("18rem")`, which folds behind a button on a phone; in the app's menu if it is only a list of links.

- **A page built with components is as narrow as a form;** two panels or a conversation want
  `@Style(StyleConstants.FULL_WIDTH_WITH_PADDING)`.

- **Who does what at what time is a `PlanningBoard` with `slotMinutes(30)`** (`dayStart`, `dayEnd`; each block its
  `startTime` and `endTime`): a row per vehicle, room or person, one more for what is to be assigned. Without
  `slotMinutes` its columns are days.

- **The person can open something else while an answer is written.** The stream goes on with the object of its own
  request, so its last `this` brings the page back to where it was. Keep each conversation's text in the store, stop
  the old stream when another is opened (a flag both see), and end a stopped one with nothing.

- **Text that is being written: one `@Action(sse = true)` returning a `Flux` of `new State(this)`**, with
  `Markdown` or `Text` showing `${state.answer}`. Emit `this` only when the structure changes. Do not chain an
  action that returns `UICommand.runAction` of itself: the browser cuts an identical request repeated a dozen
  times in four seconds ("request loop detected").

- **A file or a snippet goes in `Code`, not in a `Text` or a Markdown fence**; with `before`, the difference.

- **Comments on lines are `notes` of the `Code`**, never cards below it: `new CodeNote(line, endLine, side, content)`,
  with a `CommentThread` or a form as `content`, drawn under `endLine`. The `lineActionId` action gets `_line`, `_endLine`
  (Shift+click picks several) and, in a difference, `_side` (`before`/`after`): keep them in the page's state, draw the
  form as one more note and answer `List.of(this, UICommand.focus("comment"))`. Comments kept and sent together are a list
  in the page's state. Complete class: https://mateu.io/java-ui-definition/components/code/#recipe-review-a-change.
  Every web renderer draws `notes` and `sideBySide`; the mobile app and IntelliJ draw `notes`, and not two columns.

- **A clicked Kanban card arrives whole** as the parameter `_clickedCard`; a moved one as `_cardId`,
  `_toColumnId`, `_toIndex`. Throw in the move action to refuse it: the card goes back.

- **The option an `@AppContext` selector starts with is its `defaultValue`.**

- **Don't make a view model a bean.** A `@UI` class is instantiated fresh on every request
  (its `@Autowired`/`@Inject` fields are still injected). If you do register it as a bean
  (`@Component`/`@Service`, e.g. for constructor injection) it MUST be `@Scope("prototype")` —
  a singleton shares form state across users. Shared data goes in a store/service (or a
  `static` field in a demo), never in an instance field you expect to survive the request.

- **When porting an existing UI, keep functional parity.** Before simplifying a feature away
  ("iteration 1 without X"), check the pattern catalog (`ux-patterns/`) — grids in forms,
  row selection, inline editing, lookups, conditional fields (`@Hidden("!state.flag")`) and
  partial forms cover almost every case the source UI had.

- **Display-only grids need `@ReadOnly` on the `List` field — inside a form.** A
  `@Stereotype(grid)` list is **editable and reorderable by default**. In a form that has other
  editable fields, add `@ReadOnly` to the list for search results / read-only tables;
  `@OnRowSelected` still works on read-only grids. Caveat: when EVERY field of the view is
  read-only, the whole view renders in read-only mode and a `@ReadOnly` list degrades to plain
  text — a page that only shows rows should be a `Listing<Row>` instead.

- **Full-page form views need `@Style(StyleConstants.CONTAINER)`.** Without it the form spans
  100% of the viewport and wide screens become unusable. Add `@Section(columns = n)` to pack
  short fields (dates, numbers) instead of the default sparse two-column layout.

- **In multi-column sections, mind `@Colspan`.** Intrinsically wide fields (grid, textarea,
  richText, html, markdown) auto-span the full row — no annotation needed; an explicit
  `@Colspan(n)` overrides that. Everything else defaults to ONE cell: long text inputs
  (descriptions, special requests…) squeezed into one column of four need `@Colspan` to
  breathe. Plan each section as rows of n cells. For free-form text, prefer
  `@Stereotype(FieldStereotype.textarea)` over a colspan'd single-line input — it says what
  the field is AND gets the full row for free.

- **An `actionId` set on a component needs an action method on the view.** A board's
  `moveActionId`, a tile's or button's `actionId`, a map's `markerActionId`… only work when the
  view has a method of that name the server accepts as an action — mark it `@Action` (a
  package-private unmarked method is neither advertised nor runnable: the click does nothing).
  Strict action mode is the default: a method no annotation marks and no declaration names is
  not reachable from the browser — calling it answers 403 and logs "Refused action 'x' … mark it
  @Action". `public` alone is not enough.
- **Mark THE primary action.** `@Button(buttonStyle = ButtonStyle.primary)` renders the
  screen's main action (Sell, Save, Confirm) as a filled primary button; leaving every button
  tertiary buries the action hierarchy. One primary per screen.

- **Group listing rows with `@GroupBy`, don't denormalise the parent into columns.** Rows that
  belong to a parent (reservations per file, lines per order) get `@GroupBy` on ONE row field
  (put the parent's context in its value — "id · agency · guests"); the grid renders bold
  subtotal header rows with the count, and `@Aggregate` adds totals. Rows must arrive
  contiguous per group. Custom `Listing`s get the group summaries synthesized automatically.
  Actions on the whole parent (cancel the file, close the order) go on a
  `@GroupAction("label")` listing method — it renders right-aligned on the group header row
  (lined up with the child rows' action column) and receives the group value in the
  `_groupValue` action parameter. When the action does not always apply (an already-cancelled
  file), implement `GroupActionVisibility` on the listing and veto it per group.

- **Listings are tables unless they say otherwise.** `gridLayout()` defaults to `auto`, which
  means a table regardless of width; return `GridLayout.cards`/`list`/`masterDetail`/`tree`
  explicitly when you want another layout. Keep columns lean (consolidate redundant ones, e.g.
  via the `@GroupBy` label) instead of stacking ten.

- **Action results and standing warnings are `@Notice`, not `@ReadOnly String`.** `@Notice`
  renders an inline banner, auto-hides while the value is blank, and takes a theme
  (info/success/warning/danger). A read-only text field for "resultado" looks like a broken
  input.

- **Button placement:** `@Button` methods land at the **form footer**, `@Toolbar` methods in
  the **page toolbar** (top). A button next to / inside a specific section requires the
  partial-forms pattern: the section content is a nested type and the action lives on it
  (`@Toolbar` → section title row, `@Button` → below the section fields).

- **Imports: one type per import.** Wildcards of `io.mateu.uidl.annotations.*` together with
  `io.mateu.uidl.data.*` (or `interfaces.*`, `fluent.*`) fail with "reference is ambiguous"
  (`Menu`, `Button`, `Text`, `Badge`, `Notice`, `Listing`, `Searchable`, `List`, `Map`…). Import
  `java.util.List`/`java.util.Map` by name.

- **Archetype base classes are in `mateu-core`.** `AutoCrud`, `Wizard`/`WizardStep`, `Dashboard`,
  `Foldout`, `HeroSearch`, `ItemOverview`, `Welcome`, `AutoEditableView`… live in
  `io.mateu.core.infra.declarative.orchestrators.*`; a UI module with only `mateu-uidl` can use
  annotations, interfaces (`Listing`, `CrudStore`…) and fluent records, but needs `mateu-core`
  to extend an archetype.
