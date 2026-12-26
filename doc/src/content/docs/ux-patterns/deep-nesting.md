---
title: Deep nesting
description: A record whose tabs hold tabs, whose levels have their own action bars, tables, calendars and dialogs — addressable, validated and acted on level by level.
---

**Status:** ✅ Implemented — `@Tab(key)` on nested forms, at any depth

## Intent

Back-office records are deep: a hotel has *Conditions*, conditions have *Prices*, *Allotment* and
*Offers*, prices have a rate table with its own buttons, and a button opens a dialog with more tabs.
Every level must be reachable by URL, every level's buttons must act on that level, and a rejected
save must lead the user to the field that is wrong, however deep it sits.

## How you build it

Declare the levels as plain classes; a field holding one is a nested form, and `@Tab(key)` puts it in
a tab whose key is part of the URL:

```java
@Title("Hotel")
public class HotelRecord {
  public String id;

  @Tab(value = "General", key = "general") @NotEmpty
  public String name = "Hotel Reference";

  @Tab(value = "Conditions", key = "conditions")
  public HotelConditions conditions = new HotelConditions();

  @Toolbar @Action(validationRequired = true)
  public Message save() { return new Message("Saved"); }
}

public class HotelConditions {
  @Tab(value = "Prices", key = "prices")       public HotelPrices prices = new HotelPrices();
  @Tab(value = "Allotment", key = "allotment") public HotelAllotment allotment = new HotelAllotment();
  @Tab(value = "Offers", key = "offers")       public HotelOffers offers = new HotelOffers();
}

public class HotelPrices {
  @NotEmpty public String season = "";

  @InlineEditing @Stereotype(FieldStereotype.grid)
  public List<HotelRate> rates = new ArrayList<>();

  @Toolbar @Action(validationRequired = false) // acts on this level, whatever the rest holds
  public Message applyRate(HttpRequest rq) {
    var picked = rq.getSelectedRows("rates", HotelRate.class); // this level's grid
    return new Message(picked.size() + " rates updated");
  }

  @Toolbar @Action(validationRequired = false)
  public Dialog editRates() { // a dialog whose tabs hold editable tables
    return Dialog.builder().headerTitle("Rates").build();
  }
}
```

Bind the record to a route with a path parameter (`backoffice/hotel/:id` in `routes.yaml`).

## What you get

- **The tab path is the URL.** The tab keys follow the record level, outermost first:
  `/backoffice/hotel/42/conditions/prices` opens *Conditions* and, inside it, *Prices* — on a fresh
  load, a reload or a shared link. Selecting a tab writes its path (selecting *Notes* drops
  `/prices`); back and forward walk the tabs. The record route accepts any number of trailing tab
  keys and keeps its parameters.
- **A level's actions are that level's.** The buttons of *Prices* run on a *Prices* hydrated from
  what is on screen, and `getSelectedRows("rates", …)` reads the selection of *its* `rates` grid —
  even if another level has a grid of the same name. They are dispatched as
  `nested-form-action-conditions-prices-applyRate`, advertised like any other action of the page.
  Like any `@Toolbar`/`@Button`, a level's button validates the whole page first unless it says
  `@Action(validationRequired = false)` — the right choice for a button that only works on its level.
- **Validation finds the field.** A level's constraints are the page's constraints, checked in the
  browser and again on the server. When a save is refused, the renderer opens every tab on the way to
  the first invalid field (and a collapsed panel or folded foldout panel holding it) before focusing
  it — a field in a hidden tab two levels down is never a silent "there are validation errors".
- **Empty levels are fine.** A level with nothing to do yet (an *Offers* tab with a note) is just a
  tab.

## Editing a deep record: one Save

A deep record is edited as ONE unit: whatever the user changes, on any level, in a dialog or in an
island, is saved by the record's Save — or discarded together.

### The record page is the edit form (`@RecordPage(editInPlace = true)`)

By default a CRUD opens a record read-only and *Edit* takes the user to `/{id}/edit`. Declare
`@RecordPage(editInPlace = true)` on the crud (or on the listing a capability crud is built from)
and the record's page IS its edit form: editable fields, *Save* and *Reload* in the toolbar, the
unsaved-changes guard on, no read-only view and no extra hop. *Reload* goes back to the record and
reads it again from the store, discarding the edits. It is opt-in, needs the crud to edit
(`canEdit()`), and a crud that edits in a drawer (`editInDrawer()`) keeps its drawer.

```java
@UI("/backoffice/rooms")
@RecordPage(editInPlace = true)
public class HotelRooms extends AutoCrud<Room> { ... }
```

`Crud.editInPlace()` answers the annotation and can be overridden; `reloadLabel()` names the button.

### A dialog that edits the record (`Dialog.bind`)

