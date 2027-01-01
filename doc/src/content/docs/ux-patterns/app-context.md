---
title: Application context selector
description: Fix a value (the active hotel, the company, the fiscal year…) for every screen of the app.
---

**Status:** ✅ Implemented

## Intent

Fix a value at APPLICATION level — the active hotel in a PMS, the company in a multi-tenant ERP,
the business unit, the fiscal year — so every screen of the app works against it without asking
again.

## Problem

Without an app-level context, every listing and form needs its own "which hotel?" filter, users
re-select it on every screen, and nothing guarantees two screens agree on the value.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Annotate a field of the `@UI` app class with `@AppContext`. It renders as a compact selector on
the **app header** (next to the theme toggle), visible on every screen:

```java
@UI("")
@Title("My first Mateu app")
public class BackofficeApp {

    @AppContext(label = "Hotel")
    HotelSelector hotel;      // options from a LookupOptionsSupplier

    @AppContext(defaultValue = "PRODUCTION")
    Environment environment;  // or simply an enum: its constants are the options
}
```

The field's type provides the choices:

- **An enum** — its constants become the options.
- **Any class implementing `LookupOptionsSupplier`** — searched once with an empty text (first
  page) when the app shell is built:

```java
public class HotelSelector implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(String fieldName, String searchText,
                                      Pageable pageable, HttpRequest httpRequest) {
        return ListingData.of(hotels.stream()
                .map(h -> new Option(h.id(), h.name()))
                .toArray(Option[]::new));
    }
}
```

![The Hotel context selector on the app header](/images/docs/ux-patterns/app-context.png)

## Reading the context

The selected option's value lives in the **app state** under the field's name and travels with
EVERY request, so any screen or action reads it from the `HttpRequest`:

```java
@Button
public Message greet(HttpRequest httpRequest) {
    var hotel = httpRequest.appContext("hotel");   // "2", or null when nothing is selected
    ...
}
```

### Check the value before you use it

The value comes from the browser, like any other parameter of a request. Mateu gives it to your
code as it arrives: it does not check that it is one of the selector's options, or that this user
may use it. The options are a help for picking, not a permission. Only your application knows who
may see what, so check the value on the server before you use it to choose data:

```java
@Button
public Message greet(HttpRequest httpRequest) {
    var hotel = httpRequest.appContext("hotel");
    if (hotel == null || !hotels.mayUse(httpRequest, String.valueOf(hotel))) {
        return new Message("Pick one of your hotels first.");   // show nothing
    }
    return new Message("Hello from hotel " + hotel);
}
```

`hotels.mayUse(...)` is your application's own check, the same one you make where the user picks
a hotel anywhere else. `null` means that nothing is picked: read it as "show nothing", never as
"no filter".

**Nothing is selected until the user picks.** A fresh browser has no context: the header picker
is empty and `appContext(...)` is `null`, so a screen that needs one shows its empty state rather
than silently working on the FIRST hotel of the list — a preselected option that the
user never chose would scope every search, save and export to it. Pick a default yourself when one
is right (seed it in the `@UI` class's field initializer, or let the app's `HomeRouteSupplier`
redirect to a chooser). This is the contract of every renderer (decided 2026-10-17).

An `AutoCrud` typically uses it inside `store()`/`search(...)` to scope the data, after the same
check (see above) — the widget stays fully decoupled from the screens.

## Behaviour

