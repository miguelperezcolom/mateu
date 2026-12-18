# Conformance matrix — every component, every renderer, every backend

Recording the videos found real bugs because it forces someone to look at every screen in every
combination. This directory does that looking automatically, so the videos become showcases rather
than the safety net. Docs page: `doc/src/content/docs/quality/conformance-matrix.md`.

```bash
conformance/matrix/run.sh                    # Vaadin on Spring MVC + Python + TypeScript (≈10 min)
conformance/matrix/run.sh --all --full       # every renderer and backend this machine can run
open conformance/matrix/report/index.html
```

## The pieces

| Piece | What it is |
|---|---|
| `specs/ui/gallery/*.yaml` | **The gallery**: one page per documented component (`doc/.../java-ui-definition/components/`) in its variants and states (empty, disabled, read-only, required, error, long and RTL/CJK texts, many items), and one per page template (`tpl-*`). YAML only, so EVERY backend serves the same screens. |
| `gallery.mjs` | Writes `gallery-routes.yaml` and the menu (`gallery/app.yaml`) from the pages; `--check` in CI, `--list` for the runners. A page's comments: `# matrix-group:`, `# matrix-task: <id>`, `# matrix-state: {json}`, `# matrix-skip: <renderer> — why`. |
| `servers/` | The gallery on the ports, no view code: `python_gallery.py`, `ts_gallery.mjs`, `dotnet/`. The Java adapters serve it through `e2e/sut/modules/sample1` (its pom adds this `specs/` as a resource folder), so mvc/webflux/quarkus/micronaut/helidon-app1 all have `/gallery`. `static` = the gallery exported by `python -m mateu_ui.bundle` behind `e2e/cdn-static-server.mjs`. |
| `wire-diff.mjs` | **Backend contract diff**: each page loaded from each backend exactly as a renderer loads it (the page's `<mateu-ui baseUrl pathPrefix>` decides the endpoint and route; the shell load and the content load), normalised with the corpus rules plus the mount prefix, compared with the reference. Known differences: `known-wire-diffs.json` (ratchet). |
| `e2e/tests/matrix/gallery.spec.ts` | **The browser matrix**, one Playwright project per `renderer@backend` (`MATRIX=vaadin@mvc=http://…,primer@mvc=…`). Per page and view: renders (no failure text / unsupported placeholder / blank), geometry (nothing cut, overlapping or scrolling sideways; phone targets ≥ 24 px), axe WCAG 2.2 AA, console errors / page errors / failed Mateu requests, a full-page screenshot. On the desktop view also: keyboard (`keyboard.ts`: unreachable controls, traps, invisible or obscured focus — by pixel comparison, so it works on every design system), reduced motion, text spacing (WCAG 1.4.12 values pushed into every shadow root), the generic interactions (`interactions.ts`: every tab selectable, every disclosure toggles, every text box takes typing) and the page's named tasks (`tasks.ts`: validation announced and focused, overlays open/close with Esc and return focus…). |
| views | `fast` (PRs): light 1440 + 390. `full` (nightly, `--full`): + dark 1440/390, 768, 320 px (reflow = 400 % zoom). |
| `e2e/tests/matrix/fuzz.spec.ts` + `fuzz-gen.mjs` | **Wire fuzzing**: the renderer's first answer replaced by a tree generated from `wire-schema.json`, valid or with one deliberate defect (unknown type, wrong member types, null/missing metadata, children not a list, 20 000-char text, 120 levels, HTML/script payload…). Must never throw uncaught, never run the payload, never blank the screen: the marker next to the subtree is drawn or a readable error shown. Seeded: `node fuzz-gen.mjs --seed N [--invalid]` reproduces a case. |
| ratchet | `e2e/tests/matrix/baseline/<renderer>.json` (page findings — ONE list per renderer that every backend is held to, so a finding on one backend only is new) and `baseline/fuzz-<renderer>.json` (known failing seeds, run as expected failures). A new finding fails; a fixed one is annotated (`fixed`) and dropped by the next baseline refresh. Written from a Linux CI run: `node baseline.mjs <artifact>/matrix-results`. |
| `report.mjs` | One HTML report: coverage grid (page × renderer@backend), findings by check, contract diff, fuzz verdicts, every screenshot with its **visual diff** against a baseline run (pixelmatch; CI uses the last nightly's shots), plus `summary.md` for the job summary / nightly issue. |
| `.github/workflows/conformance-matrix.yml` | PRs: the fast subset. Nightly: every web renderer on MVC and Vaadin on every backend, full views, 100 fuzz cases, one report artifact, an issue (`conformance-matrix` label) on failure with the reproducer. |

## Why pairwise and not the full product

A renderer only sees the wire, so the product renderer × backend factors into (a) the contract diff
— every backend answers the same wire for every page — and (b) every renderer on one backend, plus
one renderer on every backend (to catch what is not wire: the served page, base paths, assets,
static hosting). `--product` runs the full product when you want it.

## Natives and IDE renderers

- **React Native (phone)**: its web build (react-native-web, what `e2e/rn-*-probe.mjs` drive) is a
  matrix target — `rn@python` (`?route=/gallery/<page>`), behind `cdn-static-server.mjs --proxy`.
  What react-native-web cannot show (native gestures, the OS keyboard, VoiceOver/TalkBack) stays
  with the device checks of `frontend/app/react-native` (`npm test`, the store builds).
- **Desktop app and IntelliJ plugin**: Swing/IntelliJ Platform UI, no DOM — not drivable by
  Playwright. Covered by the plugin's own JUnit renderer tests and the desktop smokes
  (`desktop.yml`); the desktop app's local MCP (`mateu_get_screen`) is the planned way to walk the
  gallery there. Listed as a gap in the report until then.
- **Visual Builder (Redwood inside Oracle VB)**: needs an Oracle VB runtime; the self-hosted
  Redwood renderer (`redwood`) is the matrix target.
