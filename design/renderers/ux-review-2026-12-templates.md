# Heuristic UX review — Mateu page templates (`tpl-*`) × 6 renderers

## Scope
- **Pages**: the 26 `tpl-*` gallery pages (welcome, dashboard (+empty), collection-detail (+selected), general-overview, item-overview (+photo), hero-search, guided-process, foldout (+horizontal), data-management (+empty), message (+sign-in), not-found, multimedia, advanced-create-edit (+detail), listing (+empty), empty-states, skeletons, master-detail, split-view).
- **Renderers**: vaadin (Lumo), aura (Vaadin Aura), redwood (Oracle Redwood), primer (GitHub Primer), ui5 (SAP Fiori/UI5), slds (Salesforce SLDS). MVC backend.
- **Views**: light-1440 and light-390 for all six. Vaadin also dark-1440, dark-390, light-768, light-320 (spot-checked: dashboard, listing, data-management; the rest skimmed).
- **Screenshot paths**: every file named below sits in `shots/<renderer>/mvc/` of the nightly `matrix-shots-<renderer>` artifacts (or a local `conformance/matrix/run.sh --full`). Side-by-side composites I built for the review (6 renderers per template) are in `(side-by-side montages, not committed) ` (`<page>__1440.png`, `<page>__390.png`, `<page>__vaadin-extra.png`).

## Method
This review covers judgement only: it reads static screenshots. I did not interact with the pages, so keyboard behaviour, Esc, focus order, toasts, validation and loading timing are **not visible in screenshot**. Where a judgement depends on them, the finding says so.

For each template I compared the six renderers at 1440 first, then at 390. Then I checked Vaadin's dark, 768 and 320 views. Each template was judged against:
- Nielsen's 10 heuristics, using the back-office items in the ux-audit skill §2.
- Cross-renderer consistency: the same content, order and states drawn everywhere.
- Each renderer's design system:
  - Lumo/Aura: https://vaadin.com/docs/latest/designing-apps
  - Redwood: redwood.oracle.com page templates
  - Primer: https://primer.style/product/ui-patterns
  - Fiori: sap.com/design-system/fiori-design-web floorplans
  - SLDS: lightningdesignsystem.com guidelines
- Phone behaviour.
- Empty, error and loading states.

The page widths quoted (for example "page 774 px wide at 390") come from the PNG dimensions. A full-page capture wider than the viewport means the page scrolls sideways.

**I did not re-report automated findings as my own.** The Vaadin matrix JSONs (`pages-vaadin/vaadin@mvc/tpl-*.json`) already measure the following, and I cite them only as evidence:
- truncated `h2 "Component gallery"`
- clipped controls / content overlaps on hero-search, welcome, master-detail, split-view, empty-states, multimedia
- `aria-required-children` on `vaadin-tabs` (guided-process, item-overview)
- `scrollable-region-focusable` (data-management, item-overview-photo)
- No-show badge contrast; "Saved views" target < 24 px

The **known issues** listed in the brief are marked *(known)* and are not counted as new discoveries:
- Vaadin side menu open at 390
- listing sort/paging inert on static rows
- required date range not validated
- FormLayout `maxColumns` ignored
- long words overflow cards
- foldout horizontal = vertical
- no anchor navigator on advanced create-edit
- metric cards not keyboard-reachable
- ⊘ empty icon reads as an error
- empty chart = blank panel

## Severity scale (NN/g)
0 not a problem · 1 cosmetic · 2 minor · 3 major · 4 catastrophe. Each rating weighs frequency × impact × persistence.

Something that is wrong on every page of one renderer is rated by its per-page impact, and is also listed under *Renderer-systemic issues*.

---

## Summary — worst severity per template × heuristic

H1 status · H2 real world · H3 control · H4 consistency (incl. cross-renderer and design-system adherence) · H5 error prevention · H6 recognition · H7 efficiency · H8 aesthetic/minimalist (overflow, empty boxes) · H9 error recovery · H10 help · WCAG (contrast and other half-checked items) · Phone (390/320 behaviour). "–" = no finding visible; "n/v" = needs interaction, not visible in screenshot.

| Template | H1 | H2 | H3 | H4 | H5 | H6 | H7 | H8 | H9 | H10 | WCAG | Phone |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| welcome | – | – | – | 2 | – | – | – | 3 | n/v | – | 3 | 4 |
| dashboard | 3 | 2 | – | 3 | – | – | – | 2 | n/v | – | 2 | 3 |
| dashboard-empty | 2 | – | – | 3 | – | 2 | – | 2 | n/v | – | – | 3 |
| collection-detail | 1 | – | – | 2 | – | – | – | 2 | n/v | – | – | 2 |
| collection-detail-selected | 2 | 2 | – | **4** | – | – | – | 2 | n/v | – | – | 2 |
| general-overview | – | 1 | – | 2 | – | 2 | – | 2 | n/v | 2 | – | 3 |
| item-overview | – | 1 | 2 | 2 | – | 2 | – | 1 | n/v | 2 | – | 3 |
| item-overview-photo | – | – | 1 | 1 | – | – | – | 1 | n/v | – | – | n/v |
| hero-search | – | – | – | 3 | – | – | – | 3 | n/v | – | 3 | 3 |
| guided-process | 3 | – | 3 | 3 | 3 | – | – | – | n/v | – | – | 2 |
| foldout | – | 2 | – | 2 | – | 2 | – | 2 | n/v | – | – | 3 |
| foldout-horizontal | – | 2 | – | 2 *(known + all renderers)* | – | – | – | – | n/v | – | – | 3 |
| data-management | – | 2 | – | 3 | – | 2 | – | 3 | n/v | 2 | – | 2 |
| data-management-empty | – | 2 | 2 | 2 | – | 2 | – | 1 | n/v | – | – | 1 |
| message | 1 | – | – | 3 | – | – | – | – | n/v | – | – | – |
| message-sign-in | – | – | – | 3 | 1 | – | – | 2 | n/v | – | – | – |
| not-found | – | – | 3 | 2 | – | – | – | – | n/v | – | – | – |
| multimedia | – | – | – | 2 | – | 2 | – | 1 | n/v | 1 | – | n/v |
| advanced-create-edit | 2 | – | – | 2 *(known vaadin/aura)* | 1 | – | – | – | n/v | – | – | 3 |
| advanced-create-edit-detail | – | 2 | – | 2 | – | – | – | 1 | n/v | – | – | 1 |
| listing | 1 | 2 | – | 3 | – | 2 | – | 3 | n/v | 2 | – | 2 |
| listing-empty | – | 1 | – | 3 | – | – | – | 2 | n/v | – | – | 1 |
| empty-states | 2 | – | – | 2 | – | – | – | 3 | n/v | – | – | 3 |
| skeletons | 2 | – | – | 2 | – | – | – | 2 | n/v | – | – | n/v |
| master-detail | 2 | 2 | – | 3 | – | – | – | 3 | n/v | – | – | n/v |
| split-view | – | – | – | 2 | – | – | 1 | 1 | n/v | – | – | 1 |

