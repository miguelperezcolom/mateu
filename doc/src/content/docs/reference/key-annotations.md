---
title: "Key annotations"
---

These are the annotations that define most of the Mateu DSL.

This page is intentionally selective: it focuses on the annotations that shape routing, UI structure, actions, relationships, behavior, security, and presentation.

---

## `@UI`

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Defines a UI root.

```java
@UI("/products")
public class Products {}
```

Use it when a class should become a page or UI entry point.

### Key fields

- `value()` → route or UI path
- `indexHtmlPath()` → frontend entry html
- `frontendComponentPath()` → renderer entry path

---

## Inner routes (`routes.yaml`)

`@UI` is the only routing annotation. The
screens inside a UI — including routes with placeholders — are declared as data in a
[`routes.yaml` route registry](/concepts/routes-and-mounts/).

```java
public class ExamplePage {
    String name;   // filled from :name
}
```

```yaml
# src/main/resources/specs/ui/routes.yaml
type: Routes
routes:
  - route: example/:name
    viewModel: com.example.ExamplePage
```

Use a route entry when:

- you need path parameters
- you want more than one route over one class
- you want nested routing (`children:` render in the parent's slot)

---

## `@Menu`

Adds a field to the application menu.

```java
@Menu
Users users;
```

Use it to expose pages, modules or links in app navigation.

### Key fields

- `selected()` → mark current option as selected

---

## `@Button`

Marks a field or method as a button/action.

```java
@Button
void save() {}
```

Use it for form-level actions.

Targets:

- methods
- fields

---

## `@Toolbar`

Places a field or method in the toolbar.

```java
@Toolbar
void refresh() {}
```

Use it for top-level actions, typically in headers or listings.

---

## `@Action`

Configures action behavior.

```java
@Action(
  validationRequired = true,
  confirmationRequired = true
)
```

Use it when you need more than a bare button.

`@Action` does **not** put a button on screen: it declares how an action behaves. The button comes
from `@Toolbar` or `@Button` on the same method (or a `Button` with that `actionId`); on its own,
an `@Action` method is still callable — by a keyboard `shortcut`, a trigger or a button supplied in
code — but nothing is drawn for it.

An action that returns a `String` (or any plain value) shows it as a message and leaves the screen as
it was — there is no need to wrap it as `List.of(new Message(text), new State(this))`.

### What it controls

- validation
- confirmation dialogs
- background execution
- SSE
- browser integration (`href`, `js`)
- modal settings
- selected-row requirement
- fields to validate
- how the CLIENT calls the action: `timeoutMillis` and `idempotent`
- what the pressed button says while it runs: `busyLabel`

### Behaviour on a slow or unreliable connection

```java
// A lookup the user is waiting on: give up quickly so they can retype.
@Action(timeoutMillis = 5000)
public void quickLookup() { … }

// Batch work: a long ceiling, and safe for the client to re-send after a blip.
@Action(timeoutMillis = 120000, idempotent = true)
public Message recalculateTotals() { … }
```

- `timeoutMillis` — request ceiling for this action in ms. `0` (the default) keeps the client's
  own 60 s ceiling. One global timeout cannot serve both a type-ahead lookup and a report export.
- `idempotent` — declares that re-running the action cannot apply the same change twice, so the
  client may retry it by itself after a transient failure. Defaults to `false`: after a timeout
  the client cannot know whether the server processed the request, so writes are never repeated
  behind the user's back. Reads (route loads, searches, lookups) are detected automatically.
- `busyLabel` — what the pressed button says beside its spinner while the action runs
  (`@Action(busyLabel = "Saving…")`). Blank keeps the button's own label; the button keeps its
  width either way, and the rest of the screen stays usable.

See [Slow connections](/ux-patterns/slow-connections/) for everything the framework does on a bad
network without any declaration.

---

## `@Lookup`

Defines a relationship resolved dynamically by backend suppliers.

```java
@Lookup(
  search = PermissionOptionsSupplier.class,
  label = PermissionLabelSupplier.class
)
List<String> permissions;
```

Use it when a field depends on remote or dynamic options.

### Key fields

- `search()` → `LookupOptionsSupplier`
- `label()` → `LookupLabelSupplier`

---

## `@Searchable`

Adds a "Search" button to a field. Clicking it opens a modal containing the `selector()` class — typically a `Listing` that also implements `Selector`. When the user selects a row, the modal closes and the field is populated with the chosen id; `label()` resolves the display text for a stored id.

```java
@Searchable(selector = HotelSelector.class, label = HotelSelector.class)
String hotelId;
```

Use it when picking the related entity requires a filterable grid, row actions, or CRUD capabilities — anything beyond a simple dropdown (see `@Lookup`).

### Key fields

- `selector()` → `Selector` implementation (usually a `Listing` subclass) opened in the modal
- `label()` → `LookupLabelSupplier` to display the stored id as text
- `editableCode()` → allow the user to type the id directly
- `showCode()` → show the raw id alongside the label

---

## `@Stereotype`

Overrides the default inferred rendering type of a field.

```java
@Stereotype(FieldStereotype.radio)
Status status;
```

Use it when the Java type is not enough to express how the field should be rendered.

---

## `@Autocomplete`

The purpose of a field that collects information about the user (WCAG 2.2 SC 1.3.5): an HTML
`autocomplete` token such as `email`, `given-name`, `family-name`, `tel`, `street-address`,
`postal-code`, `bday` or `new-password` (or `off`). Browsers and assistive technologies use it to
fill the field in and to show what it is for; React Native maps it to `autoComplete` /
`textContentType`.

```java
@Autocomplete("given-name") String firstName;
@Autocomplete("shipping postal-code") String zip;
@Stereotype(FieldStereotype.email) String email; // gets "email" by itself
```

An editable email field infers `email`; every other purpose must be declared, because a name alone
cannot tell whose data a field holds. In YAML and fluent code it is the `FormField`'s
`autocomplete:`; in .NET `[Autocomplete("tel")]`, in Python `Annotated[str, Autocomplete("tel")]`.

## `@UseRadioButtons`

Renders an enum field as radio buttons instead of the default dropdown, regardless of how many
constants the enum has. Equivalent to `@Stereotype(FieldStereotype.radio)`, but self-documenting
on the field.

```java
@UseRadioButtons
Weekday deliveryDay;
```

> Under [`@AutoLayout`](#autolayout), enums with up to 4 constants get radio buttons automatically —
> use `@UseRadioButtons` to force them on larger enums or on classes without inference.

---

## `@AutoLayout`

Lets Mateu **infer the UX patterns** of a form from the amount and structure of the declared
information, so the class only declares the data and Mateu decides how to present it. Inference is
deterministic (based on the declared structure, never on runtime data) and only fills the gaps the
developer left open — every explicit layout annotation (`@Section`, `@Tab`, `@Zones`,
`@FoldedLayout`, `@Toc`, `@Stereotype`, `@UseRadioButtons`…) always wins.

```java
@UI("/customers/new")
@AutoLayout
public class NewCustomerForm { ... }   // just declare the fields
```

Current rules:

- **Fold optionals** — a heavy editable form with no declared grouping keeps its required fields
  visible and collapses the optional ones into a "More options" panel.
- **Sections → tabs** — a read-only view with many substantial sections is presented as tabs
  (marked `adaptable`, so renderers may degrade them to an accordion on narrow viewports); a sticky
  section or an explicit `@Toc` disables this.
- **Small enums → radio buttons** — enums with up to 4 constants render as radios.

### Key fields

- `value()` — `@AutoLayout(false)` opts a class out when inference is enabled globally via the
  `mateu.layout.inference.enabled` setting.

See [Layout inference](/ux-patterns/layout-inference/) for the full rules, thresholds and wire
semantics.

---

## `@OnRowSelected`

Binds row selection of a grid field (a `List` field rendered with `@Stereotype(FieldStereotype.grid)`)
to a developer action. When the user clicks a row, Mateu runs the named method on the class that
declares the grid field, **auto-injecting the selected row** as a method parameter (the parameter
typed as the row class, via `HttpRequest.getClickedRow`). Unlike the built-in CRUD detail
editing, it works on read-only grids too — making it the natural way to build a master/detail view:
select a row, then emit an event or update another part of the screen.

```java
@OnRowSelected("onGuestSelected")
@Stereotype(FieldStereotype.grid)
List<GuestData> guests;

Object onGuestSelected(GuestData guest, HttpRequest httpRequest) {
    return UICommand.dispatchEvent("pax-selected", Map.of("name", guest.getFirstName()));
}
```

### Key fields

- `value` — name of the method/action to run when a row is selected.
- `shortcut` — optional keyboard-shortcut base (e.g. `"ctrl+shift"`) for selecting a row by position:
  the base combo plus a digit selects that row (`ctrl+shift+1` → first row … ninth; top-row or numeric
  keypad).

> Combine with [`@SubscribeTo` / `@Emits`](#subscribeto) to drive other components from a selection.
> Opt-in: grids without `@OnRowSelected` keep their default selection behaviour.

---

## `@Style`

Adds inline CSS style to a type, field or parameter.

```java
@Style("max-width:900px;margin:auto;")
```

Use it for layout constraints and small visual adjustments.

---

## `@StaticView`

Class-level. Declares a view whose **full response — structure and data — never varies** per request, user or time (a help page, an "about" screen, a fixed reference screen). The client caches the whole response for the browser session and, on a return visit, renders it from the cache and **skips the server round-trip entirely**.

```java
@Title("About")
@StaticView
public class About { /* ... */ }   // routed by a routes.yaml entry (route: about)
```

It is a promise, like `@Action(idempotent = true)`: only use it when the content genuinely does not change. Do **not** use it on a screen whose content depends on data, the logged-in user, permissions, time, or `${…}` interpolation of live state — the client would keep showing the first rendering for the rest of the session. The skip is session-scoped, so a full page reload always reloads (a new deployment is picked up on the next refresh).

This is the opt-in top layer of Mateu's [client-side caching](/ux-patterns/client-side-caching/); the two layers beneath it (instant structure on return, and smaller data-only revalidation) are automatic and need no annotation. Also available as `[StaticView]` (C#) and `@static_view` (Python).

---

## `@FormLayout`

Controls form rendering.

```java
@FormLayout(columns = 1)
public class MixedPage {}
```

Use it when you want to change the default form layout — e.g. `@FormLayout(columns = 2)` keeps
two columns on a form of 6 fields or fewer, which Mateu would otherwise lay out in one.

### Key fields

- `columns()` — default 0 = unset: 1 column up to 6 visible fields, 2 from 7 on (see
  [how many columns](/java-ui-definition/forms/#how-many-columns)); any explicit value wins
- `labelsAside()` — `LabelsAsideMode.AUTO` (default: infer), `ASIDE` (labels left of the fields)
  or `TOP` (labels above) — see [labels on top vs labels aside](/java-ui-definition/forms/#labels-on-top-vs-labels-aside)
- `theme()`
- `style()`

---

## `@Rule`

Defines dynamic browser-side behavior.

```java
@Rule(
  filter = "state.name == null || state.name == ''",
  action = RuleAction.SetAttributeValue,
  fieldName = "save",
  fieldAttribute = RuleFieldAttribute.disabled,
  value = "true",
  expression = "",
  actionId = "",
  result = RuleResult.Continue
)
```

`RuleAction` values: `SetAttributeValue`, `SetStateValue`, `SetDataValue`, `SetAppStateValue`, `SetAppDataValue`, `SetCssClass`, `SetStyle`, `RunAction`, `RunJS`. `RuleResult` is `Continue` or `Stop` (stop evaluating further rules once this one matches).

Use it when the UI must change dynamically without a server round-trip.

### What it can affect

- field attributes
- values
- styles
- css classes
- actions

---

## `@Trigger`

Defines when an action runs.

```java
@Trigger(type = TriggerType.OnLoad, actionId = "refresh")
```

Use it when an action should be triggered automatically.

### Trigger types

- `OnLoad`
- `OnSuccess`
- `OnError`
- `OnValueChange`
- `OnCustomEvent`

---

## `@SubscribeTo`

Subscribes a component to a named custom event emitted by another component (or itself), so
components on the same screen can talk to each other. When the event fires, Mateu runs the named
action on the subscribing component server-side, passing the event payload as the action
parameters. Repeatable at class level.

```java
// React to any "checkin-confirmed" event on the global bus by re-running this component's load.
@SubscribeTo(event = "checkin-confirmed", action = "load")
public class CheckInForm { ... }
```

Use it together with [`UICommand.dispatchEvent(...)`](#emitting-events) — one component emits, others
react and refresh in place instead of forcing a full navigation.

### Key fields

- `event` — name of the custom event to listen for.
- `action` — id (method name) of the action to run when the event fires.
- `source` — where to listen (`SubscriptionSource`):
  - `DOCUMENT` (default) — global event bus: react no matter which component emitted the event.
  - `COMPONENT` — react only to events emitted by the component named in `from`.
  - `SELF` — react only to events bubbling up from this component's own subtree (the behaviour of a
    raw `@Trigger(type = OnCustomEvent)`).
- `from` — logical name of the emitting component to match, used only with `source = COMPONENT`
  (matches the emitter's `@Emits(name = ...)`).
- `condition` — optional client-side expression that must hold for the action to run.

> A raw `@Trigger(type = OnCustomEvent, ...)` is equivalent to `@SubscribeTo` with `source = SELF`.

---

## `@Emits`

Declares the custom events a component emits and, optionally, the logical name it emits them under.
It is mostly documentary — events are actually emitted by returning `UICommand.dispatchEvent(...)`
from an action. Its one runtime effect is `name`: when set, it is stamped into every event the
component emits (as `detail.__source`) so `@SubscribeTo(source = COMPONENT, from = ...)` subscribers
can filter by origin. When omitted, the component's server-side type acts as the implicit source.

```java
@Emits(events = "checkin-confirmed", name = "guests-section")
public class GuestsSection { ... }
```

### Key fields

- `events` — names of the events this component emits (documentary).
- `name` — logical source name stamped into emitted events as `detail.__source`.

### Emitting events

Return a `UICommand.dispatchEvent(...)` from any action to fire a custom event from that component:

```java
@Toolbar
Object confirmCheckin(HttpRequest httpRequest) {
    // ... persist ...
    return List.of(
        Message.success("Check-in confirmed"),
        UICommand.dispatchEvent("checkin-confirmed", Map.of("reservationId", id)));
}
```

The event bubbles (`composed`), so `DOCUMENT`-scoped subscribers anywhere on the page receive it.

---

## `@EyesOnly`

Restricts access to parts of the UI.

```java
@EyesOnly(roles = "admin")
public class Users {
    String note;
}
```

Use it to choose what each person is shown. The use case decides what they may do. On a **class** it refuses that page and its actions, but not the forms and
lists inside the page, which need their own role; on a **form field** it hides the field,
and on an **action** the button, when the current user is not authorized. On a **menu entry** it only hides the entry:
the page needs its own role. [Give permissions](/deploy/sign-in/#give-permissions). Mateu does not authenticate: the identity is the one your
host framework authenticated (Spring Security, Quarkus, Micronaut, JAX-RS), or what a
`PrincipalResolver` bean of yours returns — never a Bearer token's payload, which Mateu does not
decode. No identity → every restricted element is denied. See
[How authorization works](/java-user-manual/advanced/security/#how-authorization-works).

### Supported scopes

- roles
- groups
- scopes
- permissions

The same four dimensions are used by `@ReadOnlyUnless` and `@DisabledUnless` below. Matching is
AND across the dimensions you declare, OR within each; no dimension declared → unrestricted.

### Also checked when writing

When Mateu fills the ViewModel from the component state of a request, it drops much of what is sent for a field whose `@EyesOnly`
or `@ReadOnlyUnless` the caller doesn't satisfy, as one more barrier. Don't count on it: the use case
has to check what the caller may change: see [What Mateu secures and what your application secures](/deploy/who-secures-what/).

Consequence: never rely on the round-tripped state for a protected field's value — compute it
server-side (initializer, `load()`, or the action itself). For a user without the role, don't take the browser's copy.

---

## `@ReadOnlyUnless`

Renders a field (or, at class level, the whole view) **read-only unless** the current user
matches one of the declared identity dimensions — same dimensions and matching as `@EyesOnly`.

```java
@ReadOnlyUnless(roles = "manager")
BigDecimal salary;   // read-only for everyone except managers
```

Composes with `@EyesOnly` for layered access:

```java
@EyesOnly(roles = "staff")          // hidden unless staff
@ReadOnlyUnless(roles = "manager")  // read-only unless manager
BigDecimal salary;                  // non-staff: hidden · staff: read-only · manager: editable
```

---

## `@DisabledUnless`

Renders a field or a button (`@Button` / `@Toolbar`) **disabled unless** the current user
matches one of the declared identity dimensions — same dimensions and matching as `@EyesOnly`.
Disabled state is carried as a client-side rule. The server also refuses the action, or drops much of what is sent for the field, as one
more barrier: the use case has to check.

```java
@DisabledUnless(scopes = "write")
String note;

@Toolbar
@DisabledUnless(roles = "approver")
Object approve(HttpRequest req) { ... }
```

---

## `@SplitCrud`

Switches a `Crud` (or `AutoCrud`) to a split-panel layout: the record list stays on the left and the create/edit form opens on the right. No page transition occurs when the user selects a row.

```java
@UI("/orders")
@SplitCrud
public class OrdersCrud extends AutoCrud<Order> {
    @Override
    public CrudStore<Order> store() {
        return new OrderStore(); // your CrudStore<Order>
    }
}
```

The framework hides the *Cancel* button in the create form and automatically refreshes the list after saving. See [Split View](/ux-patterns/split-view/) for the full behaviour.

---

## `@ReadOnly`

Applied to an `AutoCrud`, `FilteredAutoCrud`, or `Crud` class, hides the New, Edit, and Delete buttons. Shorthand for applying `@NotCreatable @NotEditable @NotDeletable` together.

```java
@UI("/audit-log")
@ReadOnly
public class AuditLog extends AutoCrud<LogEntry> { ... }
```

Applied to a field or an `EditableView` class, makes that field or the entire view non-editable.

---

## `@NotNavigable`

Applied to a `Crud` class. Hides the View button column in the listing — rows are not clickable and do not navigate to the detail screen.

```java
@UI("/products")
@NotNavigable
public class ProductList extends AutoCrud<Product> { ... }
```

Combine with `@ReadOnly` for a plain read-only list with no detail view:

```java
@ReadOnly
@NotNavigable
public class AuditLog extends AutoCrud<LogEntry> { ... }
```

---

## `@NotCreatable`

Applied to a `Crud` class. Hides the New button in the listing toolbar.

```java
@NotCreatable
public class OrderLines extends AutoCrud<OrderLine> { ... }
```

---

## `@NotEditable`

Applied to a `Crud` class. Hides the Edit button in the detail view toolbar.

```java
@NotEditable
public class ArchivedOrders extends AutoCrud<Order> { ... }
```

---

## `@NotDeletable`

Applied to a `Crud` class. Hides the Delete button in the listing toolbar.

```java
@NotDeletable
public class Invoices extends AutoCrud<Invoice> { ... }
```

---

## `@ConfirmOnNavigationIfDirty`

Enables dirty-state tracking on a form. When the user modifies any field, the frontend shows a confirmation dialog if they try to navigate away before saving.

```java
@ConfirmOnNavigationIfDirty
public class MyForm {
    String name;

    @Toolbar
    Object save() {
        // persist ...
        return UICommand.markAsClean();  // clear dirty flag after save
    }
}
```

Tracking is **opt-in**: a plain page without this annotation never prompts on exit, even if it has editable fields and a `save()` action. CRUD create and edit views are the only exception — they activate the behaviour automatically, so the annotation is only needed on standalone forms.

The confirmation covers every way of leaving the form: in-app menu navigation, the browser back/forward buttons, reloading or closing the tab, and the form's own leave actions — `cancel`, `cancel-…` (the CRUD's Cancel and Back to list), `back` and `backToList` — which ask before they run and send nothing if the user stays. A wizard's Back moves between steps of the same screen, so it never asks. Use `UICommand.markAsClean()` in save actions and `UICommand.markAsDirty()` to set the flag programmatically.

---

## Other useful annotations

These are also part of the public DSL and are worth knowing:

- `@Label` — set the display label of a field or button (instead of deriving it from the name)
- `@Help` — help/hint text on a class, field, or method
- `@LinkTo` — navigation icon at the right of a field pointing to a URL or route; the href supports `${state.…}` templates interpolated live in the browser, so `@LinkTo("/customers/${state.customerId}")` follows the value as the user types (optional `icon`, `title`, `target`; for runtime decisions implement `LinkSupplier`)
- `@Validation` — declarative cross-field validation (`condition`, `fieldId`, `message`; repeatable)
- `@Multiline` — let a `@PlainText` value wrap across multiple lines
- `@Text` — render a String field as a text block (`container` picks the HTML element; `size` = `xl`/`l`/`m`/`s`/`xs` scales the font; `noMargins = true` drops the block margins)
- `@BulletedList` — render a `List<String>` field as a plain bulleted list (`<ul>`); fluent counterpart `BulletedList`
- `@SeparatorBefore` — paint a full-width divider line (`<hr>`) above the field; fluent counterpart `Separator`
- `@Notice` — render a String field as a compact inline banner (see [Notice](/ux-patterns/notice/)); a blank value hides it
- `@UploadableImage` — image field with upload/replace/delete, stored as data URI or URL
- `@Signature` — signature capture on a String field (drawing canvas → PNG data URI in the value)
- `@PhotoCapture` — photo capture on a String field (device camera → JPEG data URI; file-input fallback opens the native camera on phones)
- `@TreeSelect` — the field's dropdown unfolds a TREE of options (children come from the view's `OptionsSupplier`); `leavesOnly = true` restricts selection to leaves
- `@Filterable` — mark filter fields for CRUD listings; `@MainFilter` makes one of them a QUICK
  filter — an inline field above the grid with a Search button, beside the smart search bar (see
  [Quick filters](/ux-patterns/filters-and-listing/#quick-filters-mainfilter))
- `@PageSize(n)` — a listing's DEFAULT page size (`PageSizeSupplier` is its programmatic twin); the
  user's pick in the pager or the URL still wins
- `@RangeFilter` — render a numeric field's listing filter as a min–max range (temporal fields are ranges by default); the bounds travel as `<field>_from`/`<field>_to` and reach the store (`CrudStore`) as a `FilterCriterion`
- Home route — the home is the app's first menu item, or what the app class returns from `HomeRouteSupplier.homeRoute()`
- `@Fab` — floating action button (app level or page level)
- `@AppContext` — application-level context selector on the app header (active hotel, company…); options from an enum or a `LookupOptionsSupplier`, value readable everywhere via `httpRequest.appContext(fieldName)`; it comes from the browser, so check that the user may use it before you use it to choose data ([how](/ux-patterns/app-context/#check-the-value-before-you-use-it))
- `@KPI` — render a numeric field as a dashboard KPI card
- `@WizardCompletionAction` — the method that completes a `Wizard` (shown on the penultimate step)
- `@WizardProgress` — the wizard's progress style: `BAR` (default), `STEPS` (connected step bullets) or `RAIL` (sticky lateral band: `current | total` counter over the vertical step list)
- `@WizardLabels(back = …, next = …)` — the labels of the wizard's built-in Back / Next buttons (default "Back" / "Next", translated through the app's `Translator`)
- `@AutoSave`
- `@Icon`
- `@PageTitle`
- `@Title`
- `@Subtitle`
- `@Logo`
- `@FavIcon`
- `@Widget`
- `@Footer`
- `@Header`
- `@Section` (incl. `zone` for use with `@Zones`, `sticky = true` to pin the section card, `propertyList = true` to render every field as a read-only label-left/value-right row with dividers, `frameless = true` to drop the section card and its padding, and `dense = true` (experimental) for a read-only header of property cells, label above value, four per row)
- `@Zones` / `@Zone` — side-by-side layout zones (columns of sections); columns stack vertically when they don't fit (responsive)
- `@Toc` — sticky sections index (table of contents) on a long page; see [Sticky sections index](/ux-patterns/sections-index/)
- `@Compact` — high-density page preset (`StyleConstants.COMPACT`)
- `@PlainText` — render a value as read-only text instead of an input
- `@ColumnWidth` — grid column width; a fixed value (`"9rem"`) or `"auto"` (size to content)
- `@Frozen` — a listing column kept in view while a wide table scrolls sideways; `@Frozen(FrozenEdge.END)` at the end edge; the column is moved to its edge (since 3.4, see [Frozen columns](/java-user-manual/build/listing-layout/#frozen-columns-frozen))
- `@InlineEditing` — edit a list/grid field's rows in place (editable cells) instead of a detail form (a list of at most five plain fields to fill in is edited in place without it; `@DetailFormCustomisation`, `@MasterDetail` or `@OnRowSelected` keep the form — see [Grids](/java-ui-definition/grids/#editing-the-rows-of-a-list-in-the-row-or-in-a-form))
- `@Colspan` — how many form columns the field spans. Intrinsically wide fields (grids, textareas, rich text, html, markdown) auto-span the full row in a multi-column section, on a row of their own; an explicit `@Colspan` greater than 1 wins over the automatic rule
- `@HiddenInList`
- `@HiddenInView`
- `@HiddenInEditor`
- `@HiddenInCreate`
- `@EditableOnlyWhenCreating`
- `@Status`
- `@Representation`
- `@Details`
- `@Tab` — group fields into a tab (`value` = label; `shortcut` = keyboard shortcut to select it; `open = true` makes it the tab selected on first render instead of the first-declared one); see [Keyboard shortcuts](/ux-patterns/keyboard-shortcuts/)

## Mental model

The Mateu DSL is annotation-heavy by design.

Annotations define:

- routing
- structure
- behavior
- relationships
- rendering
- security

The result is a declarative application model instead of a separate frontend implementation.