A dialog opened by a level's button usually edits part of the record (the rates of each room type).
Bind it to that part and it edits the RECORD's state, not a copy that is lost on close:

```java
@Hidden public HotelRateEditor roomRates = new HotelRateEditor();

@Toolbar @Action(validationRequired = false)
public Dialog editRates() {
  return Dialog.builder()
      .headerTitle("Edit rates")
      .bind("roomRates")                          // a field of the level the action runs on
      .content(new ModelViewComponent(roomRates))
      .build();
}
```

The dialog gets *Cancel* and *Apply* in its footer. *Apply* writes what the dialog holds back into
the record (`conditions-prices-roomRates-…`), leaves the page with unsaved changes and closes;
*Cancel* closes and changes nothing. Nothing is persisted until the record's *Save*, which then
sees the applied values. `Drawer.bind` works the same way. On the wire the overlay carries
`boundStatePath` (the path in the record's state) and the renderer does the rest — no round trip.

### An island saved by the record's Save (`@Inline(participatesInHostSave = true)`)

A level that owns its own persistence (an `EditableView`) is an island: it loads, acts and saves on
its own. Mark the field holding it and it joins the record's Save instead:

```java
@Tab(value = "Offers", key = "offers")
@Inline(participatesInHostSave = true)
public HotelOffersView offers = new HotelOffersView();   // extends AutoEditableView<HotelOffers>
```

The island shows its editor without a *Save* of its own. The record's *Save* posts the island's state
with the record's (`_islands.<field path>`); the server saves the island first, constraints included, and then runs the record's save. As with any other save, your use case
checks who may make the change. A refusal of either stops the save.
Only islands the record declares may be saved this way.

### Tabs built when opened (`@Tab(load = ON_OPEN)`)

A tab holding something heavy (a calendar, a listing, a matrix) can be built the first time it is
opened instead of with the page:

```java
@Tab(value = "Allotment", key = "allotment", load = Tab.Load.ON_OPEN)
public HotelAllotment allotment = new HotelAllotment();
```

The tab is marked `lazy` on the wire and its level is sent as an island loaded when the tab is
shown. Its values still travel with the record, so a save never loses them; once opened, its edits
join the record's *Save* (the client posts them under `_islands.<field path>` and the server merges
them into the record before building it). Tabs stay eager by default — `ON_OPEN` is the advice for
tabs holding listings, matrices or calendars. Fluent: `Tab.builder().lazy(true)`.

### In C#, Python and TypeScript

The same four switches, in each port's idiom:

| | Java | C# | Python | TypeScript |
|---|---|---|---|---|
| Edit-in-place record page | `@RecordPage(editInPlace = true)` | `[RecordPage(EditInPlace = true)]` | `@record_page(edit_in_place=True)` | `@recordPage({ editInPlace: true })` |
| Bound dialog / drawer | `Dialog.builder().bind("roomRates")` | `new Dialog { Bind = "roomRates" }` | `Dialog(bind="roomRates")` | `Dialog({ bind: "roomRates", ... })` |
| Island in the record's Save | `@Inline(participatesInHostSave = true)` | `[Inline(ParticipatesInHostSave = true)]` | `Annotated[..., Inline(participates_in_host_save=True)]` | `@inline({ participatesInHostSave: true })` |
| Tab built when opened | `@Tab(load = Tab.Load.ON_OPEN)` | `[Tab(Load = TabLoad.OnOpen)]` | `Tab(load=TabLoad.ON_OPEN)` | `@tab("Allotment", { load: "ON_OPEN" })` |

The conformance cases `lazy-tab`, `bound-dialog` and `record-edit-in-place` pin the same wire in
the four backends.

## Renderers and backends

Java, .NET and Python mark the open tabs on the wire the same way (conformance cases
`nested-tab-keys` and `nested-form-action-deep`; edit in place, bound dialogs and lazy tabs:
`record-edit-in-place`, `bound-dialog`, `lazy-tab`), and every renderer — Vaadin, Aura, Redwood, Primer,
UI5, SLDS, React Native and the desktop app — selects tabs from the URL with the same rule
(`conformance/client/tab-paths.json`).

## Reference screen

The SUT's `/backoffice/hotel/42` (`e2e/sut/modules/sample1/.../backoffice/HotelRecord.java`) is the
neutral reference this pattern is measured against: record › tabs › sub-tabs › a level with a grid
and its own action bar, a level with a calendar, its legend and its action bar › a dialog with tabs
of editable tables bound to the record, an *Offers* island saved by the record's Save, and an
*Allotment* tab built when opened; `/backoffice/rooms` is its edit-in-place listing.
`e2e/tests/shared/deep-nesting.spec.ts` drives it on every adapter, and the
cross-renderer UX suite runs the same task on every web renderer.
