# Mateu Explorer

Everything Mateu can do — every component, page template, archetype, behaviour and distributed-UI
pattern — **running live**, next to the very source that renders it. It is itself a Mateu app
(Spring Boot MVC, Java shell + YAML/Java examples). Live at **https://explorer.mateu.io** (it runs
the pinned `mateu.version`; `deploy/demos/demo-explorer.Dockerfile` + `deploy/demos/k8s/70-demo-explorer.yaml`,
how to redeploy in `deploy/demos/README.md`).

```bash
cd demo/demo-explorer
mvn spring-boot:run                                   # → http://localhost:8640 (Vaadin)
mvn clean spring-boot:run -Dmateu.renderer=mateu-redwood   # Redwood (clean: a stale target keeps the other renderer)
mvn test                                              # the coverage guard (see below)
```

Uses the released `mateu.version` pinned in `pom.xml` (3.0-beta.64) from Maven Central;
`scripts/bump-example-version.sh` moves it after each release.

## How it works

| Piece | File | What it does |
|---|---|---|
| Checklist | `src/main/resources/explorer/checklist.yaml` | The menu's **areas and groups** (in order) and **every id the Explorer must cover**. |
| Entries | `src/main/resources/explorer/entries/<area>/<id>.yaml` | **One file per entry**, discovered by convention. |
| Shell | `ExplorerShell` | `@UI("")` app; its menu (`MenuSupplier`) and ⌘K search (`GlobalSearchSupplier`) are derived from the entries. |
| Routes | `ExplorerRoutes` | A `RouteEntrySupplier`: `/<area>/overview`, `/<area>/<group>/<id>` (the entry page) and every entry's own `pages:`. |
| Entry page | `EntryPage` | Description → doc links → each example **running**, with a **View code** button that opens its files in a drawer beside it (`CodeTabs` orders them, `CodeView` + `static/explorer/code-view.js` colour them). Generic; nothing entry-specific. |
| Sources in the jar | `pom.xml` (`explorer-sources`) | The build copies `src/main/java/io/mateu/explorer/examples/**`, `src/main/resources/specs/ui/**`, `src/main/resources/application.properties` and `src/main/ports/**` VERBATIM into the jar under `explorer-src/<same path>`. The code drawer reads them from there. |
| Guard | `src/test/.../ExplorerCoverageTest` | See "Coverage guard". |

**Single source of truth:** the code drawer shows the files the examples are run FROM, read back from
the jar. Never paste a snippet into an entry — point at the file.

## Adding an entry (conflict-free)

Adding an entry touches **no shared file**: no menu, no routes.yaml, no index. Create:

1. **The entry file** — `src/main/resources/explorer/entries/<area>/<id>.yaml`:

   ```yaml
   id: button                       # unique across the Explorer; page = /<area>/<group>/<id>
   area: components                 # an area id of checklist.yaml
   group: actions-and-navigation    # a group id of that area
   title: Button & ButtonGroup      # the menu label
   covers: [component:Button, component:ButtonGroup]   # checklist ids this entry demonstrates
   description: |                   # optional markdown; default = the catalogue description of each
     …                              #   component:X it covers (uidl-catalog.json), or the checklist title
   doc: https://mateu.io/…          # optional; the checklist item's doc is always linked too
   examples:                        # what runs, in order — each names EXACTLY ONE of:
     - title: In YAML                 # in the components area several examples are TABS: Java · annotations,
       # tab: YAML                    #   Java · components, YAML… taken from the file, or this label
       yaml: specs/ui/explorer/<area>/<id>/<name>.yaml     # a YAML partial (`content:` list), drawn in place
     - title: In Java
       description: optional markdown above it
       java: io.mateu.explorer.examples.<area>.<id>.MyView # embedded as an INDEPENDENT island (EmbeddedView):
                                                           #   its own @Action methods / handlers run
       # embed: inline                                     # (optional) draw a Component/ComponentTreeSupplier in place instead
     - title: A whole page
       route: x/<area>/<id>/<name>                         # a page registered below, embedded as a MicroFrontend + "open on its own" link
   pages:                           # extra routes this entry registers (absolute, mount-relative)
     - {route: x/<area>/<id>/<name>, layout: explorer/<area>/<id>/<page>.yaml}   # layout is relative to specs/ui/
     - {route: x/<area>/<id>/other, viewModel: io.mateu.explorer.examples.<area>.<id>.MyPage}
   code:                            # EXTRA files for the code drawer (paths relative to the module)
     - {label: "C#", path: src/main/ports/<area>/<id>/MyView.cs}
     - {label: TypeScript, path: src/main/ports/<area>/<id>/my-view.ts}
     - {label: Python, path: src/main/ports/<area>/<id>/my_view.py}
     - {label: Rust, path: src/main/ports/<area>/<id>/my_view.rs}
     - {label: application.properties, path: src/main/resources/application.properties}
   # notDemonstrable: "why"         # instead of examples, for an id that cannot run live
   # knownIssue: "3.0-beta.N: …"    # a Mateu bug this entry runs into (say it in the description too):
   #                                #   reported by the guard and the probe, never a failure
   # probeAllows: ["status of 403"] # what the probe tolerates because the example does it on purpose
   ```

   An example's code is, automatically, its `yaml:` file, the source of its `java:` class or the
   `layout:`/`viewModel:` of its page. The `code:` extras go with the FIRST `java:` example (else the
   first of all): put the declarative Java one first, it is what the other languages mirror. Where the
   examples are tabs, the drawer also has the files of the others that show the same thing.

