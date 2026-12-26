# Wire conformance corpus

The wire is the contract: any server can serve any renderer. Three servers emit it — Java (the
reference), .NET and Python — and until now each proved that with **its own** assertions, written
next to its own code.

That verifies "the port does what the port does", not "the port meets the spec". The practical
difference is who carries the work: with per-port assertions, a new feature has to be walked into
three codebases by whoever knows all three. With a shared corpus, a port can fail **on its own**, in
its own CI, and its owner sees it without anyone else intervening.

This directory is that corpus.

## Shape

```
conformance/
  cases/
    <case>/
      case.md         what the case pins, and why it is worth pinning
      expected.json   the normalised wire the three servers must produce
      request.json    optional: pin a SECOND request instead of the first load
```

Beside it, `conformance/bundle/` pins the static-bundle EXPORTERS (Java's `mateu-bundle:bundle`,
`python -m mateu_ui.bundle`, `dotnet mateu-bundle`): one normalised `manifest.json` per case — see
its README.

`conformance/lists-in-tabs/journey.json` pins BEHAVIOUR rather than one answer: the steps a user takes
in a list embedded in a page's tab (New, open, Edit, Cancel, Back, Save), walked by the four servers'
own tests with a small client. A server may answer with the next page or with the inner route to load;
what the user sees, whose rows, and whose record is saved must be the same. `forged-scope.json` beside it pins
what a page fixes for that list: the page seals it (`_seal`), and a request that names another parent,
or carries a changed, missing or foreign seal, is refused before the list's store is called.

