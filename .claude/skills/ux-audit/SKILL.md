---
name: ux-audit
description: Audit the UX and accessibility of Mateu screens across renderers — run the conformance matrix (automated checks), then the judgement part (Nielsen heuristic review per page template, design-system guideline adherence, cross-renderer behaviour consistency) with screenshots and scored findings. Use when asked to audit, review or test UX/accessibility of a component, page template or renderer, to check WCAG 2.2, keyboard use, forms, states, responsiveness, or before recording a video. Triggers on UX audit, heuristic review, Nielsen, accessibility audit, WCAG, keyboard test, is it good to use, conformance matrix, run.sh.
---

# UX audit of Mateu screens

Two halves: what a machine can measure (run it, never eyeball it) and what needs judgement (do it
from screenshots, scored, with the evidence attached). The automated half is the conformance matrix
(`conformance/matrix/README.md`); this skill is the checklist for the rest and how to report.

## 1. Run the automated half

```bash
conformance/matrix/run.sh --renderers vaadin,aura,redwood,primer,ui5,slds --backends mvc --full
open conformance/matrix/report/index.html
```

Per page and view it already checks: renders (no failure text, unsupported placeholder, blank,
server error message), geometry (cut, overlap, sideways scroll; phone targets ≥ 24 px), axe WCAG 2.2
AA incl. contrast in light AND dark, console/page errors, keyboard (unreachable, trap, focus
invisible, focus obscured), reflow at 320 px, text spacing 1.4.12, reduced motion, tabs/disclosures/
text boxes work, named tasks (validation announced + focused, overlays open/close with Esc and
return focus), the backend contract diff, fuzzing, and the visual diff. Do not repeat those by hand:
read the report, then spend your time on section 2.

Flows that YAML cannot express (CRUD, long-running jobs, slow connections, session expiry,
optimistic locking, undo, autosave) are covered by the e2e suites on the Java SUT
(`e2e/tests/ux/ux-tasks.spec.ts`, `tests/shared/*`, the slow-network / sign-in probes) — run
`npx playwright test --project ux-<renderer>` against the SUT built with that renderer.

## 2. The judgement half — per page template, per renderer

Open the screenshots of one template (`tpl-*` in the report) for every renderer side by side, and
walk the template once with the keyboard and once on a phone viewport. For each item below record
PASS / finding. A finding = heuristic, what you saw, where (renderer, page, view, screenshot path),
severity 0–4 (NN/g: 0 not a problem · 1 cosmetic · 2 minor · 3 major · 4 catastrophe — rate by
frequency × impact × persistence), and the fix you propose.

### Nielsen's 10 heuristics, made concrete for back-office screens
1. **Visibility of system status** — loading shows a skeleton/busy state within ~1 s; a save says it
   saved (toast or inline); a long job shows progress and can be left; the current menu entry and
   tab are marked; dirty state is visible.
2. **Match with the real world** — labels in the user's words (no ids, no enum constants like
   `IN_PROGRESS`), dates/numbers/money in the locale, sensible sort order.
3. **User control and freedom** — Cancel/Back everywhere, Esc closes overlays, destructive actions
   confirm or offer Undo, Back keeps filters/page/selection, nothing is lost on navigation (dirty
   guard).
4. **Consistency and standards** — the same action has the same name/place/look on every screen;
   the renderer follows its design system (below); behaviour is the same on every renderer even if
   the look differs (compare the matrix screenshots: same fields, same order, same states).
5. **Error prevention** — required markers, input constraints (min/max, masks), disabled actions say
   why (`disabledReason`), dangerous actions are not the default button.
6. **Recognition rather than recall** — options visible (selects, chips), recent/saved views,
   context kept in headers/breadcrumbs on deep pages.
7. **Flexibility and efficiency** — keyboard shortcuts work and are discoverable, bulk actions,
   search-as-you-type, density toggle.
8. **Aesthetic and minimalist design** — no empty boxes, no duplicated titles, one primary action
   per area, long texts wrap (no overflow), empty states have a next action.
9. **Help users recover from errors** — the message is next to the field, says what to do, is
   announced (aria-invalid + described-by, or a live region), focus moves to the first error, the
   typed data survives the error; server errors give a correlation reference and a retry.
10. **Help and documentation** — field help/hints where the field is not obvious, tooltips on icon-
    only buttons (accessible name too).

### WCAG 2.2 AA items the machine only half-checks
- Contrast in every STATE (hover, focus, selected, disabled-but-readable, error) — hover/focus a few
  controls and re-run axe, or inspect.
- 44 px targets on touch (2.5.5 AAA, Mateu's goal on phones) — the matrix enforces 24 px.
- Screen-reader names for icon-only buttons, roles of custom widgets, live regions for toasts and
  validation (Playwright `toMatchAriaSnapshot` on the page).
- 400 % zoom on desktop (= the 320 px view) keeps every action reachable without 2-D scrolling.
- Sticky headers/footers never cover the focused control or content (focus-obscured is measured;
  also check content at the bottom of long pages).

### Design-system adherence (cite the guideline)
- **Vaadin Lumo / Aura** — https://vaadin.com/docs/latest/designing-apps, form layout, validation,
  notification, dialog/confirm dialog guidance.
- **Oracle Redwood** — redwood.oracle.com page templates (welcome, smart search, item overview,
  general overview, foldout, guided process); the Redwood rules in memory/redwood-rules: Redwood
  guidance decides, Spectra is respected.
- **GitHub Primer** — https://primer.style/product/ui-patterns (forms, empty states, loading,
  notification messaging, saving), dialog.
- **SAP Fiori** — floorplans (list report, object page, wizard), form field validation, message
  handling, empty states (sap.com/design-system/fiori-design-web).
- **Salesforce SLDS** — lightningdesignsystem.com guidelines: messaging/toasts, empty state,
  loading, modals, accessibility.

## 3. Report

Per template: a table (heuristic · renderer · finding · severity · screenshot · fix), a score per
heuristic (worst severity), and the top 3 issues. Bugs that are clearly product defects get their
own PR with a regression case in the gallery (a `# matrix-task:` or a page variant) or in
`e2e/tests/ux`; big ones are listed with their evidence. Never "accept" a gap: either fix it or list
it as a named gap with the reason (zero-gaps goal).
