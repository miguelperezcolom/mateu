# Client conformance corpus

`conformance/cases` holds the servers to one wire. This directory does the same for the logic the
**renderers** run on the client, which exists in four copies that share no code:

| Renderer | Expressions | Route params (static bundle) |
|---|---|---|
| Web (libs/mateu) — the reference | `infra/ui/expression.ts` | `infra/http/bundleStore.ts` |
| Redwood (VB) | `apps/redwood/poc/rules.mjs` | `apps/redwood/poc/bundle.mjs` |
| React Native | `src/core/expressions.ts` | `src/core/staticBundle.ts` (sync paths only, `src/shared/mateuLib.test.ts`) |
| IntelliJ | `state/Expressions.kt` | — (no static bundle mode) |

Copies drift silently: before this corpus, Redwood had no `??` / `?.`, neither native renderer had
`?.` or regex literals (so the server's `@Pattern` condition never ran on them), IntelliJ compared
two strings as numbers and treated `===` as `==`, and the Redwood bundle dropped a route's
`state:` / `appState:` seeds. Each fix landed with its corpus case.

## Files

- `enabled-when.json` — `{ values, cases: [{ field, enabledWhen, enabled }] }`: what a button's condition says
  over an empty, a missing or a wrong value. The web evaluator is the reference; the four backends, which
  re-check the condition before the action runs, must say the same.
- `expressions.json` — `{ context, cases: [{ name, expr, context?, expected, overrides? }] }`.
  Run by `expression.conformance.test.ts` (libs/mateu vitest), `poc/test-conformance.mjs`
  (Redwood `npm test`), `src/core/expressions.conformance.test.ts` (RN `node --test`) and
  `ExpressionsConformanceTest.kt` (IntelliJ `gradlew test`).
- `flow-steps.json` — a declared flow that waits (the `Flow` command: `onSuccess`, `onError`, `when`).
  `conditions: [{ name, context, expr, expected }]`: what a step's `when:` decides, with the safe side of a value the
  browser does not have (an unguarded read of a missing key makes it unknown: the step is skipped); rules keep
  `expressions.json`. `flows: [{ name, steps, actions, flows?, state?, ... expected: { trace, outcome } }]`: a run with
  each action's scripted answer. Run by `flowSteps.conformance.test.ts` (libs/mateu, the reference), and by the
  Redwood, React Native and IntelliJ interpreters.
- `confirmation-texts.json` — the question before an action that declares no confirmation texts.
  `asked: [{ name, action, actionId, tree, state, parameters, expected }]`: what the screen knows (the
  action's label and color, how many records, the only one's name); `texts: [{ name, lang, action, asked,
  expected }]`: the dialog worded from it, in six languages. Run by `confirmationTexts.conformance.test.ts`
  (libs/mateu), `poc/test-conformance.mjs` (Redwood), `actionConfirmation.conformance.test.ts` (React
  Native, also Primer, UI5 and SLDS) and `ActionConfirmationConformanceTest.kt` (IntelliJ).
- `stream-fragments.json`, `redirect-of-load.json` — libs/mateu `callbackTokenGuard.ts` and `redirectOfLoad.ts`
  (the renderers with their own transport apply every fragment of a stream, and keep no history step for a load
  that redirects: their own tests). `tags-as-text.json` — data put into markup (`tagsAsText.ts`; Redwood
  `richtext.mjs`). `markdown-values.json` — the page's values in Markdown (`markdownFill.ts`; Redwood too).
- `custom-values.json` — a combobox with `allowCustomValue`: what a typed and confirmed text makes of
  the value (single and multi; an option's label picks the option). `fixed-rows.json` — what an editable
  list with `rowsNotCreatable` / `rowsNotDeletable` offers. `focus-command.json` — where the `Focus`
  command sends the user. `tree-row-action.json` — a tree whose first column has an `actionId`: what
  pressing the text sends, and that open branches stay open when the rows come again. Run by
  `casesRenderers.conformance.test.ts` (React Native, also Primer, UI5 and SLDS) and
  `poc/test-conformance.mjs` (Redwood); the web reference and IntelliJ have no runner for them yet.
- `infinite-scrolling.json` — an `infiniteScrolling` listing: the page (from 0) it asks for on reaching the
  end of its rows, or `null`. `hidden-sections.json` — whether a section whose fields rules hid
  (`data["<id>.hidden"]`) is drawn at all (`expected: true` = not drawn, nor indexed).
  `app-context-default.json` — what `contextSelectors[].defaultValue` picks while nothing is picked.
  `meter-unit.json` — a Meter's figure with its unit, from the number already written with two decimals.
  Run by `casesRenderers2.conformance.test.ts` (libs/mateu and React Native, also Primer, UI5 and SLDS)
  and `poc/test-conformance.mjs` (Redwood).
- `list-holder.json` — whose state travels with a list field's own action when the row's editor sends it: the
  form's that holds the list, known by `<field>_rowClass`. The servers run its `server` half (the key is in the answer
  that opens the editor; a list action that comes without its list changes nothing)
- `another-object.json` — what a save stores of the ONE object a field holds, for each way of sending it: the object
  whole, in part, null or absent, the fields of its form beside it, with the same id, another or none, for
  a caller without the role that a field asks for and for one with it. Written by
  `another-object.py`, which has the rules; .NET, Python and TypeScript run all of it (Java has a table of its own)
- `grid-rows.json` — the rows of a grid field edited in its cells (`inlineEditing`): which row is a
  row the user added and left empty (`blank`: it is not checked and the server drops it), the first
  broken rule of each cell when a form action is refused (`errors`, the field attribute
  `rowValidations` read with the row as `state`, and the "2 · Concept: …" texts), and from which width
  the rows stack as forms (`stacked`). Run by `gridRows.conformance.test.ts` (libs/mateu),
  `poc/test-conformance.mjs` (Redwood) and `gridRows.conformance.test.ts` (React Native, also Primer,
  UI5 and SLDS). IntelliJ edits in its cells but leaves the cell checks to the server.
- `route-params.json` — registry entries + a pre-rendered increment + a sync path → the state,
  data, appState and initialData a statically served load must carry. Run by the web and Redwood
  suites; React Native opens a static bundle too (`src/core/staticBundle.ts`) and runs the corpus'
  `syncPaths` (`src/shared/mateuLib.test.ts`). IntelliJ has no static bundle mode.
- `app-compat.json` — can a hub app (phone or desktop) render a UI: the UI's manifest
  (`wireVersion`, `minAppVersion`, `mateuVersion`) against what the app knows of itself →
  compatible | recommended | required, with the reason. Run by `src/hub/compat.conformance.test.ts`
  (React Native, the reference) and `AppCompatConformanceTest.kt` (IntelliJ).
- `agent-events.json` — which event names an AGENT (chat stream, live push) may dispatch: the
  built-in ones, else only one a view on screen subscribes to and never a framework/DOM event name.
  Run by `agentEventPolicy.test.ts` (libs/mateu) and `poc/test-chat-events.mjs` (Redwood); React
  Native and IntelliJ deliver agent events only to their session bus of `@SubscribeTo` views.
- `kanban-order.json` — a live Kanban board with an `orderField`: how a column's cards are sorted
  and the order value a moved card takes (`_toOrder`). Run by `kanbanOrder.conformance.test.ts`
  (libs/mateu), `poc/test-conformance.mjs` (Redwood), `src/core/kanbanOrder.conformance.test.ts`
  (React Native) and `KanbanOrderConformanceTest.kt` (IntelliJ).
- `foldout-auto.json` — which foldout panels are open on first paint: a panel with `autoOpen` (a
  YAML panel whose author wrote no `open:`) opens while it fits the row, in declaration order, after
  the overview, the panels declared open and a strip per other panel are counted. Run by
  `foldoutAuto.conformance.test.ts` (libs/mateu, the reference — used by both web foldouts),
  `poc/test-conformance.mjs` (Redwood), `src/core/foldoutFit.conformance.test.ts` (React Native) and
  `FoldoutAutoConformanceTest.kt` (IntelliJ, whose desktop columns never fold today).
- `sign-in-flow.json` — what a WEB client makes of the page's `<meta name="mateu-auth">` (the
  sign-in providers): the providers it keeps (web only, declared order, unusable ones dropped,
  defaults for label/icon/platforms), and what it shows at boot (nothing, straight to the only
  provider, or the chooser) and after a failed attempt (always the chooser). Run by
  `signInConfig.conformance.test.ts` (libs/mateu, the reference) and `poc/test-conformance.mjs`
  (Redwood, `poc/signIn.mjs`). How a SERVER builds the block from its settings is `sign-in.json`.