**Shared by almost every template (rated once in the systemic list, not repeated per row):**
- Redwood at 390 opens on the navigation drawer, which covers the page (3).
- Redwood's red search FAB overlaps content (2).
- Vaadin/Aura's drawer is open at 390 *(known for Vaadin; Aura does it too)*.

---

## Per template

### 1. tpl-welcome
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H8 | primer, ui5, slds | The long unbroken word in the "Supplier" tile runs out of the card **and out of the page**. The full-page capture at 1440 is 1570 / 1454 / 1540 px wide, so the desktop landing page scrolls sideways. | 3 | primer/ui5/slds `tpl-welcome__light-1440.png` | `overflow-wrap:anywhere` / `min-width:0` on tile content in these three renderers; add the case to the cut/sideways check at 1440 too. |
| Phone | primer, ui5, slds | At 390 the tile grid keeps 3 columns and the long word stretches the page to 774 / 684 / 744 px. The whole page is shown at ~50 % scale with 1-word-per-line tiles. | 4 | primer `tpl-welcome__light-390.png`, ui5 …, slds … | Collapse tiles to 1 column below ~600 px (container query on the panel grid) + the wrap fix above. |
| Phone | vaadin, aura | The tiles keep 3 columns in the ~40 % space the open menu leaves. Text is 1 word per line, CJK/Arabic is 1 glyph per line, buttons break into 3 lines ("Open / a / guest"), and the banner title "Welcome" is clipped on both sides. | 3 | vaadin `tpl-welcome__light-390.png`, aura … | Same 1-column collapse; banner title `overflow-wrap`. (Menu: known.) |
| H8/H4 | vaadin, aura, primer, ui5, slds | All 8 banner actions are drawn as equal-weight buttons (two rows on vaadin/aura). Only Redwood folds the extras into "…", which the spec says is the intent. | 2 | vaadin `tpl-welcome__light-1440.png` | Fold actions beyond 3–4 into an overflow menu ("More") in every renderer. |
| WCAG | ui5 | The banner overline ("GOOD MORNING, FRONT DESK") and description are dark green on the dark-green banner and nearly invisible. | 3 | ui5 `tpl-welcome__light-1440.png` | Use the inverted text token (`--sapContent_ContrastTextColor`) on coloured backgrounds; re-run axe in this state. |
| H8 | vaadin, redwood | The long word is clipped at the card edge, not wrapped *(known for vaadin)*; Redwood clips too. | 2 | redwood `tpl-welcome__light-1440.png` | Wrap. |

**Cross-renderer**: the content and order match everywhere. Only Redwood follows the Welcome-page pattern: illustration, one primary action, overflow. The other five give every action equal weight.
**Top 3**: (1) phone layout broken in all renderers (4); (2) desktop sideways scroll in primer/ui5/slds (3); (3) ui5 banner text contrast (3).

### 2. tpl-dashboard
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H1/H4 | vaadin, aura | The "Revenue" (line) and "Housekeeping" (bar) panels draw **no data**. In vaadin light they are blank boxes. In aura and vaadin dark you see axes and a legend but no line or bars. The same data renders on redwood/primer/ui5/slds. This looks like a render or animation race (the first bar chart draws). | 3 | vaadin `tpl-dashboard__light-1440.png`, aura `tpl-dashboard__light-1440.png`, vaadin `tpl-dashboard__dark-1440.png` | Investigate the chart init for the 2nd+ charts (resize-observer / zero-size container at init); wait for render in the matrix and fail on an empty canvas. |
| WCAG | vaadin dark | Chart axis ticks and legend text are dark grey on navy (Chart.js default `#666`), well under 4.5:1. | 2 | vaadin `tpl-dashboard__dark-1440.png` | Feed the theme's `--lumo-secondary-text-color` into Chart.js defaults for dark. |
| H2 | primer, ui5, slds | Unrounded axis ticks: 252 / 357.2 / 462.5 / 567.8 / 673 and 17.8 / 35.5 / 53.3 / 71. | 1 | primer `tpl-dashboard__light-1440.png` | `nice` ticks / `beginAtZero` + step sizes. |
| H2/H8 | primer, ui5, slds | X labels truncated ("10 J… 11 J…"). ui5 Revenue labels run together ("JanFebMarApr…") and Housekeeping categories are cut ("Inspec…", "Out of…"). | 2 | ui5 `tpl-dashboard__light-1440.png` | Rotate or auto-skip labels; shorter tick formatter (`d MMM`). |
| H8 | redwood | The long word in "VIP arrivals" is clipped with no wrap. KPI trend chips are truncated ("+4 pts vs Dec…"), which loses the comparison. | 2 | redwood `tpl-dashboard__light-1440.png` | Wrap long words; let chips wrap or move the text under the value. |
| H4 | ui5 | The KPI value itself is coloured (ADR €142.60 and complaints "3" in error red). A €3 drop in ADR shouts like an error. The "%" unit is moved to the subtitle ("Today \| %"). | 2 | ui5 `tpl-dashboard__light-1440.png` | Keep the value neutral and colour only the trend indicator (Fiori NumericContent `valueColor` for real thresholds only). |
| Phone | primer, slds, ui5 | The last row (Revenue / VIP / Housekeeping) keeps 2–3 columns. Panel text is 1 word per line, the charts are slivers, and the page is 446 (primer) / 429 (slds) px wide. | 3 | primer `tpl-dashboard__light-390.png`, slds … | Single-column panel grid on phone; `colSpan` must clamp to the available columns. |
| Phone | aura | Cards are clipped at the right edge by the open menu. | 2 | aura `tpl-dashboard__light-390.png` | (menu fix, known) |
| H1 | vaadin, aura | The current menu entry ("Dashboard") is not highlighted in the side menu. | 1 | vaadin `tpl-dashboard__light-1440.png` | Mark the active route (`aria-current="page"` + style). |

