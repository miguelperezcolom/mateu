---
title: "Interfaces"
---

Mateu defines a set of Java interfaces that your classes implement to plug into the framework's rendering, routing, data-loading, and action-handling pipelines.

## Page and component rendering

| Interface | Description |
|---|---|
| [`ComponentTreeSupplier`](component-tree-supplier/) | Implement to provide a custom component tree for a route |
| [`ComponentAdapter`](component-adapter/) | Render an arbitrary non-Mateu domain object and round-trip it back from state |
| [`TitleSupplier`](metadata-suppliers/) | Provides the page title dynamically |
| [`SubtitleSupplier`](metadata-suppliers/) | Provides the page subtitle dynamically |
| [`ToneSupplier`](metadata-suppliers/#tonesupplier) | Colours a key figure or marks a tab from the data |
| [`DetailContentSupplier`](metadata-suppliers/#detailcontentsupplier) | Replaces the content of a record's detail page (CRUD `/{id}`, editable view in view mode) |
| [`PageTitleSupplier`](metadata-suppliers/) | Provides the browser tab title dynamically |

## Application structure

| Interface | Description |
|---|---|
| [`MenuSupplier`](menu-supplier/) | Provides the application navigation menu |
| `Actionable` | A navigable menu item or action link |
| `Submenu` | Marker interface for submenu containers |
| `App` | Marker interface for application root classes |

## Data loading

| Interface | Description |
|---|---|
| [`Listing`](listing/) | Provides paginated data for a grid; capabilities (`Searchable`, `Filterable`, `Navigable`, `Editable`, `Creatable`, `Deletable`) are declared on the same class |
| [`ReactiveListing`](listing/) | Reactive (Reactor) variant of `Listing` |
| [`DataSupplier`](data-supplier/) | Provides arbitrary data to the component |
| [`CommandSupplier`](data-supplier/) | Provides UI commands to execute on the client side |
| [`PostHydrationHandler`](post-hydration/) | Called after the server re-hydrates component state |
| [`Hydratable`](hydratable/) | Takes full control of hydration, bypassing automatic field injection from request state |
| [`StateSupplier`](state-supplier/) | Provides a custom object as the component state sent to the client, overriding the default (the ViewModel itself) |

## Action handling

| Interface | Description |
|---|---|
| [`ActionHandler`](action-handler/) | Handles named actions triggered from the UI |
| [`RouteHandler`](route-handler/) | Handles navigation requests for a route |
| [`HttpRequest`](http-request/) | Provides access to request context, parameters, and state |
| `ActionSupplier` | Provides the list of named actions exposed by a component, controlling which actions are available |
| `ButtonsSupplier` | Provides the full list of page buttons, replacing annotation-based button discovery |
| `ToolbarSupplier` | Provides the full list of toolbar items, replacing annotation-based toolbar discovery |

## Persistence

| Interface | Description |
|---|---|
| [`CrudStore`](crud-store/) | Basic CRUD operations for an entity |

## Validation

| Interface | Description |
|---|---|
| [`ValidationSupplier`](validation-supplier/) | Provides cross-field validations programmatically |
| [`RuleSupplier`](validation-supplier/) | Provides conditional UI rules programmatically |

## Visibility

| Interface | Description |
|---|---|
| `VisibilitySupplier` | Controls server-side visibility of fields, columns, buttons, and toolbar items dynamically at request time |
| `DisabledSupplier` | Controls server-side disabled state of fields, buttons, and toolbar items dynamically at request time |
| `ReadOnlySupplier` | Controls server-side read-only state of fields dynamically at request time |
| `RequiredSupplier` | Controls server-side required state of fields dynamically at request time |
| `StyleSupplier` | Provides field-level CSS styles dynamically at request time, overriding `@Style` |
| `DescriptionSupplier` | Provides field-level help/description text dynamically at request time, overriding `@Help` |
| `LabelSupplier` | Provides field-level label text dynamically at request time, overriding `@Label` |
| `ColspanSupplier` | Provides field-level colspan dynamically at request time, overriding `@Colspan` |
| `StereotypeSupplier` | Provides field-level stereotype dynamically at request time, overriding `@Stereotype` |
| `OptionsSupplier` | Provides the selectable options for a field dynamically at request time |