2. **The example files**, at these conventional places (one folder per entry, so nobody collides):
   - YAML: `src/main/resources/specs/ui/explorer/<area>/<id>/…yaml` — a partial is `content: [...]`;
     a page is `type: Form` (page templates: `template:`).
   - Java: `src/main/java/io/mateu/explorer/examples/<area>/<id>/…java` — package
     `io.mateu.explorer.examples.<area>.<id>` (dashes → nothing or `_`). Only classes under
     `io.mateu.explorer.examples` may be examples (their source is what is shown).
   - C# / TypeScript / Python / Rust twins: `src/main/ports/<area>/<id>/…` — only where the port supports the feature
     (check `doc/src/content/docs/reference/parity.md`). The Explorer only shows them, but each
     backend's CI job checks them all: every file compiles (Python: imports; TypeScript: type-checks
     too), and every page it declares (`@ui`/`[UI]`/`#[ui]`, `@app`/`[App]`, route entry suppliers; a
     path parameter is filled with 1) answers without an error. The checks:
     `backend/python/tests/test_explorer_ports.py`,
     `backend/typescript/test/explorerPorts.test.ts` + `tsconfig.ports.json`,
     `backend/rust/explorer-ports` (its `build.rs` finds every `.rs` example by itself) and
     `backend/dotnet/test/Mateu.ExplorerPorts.Tests` (each folder is compiled and run on its own). Keep them faithful to the Java twin and to the port's API.

3. Run `mvn test` — the guard checks the entry and reports what is still pending.