**Cross-renderer**: the KPI row and the first two charts match. Line and second-bar charts are missing only on the Vaadin family. Redwood alone shows doughnut % labels. Clickable metric cards are not keyboard-reachable *(known)*.
**Top 3**: (1) vaadin/aura charts render no data (3); (2) phone panel grid not collapsing (3); (3) dark-mode chart text contrast (2).

### 3. tpl-dashboard-empty
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H1/H8 | vaadin, aura, primer, ui5, slds | The "Revenue" panel is a blank box. Only Redwood says "No data to display" *(known: empty chart = blank panel)*. | 2 | primer `tpl-dashboard-empty__light-1440.png` | Chart with no series → render the panel's empty state (title + next action). |
| H4/H8 | redwood | Panels lose their containers. The "No channel connected" empty state is drawn in a separate band at the **bottom of the page**, far from its "Bookings by channel" header, which is left orphaned top-right. | 3 | redwood `tpl-dashboard-empty__light-1440.png` | Keep the empty state inside its panel slot (same grid cell as the header). |
| H6 | all | "No channel connected" offers no action (Connect a channel), although the template says every panel has its next action. | 2 | slds `tpl-dashboard-empty__light-1440.png` | Add the action in the definition (and the gallery case). |
| H4 | ui5 | The channel empty state is squeezed into a narrow 3rd column with a thumbnail illustration beside the text. The Occupancy KPI shows a stray "\|%" line above the value. | 2 | ui5 `tpl-dashboard-empty__light-1440.png` | Use the IllustratedMessage `size="Dot"/"Spot"` auto-sizing; fix the unit slot. |
| H4 | vaadin, aura, redwood | Emoji used as panel icons (📊 🔌) instead of the design-system icon set. | 1 | vaadin `tpl-dashboard-empty__light-1440.png` | Map icon keys to Lumo/Redwood icons. |
| Phone | vaadin, aura | Card contents are clipped at the right ("No bc…", "Create th…"). | 3 | vaadin `tpl-dashboard-empty__light-390.png` | (menu, known) + `min-width:0` in cards. |
| Phone | primer, ui5, slds | The last row keeps 2 columns, so "Revenue" is a sliver with its title cut. | 2 | slds `tpl-dashboard-empty__light-390.png` | 1-column grid on phone. |

**Top 3**: (1) Redwood's orphaned empty state (3); (2) phone clipping on vaadin/aura (3); (3) blank Revenue panel (2, known).

### 4. tpl-collection-detail
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H4 | vaadin, redwood, slds | The list shows only "Room". aura, primer and ui5 also show Type and Status, so room status (the main triage signal) is lost on three renderers. | 2 | vaadin `tpl-collection-detail__light-1440.png`, slds … | The same columns in every renderer; hide by priority only when it really doesn't fit. |
| H8 | vaadin | The list is fixed at ~180 px and clips long names ("Presidential suite «Sultana» — السلطانة", "Honeymoon…") while half the page is empty detail space. | 2 | vaadin `tpl-collection-detail__light-1440.png` | Give the list a flexible width (e.g. 40 %), or truncate with ellipsis + tooltip. |
| H4 | ui5 | The list is cramped; "Views" and "Columns" are stacked vertically above it; names are truncated ("Presidential su…"). | 2 | ui5 `tpl-collection-detail__light-1440.png` | Put the toolbar on one line (overflow toolbar). |
| H6 | redwood | Rows are plain text with no link or selection affordance; the user can't tell rows are clickable. | 1 | redwood `tpl-collection-detail__light-1440.png` | Redwood list-view selectable rows / hover state. |

**Cross-renderer**: the empty "Pick a room" state is present everywhere. Illustrations differ: ui5 box, slds camping scene, others 🛏 emoji.
**Top 3**: missing status column (2), vaadin clipped list (2), ui5 cramped toolbar (2).

### 5. tpl-collection-detail-selected
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H4 | **redwood** | **The content area is blank** at 1440: no title, list or detail, only menu and background. At 390 the drawer shows only "Gallery". Other seeded-state pages (advanced-create-edit-detail, foldout) do render on Redwood, so this is specific to this page. | **4** | redwood `tpl-collection-detail-selected__light-1440.png`, `…__light-390.png` | Reproduce on the Redwood SUT, check the console; add a "renders" assertion (it should already fail the matrix "blank" check — verify). |
| H1/H6 | all | Suite 104 is shown in the detail but **not highlighted in the list**; nothing ties the detail to its row. | 2 | primer `tpl-collection-detail-selected__light-1440.png` | Select the row whose id matches the detail (seeded state included). |
| H2 | all | "Arrives 1/6/2027" is ambiguous for a European hotel (6 Jan or 1 Jun?). The same applies to every date in the gallery (1/3/2027…). | 2 | vaadin `tpl-collection-detail-selected__light-1440.png` | Format dates with the user's locale or a non-ambiguous medium format ("6 Jan 2027"); never bare M/D/Y. |
| H8 | aura | The list takes ~75 % of the width and the detail is squeezed into a narrow column. | 2 | aura `tpl-collection-detail-selected__light-1440.png` | Balanced split (list ≤ 40 %). |
| H8/H2 | vaadin, aura | "182.00" floats in the middle of a wide field (right-aligned number in a wide cell), with no € while the header says EUR. | 1 | vaadin `tpl-collection-detail-selected__light-1440.png` | Left-align read-only numbers in forms; format money with its currency. |
| Phone | all except redwood | The list stacks above the detail, so the detail appears only after 18 rows of scrolling. ui5 detail has no left padding. | 2 | primer `tpl-collection-detail-selected__light-390.png` | On phone, show list → detail as two screens (Back), the standard collection-detail phone behaviour. |