- **Compact select or searchable picker** — up to 7 options render as a plain select; more options
  render as a button opening a **searchable panel**: typing filters the loaded options and asks
  the server for matches beyond the first page (the `_appcontext-search-<field>` action, answered
  by the field's `LookupOptionsSupplier` or the enum constants).
- **A default** — `defaultValue` is the option taken while the user has picked none: an enum's
  constant name, or the value of one of the supplier's options. The header shows it and every request
  carries it. Without one the selector starts empty (`—`) and `appContext(…)` is `null`. Java and the
  Vaadin renderer for now.
- **Persistent** — the selection (and its label) is stored client-side (one entry per origin) and
  survives reloads, navigation and new tabs.
- **Uniform reactivity** — picking a different value reloads the current route, so whatever screen
  the user is on rebuilds against the new context. No per-screen wiring.
- **Cross-tab sync** — when another tab of the same origin changes the context, every open tab
  reloads and rebuilds against the new value.
- **Explicit app state wins** — the persisted context is merged under any appState entries the
  components set programmatically.
- Several `@AppContext` fields render several selectors (e.g. hotel + fiscal year).

## Header actions

Next to the context selectors, the app can contribute **action buttons to the header**: implement
`AppActionsSupplier` on the `@UI` app class. Each `actionId` names a public method of the app class
(same dispatch as a `@Fab`); an action **with children** renders as a dropdown menu — only the
children dispatch. The supplier is evaluated on every shell build, so actions can appear and
disappear with server-side state.

```java
@UI("")
public class BackofficeApp implements AppActionsSupplier {

  @Override
  public List<AppHeaderAction> appActions(HttpRequest httpRequest) {
    return List.of(
        new AppHeaderAction("sync", "Sincronizar", "vaadin:refresh"),
        AppHeaderAction.menu("Más", "vaadin:ellipsis-dots-v", List.of(
            new AppHeaderAction("deploy", "Desplegar"),
            new AppHeaderAction("purge", "Purgar caché"))));
  }

  public Message sync() { ... }   // runs when the header button is clicked
}
```

Actions returning a `Flux` stream their increments over SSE with the on-screen component as the
initiator, so long pipelines (a deploy, a batch job) update their progress dialog as they happen.

The .NET and Python backends emit the same `contextActions` wire field:

```csharp
public class BackofficeApp : IAppActionsSupplier
{
    public IReadOnlyList<AppHeaderAction> AppActions() =>
        [new AppHeaderAction("sync", "Sync now", "refresh"),
         AppHeaderAction.Menu("Export", "download",
             [new AppHeaderAction("exportPdf", "As PDF"),
              new AppHeaderAction("exportExcel", "As Excel")])];
}
```

```python
class BackofficeApp(AppActionsSupplier):
    def app_actions(self):
        return [AppHeaderAction(action_id="sync", label="Sync now", icon="refresh"),
                AppHeaderAction.menu("Export", "download", [
                    AppHeaderAction(action_id="exportPdf", label="As PDF"),
                    AppHeaderAction(action_id="exportExcel", label="As Excel")])]
```

## In YAML

A data-authored shell (`type: AppShell`) declares the same pickers and header buttons as data —
`contextSelectors:` (static `options` or an `optionsSource` REST source) and `headerActions:`
(each navigates with `route`, or runs a shell flow / action-catalogue entry with `actionId`). See
[App shell as data › Header extras](/define/yaml/app-shell/#header-extras-pickers-actions-inbox-and-search).
The .NET and Python servers read the same `type: AppShell` keys (since 3.0 GA).

## Other servers

The pattern is wire-level, so the .NET and Python backends emit the same selectors:

```csharp
[App("Backoffice")]
public class BackofficeApp
{
    [AppContext("Hotel")]
    public IReadOnlyList<OptionDto> Hotel() => hotels.Select(h => new OptionDto(h.Id, h.Name)).ToList();

    [AppContext] public FiscalYear Year { get; set; }   // enum property
}
```

```python
@app("Backoffice")
class BackofficeApp:
    @app_context("Hotel")
    def hotel(self):
        return [(h.id, h.name) for h in hotels]   # or Option(...) objects, or an Enum return type
```

## Native renderers

The native shells render the same wire field:

- **React Native** — selectors at the top of the drawer; session-scoped, picking a value remounts
  the current screen. An app **embedded** in a page (a `MicroFrontend` or an island answering an
  `App`) has no drawer there: it gets a compact bar above its content with one chip per selector, up
  to two header actions (the rest, and every dropdown group, in a "More" sheet) and its notification
  bell with the unread count. The chips open the same selectors in a bottom sheet; header actions
  run app-level against the embedded app's class, like the web's.
- **Desktop app** (IntelliJ, focused mode) — one combo per selector on the top bar ("Hotel: Mirador
  Palace ▾"), next to **Home**; in a developer's IDE they sit at the top of the Mateu panel. Picking
  a value reloads the app shell.

Like the web picker, a selector with more than 7 options gains a **search box**: typing filters
the loaded options and (debounced) asks the server for matches beyond the loaded page via the same
`_appcontext-search-<field>` action — React Native shows it under the drawer selector.

## Principles served

- **Workflow over screens** — set once, applies everywhere
- **Recoverability** — the context survives reloads; no re-selection tax
- **Single source of truth** — screens can't disagree on the active context

## See also

- [Audience projection](/ux-patterns/audience-projection/) — an `@AppContext` field named `audience` becomes a
  persona switch: `@Audience`-marked fields, buttons and menu entries filter to the selected
  audience (unset → everything visible).

**See it live in the Explorer:** [App context selectors](https://explorer.mateu.io/behaviour/app/app-context) · [App header actions](https://explorer.mateu.io/behaviour/app/header-actions)
