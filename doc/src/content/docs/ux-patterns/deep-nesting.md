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

## Renderers and backends

Java, .NET and Python mark the open tabs on the wire the same way (conformance cases
`nested-tab-keys` and `nested-form-action-deep`), and every renderer — Vaadin, Aura, Redwood, Primer,
UI5, SLDS, React Native and the desktop app — selects tabs from the URL with the same rule
(`conformance/client/tab-paths.json`).

## Reference screen

The SUT's `/backoffice/hotel/42` (`e2e/sut/modules/sample1/.../backoffice/HotelRecord.java`) is the
neutral reference this pattern is measured against: record › tabs › sub-tabs › a level with a grid
and its own action bar, a level with a calendar, its legend and its action bar › a dialog with tabs
of editable tables. `e2e/tests/shared/deep-nesting.spec.ts` drives it on every adapter, and the
cross-renderer UX suite runs the same task on every web renderer.