**Top 3**: Redwood blank page (4), selection not shown (2), ambiguous dates (2).

### 6. tpl-general-overview
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| Phone | slds | The property grid keeps 3 columns; "Beds" and "Rack rate (EUR)" labels and values are drawn **one character per line** vertically. The title is "Ge…" and the record switcher wraps over 5 lines. | 3 | slds `tpl-general-overview__light-390.png` | Collapse form/property columns to 1 below ~480 px (also fixes FormLayout maxColumns semantics). |
| Phone | primer | The page is 558 px wide. The "Occupied" badge overlaps the overline. The property grid is squeezed (1 word per line) and the rack rate is cut. | 3 | primer `tpl-general-overview__light-390.png` | Header wrap + 1-column grid. |
| Phone | ui5 | The switcher text overlaps the "More" button ("Sea viewMore"), and the in-house value overlaps the header's collapse/pin icons. | 2 | ui5 `tpl-general-overview__light-390.png` | Let the header content wrap; reserve space for the DynamicPage header actions. |
| Phone | vaadin, aura | The KPI row is clipped ("RACK RAT… €64"); Back/Edit are not visible. | 2 | vaadin `tpl-general-overview__light-390.png` | Wrap header facts; move actions to "More". |
| H8 | vaadin | Title truncated ("General ov…") because title, switcher, 4 facts, prev/next and 2 buttons share one row. | 2 | vaadin `tpl-general-overview__light-1440.png` | Two header rows (title + actions / facts), as primer/ui5/slds do. |
| H6 | vaadin, aura | The record switcher looks like a read-only text field ("Room [Suite 501 · Sea view]") with no dropdown chevron. | 2 | aura `tpl-general-overview__light-1440.png` | Use a select/combobox with a visible chevron (primer/ui5/slds "Room: … ▾"). |
| H8 | vaadin, aura | The "Next bookings" grid is fixed at ~300 px for 3 rows (an empty box), and the Columns button is icon-only. | 2 | vaadin `tpl-general-overview__light-1440.png` | `all-rows-visible` for short related lists; label or tooltip the icon button. |
| H4 | redwood | No "Occupied" status badge anywhere (the other five show it). | 2 | redwood `tpl-general-overview__light-1440.png` | Render the header badges. |
| H2 | all but redwood | Money formatted two ways on one page: €640 in the header, 640.00 in the body. | 1 | primer `tpl-general-overview__light-1440.png` | One money formatter (currency + locale). |

**Top 3**: phone property grids on slds/primer (3), vaadin crowded header (2), switcher affordance on vaadin/aura (2).

### 7. tpl-item-overview
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H3 | redwood | No "Back to guests" action; Edit is an icon-only pencil in the panel; the "In house" badge is missing (only "Gold"). | 2 | redwood `tpl-item-overview__light-1440.png` | Render the header toolbar (Back + Edit) as Redwood's item-overview header does; render all badges; give the pencil an accessible name and tooltip. |
| Phone | aura | The "Lifetime spend" value is drawn **one character per line** (1/8/,/4/2/0/./5/0) in the narrow overview panel. | 3 | aura `tpl-item-overview__light-390.png` | Stack property rows (label above value) on narrow panels. |
| Phone | vaadin | The lifetime value is cut off entirely, "Itali/an" breaks mid-word, and the tab strip shows only "Profile" + a scroll arrow (Stays/Requests are hidden). | 3 | vaadin `tpl-item-overview__light-390.png` | Same stacking; tabs → scrollable with visible overflow cue, or a select on phone. |
| Phone | primer | The page is 431 px wide and the header "Edit" button is cut at the right. | 2 | primer `tpl-item-overview__light-390.png` | Wrap header actions / "More". |
| H2/H4 | all | Mixed date formats on one page: "12 March 2026" (footer) vs 1/9/2027 elsewhere. | 1 | vaadin `tpl-item-overview__light-1440.png` | One date formatter. |

**Top 3**: phone overview panel (3), Redwood missing back/badge (2), primer header overflow (2).

### 8. tpl-item-overview-photo
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H4/H8 | primer, ui5, slds vs vaadin, aura, redwood | Single tab: primer/ui5/slds draw a one-tab strip ("About"); the other three drop the strip. | 1 | primer `tpl-item-overview-photo__light-1440.png` | Don't render a tab strip for a single tab (all renderers). |
| H3 | all | No way back and no action on this variant (definition). | 1 | — | Add `backRoute` to the gallery case. |

### 9. tpl-hero-search
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H4 | redwood | **No results at all.** Only the hero and search box appear; the 18-room card listing, filter and pager drawn by the other five are missing. | 3 | redwood `tpl-hero-search__light-1440.png` | Render the listing under the hero (if "search first, results after query" is deliberate, show it as a named gap in the doc). |
| H8 | primer, ui5, slds | Cards with long titles ("Presidential suite «Sultana»…", "Honeymoon…") show the Type/View/Status **labels but no values**; the values are pushed out of the card. At 390 the status badge is also cut at the edge. | 3 | primer `tpl-hero-search__light-1440.png`, slds …, ui5 `tpl-hero-search__light-390.png` | Truncate the card title (ellipsis + title attr) and keep the property grid `min-width:0`. |
| WCAG | ui5 | The hero subtitle is near-invisible (dark blue on dark blue) at 1440 and 390. | 3 | ui5 `tpl-hero-search__light-1440.png` | Contrast text token on coloured hero. |
| H4 | vaadin, aura, primer, ui5, slds | The search field sits **below** a decorative hero instead of inside it; the hero-search pattern puts the search in the hero (Redwood does). | 2 | vaadin `tpl-hero-search__light-1440.png` | Move the search box into the hero slot. |
| Phone | vaadin, aura | Every card's values are clipped at the right ("Avail…", "Occu…") *(automated: control-clipped / overlaps)*. | 2 | aura `tpl-hero-search__light-390.png` | menu fix (known) + `min-width:0`. |

