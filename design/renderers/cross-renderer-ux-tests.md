# Cross-renderer UX tests — one suite, every web renderer

Status: design, 2026-12-05. Owner's ask: "tests de UX que se ejecuten en todos los renderers".

## Why

The six web renderers (Vaadin, Vaadin Aura, Redwood, Primer, UI5, SLDS) draw the SAME wire with
six different DOMs. Today each one is checked differently:

| Renderer | What CI runs today |
|---|---|
| Vaadin | the shared Playwright suite (5 backends) + `tests/renderer/**` (renderer-agnostic) |
| Vaadin Aura | `tests/renderer/**` + the shared a11y spec, slow-network, sign-in, theming isolation |
| Redwood | `tests/renderer/**` + `vb-*` probes |
| Primer, UI5, SLDS | their own probes only (`<name>-conformance/a11y/slow-network/sign-in-probe.mjs`) |

So the renderer-agnostic specs (`design/renderer-e2e-strategy.md`, Phase 0/1) never run on the
three React renderers, and NO renderer is checked for **UX quality** on a catalogue of screens:
the Aura hero bug of 2026-12-03 (secondary buttons blue on grey-blue, unreadable) shipped because
nothing measured a button's contrast on a hero. The same class of defect — unreadable text,
sideways overflow on a phone, a control that is cut, an unsupported placeholder, a dead page —
is found by hand, one renderer at a time.

## What

ONE Playwright suite, `e2e/tests/ux/`, run as one project per renderer (`ux-vaadin`, `ux-aura`,
`ux-redwood`, `ux-primer`, `ux-ui5`, `ux-slds`) against the SUT `mvc-app1` built with that
renderer (every renderer CI job already builds it: `-Dmateu.renderer=<jar> -Dsut.build.dir=…`).
Two layers:

### Layer A — UX invariants over a screen catalogue

`e2e/tests/ux/catalogue.ts` lists SUT routes that cover the surface (forms, field types, sections,
tabs, listings, CRUD, wizard, dashboard, welcome/hero, data management, overlays…). For each
route × theme (light, dark — where the renderer offers dark) × width (1440, 390) the suite checks:

1. **It renders** — no page error, no framework failure text ("Not found.", "Something went
   wrong", "Unsupported component" / `mateu-unsupported`), the title is set, `main` has content.
2. **Readable** — axe `color-contrast` (WCAG AA) passes: text, including every button's label.
   This is the rule that would have caught the Aura hero.
3. **No sideways overflow** — nothing wider than the viewport (walks open shadow roots).
4. **Nothing cut** — no visible control (button, input, link) whose box is clipped by an
   ancestor with `overflow: hidden` (label truncated to "Sa…" is allowed only for ellipsis text).
5. **Targets** — on 390px, interactive targets ≥ 24×24 CSS px (WCAG 2.5.8).
6. **Accessible** — the rest of axe wcag22aa (names, roles, landmarks).

### Layer B — UX tasks

Flows written in the user's vocabulary (role + accessible name + visible text, never a tag),
the existing `tests/renderer/**` specs plus new ones:

- create a record in a CRUD, find it in the listing, edit it, delete it;
- a required field refuses the action and the field says why;
- a wizard walks forward and back keeping what was typed;
- a drawer opens, edits, and closes with Esc giving focus back;
- the menu reaches a screen and the browser Back returns;
- a listing searches and sorts;
- a collection-detail page: picking an item shows its detail (and, as a tree, once supported).

## How a renderer plugs in — the adapter

`e2e/tests/ux/renderers.ts` holds, per renderer, the few things that legitimately differ:

- `ready(page)` — how to know a screen is painted (Redwood: `gotoVbReady`; others: `main` has
  content and the network is idle);
- `themes` — which themes it offers (Redwood is light only);
- `gaps` — known, NAMED gaps (`test.fixme` with the reason), e.g. a feature the renderer does not
  draw yet. Never a selector.

Specs never branch on the renderer except through `gaps`.

## The ratchet — known findings may only shrink

Layer A will find real defects on day one. Failing every renderer job until all are fixed would
block everything, and ignoring them would make the suite decorative. So:

- `e2e/tests/ux/baseline/<renderer>.json` lists the findings that exist today, keyed
  `route|theme|width|check|target` (target = the rule id + a short selector / text).
- A finding NOT in the baseline fails the run (a regression).
- A baseline entry that no longer occurs fails too ("stale: remove it") — so fixes are recorded.
- `UX_BASELINE_WRITE=true` rewrites the baseline (reviewed in the PR, like the design-token
  ratchet `scripts/check-design-tokens.mjs`).

The baseline is the backlog: each entry is a UX defect of that renderer.

## CI

Each `renderer-*` job (and the main e2e leg for Vaadin) adds one step:
`npx playwright test --project ux-<renderer>`, with the job's SUT URL. Primer/UI5/SLDS gain the
`tests/renderer/**` specs through their `ux-*` project (Layer B includes them). Artifacts: the
report + a screenshot per failing check.

## Not in scope

React Native and IntelliJ are not browsers (strategy Phases 2–3). The suite's catalogue and task
list are written so a future RN (expo-web) project can reuse them.

## Plan

1. Suite skeleton + adapter + Layer A checks + ratchet; run locally on the six renderers, write
   the baselines.
2. Layer B: move `tests/renderer/**` under the `ux-*` projects; add the new flows.
3. CI wiring in the six jobs.
4. Fix the findings worth fixing in the same PR when small (Aura first); the rest stay in the
   baselines as the backlog, summarised in the PR.
5. Docs: `e2e/README.md` + a note in `design/renderer-e2e-strategy.md`.
