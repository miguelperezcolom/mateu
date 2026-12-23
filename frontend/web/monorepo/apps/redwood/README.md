# Mateu Redwood renderer (Oracle Visual Builder)

> Spanish version: [README.es.md](README.es.md). Design notes: [DESIGN-NOTES.en.md](DESIGN-NOTES.en.md)
> (Spanish original: `DESIGN-NOTES.md`). Phases and visual gates: `RENDERER-ROADMAP.md`. Licences and
> what belongs to Oracle: [NOTICE.md](NOTICE.md) (Spanish: `NOTICE.es.md`).

The Mateu renderer built **inside a real Oracle Visual Builder app**: genuine `oj-sp`/`oj-dynamic`/
`oj-c` components and the Spectra shell, so the Redwood look is inherited from Oracle's components
and the bridge only feeds them data. It renders the same `/mateu/v3` wire model as the Vaadin
renderer, from a Java, C# or Python backend, and every component type of the catalogue
(`poc/coverage.mjs`, generated into `doc/.../reference/parity.md`).

## Layout

```
webApps/vbredwoodapp/   ← the VB app: pages, action chains, resources/js/mateu-bridge.js (GENERATED)
poc/                    ← the single source of the bridge: plain ES modules, tested in Node
  reduceContexts.mjs    ←   re-exports the core, split by surface in poc/core/*.mjs
  core/display.mjs      ←   the display components (Kanban, Timeline, BPMN, Checklist…)
  pageProjection.mjs    ←   what the page chains assign after a navigation / an action
  actionPlan.mjs        ←   what an action sends, and when it must not leave yet
  i18n.mjs              ←   the chrome text catalogue (English by default)
  mount.mjs             ←   the packaged app at any mount path
  editorPreview.mjs     ←   editor-preview mode: the IDE visual editor's Redwood canvas (an iframe)
  embedded.mjs          ←   EMBEDDED mode: the <mateu-ui> component's runtime, properties and boot
  hostHeaders.mjs       ←   the host app's identity (token / headers / provider) on every request
  make-embedded.mjs     ←   builds the <mateu-ui> component package (build/embedded/*.zip)
  test*.mjs             ←   the suites (npm test)
  make-amd.mjs          ←   bridge generator (--check in CI)
  make-html.mjs         ←   expands the atom templates into every surface of the page (--check)
  make-nls.mjs          ←   writes the VB translation bundle from i18n.mjs (--check)
  parity-check.mjs      ←   coverage.mjs vs the wire catalogue vs the renderer code vs parity.md
scripts/copy.mjs        ← packages build/optimized into backend/shared/frontend/redwood
embedded/mateu-ui/      ← the <mateu-ui> JET Custom Component's own code (component.json, loader, viewModel)
embedded/harness/       ← a plain JET host page to try the component (npm run serve:embedded)
```

The chains are thin adapters: logic lives in `poc/` with unit tests, the chains call the bridge
and assign what it returns. After touching `poc/`, run `npm run bridge` (CI fails if the
committed bridge, page or nls bundle are stale).

## Local development

```bash
npm install            # once, INSIDE this directory; downloads Oracle's grunt tooling (Oracle CDN)
npm run bridge         # regenerates the bridge, the atom templates and the nls bundle from poc/
npm test               # the Node suites: test.mjs (wire contract), test-pms.mjs, test-display.mjs, test-chains.mjs
npm run build          # grunt vb-build → build/optimized (the exit code is unreliable: check the output)
npm run serve          # grunt vb-serve --port=9006 (serves build/optimized; rebuild to see changes)
```

With `demo/demo-vb` running on :9005 as the backend. In development the bridge points at the
backend through the `mateuBaseUrl` constant of `webApps/vbredwoodapp/app-flow.json` (the single
place to change it; `npm run copy` replaces it with same-origin).

Reference screens: demo-vb's `/components` and `/components-2` are data-only galleries with every
display component (`demo/demo-vb/src/main/resources/specs/ui/components*.yaml`).