- `live-reload.json` — what a development server's live-reload event (`hello`, `specs-changed`,
  `reload`, `ping`) means for the screen on display: nothing, re-render the page or the app, and the
  boot id to remember (a new one = a restarted server). Run by `liveReload.conformance.test.ts`
  (libs/mateu, the reference), `src/core/liveReload.test.ts` (React Native), `poc/test-live-reload.mjs`
  (Redwood, `poc/liveReload.mjs`) and `LiveReloadTest.kt` (IntelliJ).

- `webmcp-tools.json` — the tools a page offers the browser's agent with `@App(webMcp)` (WebMCP): from a
  screen summary, the four fixed tools and one per action in front (names, input schemas, annotations,
  descriptions), plus the input check, the answer text and the refusal texts. Written by libs/mateu
  (the reference: `WEBMCP_CORPUS_WRITE=true npx vitest run webMcp.conformance`), checked there and by
  Redwood's port (`poc/test-webmcp.mjs`, `poc/webMcp.mjs`). The React renderers run libs/mateu's
  builder itself; React Native and IntelliJ are not browsers.

- `hub-links.json` — what a hub link or a scanned code means (`mateu://add|import`,
  `https://mateu.io/add`, a pasted address): the UI(s) it adds, the route, or why it is refused.
  Generated from the phone app's `src/hub/links.ts` (`HUB_LINKS_WRITE=true node --test
  src/hub/links.conformance.test.ts`), run by that test (React Native, the reference) and
  `HubLinksConformanceTest.kt` (IntelliJ).
- `sign-in-flow-native.json` — `{ cases: [{ name, auth, platform: web|mobile|desktop, expect: { providers:
  [id…], mode: none|direct|chooser } }] }`: a UI's `auth` block → the sign-in providers a platform
  offers, in order, and whether it goes straight to one or asks. Hand-written; run by
  `src/core/signInFlow.conformance.test.ts` (React Native) and `SignInFlowConformanceTest.kt`
  (IntelliJ/desktop) for the native cases — native apps offer only `oidc` providers listing their
  platform; `web` cases belong to the web renderers.
- `source-templates.json` — a REST source's url / body template against a state: the url each `${…}`
  makes (values percent-encoded by position, encoded once, money sent as its amount, allow-listed
  calls such as `encodeURIComponent` / `String` / `Math.*`). Run by
  `sourceTemplates.conformance.test.ts` (libs/mateu, the reference), `poc/test-conformance.mjs`
  (Redwood), `src/core/sourceTemplates.conformance.test.ts` (React Native) and
  `SourceTemplatesConformanceTest.kt` (IntelliJ, `ui/RestFetch.kt` → `Expressions.interpolateUrl`);
  the servers' proxied leg pins the same rules in their own url-template tests.
- `row-routes.json` — where a click on a listing row goes: a `rowRoute` template against the row and
  the listing's scopes (`state`, `data`, `route` — the path params of every level of the route on
  screen), resolved against the route on screen (`./x`, `../x` under it; `/x` and a bare `x` from the
  mount root; a whole URL as it is), values encoded as path segments, no route for a missing value
  or a dot segment. Run by `rowRoute.conformance.test.ts` (libs/mateu, the reference),
  `poc/test-conformance.mjs` (Redwood), `src/core/rowRoutes.conformance.test.ts` (React Native)
  and `RowRoutesConformanceTest.kt` (IntelliJ).
- `tab-paths.json` — tab strips whose tabs are URLs (`@Tab(key)` → `routeKey`), at any depth: the
  keys are a SUFFIX of the record level (`/hotels/42/conditions/prices`), and a strip knows the keys
  of the tabs holding it (`ancestors`). `selected` = which tab a strip opens from a path (-1 = its
  `active` tab, else the first); `paths` = the URL selecting a key pushes (deeper keys of another
  branch are dropped). Run by `tabPaths.conformance.test.ts` (libs/mateu, the reference),
  `poc/test-conformance.mjs` (Redwood), `src/core/tabRoutes.conformance.test.ts` (React Native and
  the React web renderers), `TabPathsConformanceTest.kt` (IntelliJ), and the servers that mark
  `active` from the URL: Java `TabPathsCorpusTest`, .NET `TabPathsCorpusTests`, Python
  `test_tab_paths.py` (`selected` only).
- `tab-badge.json` — what a tab's badge says from its count and its tone (`Tab.badge`, `Tab.tone`): ⚠
  before the count, or alone, in warning and danger. Run by `headerTones.conformance.test.ts`
  (libs/mateu, and React Native for itself and the React web renderers), `poc/test-conformance.mjs`
  (Redwood, the text only) and `HeaderTonesConformanceTest.kt` (IntelliJ).
- `key-figures.json` — how a page's key figure reads (`KPIDto.text` + `dataType` + `locale`): a date, a
  time and an amount of money in the UI's locale, an amount with its own locale in that one, any other
  text as it comes. Run by `keyFigure.conformance.test.ts` (libs/mateu, and React Native for itself
  and the React web renderers), `poc/test-conformance.mjs` (Redwood) and `KeyFiguresConformanceTest.kt`
  (IntelliJ).
- `listing-lines.json` — multi-line listing rows (`@Line(n)` → `GridColumn.line`): the «Label: value»
  pairs each extra line of a row shows — blank values (null, blank string, empty list, a money
  without amount, a status without message) are not drawn, nor a line left empty — and their text
  (enum labels, status message, money, lists, ✓/✗). Run by `listingLines.conformance.test.ts`
  (libs/mateu, the reference), `poc/test-conformance.mjs` (Redwood),
  `src/core/listingLines.conformance.test.ts` (React Native) and `ListingLinesConformanceTest.kt`
  (IntelliJ); the React renderers use the libs module.
- `sideways.json` — the automatic previous / next of a record opened from a listing (navigation in
  depth §6): the listing's page as remembered when the row was opened (ids in order, optional row
  routes and labels, page, size, total) and the route on screen → the previous / next record's route,
  or a step to the adjacent page (`{page, pick: first|last}`), or nothing; `landings` pin where a page
  step lands once the listing's search answered that page. Run by `sideways.conformance.test.ts`
  (libs/mateu, the reference), `poc/test-conformance.mjs` (Redwood),
  `src/core/sideways.conformance.test.ts` (React Native) and `SidewaysConformanceTest.kt` (IntelliJ).
- `trail-crumbs.json` — the breadcrumb a renderer draws from the server's trail (`_trail` in a view
  fragment's data, one `{route, label?, kind}` per level of the path navigated): each level's label,
  else (current level) the page's title, else the title seen earlier at that route, else its id;
  every crumb but the last links to its level. Run by `trailCrumbs.conformance.test.ts` (libs/mateu,
  the reference), `poc/test-conformance.mjs` (Redwood), `src/core/trailCrumbs.conformance.test.ts`
  (React Native) and `TrailCrumbsConformanceTest.kt` (IntelliJ).
- `level-switcher.json` — the switcher on a record crumb of the trail (navigation in depth §7,
  GitHub's `owner / repo ▾`): which levels switch (a `record` right below a `collection`, or a
  level the server gave `siblings`), where a pick goes (the chosen record + the deeper collection
  levels, up to the first deeper record; the chosen query kept), a remembered page's rows as
  records of the level, the list shown (server siblings, remembered rows, recents — once each,
  filtered, the current one marked), the recents (newest first, at most 8) and the key a level's
  recents live under. Run by `levelSwitcher.conformance.test.ts` (libs/mateu, the reference),
  `poc/test-conformance.mjs` (Redwood), `src/core/levelSwitcher.conformance.test.ts` (React Native)
  and `LevelSwitcherConformanceTest.kt` (IntelliJ).
- `figma-import.json` — Import from Figma's host-side rules: a Figma URL (or bare key, branch URLs)
  → the file key, which routes file gets the imported pages, the page → route rule and the minimal
  routes.yaml append (before a `# __ROUTES__` marker, else at the end; `expected: null` = an already
  declared route leaves the file unchanged). Generated from the VS Code extension's `figmaImport.ts`
  (`FIGMA_IMPORT_WRITE=true npx vitest run src/figmaImport.conformance.test.ts`, the reference), run
  by the Maven goal (`FigmaImportConformanceTest`) and IntelliJ (`FigmaImportConformanceTest.kt`).

