# The next UX run — plan

Status: plan, December 2026. Nothing here has been run yet.

The question is simple: **do the screens people make with Mateu look good and make sense?** The
[rules](../../doc/src/content/docs/ux-patterns/ux-rules.md) and the `mateu-ux-review` skill
([source](../../ai/claude-plugin/mateu/skills/mateu-ux-review/SKILL.md)) are how we answer it. The
earlier runs went wide: many routes, mostly showcases. This one starts narrow, with the screens an
ordinary developer gets by default, and goes wide only when those are good.

Earlier files: [web](web-findings.md), [native](native-findings.md), [desktop](desktop-findings.md),
[developer journey](dx-findings.md), and the [Redwood templates](../redwood-templates/).

## Phase 0 — before anyone looks

Let the machine find what it can, so that people's time goes to judgement.

1. **Seven screens written the way a normal developer would** (see phase 1), added to the SUT
   (`e2e/sut/apps/mvc-app1`), which the six web renderers already serve in CI, and to
   `e2e/tests/ux/catalogue.ts`. No layout hints, no `@Section`, no fluent composition: a plain class
   for each, and the listing, the record and the form again as minimal YAML. Realistic data: 500
   rows, long names, missing values, large amounts, every state.
2. **Automate these rules in the matrix first.** They are cheap and they are where the defaults are
   weakest. In this order:

   | Rule | Check to add |
   |---|---|
   | LST-04 | No ISO date, `true`/`false` or upper-case constant as the text of a cell or a read-only value |
   | STA-02, STA-03 | Search for something that does not exist: the text differs from the "nothing yet" one, and there is a way to clear |
   | ACT-05, ACT-06 | Open every confirmation: it names the record or the count, and no button says only Yes or No |
   | SCR-03 | At most one primary button per screen, dialogs apart |
   | FRM-02 | A required field is marked before saving |
   | FRM-03 | A number, date or short text field is not wider than a sensible maximum |
   | MSG-02 | One action, one announcement |
   | REC-01 | Two records of the same type have different titles |
   | LST-05 | With a filter on, its name is on screen and has a way to remove it |

   Each goes in with its baseline, as the matrix already does, so it fails on new cases from the
   first day.

3. **Stop photographing SLDS in dark.** That renderer has only a light theme, but the matrix opens it
   in both, and 17 of its 62 baseline entries come from the second pass.

## Phase 1 — the representative set

| Screen | Written as |
|---|---|
| Listing | A CRUD over a record with twelve fields of mixed types |
| Record | The same record, read-only |
| Form | Create and edit of the same record, with required fields and a choice |
| Wizard | Four steps, one conditional, with a result |
| Dashboard | Four figures, two charts and a short list |
| List with its detail | The same records in a split view |
| Menu | The shell holding all of them, with two levels |

The listing, the record and the form share one class on purpose: it is what a developer writes on the
first day.

| Renderer | Themes | Reviewed by eye before? |
|---|---|---|
| Vaadin (Lumo) | light, dark | Yes, October 2026 |
| Redwood | light | Yes, October 2026 |
| Vaadin Aura | light, dark | **Never** — automated suite only |
| Primer | light, dark | **Never** — automated suite only |
| UI5 (Fiori) | light, dark | **Never** — automated suite only |
| SLDS | light | **Never** — automated suite only |
| React Native | light, dark | Yes, October 2026 |
| IntelliJ plugin | light, dark | Yes, October 2026 |

For each screen and renderer: look first, verdict, then the rules that apply. Start with Vaadin, agree
on what "good" is on those seven, and use them as the yardstick for the others, each inside its own
design system.

**Stop here and fix.** What fails in this phase is a default, so a fix reaches every app. Photograph
the seven screens again afterwards, side by side with the first pictures.

## Phase 2 — real apps

| App | Renderers | What it adds |
|---|---|---|
| `starters/` (spring-mvc, yaml) and the generator's overlays (`intake`, `operations`, `dashboard`) | Vaadin | What a new project looks like on its first run |
| `demo/demo-starwars`, `demo/demo-museum` | Vaadin, Redwood | Whole apps in YAML |
| `demo/demo-admin-panel` | Vaadin | Many listings and forms together |
| `demo/demo-bank`, `demo/demo-field-service` | Vaadin, then the new renderers | Apps with a domain and tasks |
| `demo/demo-front-office` | Vaadin | Screens composed by hand, for contrast |
| `demo/demo-vb`, `demo/demo-vb-pms` | Redwood | Compare with October |

Walk seven tasks on two of them (`demo-bank` and `demo-front-office`), with the four profiles of
`e2e/ux/tasks.mjs`: mouse, phone, keyboard only, accessibility tree only.

## Phase 3 — the wide catalogue

- The routes of the matrix (`e2e/tests/ux/catalogue.ts`) on the four renderers never reviewed. Judge
  the contact sheets; open a screen only when something looks off.