### The visual editor's Redwood canvas (editor-preview mode)

The IDE visual editor (`apps/visual-editor`) can paint its canvas with this app. Its page
`redwood-preview.html` frames the packaged app and sets `window.__mateuEditorPreview`. Then
`loadMateuShell` installs `poc/editorPreview.mjs` before the bootstrap. The editor hands over the
increment through `postMessage` and the app answers its own `/mateu` calls with it. A click selects
instead of acting, and `setEditorNodeIds(true)` makes every painted atom carry the definition's
node id (`data-node-id`). A production page never enters this mode (`test-editor.mjs`). After
touching it, `npm run build && npm run copy`, since the editor serves the app from the jar's
resources.

### Trying a local build against a DEPLOYED UI

`e2e/vb-live-dev.mjs` opens a browser on the deployed app and **intercepts the VB bundle** to
serve the one you just built — Keycloak, the token, the gateway and federated `/_pod` routes keep
working; only the renderer JS changes:

```bash
npm run build
cd ../../../../e2e && node vb-live-dev.mjs [--url https://… --user … --pass …] [--watch]
```

## Packaged as a Java dependency (renderer jar)

Like the Vaadin renderer (`apps/vaadin` → `backend/shared/frontend/vaadin-lit`):

```bash
npm run build && npm run copy   # → backend/shared/frontend/redwood/src/main/resources/static
# commit the resources + mvn install backend/shared/frontend/redwood
```

```xml
<dependency>
    <groupId>io.mateu</groupId>
    <artifactId>mateu-redwood</artifactId>
    <version>${mateu.version}</version>
</dependency>
```

The controller generated by the annotation processor serves `_index.html` at the `@UI` route and
injects a hidden `<mateu-ui baseUrl="/route">`. The bridge reads it at boot (`poc/mount.mjs`): the
API is that mount's (`/route/mateu/v3/...`), so **a `@UI` at any route works** (`@UI("")`,
`@UI("/console")`, a crud at `@UI("/products")`…). Mateu routes go **by path, no hash**, relative
to the mount, like the web renderer (deep links and back/forward included); static serving
(`vb-serve`, hosted VB) keeps hash routes (`#/route`). Images, logo, web-component modules and
the `sseUrl` load from the backend root, as on Vaadin.

What the jar holds (and why it does not change on every build):

