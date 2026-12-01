# demo-data-catalog

A marketing-data back office built with Mateu in plain Java: folder trees on the left, the folder's
contents on the right — the screen shape of most "catalogue" tools.

| Tab | What it shows |
|---|---|
| Data Extensions | folder tree + the folder's data extensions (search, sort, paging, New, Delete, Move to another folder) |
| ↳ a data extension | breadcrumbs, Properties (settings, Change location, Edit in a drawer, record count, attributes with New/Delete) and Records |
| Automations | folder tree + automations (status filter, progress icons, last run as a status chip) + a run Summary panel |
| ↳ an automation | Summary / Workflow / Activity cards, a palette of sources and activities, the steps as a board (drag an activity to another step or to "New step") |
| Activities | activity types and their folders + the folder's SQL queries |

All data is made up and kept in memory (`Catalog`).

```bash
mvn spring-boot:run              # SLDS renderer (default)  → http://localhost:8630
mvn spring-boot:run -Pvaadin     # same app, Vaadin renderer
mvn spring-boot:run -Predwood    # … Redwood, -Pprimer, -Pui5
```

How it is put together:

- `CatalogApp` is the shell (`@UI("")`, top tabs); every screen is a route of it in
  `specs/ui/routes.yaml`, so the tabs stay on screen.
- A page with a tree is a plain view (`DataExtensionsPage`, `AutomationsPage`, `ActivitiesPage`)
  whose folder comes on the route (`data-extensions/in/:folder` seeds its `folder` field). Beside it
  live two **islands** — `MicroFrontend`s of this same app (`Island`), which every renderer draws:
  - the folder tree, `FolderTreeListing`: a `Listing` in `GridLayout.tree` (rows carry `children`), so
    each renderer draws its design system's own tree (SLDS `slds-tree`, Vaadin's tree grid, Redwood,
    native trees on mobile and in the IDE); a folder's `view` answers the folder's page (a `URI`), so a
    click opens it and every folder has its own URL;
  - the folder's contents, `FolderContents`…: a routed `Listing` (`data-extensions/folders/:folder`),
    so its search, paging, selection and toolbar act on their own and its capabilities (`Deletable`,
    `Creatable`, `Navigable`) are honoured.
- Side-by-side panes are a `ResponsiveGrid` with declared tracks (`Columns`), not a
  `HorizontalLayout`: a horizontal layout wraps its children when they do not fit, so a wide table
  dropped below the tree (the React renderers do not take `flex-wrap` from a wire style).

Gotcha met building it: a `@UI` on a NESTED class (`Outer.Inner`) breaks the annotation
processor — it generates a package named like the outer class. Keep each `@UI` class top level.