## Expected values

- A plain JSON value is compared deeply (numbers numerically: IntelliJ computes in doubles).
- `{ "$undefined": true }` is JavaScript `undefined` (IntelliJ: `null` — Kotlin has one null).
- `{ "$error": true }` means the evaluator refuses the expression: it throws. Redwood's
  evaluator never throws (a broken rule must not break the screen), so there an error reads as
  `undefined`.

`expected` is what the **web** evaluator answers: it is the reference, and the web runner refuses
an override for itself. A renderer that deliberately differs carries
`"overrides": { "<redwood|rn|intellij>": { "expected": …, "why": "…" } }` — the divergence is
stated, reasoned and still pinned, never skipped. Today's overrides are the subset the native
renderers do not implement (method calls outside the allow-list a REST url uses, array literals,
arrow functions, globals, `typeof`), their null-safe member access, and Kotlin's single null.

## Route parameter precedence

Every server (Java `RouteSegmentUtils.addParameterValues`, .NET `RouteMatch.Params`, Python
`Match.params`) applies `fixed > client state > path > query > defaults`, where a `null` in the
client state is no value at all (the path, the query and the defaults still fill it), and a route's
`state:` seeds sit at the defaults level, above `defaultParams`. A statically served load has no
client state yet and its increment is what the server rendered for the route — so the bundle applies
`fixed > path > query > increment > state seeds > defaultParams` (the query on the answer:
`withQueryParams` / `applyQueryParams`; a case's optional `query` exercises it), where a `null` in
the increment is no value at all (the server's `putIfAbsent` fills a key mapped to null). For a
pre-rendered increment the orders give the same answer; `route-params.json` pins that, and each
server pins its own order in its route-registry tests.

## Sign-in providers

`sign-in.json` is a SERVER corpus: each case's `settings` (+ optional `code`, the providers declared
in code) → the mobile manifest's `auth` block and the served page's `<meta name="mateu-auth">`
(`null` = absent), plus how many WARNs the resolution logs. Java's `SignInProvidersCorpusTest` is
the reference (`-Dsignin.corpus.write=true` rewrites the expected members); .NET's
`SignInProvidersTests` and Python's `test_sign_in_providers.py` must answer byte for byte the same,
reading each setting as its environment variable. The clients read the shapes it pins.

## Adding a case

Write it from the documented contract, run the web suite to confirm the reference answer, then run
the other three. A failure is either a corpus correction (the case was wrong) or a renderer fix
whose test is that case.