- The routes of `demo/demo-explorer`, on Vaadin and Redwood, for what changed since October.
- Go through the matrix baselines, which are known faults nobody has judged:

  | Baseline | Entries | Mostly |
  |---|---|---|
  | `slds` | 62 | Contrast (24), accessible names, target size, the calendar |
  | `ui5` | 55 | Target size (20), unnamed commands (15), the calendar |
  | `primer` | 45 | Accessible names (12), target size (12), cut labels (6), the calendar |
  | `vaadin` | 34 | Contrast (13), missing children roles (6), the calendar |
  | `aura` | 20 | Missing children roles (6), the calendar |
  | `redwood` | 2 | A scrolling area the keyboard cannot reach |

  (Counted in December 2026 in `e2e/tests/ux/baseline/`.) The calendar is there on every
  renderer but Redwood, so one redesign clears a good part of them.

## Tools

| For | Use |
|---|---|
| Pictures of many routes, with axe and overflow | `e2e/ux/catalogue.mjs`, then `e2e/ux/contact-sheet.mjs` |
| One picture | `e2e/screenshot.mjs` |
| Tasks and their steps, errors and time | `e2e/ux/tasks.mjs` |
| Zoom and forced colours | `e2e/ux/zoom-forced.mjs` |
| Behaviour axe cannot see | `e2e/a11y-audit.mjs` and the `*-a11y-probe.mjs` of each renderer |
| A bad connection | the `*-slow-network-probe.mjs` of each web renderer |
| React Native | `e2e/rn-a11y-probe.mjs`, `e2e/rn-task-metrics.mjs` |
| IntelliJ | `./gradlew renderProbe` in `frontend/app/intellij-plugin` |

Run each app on a port of its own, on demo data, and keep the full catalogue of pictures out of the
repository: only the evidence of a finding goes in `shots/`.

## Still open from earlier runs

Check these first; some may already be fixed.

| Id | P | What | State |
|---|---|---|---|
| W-V-TOAST-DUP | P3 | A rejected save is announced twice, by the field and by a toast | Deferred, never re-checked (MSG-02) |
| W-V-GLYPHS | P3 | Emoji used as icons in the developer tools and the chat | Partly done |
| W-V-DEMO-LANG | P3 | Demo content in mixed languages | Open |
| W-X-FORCED | P3 | The progress line of the wizard disappears with forced colours | Open |
| W-V-PHONE-DATE | — | Full-screen date picker on a phone | Upstream |
| W-V-UPSTREAM, W-R-UPSTREAM | — | axe findings inside Vaadin and JET components | Upstream |
| RN-25 | P3 | A toast covers the back bar | Deferred |
| IJ-15 | — | Missing glyphs in the render probe | Tooling |
| DX-16 | — | A menu entry that points nowhere gives no warning | Deferred |
| Dates in listings | — | The desktop review reported web listings showing ISO dates | The web renderers now format date columns; confirm it on a plain class (LST-04) |
| Redwood templates | — | Wizard: leaving without asking, step status, browser Back, actions of the last panel | Some closed since; re-check against [the notes](../redwood-templates/) |

## Two defaults already known to be weak

Read in the code and in the tests while writing the rules, not in a review:

- A search that finds nothing answers "Nothing here yet.", the same as an empty listing, unless the
  app sets its own message (STA-02). `e2e/tests/shared/listing-loading-state.spec.ts` expects it.
- A confirmation without texts of its own asks "Are you sure?", Yes or No, and the one for a delete
  says "the selected items" without saying how many (ACT-05, ACT-06). See `confirmationTexts.ts`.

## Rough size

| Phase | To look at |
|---|---|
| 0 | 10 plain definitions, 9 groups of checks; one or two pull requests |
| 1 | 7 screens × 6 web renderers × their themes × 2 widths = **140 pictures**, plus 28 native ones; 56 verdicts (7 screens × 8 renderers) |
| 2 | About ten apps, 5 to 10 screens each, and 14 task walks with 4 profiles (56 runs) |
| 3 | About 50 routes × 4 renderers as contact sheets (**about 700 pictures**), and 218 baseline entries |

Phase 1 is the one that matters most. If only one phase is done, it should be that one, with its
fixes.

## What to leave behind

- One findings file for the run, with the columns of the earlier ones: `ID | Priority | Screen |
  Finding | Method | Reference | Status` for web and desktop, and `ID | Screen | Steps | Evidence |
  Method | Reference | P | Status` for native. *Reference* carries the rule id.
- A verdict and a picture for each of the seven screens on each renderer.
- For each fixed fault that a script can see, a check in the matrix.
- The results on the [method page](../../doc/src/content/docs/ux-patterns/how-ux-is-evaluated.md#results).

After this, the same skill can review an operations console built with Mateu, on an isolated
environment with demo data.