The three template entries: `entries/components/button.yaml` (YAML partial + Java fluent island + a
whole YAML page), `entries/behaviour/validation.yaml` (a Java view island + C#/Python tabs),
`entries/archetypes/dashboard.yaml` (an archetype island + its own route + C#/Python tabs).

### Gotchas found building the templates

- **A YAML partial's actions bubble to the entry page**, which handles none: in a partial use buttons
  with an `actionable` (RouteLink), a `restAction`, or client rules — for server actions use a `java:`
  island.
- The menu nests paths: a leaf's route must start with its group's path (hence `/<area>/<group>/<id>`).

(The beta.51 workarounds once listed here — explicit `actionId`s on fluent handler buttons,
`ButtonGroup` only in toolbars, the embedded archetype heading, layout-only `pages:` routes not
opening on their own, `@RowRoute` only on a CRUD — are gone: re-checked on 3.0-beta.64 and the
examples no longer carry them.)

**Known issues** live in the entries themselves (`knownIssue:`, shown on the page too): the coverage
guard lists them on every `mvn test`. Re-check each one against every new pinned release and delete
it as soon as it no longer reproduces.

## Run the distributed examples

The *Distributed UIs* area needs other apps to federate, embed and call. They live in
`remotes/` (their own Maven reactor, `remotes/pom.xml`), and their sources are copied into the
Explorer's jar like the examples, so the code drawer shows them too.

| Port (env) | What | Module |
|---|---|---|
| 8640 (`EXPLORER_PORT`) | the Explorer — also serves the mounts `/fed` (the federated console, Java) and `/yaml-mount` (YAML) | `.` |
| 8641 (`JAVA_REMOTE_PORT`) | **Java remote**: the Inventory app shell (`/inventory`), the micro frontends (`/mf-*`), the content service (`/content-hub`), the identity echoes (`/id-*`), and the helpdesk UI module (`/helpdesk`) it mounts in-process | `remotes/java-remote` + `remotes/helpdesk-ui` |
| 8642 (`YAML_REMOTE_PORT`) | **YAML-only remote**: the Orders domain (`/orders`), no UI code | `remotes/yaml-remote` |
| 8643 (`STATIC_REMOTE_PORT`) | **static bundle**: the Help Center, plain files behind `remotes/serve-static.mjs` | `remotes/static-remote` |
| 8644 (`PYTHON_REMOTE_PORT`) | **Python remote** (optional): Reports, FastAPI + `mateu-ui` | `remotes/python-remote` |

```bash
cd demo/demo-explorer/remotes
./run.sh                 # builds the remotes and the Explorer, starts everything (Python only if its .venv exists)
./run.sh stop
# optional, once: the Python remote
(cd python-remote && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt)
```

Start order does not matter (a remote that is not up yet shows "… is not available right now. It
will be retried."). `./run.sh --remotes-only` leaves the Explorer to you (`mvn spring-boot:run`).
Other ports: set the env vars above — `run.sh` derives the urls the Explorer calls
(`EXPLORER_JAVA_REMOTE_URL`, `EXPLORER_YAML_REMOTE_URL`, `EXPLORER_STATIC_REMOTE_URL`,
`EXPLORER_PYTHON_REMOTE_URL`, read by `examples/distributed/Remotes.java`) and the origin the remotes
allow (`EXPLORER_ORIGIN`, their `mateu.cors.allowed-origins`).

**Verify:** `node remotes/probe.mjs` (same env vars; Playwright from the repo's `e2e/`, or
`PLAYWRIGHT_FROM=<dir>`) drives every "Try it" of the area in a browser — 23 checks, incl. a restart of
the Java remote with another `MATEU_BUILD_ID` (version skew) during which the content slots must
paint their fallbacks. Checks marked *known Mateu bug* are reported but tolerated
(`KNOWN_BUGS=strict` fails on them):

- a leaf of a YAML-only remote (no `serverSideType`) is sent to the remote with the SHELL's
  `serverSideType` (`appRenderer.chooseAppServerSideType`) → the remote answers 403 (still there on
  3.0-beta.64; the deep-link reload and the `/yaml-mountsecond` slash bugs listed here before no
  longer reproduce).

Gotchas found building the area:

- Adding a `type: UI` mount turns OFF the conventional root `specs/ui/routes.yaml` (RouteRegistry
  loads it only when no mount is declared). The Explorer authors its routes in code, so nothing is
  lost — but do not add a root `routes.yaml` expecting it to load.
- `@Label` on a `MicroFrontend` FIELD is not drawn: compose captions yourself (`Links.caption`).
- A screen embedded from an origin the app does not name is drawn through the untrusted strip: an
  `Element`'s `import` is dropped (see the *Remote Element imports* entry).
- A down remote's failed call raises the PAGE-level "No connection" toast / "Connection restored"
  banner, not only an error inside its island; and an embedded page with the default chrome shows the
  HOST's breadcrumb trail inside the island.
- Browsers refuse some ports outright (`ERR_UNSAFE_PORT`, e.g. 9): the "down" remote is 127.0.0.1:59999.
- Python: `add_mateu(app, *sources)` takes modules or classes; a LIST (`add_mateu(app, [A, B])`) is
  silently ignored — every route then answers "Route not found". Pass `A, B` or the module.

k8s: `deploy/demos/k8s/70-demo-explorer.yaml` carries a Deployment/Service/Ingress per remote
(images from `deploy/demos/demo-explorer-remotes.Dockerfile`, one `--target` each), on
`explorer-{java,yaml,static,python}.ec1.mateu.io`.

## Redwood and the native renderers

`mvn clean spring-boot:run -Dmateu.renderer=mateu-redwood` serves the same app on the Redwood (VB)
renderer: the entry page is drawn in full there (header, description, every example card, the Code
tabs), and so are the examples — islands keep their own header, buttons, tabs, overlays and
columns, and their actions go back to their own class. Run `mvn clean` whenever you switch: a stale
`target` keeps the other renderer. To try a Redwood renderer built from source instead of the
released one, `mvn install` `backend/shared/frontend/redwood` first.

On **2026-11-10** the Explorer was used to review three renderers against Vaadin, entry by entry,
and the fixes landed on `integration/explorer-review`:

- **Redwood** — a Playwright sweep of all 205 entry pages (the same checks as
  `e2e/explorer-probe.mjs`: title, example content, error texts, the code drawer, console errors, 5xx),
  compared with a baseline run, plus scripted interactions per stream (island actions, typed values,
  triggers, shortcuts). The fixes are pinned by the renderer's own suites
  (`frontend/web/monorepo/apps/redwood/poc/test-explorer-*.mjs`).
- **React Native** — the Expo web build pointed at the Explorer (`?route=<entry route>`, see
  `frontend/app/react-native/App.tsx`), the same per-entry checks run over the components and
  behaviour areas. A phone has no CORS, but the web build does: REST examples under
  `/explorer-api/**` need CORS headers for the Expo origin there.
- **Desktop (IntelliJ)** — the plugin's render probe in batch mode: `./gradlew renderProbe
  -Pprobe.json=<folder> -Pprobe.baseUrl=http://localhost:8640` renders every increment captured from
  the Explorer's routes (`*.json` in the folder) to a PNG plus a widget-tree dump, in one JVM; a
  `probe.properties` in the folder sets `settleMs` (time for islands to answer) and `locale`.

What each renderer still does differently is in `doc/.../reference/parity.md` (Renderers) and
`known-issues.md`.

## Status

Measured 2026-11-13 on Mateu 3.0-beta.64 (Vaadin renderer, Explorer + the Java, YAML and static
remotes booted with `remotes/run.sh`; the Python remote not started).

**Coverage:** 298 / 298 checklist ids covered by **205 entries** (1 of them `notDemonstrable:` —
AppShell); **4 entries declare a known Mateu bug** (i18n, proxy-secrets, sample-data, remote-menu; each one re-checked on beta.64 — the 25 others
declared on beta.51 no longer reproduce and were removed).

**`e2e/explorer-probe.mjs`** — every entry page in a browser:

| Area | Entries | Pass | Failed, known issue (reported) | Fail | Known issues declared |
|---|---|---|---|---|---|
| archetypes | 17 | 17 | 0 | 0 | 0 |
| behaviour | 110 | 110 | 0 | 0 | 3 |
| components | 52 | 52 | 0 | 0 | 0 |
| distributed | 15 | 14 | 0 | 1 | 1 |
| page-templates | 11 | 11 | 0 | 0 | 0 |
| **total** | **205** | **204** | **0** | **1** | **4** |

The one failure is `distributed/federation/cross-backend`: the Python remote was not running. The
declared known issues are visual or need an interaction, which this probe does not try.

**`remotes/probe.mjs`** — the "Try it"s of the distributed area: 21 / 23 with `KNOWN_BUGS=strict`:
the YAML-only remote's leaf answers 403 (the known bug) and the Python check needs that remote.

Run it:

```bash
cd demo/demo-explorer
mvn package                     # the coverage guard, and target/explorer-entries.json
remotes/run.sh --no-build       # (Python remote: create its .venv first, see above)
node e2e/explorer-probe.mjs     # PROBE_ONLY=<route part>, PROBE_REPORT=<file.md>, KNOWN_BUGS=strict
remotes/run.sh stop
```

Per entry it checks: the title is drawn, every example card has content, no error text in the
examples ("Unknown metadata type", "Page not found", "Something went wrong"…), "View code" opens the
code, no console error, no 5xx. What an example does ON PURPOSE (a permissions demo's
403, a down remote) goes in the entry's `probeAllows:`. CI: `.github/workflows/explorer.yml` runs
both the guard and this probe on every change under `demo/demo-explorer/**`.

## Coverage guard

`ExplorerCoverageTest`:

1. `checklist.yaml` lists every component of `uidl-catalog.json` (read from the mateu-uidl jar) and
   every `FormTemplate` — a new Mateu component without a checklist id fails the build.
2. Every entry is well-formed: known area/group, every `covers:` id is a checklist id, something runs
   (or `notDemonstrable:` says why), every file it runs or shows exists and was copied into the jar,
   every Java example is a class under `io.mateu.explorer.examples`, no route is used twice, and a
   description that talks about a known issue / gap carries a `knownIssue:` line.
3. **Strict by default**: a checklist id no entry covers (by an example or a `notDemonstrable:`
   reason) fails the build. `-Dexplorer.coverage.strict=false` only reports them, for work in progress.
4. Every run prints the totals and the `knownIssue:` list. A **known issue** is a Mateu bug an entry
   runs into: the description says it to the reader, `knownIssue:` (one line) lets the guard and the
   probe report it — never a failure. Drop both once the fix ships in `mateu.version`.

Ids are `component:<Type>`, `template:<FormTemplate>`, `archetype:<Name>`, `behaviour:<id>`,
`distributed:<id>`. To add a checklist id (not an entry), edit `checklist.yaml` — keep it rare.

## Pending after PR #1080

The progress/notifications patterns are being rebuilt in PR #1080. Entries for
`behaviour:notifications-inbox` and `behaviour:task-center` show the CURRENT API; refresh them once
#1080 merges (their checklist items carry a `note:` saying so).

### Compare web renderers

Use **Renderer** in the bottom right of the Explorer. The picker reloads the current URL, so save
any edits first. The URL carries `?renderer=primer` (or `vaadin-lit`, `vaadin-aura`, `ui5`, `slds`,
`redwood`, `default`). A session cookie remembers the choice on the next deep link. Choose
**Default renderer** to return to the Maven dependency. The Explorer and Gallery mounts support switching.
The alternatives use this checkout's prebuilt assets under `backend/shared/frontend`, copied to
separate resource paths at build time. Redwood needs the Oracle CDN. The code drawer shows source
examples for other backends. Selecting a renderer keeps the Java server running.

Run `node e2e/renderer-probe.mjs` with the same EXPLORER_URL and PLAYWRIGHT_FROM as the entry probe.
It walks the picker on the Calendar deep link and checks the description, code control and errors.
Set RENDERERS to a comma-separated subset to narrow the run. `node e2e/gallery-probe.mjs` checks the
gallery and the conformance cases.

### Comparing conformance cases

The Maven build requires Node.js (no npm install). During generate-resources,
`scripts/contract-examples.mjs` reads this checkout's `conformance/cases` and
the five server test suites. Open `/conformance` to search the
cases, compare fixture excerpts and inspect reference JSON. The page never
submits the requests. A fixture may depend on imports, helpers, macros or
other declarations in the indicated file. A shared YAML case shows its
definitions once. Inclusion here does not certify that a server passes a test.

An entry can add a test excerpt as a code file at
`target/contract-sources/<case>/fixture.<extension>`. Label it as a test
and distinguish it from the live example. Edit the source suite or the
extractor, never the generated files.

### Checking the server examples

From this module, use a Python environment with the backend dependencies,
a populated `backend/typescript/node_modules` and an offline Cargo cache.

```sh
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=../../backend/python python e2e/ports-probe.py python typescript rust
```

The runners execute sequentially. They open the pages registered in
`e2e/components.json` and `e2e/screens.json`, check component types, sample
values and listing rows, exercise selected actions and then run the layout
tests separately. The Rust probe enables the chrono feature for date fields.
The content slot check runs with no remote service and verifies the fallback
text. The i18n layout pins an untranslated title on
TypeScript and Rust. The Rust probe builds outside this checkout and respects
`CARGO_TARGET_DIR`. This does not run C#, the browser or the conformance suite.

The [museum template servers](src/main/ports/page-templates/server/README.md)
use the shared layout files. The [definition servers](src/main/ports/definitions/server)
serve the catalogue, partial and REST examples from `src/main/resources/specs/ui`.
Start them from the demo module with the same SDK dependencies. Each entry
lists the route to open. Data sources still require the corresponding demo APIs.

### Gallery

The Gallery link opens `/gallery/overview`. The build reads the repository's
`conformance/matrix/specs/ui` directly. It keeps the leaf routes, initial
state and menu from the matrix and supplies an Explorer Java mount for the
renderer switch. View code shows the original layout and a title check per
SDK. The five test templates in `src/main/ports/gallery` use the original
matrix mount and paths relative to this module. The gallery deliberately
includes empty, missing, invalid and error examples.

### Testing a live Java response in another language

Run `node e2e/capture.mjs` from this module with the Explorer running
(`EXPLORER_URL` selects the local server). Entries with a `wireCheck`
pair declare a response property and expected value in JSON array syntax.
The capture checks those values inside the returned fragments and writes
the responses under `target/wire`. Each Response tab reads the same file.
These are protocol assertions against the Java demo. They do not implement
the feature in the other SDKs or test a browser interaction.