A `request.json` route naming `<seal>` gets a real seal from the runner (the island's
`_subresource/<Host>/<field>`, with the state's values of the names its `_scope` lists), and every
runner masks a seal's value as `<seal>`: it is signed with a per-run secret and expires.

A case with a `request.json` (`route`, `consumedRoute`, `actionId`, `componentState`, each
optional; a YAML case may also carry `parameters`) is rendered by sending that request to the case's fixture type — how an interaction step
(the shell's content load, an action) is pinned, not only the first render. The second-request
cases: `app-no-home-content`, `crud-search`, `crud-new`, `crud-edit`, `crud-view`,
`wizard-step-2`, `wizard-accordion` and `wizard-accumulative` (the two `@WizardLayout` modes on step 2), `wizard-completion-error` (a refused completion stays on its step), `action-effects` (messages + a command), `drawer` (an overlay), `rejected-save`
(the server-side validation re-check), `error-boundary` (an unexpected exception),
`dialog-placement` (a placed dialog), `crud-hidden-in-edit`/`-new`, `crud-hidden-constraints-edit`/`-new`, `editable-view`/`-edit`,
`view-toolbar-button` and `inline-form-action` (a nested `@Inline` object's action, its fields read back from the flattened state),
`crud-nested-form` (a crud record form whose entity holds a nested data object: the form advertises
its `nested-form-action-*` — the one part of a mediated form's actions the runners keep) and
`crud-nested-form-action` (one of them, sent to the entity's server-side type).

A case with a `specs/ui/` directory is a **YAML case**: no fixture type at all. Each runner serves
that directory as its specs (Java through a classloader overlay on a Mateu booted for the case
alone, the ports by pointing their specs directory at it) and loads the `request.json` route. The
first one, `definition-actions`, pins a definition-only page that declares `actions:`;
`definition-triggers` one that declares `triggers:`, and `definition-proxied-listing` one whose
listing rows and select options come from proxied catalogue entries. `definition-path-params` pins a
page under a `:param` route that seeds nothing else (its BARE layout: a path parameter is no seed)
and `definition-path-params-seeded` the same page whose route also declares `defaultParams` (wrapped,
its state carrying the path parameter too). `definition-proxied-bulk` pins a definition-only page's
proxied bulk action, `app-source-proxied` / `app-source-no-such-role` the `_appsource` proxy of a
`type: AppShell`: all three over a relative url with no self base url, so they exercise the proxy
with no network.

The YAML authoring kinds that need no code are pinned the same way: `yaml-partial` (`type:
Partial`), `yaml-component-ref` (`components.yaml` + `ComponentRef`), `yaml-field-types` (`type:
Types` + `fieldType:`), `yaml-template` (`template:` on a Form), `yaml-eyes-only` (component access
keys) and `yaml-environment` — whose `request.json` names an `"environment"`, which each runner sets
for that case alone exactly as a deployment would (Java `-Dmateu.environment`, the ports their
environment setting). `layoutDelta` is not a YAML case: a delta refines a VIEW MODEL's inferred
layout, and a view model's name differs per backend, so it stays pinned by each server's own tests.

The `routed-tabs-*` cases pin ROUTED TABS — a record master whose route-registry `children` are its
tabs, and in-page `@Tab(key)` tabs that are URLs — over route chains authored in code
(`RoutedTabsRoutes`, the routes.yaml `children:` twin) and a deployment's feature flags
(`ConformanceFlags`, Java's `FeatureFlags` / .NET `IFeatureFlags` / Python `FeatureFlags`): the master
offering its visible children as tabs and opening its default one (`-master`, `-default-child`), a deep
link to a tab rendering the master with that tab as its home (`-master-on-tab`), a flagged-off tab left
out of the bar while its route still answers (`-hidden-tab`), a tab's page not repeating the tab's
label (`-tab`, `-segment-tab`: `RouteChains.dedupeTitle`), and the URL key opening an in-page tab
(`-keys`, `-key-in-url`). `-deep-link` pins a fresh load naming no type (a request.json with
`"serverSideType": null` is sent with none): the master answers. `-crud-listing`, `-crud-search`,
`-crud-new` pin a CRUD inside a tab: resolved at its mount, its route-fixed filter `readOnly`, scoped to
the chain's path parameter, a new child pre-filled with it (`crud-new` keeps the form's state: the
runners' `FORM_STATE_PINNED`). The `subresource-*` cases pin `@Subresource` (Java) / `[Subresource]`
(.NET) / `Subresource()` (Python): sub-listings placed in the tabs they name, stacked in order, lazy or
eager (row count on the tab), with the parent as context and scope, the island's own load and search,
a page holding only one, and an `@Inline` orchestrator with no route failing where the cause is.

## The contract

Each case names a **fixture** that every server implements with the same semantics — same route,
same fields, same declarations. Rendering it must produce the same normalised wire.

`expected.json` is generated from the Java reference and then **frozen**: from that point it is the
spec, and a change to it is a change to the contract, reviewed as such. Regenerating it because a
port disagrees is exactly the move this corpus exists to prevent.

## Normalisation

Raw wire carries values that legitimately differ between servers and between runs — generated
component ids, ordering of map-like structures, absent-vs-null. Comparing those would make the
corpus flag noise, and a check that reports noise gets ignored.

So both sides normalise before comparing:

- **drop** generated identifiers (`id` values the server invents) — but NOT an action's `id`
  (inside `actions[]`): that is the name the client sends, so a missing or renamed action is a
  contract break; and NOT the `id` of an object with a `load` (a part of a page or a column that
  loads after it): that is the name the client asks for it with;
- **keep** `targetComponentId`: it is the request's `initiatorComponentId` ECHOED, so a request
  with no initiator (a renderer's page load — every case here) answers an empty target in the
  three servers. The ports used to answer `"ux_main"`, a slot only the web client knows, and the
  Redwood renderer painted the shell with no content (fixed for 3.0 GA). Java's mediated cases,
  loaded from the CRUD mediator's `c1_app`, drop only that echo;
- **drop** members at their default — `null`, `[]`, `{}`, `false`, `0`, `""` — because the wire's
  rule is **"absent == default"**: a producer may omit a member at its type's zero value or send it,
  and a reader must treat both alike (Java sends them, the ports mostly omit them);
- **except** the members whose zero is NOT their absent value, which a producer must send
  explicitly and the normaliser therefore KEEPS at `false`/`0`: `duration` (0 = a sticky toast;
  absent = the renderer's default timeout), `visible`, `opened`, `open`, `searchable`, `centered`,
  `asideSticky` (absent = true) and `debounceMillis` (0 = no debounce; absent = 800). The list is
  `MEANINGFUL_ZERO` in the three runners and lives in the wire specification too;
- **mask** the error boundary's per-request reference (`Reference: <ref>`);
- **sort** object keys;
- keep everything that describes *what the screen is*: types, field ids, labels, data types,
  actions, layout structure.

The normaliser is small on purpose and lives with each runner, so a port needs no Java to run the
corpus.

## Running it

| Server | Command |
|---|---|
| Java | `cd backend/shared/core && mvn test -Dtest=WireConformanceTest` |
| Python | `cd backend/python && python -m pytest tests/test_wire_conformance.py` |
| TypeScript | `cd backend/typescript && npm ci && npx vitest run test/conformance.test.ts` |
| .NET | `cd backend/dotnet && dotnet test --filter WireConformance` |

Regenerating the goldens (Java only, and a reviewed act):

```bash
cd backend/shared/core && mvn test -Dtest=WireConformanceTest -Dconformance.write=true
```

## Known port differences

Some cases cannot be mirrored member for member, and that is information, not an obstacle:

- **.NET has no property-level KPI.** `[Kpi]` is valid on a class or a method; Java's `@KPI` is a
  field marker. The `page-header` fixture therefore omits it on .NET rather than pretending.

- **A CRUD has a mediator in Java and none in the ports.** Java answers the first load of a CRUD
  (an `AutoCrud`, or a listing declaring an interaction capability) with a MEDIATOR app shell and
  the listing on a second, content load; .NET and Python answer the listing directly. The MEDIATED
  cases (`crud`, `crud-grouped`, `listing-navigable`) therefore pin the content load — the Java
  runner issues it — and leave out, in all three runners, the mediator PROTOCOL around it: the
  content component's `actions` (Java lets New/View/Delete bubble to the mediator, the ports answer
  them in place) and its private routing state (`initialData`/`state`). Everything the renderer
  draws is pinned; the action list itself is pinned by the non-mediated listing cases.

  A crud embedded in a record (`subresource-page`, `subresource-only`) is the same mediator, inside
  the page: the Java runner leaves out the actions its wrapper claims.

- **The CRUD's record forms answer on different routes.** Java's mediator answers `/new`,
  `/{id}/edit` and `/{id}` on the crud's own route (where every later action goes back to); the
  ports answer on the record's route. The `crud-new`/`crud-edit`/`crud-view` cases leave the form
  component's `route` out on every side (`MEDIATED_FORMS`), besides the mediator protocol above.

- **The error boundary lives in the HTTP adapter in the ports.** Java answers an exception inside
  `RunActionUseCase`; .NET (`MateuErrors`) and Python (`mateu_ui.core.errors`) in the adapter. Their
  runners wrap the handler exactly as the adapter does, so `rejected-save` and `error-boundary` pin
  what travels.

- **A wizard is a mediator in Java too.** Java's wizard advertises a `*` catch-all and keeps its
  position in its own state; the ports list `next`/`back`/`skip`/the completion and keep `__step`.
  The `wizard` case therefore leaves out, in all three runners, its `actions` and its
  `initialData`/`state`, like the mediated CRUD cases; everything it draws is pinned. Java names a
  step after its field and the ports number them, so the port fixtures supply the step titles
  through `StepTitle(n)` / `step_title(n)`.

- **An editable view is a mediator in Java too.** `editable-view`, `editable-view-edit` and
  `foldout-detail` (the view page of a `@FoldoutDetail` record) pin the
  content loads of the view and edit pages and leave the mediator protocol out, like the CRUD
  record forms. A `save` is not pinned: Java pushes history from its mediator, .NET navigates and
  Python re-renders in place — the same screen.

- **Java's `@Action` order is the JVM's.** `Class.getDeclaredMethods()` has no specified order (it
  changed between two runs of one build), so a case never pins several bare `@Action` methods side
  by side: `action-extras` carries every knob on ONE action.

Recording these is the point: a difference nobody wrote down is a difference somebody rediscovers.

## Adding a case

1. Add the fixture to all three servers, with the same semantics.
2. Add `cases/<name>/case.md` saying what it pins.
3. Generate `expected.json` from Java.
4. Run the other two. If they differ, that is the corpus doing its job: either the port has a gap,
   or the case is not expressible there and `case.md` should say so.