**Top 3**: Redwood shows no results (3), missing values on long-title cards (3), ui5 hero contrast (3).

### 10. tpl-guided-process
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H1/H3/H5/H4 | vaadin, aura, primer, ui5, slds | The four steps are drawn as **plain tabs**: no step numbers, no progress or completion state, no Next/Back. The primary "Create booking" is active on step 1 (the spec says it runs on the last step). Users can jump freely without validation. Only Redwood draws a guided process (step rail "1 \| 4", Continue). This breaks Fiori's wizard floorplan and SLDS's progress indicator / "path" guidance. | 3 | vaadin `tpl-guided-process__light-1440.png`, ui5 …, slds … | Render a stepper (Lumo: numbered tabs + Next/Back footer; ui5 `Wizard`; slds `progress-indicator`; Primer: step list + Next), and show the primary only on the last step. |
| WCAG | vaadin | *(automated)* `aria-required-children` on the tabs. | – | json | – |
| H5 | vaadin | The required marker is Lumo's tiny "•" dot, easy to miss next to the label. | 1 | vaadin `tpl-guided-process__light-1440.png` | Consider `*` or "(required)" text in the theme. |
| Phone | vaadin, aura | "Create booking" is clipped at the right; the tab strip shows only "Guest" + an arrow (other steps hidden). | 2 | vaadin `tpl-guided-process__light-390.png` | Stepper "Step 1 of 4" on phone. |

**Top 3**: wizard rendered as tabs on 5 renderers (3); primary active on step 1 (3); phone clipping (2).

### 11. tpl-foldout and 12. tpl-foldout-horizontal
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| Phone | primer, ui5, slds | At 390 **only the overview is shown**. The Stay/Payments/Requests/History panels disappear: no folded strip, no dots, no way to reach them. | 3 | primer `tpl-foldout__light-390.png`, ui5 …, slds … | Stack the panels below the overview (collapsed sections) on phone. |
| H2 | all 6 | Status shows the raw enum **"CONFIRMED"**. | 2 | any `tpl-foldout__light-1440.png` | Map status values to labels/badges ("Confirmed"). |
| H8 | vaadin, aura | The primary "Check in" button is clipped at the right edge of the header at 1440. | 2 | vaadin `tpl-foldout__light-1440.png` | Header must not overflow: `flex-wrap` / reserve space. |
| H6 | redwood | Header actions (Back to reservations, Check in) are folded into "…" even at 1440 with free space. A dots pager floats over the panels. | 2 | redwood `tpl-foldout__light-1440.png` | Show the toolbar actions when they fit; hide the conveyor dots on desktop. |
| H4 | vaadin, aura, primer, ui5, slds | `orientation: horizontal` renders exactly like vertical *(known for vaadin — it is true on all five)*. Redwood's "horizontal" stacks the overview **above** the panels instead. | 2 | all `tpl-foldout-horizontal__light-1440.png` | Define horizontal once in the doc and implement it everywhere (or drop the option). |
| H6 | vaadin, aura | On phone the panels are a swipe carousel with 5 unlabeled dots; there's no hint what each dot holds. | 2 | vaadin `tpl-foldout__light-390.png` | Labelled tabs/segmented control or stacked sections. |

**Top 3**: panels lost on phone (3), raw enum (2), clipped primary (2).

### 13. tpl-data-management
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H8/H4 | redwood | The grid is clipped at the right (Total cut, Paid missing) and runs in a fixed-height inner scroll that cuts a row in half, with empty page below. | 3 | redwood `tpl-data-management__light-1440.png` | Let the grid take the available width (horizontal scroll with a visible scrollbar) and the page height. |
| H2 | all 6 | "No-shows 4" carries a **green ▲**. More no-shows is bad, but it is coloured as good. | 2 | any `tpl-data-management__light-1440.png` | Support trend sentiment (`trendIsGood: down`) separately from direction. |
| H6 | primer, slds | "Close the day" (primary) and "New booking" are folded into "More ▾" even at 1440; the other four show them. | 2 | primer `tpl-data-management__light-1440.png`, slds … | Keep the primary visible; only overflow secondary actions. |
| H10 | vaadin, aura | Toolbar buttons are icon-only (bookmark = saved views, columns) with no visible label; a tooltip is not visible in the screenshot. | 2 | vaadin `tpl-data-management__light-1440.png` | Labels on desktop, or tooltip + `aria-label` (verify). |
| Phone | ui5 | Pop-in rows truncate status badges ("Confirr", "Pendin", "Cancel", "No sho"), amounts ("1,50…") and ids ("BK-2…"). | 2 | ui5 `tpl-data-management__light-390.png` | Never truncate the key column/status; let pop-in values wrap. |
| H4 | definition | The status label is "No show" here and "No-show" in the listing. | 1 | — | One label. |

**Top 3**: Redwood clipped grid (3), positive-coloured bad trend (2), hidden primary on primer/slds (2).