- `static/_index.html` — the page the controller serves, written by `scripts/index-page.mjs` (not the VB build's `index.html`).
- `static/_redwood/` — the VB app, in ONE place under a STABLE name (the module's pom copies it to
  `META-INF/resources/_redwood` at package time for Quarkus); no `bundles/plain`, no source maps.
- `static/mateu-build-info.json` — `{ sourceHash }` of the sources it was built from
  (`scripts/source-hash.mjs`); `scripts/check-bundle-freshness.sh` recomputes it in CI.
- Cache busting is a `?v=<sourceHash>` on every app module require.js loads and on `app.css`; the
  Mateu handlers serve `/_redwood/**` with `no-cache` + ETag. Same sources → byte-identical output.

JET, the Spectra components (`oj-sp-*`) and the visual runtime load from **Oracle's CDN** at run
time: nothing from `static.oracle.com` is vendored (see `NOTICE.md`), so the browser needs access
to it.

## Supported browsers

The same as the Oracle JET / Visual Builder release it runs on (JET 18.1, VB 2510): the current
and previous major versions of **Chrome, Edge, Firefox and Safari** on desktop, and **Safari on
iOS / Chrome on Android** (Oracle JET's browser support policy). Internet Explorer and legacy Edge
are not supported. CI exercises headless Chromium (smoke, accessibility, slow-network probes and
the renderer-agnostic Playwright specs — job `renderer-vb`). The renderer needs ES2019+, custom
elements and `fetch` streams (the AI chat).

## Pinned Oracle CDN versions — how to bump them

The renderer pins exact versions of Oracle's CDN artefacts. Everything below is loaded at run time
(never vendored), so a bump is an edit + rebuild + browser check:

| Artefact | Where it is pinned |
|---|---|
| JET (`cdn/jet/<ver>`), telemetry, visual runtime (`cdn/vb/<ver>`) | `visual-application.json` → `dependencies.paths` |
| VB build tooling (`grunt-vb-build`, `grunt-vb-audit`) | `package.json` devDependencies (tarball URLs) |
| Spectra / `oj-sp` (`cdn/spectra-ui/oj-sp/<ver>`) | `webApps/vbredwoodapp/app-flow.json` (requirejs paths) |
| Redwood gallery (icon font, shell textures, welcome illustrations: `cdn/fnd/gallery/<ver>`) | `resources/css/app.css`, `app-flow.json`, `poc/core/overviews.mjs` (`WELCOME_GALLERY`) |
| Leaflet (cdnjs, not Oracle) | `poc/map.mjs` |
| OARS packs (`cdn/oars/packs/oj-oars|oj-oacp/<ver>`), only for a NON-VB host of `<mateu-ui>` | `poc/make-embedded.mjs` (`HOST_FALLBACK_PATHS`) |
| DOMPurify + punycode (cdnjs, not Oracle; SRI-pinned), only where a `<mateu-ui>` host lacks them | `poc/make-embedded.mjs` (`THIRD_PARTY_FALLBACKS`) |
| The VB 2701 host of the embedded probe (`cdn/vb/2701…`, `cdn/ode/rwdjet/2701…`) | `embedded/harness/vb-host/index.html` |

Procedure:

1. Find every pin: `grep -rnE "cdn/(jet|vb|spectra-ui|fnd/gallery)/|grunt-vb-|leaflet/" visual-application.json package.json webApps poc | grep -v mateu-bridge`.
2. **JET and the visual runtime move together**: grunt-vb-build transpiles for the JET version of
   its VB release, and a mismatch shows as `JET version mismatch` + dynamic re-renders that never
   paint (it happened in 2026-09). Take the `jet` path, the `visualRuntime` path, the grunt
   tarballs and `source.version` from the SAME VB release; keep `vbcs.dt.version` in step.
3. `npm install` (new tooling), `npm run bridge`, `npm test`, `npm run build`.
4. Check the icon classes still exist in the new gallery font (the renderer uses `oj-ux-ico-*`
   names: `grep -oh "oj-ux-ico-[a-z0-9-]*" poc/core/*.mjs poc/templates/*.html webApps/vbredwoodapp/pages/*.html | sort -u`
   against the font's CSS — a missing glyph renders as an empty box, silently).
5. Browser check: `npm run copy`, install the redwood module, run demo-vb, then
   `node e2e/vb-smoke.mjs`, `node e2e/vb-a11y-probe.mjs`, `node e2e/vb-slow-network-probe.mjs`
   (`VB_URL=http://localhost:9005`) and `RENDERER_VB=1 npx playwright test --project renderer-vb`;
   compare `/components` and `/components-2` with the captures in `poc/shots/ga-components*.png`.
6. Update `NOTICE.md` if a third-party version changed.

## Two modes: standalone and embedded

The same renderer ships two ways:

- **Standalone** — this VB app, packaged in the jar (above): Mateu's shell, menu and routes.
- **Embedded** — `<mateu-ui>`, a JET Custom Component a Visual Builder developer imports into THEIR
  app and drops on a page (`<mateu-ui base-url="https://erp.acme.com/mateu" route="orders">`). It
  renders with the host's JET runtime and Redwood theme (no second runtime, no iframe).

ONE core: the component's view is this app's content page (`main-start-page.html`, inside the
content frame of `shell-page.html` between the `@embedded-frame` markers) and its viewModel runs the
same action chains, on a minimal runtime (`poc/embedded.mjs`) that gives the page's binding names
and the chains' five VB Actions their meaning without the VB runtime. In the component's view those
names are RENAMED (`$application` → `$mateuApplication`, `$functions` → `$mateuFunctions`, …,
`make-embedded.mjs` `EMBEDDED_BINDING_NAMES`): inside a real VB page the host has its own
`$application`/`$functions`, and a name the component did not provide (`$functions`, 3.0-beta.68)
threw and left the listing empty. `test-embedded.mjs` fails on any binding name nobody defines. The descriptors (`app-flow.json`, the page JSONs) say what variables and
listeners exist, exactly as they say it to VB. The chains only learn three things: leave the host's
URL and title alone (`bridge.isEmbedded()`, `bridge.setDocTitle`) and seed the first load
(`bridge.takeEmbeddedSeed()`). The content runtime (rules, calendars, maps, keys…) is the list
loadMateuShell installs — `test-embedded.mjs` fails if they drift.

```bash
npm run build            # the VB app AND build/embedded/mateu-ui/ + build/embedded/mateu-ui-<version>.zip
npm run build:embedded   # only the component (after npm run bridge)
npm run serve:embedded   # the hosts on :9131: a plain JET page (/) and a VB 2701 app (/vb/)
cd ../../../../../e2e && HOST_URL=http://localhost:9131 BACKEND_URL=http://localhost:9005 node vb-embedded-probe.mjs
HOST_URL=http://localhost:9131 node vb-embedded-real-vb-probe.mjs   # the VB 2701 host, against museums.ec1.mateu.io
```

The VB host (`embedded/harness/vb-host`) is a real Visual Builder app on the 2701 runtime from
Oracle's public CDN (the scripts, requirejs paths and bundles a VB 2701 preview page uses), served at
the path shape VB serves apps from (`/ic/builder/rt/<app>/<version>/…`: VB's fetch plugins scope their
CSRF/version headers by it — at `/` they would stamp third-party API calls too, which a REST API's
CORS refuses). Its page imports the built component from `resources/components/mateu-ui-<version>/`.
`?baseUrl=&route=&shell=true` set the component's properties.

The backend must allow the harness/VB origin: `mateu.cors.allowed-origins=http://localhost:9131`.
The zip is not part of the jar: it is attached to the GitHub release
(`gh release upload v3.0-alpha.N build/embedded/mateu-ui-<version>.zip`). How to import and use it
in Visual Builder (properties, events, identity, CORS, limitations, the manual test plan in a real
VB instance): `doc/src/content/docs/design-systems/oracle-redwood.md`.

## Shell features

- **The "Ask" FAB** (the shell's own, `oj-sp-simple-ui-shell`) opens the destinations palette:
  every menu entry, the quick views of the listing on screen and — with a `GlobalSearchSupplier`
  on the App — the app's entities (`_globalsearch`, debounced). Neutral by default; an App brands
  it with `@App(askLabel = "Ask Mirador", askIcon = "M" | "/images/hotel-brand.svg" | "oj-ux-ico-…")`.
- **The AI assistant** (`@AI(sse = …)`): a header button opens the chat drawer — streaming, tool
  steps, attachments (`@AI(upload)`), mcpUrl, menu and screen context, dictation, local agent.
- **Light only**: dark mode makes no sense in Redwood. `@App(themeToggle = true)` is ignored (no
  switch in the header; the Vaadin renderer of the same app keeps its own), and neither a stored
  dark choice (`localStorage['mateu-theme']`, left untouched for Vaadin) nor the OS
  `prefers-color-scheme` applies: `poc/theme.mjs` paints light at boot.
- **`@Fab`** on the app class or on a page: floating buttons stacked above the shell FAB.
- **Language**: the renderer's own words come from `poc/i18n.mjs` in the page language
  (`<html lang>`, the browser's), English by default, Spanish complete.

## Hosted VB deliverable (kit)

The same `webApps/vbredwoodapp` imports into a VB app hosted by Oracle (VB Studio): copy the kit,
set `mateuBaseUrl` → it paints Mateu with the native Redwood look (with CORS open on the backend).
See "Final deliverable" in `RENDERER-ROADMAP.md`.