### 14. tpl-data-management-empty
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H3/H6 | all | The docked panels start closed (`open:false`), but **no visible control reopens** the Summary/Notes panels. | 2 | any `tpl-data-management-empty__light-1440.png` | Render a dock toggle (Redwood's panel buttons / an icon toolbar) when panels are closed. |
| H2 | vaadin, aura | "Nothing to audit — every booking … is closed" is a success, but it is shown with ⊘ *(known icon issue)*. | 2 | vaadin `…__light-1440.png` | Success icon for positive empties. |
| H2 | ui5 | IllustratedMessage appends the boilerplate "When there is, you'll see it here." under a success message; the copy makes no sense here and in listing-empty. | 2 | ui5 `tpl-data-management-empty__light-1440.png` | Pass the description explicitly (or empty) instead of the UI5 default subtitle. |
| H8 | all | Search / Views / Columns are shown over an empty, closed day. | 1 | — | Hide data tools while the source is empty (not when filtered). |

### 15. tpl-message and 16. tpl-message-sign-in
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H4 | primer, ui5, slds | The message page renders **inside the app chrome** (header + full menu) as a full-width plain card, with no illustrated or slate background. The spec and vaadin/aura/redwood show one centred card with no chrome. On sign-in this exposes the whole navigation before authentication, and the username field is ~1500 px wide. | 3 | primer `tpl-message-sign-in__light-1440.png`, ui5 …, slds `tpl-message__light-1440.png` | Honour the template's no-chrome/full-bleed mode in these shells; cap the card width (`width`). |
| H1 | all | The booking confirmation has no success indicator (icon or colour); only the subtitle says so. | 1 | vaadin `tpl-message__light-1440.png` | Optional status icon slot. |
| H5 | redwood | Sign-in: no required marker on "Username or email" (others show `*`). | 1 | redwood `tpl-message-sign-in__light-1440.png` | Show required. |

### 17. tpl-not-found
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H3 | ui5 | **No "Back to reservations" action**, which is the only way out of the page (present in the other five). | 3 | ui5 `tpl-not-found__light-1440.png` | Render `backRoute/backLabel` as the IllustratedMessage action. |
| H4 | ui5 | Uses the generic "empty box" illustration; Fiori has a dedicated PageNotFound illustration. | 1 | same | `name="PageNotFound"`. |

### 18. tpl-multimedia
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H6/H4 | vaadin, aura | No anchor navigator between sections (redwood/primer/slds show a right rail, ui5 an ObjectPage anchor bar). The same gap as advanced create-edit *(known there)*. | 2 | vaadin `tpl-multimedia__light-1440.png` | Implement the vertical anchor nav for Lumo/Aura. |
| H4 | slds | "House rules" ordered list lost its numbers (SLDS list reset). | 2 | slds `tpl-multimedia__light-1440.png` | Restore `list-style` for Markdown `ol/ul` inside SLDS text regions (`slds-list_ordered`). |
| H10/H8 | all | The "Who to call" card gallery carries a "Columns" control (icon-only on vaadin/aura), which means nothing for cards. | 1 | primer `tpl-multimedia__light-1440.png` | Hide column chooser for card layouts. |

### 19. tpl-advanced-create-edit and 20. tpl-advanced-create-edit-detail
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| Phone | primer, ui5, slds | The form keeps 2–3 columns at 390. Floor is ~30 px wide, Max children/Size ~20 px, labels overlap (primer "Max Size child(m²)"), the Housekeeping-section select is a 30 px "S‡", and the slds radio label breaks "Garde/n". | 3 | primer `tpl-advanced-create-edit__light-390.png`, slds …, ui5 … | Responsive column count (1 column < 480 px) for every form layout. |
| H1 | ui5 | The anchor bar marks "Housekeeping" as the current section while the page shows Identity, at 1440 and 390. | 2 | ui5 `tpl-advanced-create-edit__light-390.png` | Sync the selected anchor with scroll position (ObjectPage `selectedSection`). Note: if the full-page capture scrolled to the bottom, re-check live. |
| H4 | vaadin, aura | No anchor navigator *(known)*. | – | — | — |
| H2/H4 | all | The same date field is "1/11/2027" (vaadin/aura/redwood), "01/11/2027" (primer native input) or "Jan 11, 2027" (ui5/slds). | 2 | `tpl-advanced-create-edit-detail__light-1440.png` all | One locale-driven display format. |
| H8 | vaadin, aura | Read-only "Open balance (EUR) 0.00" floats at the far right of the detail column. | 1 | vaadin `tpl-advanced-create-edit-detail__light-1440.png` | Left-align read-only values. |

### 21. tpl-listing
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H4/H8 | redwood | The header has **no "New booking"/"Export"** (the other five do). The "Reservations / January 2027" title is missing. The grid is clipped at the right (Total cut, Paid and Channel invisible), and the FAB sits on the pager. | 3 | redwood `tpl-listing__light-1440.png` | Render header toolbar; fit/scroll the grid; move the FAB out of content. |
| H4/H6 | vaadin, aura | **No Filter control** (primer/ui5/slds have "Filter", the matrix task names filters). The toolbar is search + two icon-only buttons. Filters may sit elsewhere, but none are visible. | 2 | vaadin `tpl-listing__light-1440.png` | Render the filter button/panel; label the icon buttons. |
| H8 | vaadin | At 1440 the Guest column is truncated ("Ana Ga…", "Lukas …") while Channel runs off the right edge. A 160 px blank area sits under 10 rows (vaadin + aura fixed-height grid). | 2 | vaadin `tpl-listing__light-1440.png` | Auto column widths / flex-grow on text columns; `all-rows-visible` for paged grids. |
| H2 | all | Dates as 1/3/2027 (US M/D/Y) in a EUR hotel. | 2 | all | Locale formatting. |
| Phone | ui5 | The pop-in card list is good Fiori practice, but the booking id is truncated to "BK-2…" (the key identifier) and dates to "1/3/20…". | 2 | ui5 `tpl-listing__light-390.png` | Don't truncate the identifier column. |
| Phone | vaadin | At 390 the title is "Reserva…" and the search field is 50 px ("Searc"). At 320 the search box disappears entirely and the grid shows one column. | 2 | vaadin `tpl-listing__light-390.png`, `tpl-listing__light-320.png` | Toolbar wraps to its own row; title wraps. (Menu: known.) |

**Top 3**: Redwood listing missing actions + clipped grid (3), no Filter on vaadin/aura (2), column sizing (2). Sort/paging inert *(known)*.

### 22. tpl-listing-empty
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H4 | redwood | The message says "Create the first booking with **New booking**", but Redwood renders no New booking button: the empty state points to an action that doesn't exist. | 3 | redwood `tpl-listing-empty__light-1440.png` | Render header actions (see listing). |
| H8 | all | The empty state is text-only with no in-place CTA button; it relies on the header button (Primer blankslate / SLDS empty state / Fiori IllustratedMessage all put the action in the empty state). | 2 | primer `tpl-listing-empty__light-1440.png` | `emptyStateAction` rendered as a button inside the empty state. |
| H2 | ui5 | The whole sentence is the huge bold title, plus the boilerplate "When there is, you'll see it here." | 1 | ui5 … | Short title + description. |
| H8 | aura | A ~450 px empty grid box with a tiny grey message centred in it. | 1 | aura … | Shrink grid to content when empty. |

### 23. tpl-empty-states
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| Phone | all | The empty-state board keeps 3 columns at 390 (~80 px each). Text is 1 word per line, CJK 1 glyph per line (vaadin/aura), headings are clipped ("Witho…", "Filte…"), and CTAs break over 3 lines. The long word stretches primer to 636 px and slds to 700 px. | 3 | aura `tpl-empty-states__light-390.png`, slds … | 1-column board on phone + wrap. |
| Phone | ui5 | At 390 the CTA buttons of the first-row cards ("Create your first booking", "Clear the filters", the Arabic one) **are missing**; they are present at 1440. | 3 | ui5 `tpl-empty-states__light-390.png` | Don't drop IllustratedMessage actions at small sizes. |
| H4/H8 | redwood | The "Without an action" card is empty. Its content ("All rooms are clean") is drawn above all cards at the top of the page. | 2 | redwood `tpl-empty-states__light-1440.png` | Fix slot placement for actionless empty states. |
| H2/H4 | ui5, slds | One generic illustration (empty box / camping scene) for every variant, including the success "All rooms are clean" and the search miss "No guest matches". Fiori and SLDS ship NoSearchResults/NoFilterResults/success illustrations. | 2 | ui5/slds `tpl-empty-states__light-1440.png` | Map the variant (search, success, generic) to the matching illustration. |
| H4 | vaadin, aura, redwood / primer | Emoji icons on vaadin/aura/redwood; Primer shows no icon at all (Blankslate supports an octicon). ⊘ default *(known)*. | 1 | — | Icon-key mapping per DS. |
| H8 | ui5 | The long-word title is truncated with "…" (the information is lost, no tooltip visible). | 1 | ui5 `…__light-1440.png` | Wrap. |

### 24. tpl-skeletons
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H1/H4 | ui5 | No skeleton shapes at all, only a 3-dot busy indicator per section, so the user loses the "shape of what's coming". | 2 | ui5 `tpl-skeletons__light-1440.png` | Draw shaped placeholders (UI5 has `ui5-busy-indicator` + Fiori placeholder loading guidance). |
| H4 | primer, slds | Every variant (text, card, grid, form) is drawn as the same text lines. Primer's "loading page" is two tiny squares. | 2 | primer/slds `tpl-skeletons__light-1440.png` | Implement the card/grid/form shapes (Primer `SkeletonBox`, SLDS stencil). |
| H4 | redwood | Counts are not honoured (grid count 6 → ~24 rows, text 4 → ~16 lines), the "A loading page" section is blank, and the skeletons use only 1/3 of the width. | 2 | redwood `tpl-skeletons__light-1440.png` | Honour count/variant; full width. |

Vaadin/Aura are the reference rendering here (correct shapes and counts).

### 25. tpl-master-detail
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H8 | aura | The detail is squeezed into a ~110 px column (the list takes ~75 %). Fields are tiny and Save/Open full booking spill out of the panel *(automated on vaadin: Save/Open full booking clipped)*. | 3 | aura `tpl-master-detail__light-1440.png` | MasterDetailLayout `masterSize`/`detailMinSize` defaults. |
| H4 | redwood | The list has no Status column, no search and no paging (the other five have all three). | 2 | redwood `tpl-master-detail__light-1440.png` | Same listing features. |
| H1 | all | BK-24056 is in the detail but not highlighted in the list. | 2 | any | Select the matching row. |
| H2/H4 | all | Date format differs per renderer (1/6/2027 · 01/06/2027 · Jan 6, 2027). | 2 | any | One formatter. |
| H4 | all | Rows carry multi-select checkboxes in a master list, so "select for bulk" and "open" compete. | 1 | any | Hide checkboxes unless bulk actions exist. |

### 26. tpl-split-view
| Heur. | Renderer | Finding | Sev | Screenshot | Fix |
|---|---|---|---|---|---|
| H4 | vaadin, redwood | The list shows only Room (others show Room + Status). Redwood has no search, toolbar or paging. | 2 | vaadin `tpl-split-view__light-1440.png` | Same columns/toolbar. |
| H7 | vaadin, aura | No visible splitter handle (primer/ui5/slds draw one), so the split doesn't look resizable. | 1 | aura `tpl-split-view__light-1440.png` | Visible splitter (Lumo `split-layout` "small" still needs a handle). |
| H8 | vaadin, redwood | Long room names clipped at the list edge. | 1 | redwood … | Ellipsis + tooltip. |

---

## Top 15 issues across all templates (ranked)

| # | Sev | Renderer(s) | Issue | Evidence |
|---|---|---|---|---|
| 1 | 4 | redwood | `tpl-collection-detail-selected` renders a **blank content area** (no title/list/detail). | redwood `tpl-collection-detail-selected__light-1440.png` |
| 2 | 4→3 | primer, ui5, slds (+ vaadin/aura) | **Tile/board/panel grids don't collapse on phone** (welcome, empty-states, dashboard, general-overview properties, forms). Pages become 429–774 px wide with 1-word or 1-glyph-per-line text. Welcome is the worst (4). | primer `tpl-welcome__light-390.png`, slds `tpl-general-overview__light-390.png` |
| 3 | 3 | redwood | At 390 every page opens with the **navigation drawer covering the content**. | redwood `tpl-listing__light-390.png`, `tpl-dashboard__light-390.png` |
| 4 | 3 | vaadin, aura, primer, ui5, slds | **Guided process drawn as tabs**: no stepper, no Next/Back, primary active on step 1. | vaadin/ui5 `tpl-guided-process__light-1440.png` vs redwood |
| 5 | 3 | vaadin, aura | Dashboard **line and 2nd bar charts draw no data** (blank or axes only, light and dark). | vaadin `tpl-dashboard__light-1440.png`, `__dark-1440.png` |
| 6 | 3 | primer, ui5, slds | Hero-search cards with long titles **lose their values**. | primer `tpl-hero-search__light-1440.png` |
| 7 | 3 | redwood | Listing: **no New booking/Export**, so the empty-state copy points to a missing button; grid clipped at the right (listing, data-management). | redwood `tpl-listing__light-1440.png`, `tpl-listing-empty__light-1440.png`, `tpl-data-management__light-1440.png` |
| 8 | 3 | primer, ui5, slds | **Foldout panels vanish on phone**; only the overview is reachable. | primer `tpl-foldout__light-390.png` |
| 9 | 3 | ui5 | **Text on coloured banners is unreadable** (hero search, welcome). | ui5 `tpl-hero-search__light-1440.png`, `tpl-welcome__light-1440.png` |
| 10 | 3 | primer, ui5, slds | **Message/sign-in pages render inside the app chrome** (menu exposed pre-auth, 1500 px input). | primer `tpl-message-sign-in__light-1440.png` |
| 11 | 3 | ui5 | **Not-found has no way back** (back action not rendered). | ui5 `tpl-not-found__light-1440.png` |
| 12 | 3 | redwood | **Hero search shows no results listing.** | redwood `tpl-hero-search__light-1440.png` |
| 13 | 3 | primer, ui5, slds | **Long unbroken word makes the desktop welcome page scroll sideways** (1454–1570 px). | slds `tpl-welcome__light-1440.png` |
| 14 | 3 | aura | **Master-detail / collection-detail squeeze the detail** into a narrow column (list ~75 %). | aura `tpl-master-detail__light-1440.png` |
| 15 | 3 | ui5 | **Empty-state CTAs disappear at 390.** | ui5 `tpl-empty-states__light-390.png` |

Next in line, all severity 2 and cross-cutting:
- selected record not highlighted in collection-detail/master-detail lists (all)
- ambiguous or inconsistent date formats (all)
- raw enum "CONFIRMED" (all)
- green ▲ on a bad trend (all)
- primary action hidden in "More" at 1440 (primer/slds data-management)
- vaadin/aura listing has no Filter control
- skeleton variants not honoured (ui5/primer/slds/redwood)
- vaadin dark chart text contrast

## Renderer-systemic issues (hit every or nearly every template in one renderer)

**vaadin (Lumo)**
- Side menu stays open at 390/320 and is still docked at 768 *(known)*; the drawer title "Component g…" is truncated *(automated)*.
- The active page is not marked in the side menu (seen on dashboard).
- Toolbars use icon-only buttons (saved views / columns) with no visible label; tooltips not verifiable from screenshots.
- Fixed-height grids leave large empty boxes under short data (listing, general-overview, collection lists).
- Read-only numbers are right-aligned in wide form cells, so values float (182.00, 640.00, 0.00).
- Long words overflow cards *(known)*.
- Tab strips hide tabs behind a scroll arrow on phone.
- ⊘ default empty icon *(known)*.

**aura (Vaadin Aura)**
- Everything listed for Vaadin, including the menu open at 390. The known issue names only Vaadin, so make sure the fix covers Aura.
- Split-type layouts (master-detail, collection-detail) give the list ~75 % and squeeze the detail.
- Property values break 1 character per line in narrow panels (item-overview).

**redwood**
- Navigation drawer covers the page on phone.
- The red search FAB overlaps content (pagers, panels, housekeeping card).
- Header toolbars are dropped or folded: listing (no New booking/Export), item-overview (no Back), foldout ("…" at 1440).
- Grids are clipped at the right with no visible horizontal scroll (listing, data-management).
- Content is missing compared with the other five: hero-search results, status columns (collection lists, master-detail, split-view), Occupied/In-house badges.
- One blank page (collection-detail-selected) and slot-placement bugs (dashboard-empty, empty-states).
- Long text is clipped rather than wrapped.

**primer**
- The page is wider than the viewport on phone (402–774 px) whenever a grid or header doesn't fit.
- Multi-column property, form and tile grids don't collapse on phone.
- Message pages render inside the app chrome.
- Primary page actions fold into "More" even on desktop (data-management).
- Long-title cards lose their values.
- Skeleton variants are all text lines.
- No icons in empty states.

**ui5 (Fiori)**
- Low-contrast text on coloured banners.
- One generic "empty box" illustration plus the boilerplate subtitle "When there is, you'll see it here." for every empty, success and not-found state.
- Aggressive truncation on phone: booking ids "BK-2…", status badges, amounts.
- Actions dropped: not-found back; empty-state CTAs at 390.
- Anchor bar highlights the wrong section.
- KPI values coloured red or green as a whole.
- Very small type density at 1440.

**slds**
- The app name "Component gallery" appears twice (global header + app bar) on every page.
- Form and property columns don't collapse on phone, giving vertical one-letter labels (general-overview) and broken radio labels.
- Pages are wider than the viewport on phone (empty-states 700, welcome 744).
- Message pages render inside the chrome.
- Markdown ordered lists lose their numbers.
- Skeleton variants are all text lines.
- Primary actions are folded into "More" on data-management.

**All renderers (framework-level, likely in the shared model or definitions)**
- Dates are rendered as bare M/D/Y in a EUR context and differ per renderer for the same field.
- Raw enum values are shown (CONFIRMED).
- Trend colour follows direction, not sentiment (no-shows ▲ green).
- The selected record is not reflected in lists.
- Empty states have no in-place CTA when the action lives in the header.
- Docked panels closed with `open:false` have no reopen control.

## Not judged (needs interaction)
- H9 error recovery: field errors, focus to first error, server error reference. No error states are in these screenshots.
- Keyboard walk, Esc, focus visibility in hover/focus/selected states, toasts and live regions.
- 44 px phone targets beyond what the matrix measures.
- The foldout open-while-fits rule.
- Whether vaadin/aura listing filters exist behind another control.
- Whether ui5's anchor highlight is a capture artefact (the full-page capture may scroll).
