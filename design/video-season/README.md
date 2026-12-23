# Mateu video season — every component, every page template, every feature

**Status:** 20 component videos on Vaadin Lumo rendered and frame-checked (batches 1 and 2), NOT uploaded.
**Product version filmed:** Mateu 3.1.2 and, from 2026-12-21, 3.2.0 (`demo/demo-explorer` on the released jars).
**Pipeline:** [`media/video-season`](../../media/video-season/) — the pipeline that made the Mateu deep dives
(`mateu-native-demo/video`, itself a copy of the EventConductor video pipeline), moved into this repo and
generalised: one script per video, the renderer is a parameter.

## Scope (owner, 2026-12-18 and 2026-12-21)

Three families, each one a full series **per renderer**:

| Family | What | Videos |
|---|---|---|
| **C** | every component (fields first, then layout, display, status, charts, actions, overlays, listings, widgets, composition) | 119 |
| **T** | every page template (templates, archetypes, shells) | 30 |
| **F** | every feature (actions/rules, validation, security and sign-in incl. BFF and step-up, uploads, listings/export, wizards, federation, themes, i18n, deployment modes, backends, AI/MCP, IDE plugins, native/offline…, security) | 167 |
| | **total per renderer** | **316** |

Busy button: **shipped in Mateu 3.2.0** (2026-12-21, PR #1563). The **56** videos whose script presses a button
that runs a server action are no longer waiting, but they are filmed **on 3.2.0 or later** (3.1.x shows a
page-wide veil there; 3.2.0 shows the spinner inside the button): their "Needs" column says `3.2.0 busy button`.
Still waiting: **3** videos need the **live / server-pushed component (3.3)**. The two new features also get
videos of their own (F, `busy-button` now, and `live-component` once 3.3 is out).

Renderer order (one playlist per renderer, the same scripts): **Vaadin Lumo** (reference) → Vaadin Aura →
**Oracle Redwood / Visual Builder** → GitHub Primer → SAP UI5 → Salesforce SLDS → React Native →
desktop → IntelliJ. A renderer that cannot draw something gets the gap named in its video and an issue,
never a painted-over shot.

**Redwood and Visual Builder are ONE series** (decided 2026-12-22): the Redwood renderer IS the Visual Builder
application (the same artifact, `mateu-redwood`), so there is one playlist and one set of videos; the VB-specific
ones (F159 `oracle-vb`, T30 `redwood-page-templates`) belong to it. Redwood is published: every Redwood video's
YouTube description ends with *"Oracle, Redwood and Oracle JET are trademarks of Oracle; Mateu is not affiliated
with or endorsed by Oracle."* (`scenes/renderers.json` `disclaimer`, appended by `scripts/youtube.mjs`), and the
videos show only our own demo app, never Oracle's docs or screenshots.

**Versions (decided 2026-12-22):** the 107 Lumo videos filmed on 3.3.0 are published as they are (the version is
only in the YouTube description, never in the picture or the narration, and "running Mateu 3.3.0" stays true). Lumo
films only what is missing — dialog, notification, virtual-list, drop-zone, embedded-view, plus the gantt re-film —
on 3.3.1; no other Lumo component visibly changes in 3.3.1 (its list date-time and `@Toolbar` order fixes touch no
filmed screen) or in 3.4 (`data-mateu-type` is invisible). **Aura, Redwood / VB, Primer, UI5 and SLDS film every
chapter on 3.4**, the first release whose components carry `data-mateu-type`, which the scripts find them by on
every renderer. The description says the release each video was filmed on (`MATEU_VERSION`).

Order of production on each renderer: C (in table order) → T → F. Within a family, a video whose
"Needs" release is not out yet moves to the end until it is (today: only the 3.3 live component).

**On hold (2026-12-21) until the design review of Mateu's default look ends**, because it can change what these
show: page templates, record/detail pages, dashboards, navigation/shell, and listings as whole pages. That is
all of family T; in C, `dashboard-layout` (C031), `entity-header` (C046), `breadcrumbs` (C091), `listing` (C097)
and `app-shell` (C117), skipped in table order and marked `HOLD`; and the F rows that film such a page. The other
component videos go on, from C015 `form`: what they teach (declaration and behaviour) stays valid if spacing or
type changes a little.

**To re-shoot** once the fixes of bugs 3 to 5 (batch 2) are released: `number-fields` (C002), `tree-select` (C009)
and `subform` (C013).

## Production rules (from the EC and Mateu series, unchanged)

1. **Real product only.** Every frame of the app is the real Mateu Explorer (or the named demo) running,
   filmed frame by frame with Playwright (paused clock, deterministic). Code on screen is the real file
   that produced the screen next to it. Title/close cards are the series' HTML scenes; nothing of the product
   is drawn by hand.
2. **Claims match the product.** Only what 3.1.2 does; opt-in is said to be opt-in; nothing unreleased.
   Statements about other backends/renderers only where a port or a renderer really exists.
3. **Frame-check every video** before it goes anywhere: a frame every ~3 s, looked at — nothing clipped,
   overlapping, empty or broken. A defect that cannot be recorded around is a **product bug**: it is noted
   (file, symptom) and fixed in the product, then re-recorded — never painted over.
4. **Voice:** Kokoro `af_heart` (English). English only for now. No music.
5. **Publishing:** upload unlisted → docs embed PR (the doc page in the table) → public. The Chrome-extension
   upload limit is 10 MB → each video also gets a two-pass x264 version ≤ 10 MB
   (`scripts/upload-size.sh`). Playlist: per renderer; Lumo = the existing playlist
   https://www.youtube.com/playlist?list=PLM7pCgzKt8fY or its own "Mateu components · Vaadin Lumo"
   (owner's choice at upload time).
6. **Length:** ~2 minutes each (90–150 s).
7. No customer names; the Explorer's sample data only.

## How one video is made (and re-made per renderer)

```
media/video-season/chapters/<family>/<slug>/script.json      scenes + narration (renderer-neutral)
                                          strings.en.json    on-screen text (`%RENDERER%` = the renderer's name)
                                          live.mjs           what is filmed in the Explorer
RENDERER=lumo ./render.sh components/text-fields en          → build/out/components-text-fields-lumo-en.mp4 …
```

Re-recording on another renderer = run the Explorer with that renderer
(`mvn clean spring-boot:run -Dmateu.renderer=<jar>`) and `RENDERER=<id> ./render.sh …`. Only selectors that
differ between design systems live in `scenes/renderers.json`.

## Batch 1 — Vaadin Lumo, Mateu 3.1.2 (2026-12-21)

Five component videos, rendered and frame-checked, **not uploaded**. The masters, the ≤ 10 MB upload copies, the
subtitles, thumbnails and titles/descriptions are kept outside the repository (`mateu-videos-OUT/`); the scripts
are under [`media/video-season/chapters/components/`](../../media/video-season/chapters/components/).

| # | Script | Explorer page | Notes |
|---|---|---|---|
| C001 | `components/text-fields` | `/behaviour/forms/field-types-basic` | Java + Python port |
| C005 | `components/select-and-choices` | `/behaviour/forms/stereotype-choices` | Save is not pressed (filmed on 3.1.2, before the busy button) |
| C003 | `components/date-time-pickers` | `/behaviour/forms/field-types-basic` | ranges are left to F045 (the filter bar) |
| C096 | `components/grid` | `/components/listings-and-data/grid` | YAML + Java; the link cells are not clicked |
| C042 | `components/card` | `/components/display/card` | "Hold for 24 h" is not pressed (filmed on 3.1.2) |

Product bugs found while filming (recorded around, not painted over; both fixed in PR #1567):

1. **Vaadin: a form with a pre-selected list box opens scrolled down to it.** `/behaviour/forms/stereotype-choices`
   loads with the Explorer's container at `scrollTop≈806`: `vaadin-list-box` (ListMixin `_scrollToItem`) calls
   `scrollIntoView` on the selected `vaadin-item` when the value is set. Renderer:
   `frontend/web/monorepo/apps/vaadin/src/fields/string/listBox.ts` (it should not steal the page scroll on first
   render). The videos scroll back to the top before filming.
2. **Explorer: the Code tab clips long lines.** The `<pre>` inside `mateu-markdown` (726 px wide, content 1363 px)
   has no `overflow-x: auto`, so long lines are cut at the tab sheet's edge with no way to scroll, e.g. the rows of
   `loans.yaml` on `/components/listings-and-data/grid`. The videos show code in their own code scenes instead.

Seen, not bugs: on Vaadin a `List<enum>` renders as a checkbox group (by design, `array.ts`); the filter bar's date
range uses native `<input type=date>`; a `money` column without a currency shows no symbol.

## Batch 2 — Vaadin Lumo, Mateu 3.1.2 and 3.2.0 (2026-12-21)

The next 15 component videos in table order that press no server action. 3.2.0 reached Maven Central while they were
being filmed: C004, C009, C010 and C011 run on 3.1.2, the other eleven on 3.2.0 (each description names its version).
C015 `form` presses an action and is the first of the next batch. **Not uploaded.**

C002 `number-fields` · C004 `checkbox-toggle` · C006 `combobox-lookups` · C007 `slider-stars-colour` ·
C008 `rich-text-markdown` · C009 `tree-select` · C010 `file-and-image-upload` · C011 `signature-photo` ·
C012 `editable-grid-field` · C013 `subform` · C014 `read-only-text` · C016 `form-layout` ·
C017 `accordion-layout` · C018 `board-layout` · C019 `carousel-layout`

Product bugs found while filming (fixed in PR #1571, all three; see "To re-shoot"):

3. **Vaadin: an editable `@Stereotype(money)` number is not formatted.** On `/behaviour/forms/stereotype-money` the
   subtotal shows `12450.5`, before and after editing, while the Explorer entry promises a thousands separator and
   two decimals. `renderNumberField` (`apps/vaadin/src/fields/number.ts`) does not look at the stereotype. The video
   shows it as a plain number input and only calls the read-only amounts formatted.
4. **Vaadin: the open tree select shows a "Label" column header**, and its field has no accessible name.
   `apps/vaadin/src/fields/mateu-vaadin-tree-select.ts`: `<vaadin-grid-tree-column path="label">` has no header of
   its own, so Vaadin derives one from the path. The header is visible in the video.
5. **Vaadin: the card of a nested form has no inner padding** (cosmetic). On `/behaviour/forms/nested-forms` the
   Contact fields touch the card's border: the nested `vaadin-card[theme=outlined]` computes `padding: 0`, the outer
   card 16px. Visible in `subform`.

## Batch 3 — Vaadin Lumo, Mateu 3.2.0 (2026-12-21)

The rest of Forms and Layout, except `dashboard-layout` (C031, on hold). **Not uploaded.**

C015 `form` (presses *Send confirmation*, which only returns a message) · C020 `container` · C021 `full-width` ·
C022 `horizontal-layout` · C023 `vertical-layout` · C024 `master-detail-layout` · C025 `responsive-grid` ·
C026 `scroller` · C027 `split-layout` · C028 `tab-layout` · C029 `separator` · C030 `foldout-layout`

Found while filming (fixed in PR #1581; none of them shows in the videos):

6. **Component descriptions lose their HTML and quote an internal plan.** The Explorer and the catalogue say
   "A horizontal divider line () separating…" and "renders as a simple of text items": the `{@code <hr>}` and `<ul>` of
   the Javadoc are dropped (`uidl/data/Separator.java`, `BulletedList.java`). `ResponsiveGrid` and `Slotted` publish
   "(coherence-plan .9)" and "(coherence-plan .7)". Generated into `uidl-catalog.json`, `uidl-schema.json` and
   `specs-schema.json`.
7. **The docs describe `Container` and `FullWidth` as something else.** `components/container.md` says a centred,
   width-constrained block, and `components/full-width.md` the entire browser width. On the page FullWidth fills its
   container, which is what the catalogue says. Measured for the fix, a Container on Vaadin *is* centred and at most
   1200 px wide, but as wide as its content inside a vertical or horizontal layout; the other renderers draw the box
   alone. The docs now say that.
8. **Vaadin: a table in Markdown has no style.** On `/components/display/text` its header is centred over
   left-aligned cells, with no lines and almost no gap between the columns. C033 `markdown` waits for a release with the fix.

## Batch 4 — Vaadin Lumo, Mateu 3.2.0 (2026-12-21)

Fifteen components of the Display group. **Not uploaded.** C033 `markdown` waits for the table style (PR #1581) to be
released; C046 `entity-header` is on hold.

C032 `text` · C034 `anchor` · C035 `image` · C036 `icon` · C037 `avatar` · C038 `badge` · C039 `bulleted-list` ·
C040 `notice` · C041 `callout-card` · C043 `empty-state` · C044 `skeleton` · C045 `not-found` · C047 `hero-section` ·
C048 `details` · C049 `tooltip`

`notice`, `callout-card`, `empty-state` and `hero-section` press a button that only returns a message. A code scene can
now wrap its long lines (`"wrap": true` in the scene's `spec`), as an editor's soft wrap: one-line YAML of 150 columns
was too small to read.

Next: C050 `popover` (after deciding 9), then C051 `faq`.

Found while filming (open, not in these videos):

9. **Vaadin: the panel of a popover has no inner padding.** On `/components/display/card`, press *Opening hours*: the
   bullets and the text touch the panel's edges.
10. **Two components have no page of their own in the docs.** `BulletedList` is only in the component list, and
    `HeroSection` only appears inside other pages, so their videos link to the component list and to the hero search.

## Batch 5 — Vaadin Lumo, Mateu 3.2.0 (2026-12-21)

Fifteen components: the rest of Display, and the figures, offers and steps of *Status, KPIs & cards*. **Not uploaded.**

C051 `faq` · C052 `feature-grid` · C053 `testimonials` · C055 `timeline` · C056 `comment-thread` · C057 `file-list` ·
C058 `kpi` · C059 `stat` · C060 `meter` · C061 `metric-card` · C062 `scoreboard` · C063 `comparison-card` ·
C064 `offer-card` · C065 `pricing-table` · C067 `progress-steps`

On the landing page the cookie notice would cover a corner of the picture, so those shots open the page with its cookie
already set (`cookies` in the shot's options), as for a visitor who closed it before. The buttons and cards that are
pressed only return a message.

Waiting for a fix: C050 `popover` (9), C054 `cookie-consent` (11), C066 `progress-bar` (12). Next: C068 `task-progress`.

Found while filming (open, not in these videos):

11. **Vaadin: `CookieConsent` ignores `cookieName`.** It always writes `mateu-cookieconsent`, so every notice shares one
    cookie. And a notice that declares no texts is an empty bar with an empty button.
12. **Vaadin: a `ProgressBar` inside a `VerticalLayout` built in Java is as wide as its text,** not as its place
    (`/components/status-and-kpis/progress`, the Java panel: about 125 px).
13. **Vaadin: `FileList` draws the same icon for every file whose `type` is a MIME type** (`application/pdf`), as in the
    Explorer's own example; only the short names (`pdf`, `image`…) have their icon.
14. **Vaadin: `OfferCard` cuts its subtitle after one line** ("Separate lounge, bay views on two…"), with no way to read
    the rest.
15. **`Stat` paints a fall in red even when it is good news** (*Cancellations*, −5, in the Explorer). The next release gives
    `MetricCard` a `lowerIsBetter`; `Stat` has none.

## Batch 6 — scripts only, to be filmed on Mateu 3.3.0 (2026-12-21)

All 62 videos are filmed again, in one go, once 3.3.0 is on Maven Central. Until then these scripts are written and
dry-run (every locator resolves, every press does what the narration says) against the Explorer with the fixes of
3.3.0, **with no final render**. Not uploaded.

Fixed in 3.3.0 and now scripted: C050 `popover`, C054 `cookie-consent`, C066 `progress-bar`.

C033 `markdown` · C068 `task-progress` · C069 `checklist` · C070 `status-list` · C071 `ledger` · C072 `process-monitor` ·
C073 `chart` · C074 `trend-chart` · C075 `funnel` · C076 `heatmap` · C077 `gantt` · C078 `calendar` · C079 `map` ·
C080 `org-chart` · C081 `bpmn` · C082 `kanban` · C083 `planning-board` · C084 `matrix-grid` · C085 `button` ·
C086 `button-group` · C087 `menu-bar` · C088 `context-menu` · C089 `action-panel` · C090 `directory` · C092 `dialog` ·
C093 `confirm-dialog` · C094 `drawer` · C098 `tree-grid` · C100 `task-queue` · C101 `resource-grid` · C102 `drop-zone` ·
C103 `record-merge` · C104 `add-on-picker` · C105 `payment-picker` · C106 `chat` · C107 `form-editor` · C108 `workflow` ·
C109 `partial` · C110 `component-ref` · C112 `element` · C113 `embedded-view` · C114 `micro-frontend` ·
C115 `content-slot` · C116 `future-component` · C118 `state`

Scripted after the fixes of findings 20–25 (branch `fix/video-findings-2`, for 3.3.1; dry run on the 3.2.0 Explorer
with that branch's backend and statics swapped in): C095 `notification`, C099 `virtual-list`, and again C092 `dialog`
(the modeless one is dragged), C102 `drop-zone` (two checked rows dragged together) and C113 `embedded-view` (*Arrive*
pressed). They are filmed with 3.3.0 only if the fixes are in it; otherwise with the next release.

Not scripted yet: C111 `custom-component` (nothing to
show without a renderer registered in the front end; the Explorer registers none). Still on hold: C031, C046, C091,
C097, C117, and C119 `live-component` (3.3). C079 `map` needs the internet for its tiles. The chat's agent is a small
endpoint of the Explorer that knows three paintings; the videos say so. Buttons, actions and picks only return a
message or keep the change in the view's state.

Found while scripting. Not regressions: 17 and 20–25 behave the same on the released 3.2.0; 16, 18 and 19 were not compared.
16–18 and 20–25 are fixed on the local branch `fix/video-findings-2` (for 3.3.1); 19 is fixed by the second
integration of 2026-12-21 (`fd0597758c`).

16. **`ProcessMonitor` says "1 warnings",** and its words *warnings* / *errors* are fixed English
    (`libs/mateu/.../mateu-process-monitor.ts`, lines 76–77).
17. **Vaadin: a Java `Chart` with only a height, inside a `VerticalLayout`, is 300 px wide** (charts page, Java panel).
18. **`Gantt`: a task with progress 0 does not show its colour,** and a month that only shows a sliver reads "S".
19. **SLDS: the timeline's line crosses the events' titles; UI5: a clickable timeline event shows its title twice.**
20. **Selecting a row in the DropZone page's listing freezes the tab** (`/components/listings-and-data/drop-zone`): the
    selection re-renders `mateu-table`, whose `updated()` clears the grid's cache, which fires the selection again — an
    endless loop (`apps/vaadin/src/grid/mateu-table.ts`, `updated` and `@selected-items-changed`). Dragging one row
    works; dragging several checked rows can't be filmed.
21. **Vaadin: in a `VirtualList` row, a `HorizontalLayout` stacks its texts and stretches its badge to the full width**
    (`/components/listings-and-data/virtual-list`).
22. **`Notification` returned from an action replaces the panel that holds the button** (the response is a fragment
    `Replace` on the button's container with `ClientSide` `Notification`): the toast shows, the buttons are gone.
23. **`Dialog`'s `draggable`, `resizable`, `top` and `left` do nothing on the web** (`libs/mateu/.../mateu-dialog.ts`
    never reads them), though the Explorer's text and the dialog itself say "drag me by the header".
24. **Opening a dialog while a modeless one is open replaces it, and then the new dialog's `Close` does nothing**
    (`/components/overlays/dialog`: *Open a modeless…*, then *Open a dialog*, then *Close*).
25. **An `EmbeddedView` of a reflected form shows the host page's breadcrumb inside the island after one of its actions**
    (*Arrive* on `/components/composition/embedded-view`).

## The season on Mateu 3.3.0 — Vaadin Lumo (2026-12-22)

Every component video filmed so far was filmed again on **Mateu 3.3.0**, the release on Maven Central: 107 videos,
batches 1 to 6. The Explorer was built from the tag `v3.3.0` with `-Dmateu.version=3.3.0` (its pom still says 3.2.0).
The code scenes read the Explorer's sources from this branch after merging master; every file they show is the same as
at `v3.3.0`. What changed in the scripts:

- version 3.3.0 in every description and note; the notes of the first batches no longer mention the busy button, the
  list box that scrolled the page or the tree's "Label" header (all fixed);
- the landing blocks' cookie is now `explorer-cookie-demo` (`cookieName` works since 3.3.0);
- `stat` and `metric-card` say that fewer cancellations and complaints are good news (`lowerIsBetter`);
- `number-fields`: the editable money field is formatted now, and the narration says so;
- `bulleted-list` and `hero-section` link to their own pages; `file-list` mentions the type icons.

Left for 3.3.1, because what they show was fixed after 3.3.0 (findings 20–25): C092 `dialog`, C095 `notification`,
C099 `virtual-list`, C102 `drop-zone`, C113 `embedded-view`. The review sheets and the index are in
`mateu-videos-OUT/review/` (the 3.2.0 renders are kept in `mateu-videos-OUT/old-3.2.0/`). Nothing is uploaded.

## Existing videos (33 published Mateu videos)

The 16 "Mateu in N minutes" episodes, the 17 deep dives and the framework clips
([videos page](../../doc/src/content/docs/start-here/videos.mdx)) stay as they are. They are listed in the
"existing coverage" column where they touch an item: a family video is still made for those items (they
are per renderer and per item), but it can be shorter and link to the existing one.

## Family C — components (119 videos)

One video per component (sub-parts such as `GridColumn`, `Tab` or `FormRow` are shown inside their parent's video). The field types open the family because every form is made of them.

| # | Group | Slug | Title | Embeds on (doc) | Filmed on (Explorer route) | Needs | Notes / existing coverage |
|---|---|---|---|---|---|---|---|
| C001 | Fields | `text-fields` | Text fields: text, email, password, text area, link | `/java-ui-definition/components/form-field/` | `/behaviour/forms/field-types-basic` | — | BATCH 1 |
| C002 | Fields | `number-fields` | Number fields: integer, decimal, money | `/java-user-manual/concepts/field-stereotypes/` | `/behaviour/forms/field-types-basic + /behaviour/forms/stereotype-money` | — |  |
| C003 | Fields | `date-time-pickers` | Date, time and date-time pickers (ranges: in the filters video, F `search-filters`) | `/java-ui-definition/field-types/` | `/behaviour/forms/field-types-basic` | — | BATCH 1 |
| C004 | Fields | `checkbox-toggle` | Checkbox and toggle | `/java-ui-definition/field-types/` | `/behaviour/forms/field-types-basic` | — |  |
| C005 | Fields | `select-and-choices` | Select, radio buttons, multi-select, checkboxes, list box | `/java-ui-definition/field-types/` | `/behaviour/forms/stereotype-choices` | — | BATCH 1 |
| C006 | Fields | `combobox-lookups` | Combo box and lookups (foreign keys, searchable options) | `/java-user-manual/build/foreign-keys-and-options/` | `/behaviour/forms/stereotype-lookup` | — |  |
| C007 | Fields | `slider-stars-colour` | Slider, star rating and colour picker | `/java-ui-definition/field-types/` | `/behaviour/forms/field-types-basic` | — |  |
| C008 | Fields | `rich-text-markdown` | Rich text, Markdown and HTML editors | `/java-ui-definition/field-types/` | `/behaviour/forms/stereotype-rich-text` | — |  |
| C009 | Fields | `tree-select` | Tree select | `/java-ui-definition/field-types/` | `/behaviour/forms/stereotype-tree-select` | — |  |
| C010 | Fields | `file-and-image-upload` | File upload and image upload | `/java-ui-definition/file-uploads/` | `/behaviour/forms/capture-and-images` | — |  |
| C011 | Fields | `signature-photo` | Signature and photo capture | `/java-ui-definition/field-types/` | `/behaviour/forms/capture-and-images` | — |  |
| C012 | Fields | `editable-grid-field` | Editable grid field (a list edited in place) | `/ux-patterns/editable-table/` | `/behaviour/forms/editable-grid-field` | — |  |
| C013 | Fields | `subform` | Subforms (@Inline nested forms) | `/java-ui-definition/components/subform/` | `/behaviour/forms/nested-forms` | — |  |
| C014 | Fields | `read-only-text` | Read-only fields: @PlainText and @Multiline | `/java-ui-definition/field-types/` | `/behaviour/forms/plain-text` | — |  |
| C015 | Forms | `form` | Form | `/java-ui-definition/components/form/` | `/components/fields/form` | 3.2.0 busy button |  |
| C016 | Forms | `form-layout` | FormLayout (+ FormRow, FormSection, FormSubSection, FormItem) | `/java-ui-definition/components/form-layout/` | `/components/fields/form-layout` | — |  |
| C017 | Layout | `accordion-layout` | AccordionLayout (+ AccordionPanel) | `/java-ui-definition/components/accordion-layout/` | `/components/layout/tabs-and-accordions` | — |  |
| C018 | Layout | `board-layout` | BoardLayout (+ BoardLayoutItem, BoardLayoutRow) | `/java-ui-definition/components/board-layout/` | `/components/layout/board-and-dashboard-layout` | — |  |
| C019 | Layout | `carousel-layout` | CarouselLayout | `/java-ui-definition/components/carousel-layout/` | `/components/layout/tabs-and-accordions` | — |  |
| C020 | Layout | `container` | Container (+ Div) | `/java-ui-definition/components/container/` | `/components/layout/stacks` | — |  |
| C021 | Layout | `full-width` | FullWidth | `/java-ui-definition/components/full-width/` | `/components/layout/stacks` | — |  |
| C022 | Layout | `horizontal-layout` | HorizontalLayout | `/java-ui-definition/components/horizontal-layout/` | `/components/layout/stacks` | — |  |
| C023 | Layout | `vertical-layout` | VerticalLayout | `/java-ui-definition/components/vertical-layout/` | `/components/layout/stacks` | — |  |
| C024 | Layout | `master-detail-layout` | MasterDetailLayout | `/java-ui-definition/components/master-detail-layout/` | `/components/layout/split-and-master-detail` | — |  |
| C025 | Layout | `responsive-grid` | ResponsiveGrid | `/java-ui-definition/layouts/` | `/components/layout/responsive-grid` | — |  |
| C026 | Layout | `scroller` | Scroller | `/java-ui-definition/components/scroller/` | `/components/layout/stacks` | — |  |
| C027 | Layout | `split-layout` | SplitLayout | `/java-ui-definition/components/split-layout/` | `/components/layout/split-and-master-detail` | — |  |
| C028 | Layout | `tab-layout` | TabLayout (+ Tab) | `/java-ui-definition/components/tab-layout/` | `/components/layout/tabs-and-accordions` | — |  |
| C029 | Layout | `separator` | Separator | `/java-ui-definition/layouts/` | `/components/layout/stacks` | — |  |
| C030 | Layout | `foldout-layout` | FoldoutLayout (+ FoldoutPanel) | `/ux-patterns/foldout/` | `/components/layout/foldout-layout` | — |  |
| C031 | Layout | `dashboard-layout` | DashboardLayout (+ DashboardPanel) | `/ux-patterns/dashboard/` | `/components/layout/board-and-dashboard-layout` | — | HOLD (design review) |
| C032 | Display | `text` | Text | `/java-ui-definition/components/text/` | `/components/display/text` | — |  |
| C033 | Display | `markdown` | Markdown | `/java-ui-definition/components/markdown/` | `/components/display/text` | — |  |
| C034 | Display | `anchor` | Anchor | `/java-ui-definition/components/anchor/` | `/components/display/text` | — |  |
| C035 | Display | `image` | Image | `/java-ui-definition/components/image/` | `/components/display/media-and-badges` | — |  |
| C036 | Display | `icon` | Icon | `/java-ui-definition/components/icon/` | `/components/display/media-and-badges` | — |  |
| C037 | Display | `avatar` | Avatar (+ AvatarGroup) | `/java-ui-definition/components/avatar/` | `/components/display/media-and-badges` | — |  |
| C038 | Display | `badge` | Badge | `/java-ui-definition/components/badge/` | `/components/display/media-and-badges` | — |  |
| C039 | Display | `bulleted-list` | BulletedList | `/java-ui-definition/components/text/` | `/components/display/text` | — |  |
| C040 | Display | `notice` | Notice | `/ux-patterns/notice/` | `/components/display/notices` | — |  |
| C041 | Display | `callout-card` | CalloutCard | `/ux-patterns/callout-card/` | `/components/display/notices` | — |  |
| C042 | Display | `card` | Card | `/java-ui-definition/components/card/` | `/components/display/card` | — | BATCH 1 |
| C043 | Display | `empty-state` | EmptyState | `/ux-patterns/empty-states-and-skeletons/` | `/components/display/notices` | — |  |
| C044 | Display | `skeleton` | Skeleton | `/ux-patterns/empty-states-and-skeletons/` | `/components/display/notices` | — |  |
| C045 | Display | `not-found` | NotFound | `/ux-patterns/not-found/` | `/components/display/notices` | — |  |
| C046 | Display | `entity-header` | EntityHeader | `/ux-patterns/entity-header/` | `/components/display/headers` | — | HOLD (design review) |
| C047 | Display | `hero-section` | HeroSection | `/ux-patterns/hero-search/` | `/components/display/headers` | — |  |
| C048 | Display | `details` | Details | `/java-ui-definition/components/details/` | `/components/display/card` | — |  |
| C049 | Display | `tooltip` | Tooltip | `/java-ui-definition/components/tooltip/` | `/components/display/card` | — |  |
| C050 | Display | `popover` | Popover | `/java-ui-definition/components/popover/` | `/components/display/card` | — |  |
| C051 | Display | `faq` | Faq | `/ux-patterns/faq/` | `/components/display/landing-blocks` | — |  |
| C052 | Display | `feature-grid` | FeatureGrid | `/ux-patterns/feature-grid/` | `/components/display/landing-blocks` | — |  |
| C053 | Display | `testimonials` | Testimonials | `/ux-patterns/testimonials/` | `/components/display/landing-blocks` | — |  |
| C054 | Display | `cookie-consent` | CookieConsent | `/java-ui-definition/components/cookie-consent/` | `/components/display/landing-blocks` | — |  |
| C055 | Display | `timeline` | Timeline | `/ux-patterns/timeline/` | `/components/display/activity` | — |  |
| C056 | Display | `comment-thread` | CommentThread | `/ux-patterns/comment-thread/` | `/components/display/activity` | — |  |
| C057 | Display | `file-list` | FileList | `/ux-patterns/file-list/` | `/components/display/activity` | — |  |
| C058 | Status, KPIs & cards | `kpi` | KPI | `/java-ui-definition/components/kpi/` | `/components/status-and-kpis/kpis` | — |  |
| C059 | Status, KPIs & cards | `stat` | Stat | `/ux-patterns/stat/` | `/components/status-and-kpis/kpis` | — |  |
| C060 | Status, KPIs & cards | `meter` | Meter | `/ux-patterns/meter/` | `/components/status-and-kpis/kpis` | — |  |
| C061 | Status, KPIs & cards | `metric-card` | MetricCard | `/ux-patterns/stat/` | `/components/status-and-kpis/kpis` | — |  |
| C062 | Status, KPIs & cards | `scoreboard` | Scoreboard | `/ux-patterns/stat/` | `/components/status-and-kpis/kpis` | — |  |
| C063 | Status, KPIs & cards | `comparison-card` | ComparisonCard | `/ux-patterns/comparison-card/` | `/components/status-and-kpis/kpis` | — |  |
| C064 | Status, KPIs & cards | `offer-card` | OfferCard | `/ux-patterns/offer-card/` | `/components/status-and-kpis/offers-and-pricing` | — |  |
| C065 | Status, KPIs & cards | `pricing-table` | PricingTable | `/ux-patterns/pricing-table/` | `/components/status-and-kpis/offers-and-pricing` | — |  |
| C066 | Status, KPIs & cards | `progress-bar` | ProgressBar | `/java-ui-definition/components/progress-bar/` | `/components/status-and-kpis/progress` | — |  |
| C067 | Status, KPIs & cards | `progress-steps` | ProgressSteps | `/ux-patterns/progress-steps/` | `/components/status-and-kpis/progress` | — |  |
| C068 | Status, KPIs & cards | `task-progress` | TaskProgress | `/ux-patterns/task-progress/` | `/components/status-and-kpis/progress` | — |  |
| C069 | Status, KPIs & cards | `checklist` | Checklist | `/ux-patterns/checklist/` | `/components/status-and-kpis/progress` | — |  |
| C070 | Status, KPIs & cards | `status-list` | StatusList | `/ux-patterns/status-list/` | `/components/status-and-kpis/status-lists` | — |  |
| C071 | Status, KPIs & cards | `ledger` | Ledger | `/ux-patterns/ledger/` | `/components/status-and-kpis/status-lists` | — |  |
| C072 | Status, KPIs & cards | `process-monitor` | ProcessMonitor | `/ux-patterns/process-monitor/` | `/components/status-and-kpis/status-lists` | — |  |
| C073 | Charts & visualisation | `chart` | Chart | `/java-ui-definition/components/chart/` | `/components/visualisation/charts` | — | existing: N-min 5 Page templates (montage only) |
| C074 | Charts & visualisation | `trend-chart` | TrendChart | `/ux-patterns/trend-chart/` | `/components/visualisation/charts` | — |  |
| C075 | Charts & visualisation | `funnel` | Funnel | `/ux-patterns/funnel/` | `/components/visualisation/charts` | — |  |
| C076 | Charts & visualisation | `heatmap` | Heatmap | `/ux-patterns/heatmap/` | `/components/visualisation/charts` | — |  |
| C077 | Charts & visualisation | `gantt` | Gantt | `/ux-patterns/gantt/` | `/components/visualisation/gantt` | — | existing: N-min 5 (montage only) |
| C078 | Charts & visualisation | `calendar` | Calendar | `/ux-patterns/calendar/` | `/components/visualisation/calendar` | — | existing: N-min 5 (montage only) |
| C079 | Charts & visualisation | `map` | Map | `/java-ui-definition/components/map/` | `/components/visualisation/map` | — |  |
| C080 | Charts & visualisation | `org-chart` | OrgChart | `/ux-patterns/org-chart/` | `/components/visualisation/org-chart` | — |  |
| C081 | Charts & visualisation | `bpmn` | Bpmn | `/java-ui-definition/component-catalogue/` | `/components/visualisation/bpmn` | — |  |
| C082 | Charts & visualisation | `kanban` | Kanban | `/ux-patterns/kanban/` | `/components/visualisation/kanban` | — | existing: N-min 5 (montage only) |
| C083 | Charts & visualisation | `planning-board` | PlanningBoard | `/ux-patterns/planning-board/` | `/components/visualisation/planning-board` | — |  |
| C084 | Charts & visualisation | `matrix-grid` | MatrixGrid | `/ux-patterns/matrix-grid/` | `/components/visualisation/matrix-grid` | — |  |
| C085 | Actions & navigation | `button` | Button | `/java-ui-definition/components/button/` | `/components/actions-and-navigation/button` | 3.2.0 busy button |  |
| C086 | Actions & navigation | `button-group` | ButtonGroup | `/java-ui-definition/components/button-group/` | `/components/actions-and-navigation/button` | 3.2.0 busy button |  |
| C087 | Actions & navigation | `menu-bar` | MenuBar | `/java-ui-definition/records/menu-bar/` | `/components/actions-and-navigation/menus` | 3.2.0 busy button |  |
| C088 | Actions & navigation | `context-menu` | ContextMenu | `/java-ui-definition/actions/` | `/components/actions-and-navigation/menus` | 3.2.0 busy button |  |
| C089 | Actions & navigation | `action-panel` | ActionPanel | `/ux-patterns/action-panel/` | `/components/actions-and-navigation/action-panel` | 3.2.0 busy button |  |
| C090 | Actions & navigation | `directory` | Directory | `/java-ui-definition/components/directory/` | `/components/actions-and-navigation/menus` | — |  |
| C091 | Actions & navigation | `breadcrumbs` | Breadcrumbs | `/java-ui-definition/components/breadcrumbs/` | `/components/actions-and-navigation/breadcrumbs` | — | HOLD (design review) |
| C092 | Overlays | `dialog` | Dialog | `/java-ui-definition/components/dialog/` | `/components/overlays/dialog` | 3.2.0 busy button |  |
| C093 | Overlays | `confirm-dialog` | ConfirmDialog | `/java-ui-definition/components/confirm-dialog/` | `/components/overlays/dialog` | 3.2.0 busy button |  |
| C094 | Overlays | `drawer` | Drawer | `/ux-patterns/drawer/` | `/components/overlays/drawer` | — |  |
| C095 | Overlays | `notification` | Notification | `/java-ui-definition/components/notification/` | `/components/overlays/notification` | — |  |
| C096 | Listings & data | `grid` | Grid (+ GridColumn, GridGroupColumn) | `/java-ui-definition/components/grid/` | `/components/listings-and-data/grid` | — | BATCH 1 |
| C097 | Listings & data | `listing` | Listing | `/java-user-manual/build/listing/` | `/components/listings-and-data/listing` | — | HOLD (design review) |
| C098 | Listings & data | `tree-grid` | Tree grid | `/java-ui-definition/components/tree-grid/` | `/components/listings-and-data/grid (Java tree) + /behaviour/listings/grid-layouts` | — |  |
| C099 | Listings & data | `virtual-list` | VirtualList | `/java-ui-definition/components/virtual-list/` | `/components/listings-and-data/virtual-list` | — |  |
| C100 | Listings & data | `task-queue` | TaskQueue | `/ux-patterns/task-queue/` | `/components/listings-and-data/task-queue` | — |  |
| C101 | Listings & data | `resource-grid` | ResourceGrid | `/ux-patterns/resource-grid/` | `/components/listings-and-data/resource-grid` | — |  |
| C102 | Listings & data | `drop-zone` | DropZone | `/ux-patterns/drag-to-a-destination/` | `/components/listings-and-data/drop-zone` | — |  |
| C103 | Listings & data | `record-merge` | RecordMerge | `/ux-patterns/record-merge/` | `/components/listings-and-data/record-merge` | — |  |
| C104 | Interactive widgets | `add-on-picker` | AddOnPicker | `/ux-patterns/addon-picker/` | `/components/interactive-widgets/pickers` | 3.2.0 busy button |  |
| C105 | Interactive widgets | `payment-picker` | PaymentPicker | `/ux-patterns/payment-picker/` | `/components/interactive-widgets/pickers` | 3.2.0 busy button |  |
| C106 | Interactive widgets | `chat` | Chat (+ MessageInput, MessageList) | `/ai/` | `/components/interactive-widgets/chat` | 3.2.0 busy button |  |
| C107 | Interactive widgets | `form-editor` | FormEditor | `/java-ui-definition/component-catalogue/` | `/components/interactive-widgets/form-editor` | 3.2.0 busy button |  |
| C108 | Interactive widgets | `workflow` | Workflow | `/java-ui-definition/component-catalogue/` | `/components/interactive-widgets/form-editor` | 3.2.0 busy button |  |
| C109 | Composition & plumbing | `partial` | Partial | `/define/yaml/partials/` | `/components/composition/partial` | — |  |
| C110 | Composition & plumbing | `component-ref` | ComponentRef | `/java-ui-definition/component-catalogue/` | `/components/composition/partial` | — |  |
| C111 | Composition & plumbing | `custom-component` | CustomComponent | `/java-ui-definition/custom-components/` | `/components/composition/element` | — |  |
| C112 | Composition & plumbing | `element` | Element | `/java-ui-definition/components/element/` | `/components/composition/element` | — |  |
| C113 | Composition & plumbing | `embedded-view` | EmbeddedView | `/java-ui-definition/component-catalogue/` | `/components/composition/embedded-view` | — |  |
| C114 | Composition & plumbing | `micro-frontend` | MicroFrontend | `/java-ui-definition/components/micro-frontend/` | `/components/composition/micro-frontend` | — | existing: deep dive 14 Federation + N-min 8 Architectures (its doc page embeds one) |
| C115 | Composition & plumbing | `content-slot` | ContentSlot (+ Slotted) | `/java-ui-definition/components/content-slot/` | `/components/composition/content-slot` | — |  |
| C116 | Composition & plumbing | `future-component` | FutureComponent | `/java-ui-definition/component-catalogue/` | `/components/composition/embedded-view` | — |  |
| C117 | Composition & plumbing | `app-shell` | AppShell | `/concepts/app-shell-and-menus/` | `/components/composition/app-shell` | — | HOLD (design review) |
| C118 | Composition & plumbing | `state` | State (+ AppData, AppState, Data) | `/concepts/state-and-triggers/` | `/components/composition/state` | — |  |
| C119 | NEW | `live-component` | The live (server-pushed) component | `(new page, 3.3)` | `(new Explorer entry, 3.3)` | 3.3 | new feature: docs + own video |

## Family T — page templates (30 videos)

| # | Slug | Title | Embeds on (doc) | Filmed on | Needs | Notes / existing coverage |
|---|---|---|---|---|---|---|
| T01 | `dashboard` | Dashboard (DashboardLandingPage, the Dashboard archetype) | `/ux-patterns/dashboard/` | `/page-templates/templates/dashboard-landing-page + /archetypes/overview/dashboard` | — | N-min 5 Page templates (montage) |
| T02 | `welcome-page` | Welcome page | `/ux-patterns/welcome-page/` | `/page-templates/templates/welcome-page + /archetypes/overview/welcome` | — | N-min 5 (montage) |
| T03 | `hero-search` | Hero search | `/ux-patterns/hero-search/` | `/page-templates/templates/hero-search-page + /archetypes/overview/hero-search` | — | N-min 5 (montage) |
| T04 | `general-overview` | General overview | `/ux-patterns/general-overview/` | `/page-templates/templates/general-overview-page + /archetypes/records/general-overview` | — | N-min 5 (montage) |
| T05 | `item-overview` | Item overview | `/ux-patterns/item-overview/` | `/page-templates/templates/item-overview-page + /archetypes/records/item-overview` | — |  |
| T06 | `collection-detail` | Collection–detail (one listing, as a list or a tree) | `/ux-patterns/collection-detail/` | `/page-templates/templates/collection-detail-page + /archetypes/collections/collection-detail` | — | N-min 5 (montage) |
| T07 | `data-management` | Data management | `/ux-patterns/data-management/` | `/page-templates/templates/data-management-page + /archetypes/collections/data-management` | — |  |
| T08 | `foldout` | Foldout | `/ux-patterns/foldout/` | `/page-templates/templates/foldout-page + /archetypes/records/foldout` | — | N-min 5 (montage) |
| T09 | `guided-process` | Guided process (wizard page) | `/ux-patterns/wizard/` | `/page-templates/templates/guided-process-page + /archetypes/processes/wizard` | 3.2.0 busy button | deep dive 12 Wizards |
| T10 | `import-wizard` | Guided import (ImportWizard) | `/ux-patterns/guided-import/` | `/archetypes/processes/import-wizard` | 3.2.0 busy button |  |
| T11 | `advanced-create-edit` | Advanced create & edit | `/ux-patterns/advanced-create-and-edit/` | `/page-templates/templates/advanced-create-edit-page` | 3.2.0 busy button |  |
| T12 | `message-page` | Message page | `/ux-patterns/message-page/` | `/page-templates/templates/message-page` | — |  |
| T13 | `multimedia-content` | Multimedia content | `/ux-patterns/multimedia-content/` | `/page-templates/templates/multimedia-content-page` | — |  |
| T14 | `auto-crud` | AutoCrud: a record becomes a CRUD | `/ux-patterns/create-and-edit/` | `/archetypes/collections/auto-crud` | 3.2.0 busy button | N-min 2 + deep dive 7 CRUD |
| T15 | `crud` | Crud with your own store (full control) | `/java-user-manual/build/full-control-crud-orchestrator/` | `/archetypes/collections/crud` | 3.2.0 busy button | deep dive 7 CRUD (partly) |
| T16 | `smart-search-page` | Smart search page | `/ux-patterns/smart-search/` | `/archetypes/collections/smart-search-page` | — |  |
| T17 | `todo-list` | To-do list | `/ux-patterns/to-do-list/` | `/archetypes/collections/todo-list` | 3.2.0 busy button |  |
| T18 | `calendar-page` | Calendar page | `/ux-patterns/calendar/` | `/archetypes/collections/calendar-page` | — | N-min 5 (montage) |
| T19 | `editable-view` | Editable view | `/java-user-manual/build/editable-view/` | `/archetypes/records/editable-view` | 3.2.0 busy button |  |
| T20 | `gantt-page` | Gantt page | `/ux-patterns/gantt/` | `/archetypes/records/gantt-page` | — | N-min 5 (montage) |
| T21 | `master-detail` | Master–detail view | `/java-user-manual/build/master-detail-view/` | `/behaviour/communication/master-detail` | — |  |
| T22 | `tree-crud` | Tree CRUD | `/ux-patterns/tree-crud/` | `/behaviour/listings/grid-layouts (tree)` | 3.2.0 busy button |  |
| T23 | `split-view` | Split view | `/ux-patterns/split-view/` | `/components/layout/split-and-master-detail` | — |  |
| T24 | `workspace` | Workspace | `/ux-patterns/workspace/` | `demo/demo-field-service` | — |  |
| T25 | `task-centric` | Task-centric pages and task queues | `/ux-patterns/task-centric/` | `/components/listings-and-data/task-queue` | 3.2.0 busy button |  |
| T26 | `front-office` | Front office (public-facing pages) | `/ux-patterns/front-office/` | `demo/demo-front-office` | — |  |
| T27 | `command-center-page` | Command center (chromeless apps) | `/ux-patterns/command-center/` | `/behaviour/navigation/chromeless` | — |  |
| T28 | `app-shells` | App shells: menu on top / left, hamburger, sections, tiles, tabs, rail | `/concepts/app-shell-and-menus/` | `/behaviour/navigation/shell-variants` | — |  |
| T29 | `message-and-not-found` | Not-found and error pages | `/ux-patterns/not-found/` | `/behaviour/navigation/not-found + /behaviour/resilience-a11y/error-boundary` | — |  |
| T30 | `redwood-page-templates` | Redwood page templates (Redwood / VB series only) | `/ux-patterns/redwood-page-templates/` | `demo/demo-redwood-showcase` | — | renderer-specific: only in the Redwood / VB series |

## Family F — features (167 videos)

Explorer-backed features first (in the Explorer's menu order), then the features that live outside the Explorer (security providers, deployment, backends, AI, tooling, native). The field-type entries of the Explorer's *Forms* group are component videos (family C), not repeated here.

| # | Group | Slug | Title | Embeds on (doc) | Filmed on | Needs | Notes / existing coverage |
|---|---|---|---|---|---|---|---|
| F001 | Forms | `validation` | Validation (client + server) | `/java-user-manual/concepts/validation/` | `/behaviour/forms/validation` | 3.2.0 busy button | deep dive 5 Validation |
| F002 | Forms | `rules` | Rules (hidden, disabled, required) | `/java-user-manual/advanced/rules/` | `/behaviour/forms/rules` | — |  |
| F003 | Forms | `dependent-fields` | Dependent fields | `/concepts/state-and-triggers/` | `/behaviour/forms/dependent-fields` | — |  |
| F004 | Forms | `autosave` | Autosave | `/ux-patterns/autosave/` | `/behaviour/forms/autosave` | 3.2.0 busy button |  |
| F005 | Forms | `unsaved-changes` | Unsaved-changes guard | `/ux-patterns/partial-forms/` | `/behaviour/forms/unsaved-changes` | — |  |
| F006 | Forms | `semantic-annotations` | Semantic (composed) annotations | `/java-ui-definition/annotations/semantic-annotations/` | `/behaviour/forms/semantic-annotations` | — |  |
| F007 | Forms | `interpolation` | Interpolation in labels and titles | `/java-ui-definition/` | `/behaviour/forms/interpolation` | — |  |
| F008 | Form layout | `sections` | Sections | `/java-ui-definition/forms/` | `/behaviour/form-layout/sections` | — | deep dive 11 Layout |
| F009 | Form layout | `zones` | Zones (multi-column layouts) | `/java-ui-definition/forms/` | `/behaviour/form-layout/zones` | — | deep dive 11 Layout |
| F010 | Form layout | `toc` | Sections index & pinned sections | `/ux-patterns/sections-index/` | `/behaviour/form-layout/toc` | — |  |
| F011 | Form layout | `tabs` | Tabs (open, shortcut) | `/java-ui-definition/forms/` | `/behaviour/form-layout/tabs` | — |  |
| F012 | Form layout | `column-inference` | Column count & labels aside | `/java-ui-definition/forms/` | `/behaviour/form-layout/column-inference` | — |  |
| F013 | Form layout | `auto-layout` | Layout inference (@AutoLayout) | `/ux-patterns/layout-inference/` | `/behaviour/form-layout/auto-layout` | — | deep dive 11 Layout |
| F014 | Form layout | `auto-page` | Page-level inference (@AutoPage) | `/ux-patterns/layout-inference/` | `/behaviour/form-layout/auto-page` | — |  |
| F015 | Form layout | `separators-text-sizes` | Separators & text sizes | `/java-ui-definition/` | `/behaviour/form-layout/separators-text-sizes` | — |  |
| F016 | Form layout | `compact` | High density (@Compact) | `/ux-patterns/high-density/` | `/behaviour/form-layout/compact` | — |  |
| F017 | Form layout | `page-width` | Page width & page types | `/ux-patterns/page-templates/` | `/behaviour/form-layout/page-width` | — |  |
| F018 | Form layout | `page-header` | The page header | `/ux-patterns/page-templates/` | `/behaviour/form-layout/page-header` | — |  |
| F019 | Form layout | `banners` | Page banners | `/java-ui-definition/` | `/behaviour/form-layout/banners` | — |  |
| F020 | Actions & commands | `action-annotations` | @Toolbar, @Button and @Action | `/java-ui-definition/actions/` | `/behaviour/actions/action-annotations` | 3.2.0 busy button | deep dive 1 Actions |
| F021 | Actions & commands | `confirmations` | Confirmations | `/java-ui-definition/actions/` | `/behaviour/actions/confirmations` | 3.2.0 busy button |  |
| F022 | Actions & commands | `shortcuts` | Keyboard shortcuts | `/ux-patterns/keyboard-shortcuts/` | `/behaviour/actions/shortcuts` | — |  |
| F023 | Actions & commands | `access-keys` | Access keys mode | `/ux-patterns/keyboard-shortcuts/` | `/behaviour/actions/access-keys` | — |  |
| F024 | Actions & commands | `fabs` | Floating action buttons | `/java-ui-definition/` | `/behaviour/actions/fabs` | 3.2.0 busy button |  |
| F025 | Actions & commands | `commands` | Navigate, window title, announce | `/java-user-manual/concepts/fluent-components/fluent-commands/` | `/behaviour/actions/commands` | 3.2.0 busy button |  |
| F026 | Actions & commands | `messages` | Messages & undo | `/ux-patterns/notifications/` | `/behaviour/actions/messages` | 3.2.0 busy button |  |
| F027 | Actions & commands | `action-banners` | Banners from actions | `/java-ui-definition/` | `/behaviour/actions/action-banners` | 3.2.0 busy button |  |
| F028 | Actions & commands | `return-state` | Returning State or Data | `/java-ui-definition/` | `/behaviour/actions/return-state` | 3.2.0 busy button |  |
| F029 | Actions & commands | `run-js` | RunJS (off by default) | `/java-ui-definition/` | `/behaviour/actions/run-js` | 3.2.0 busy button |  |
| F030 | Actions & commands | `timeouts-retries` | Timeouts & idempotent retries | `/ux-patterns/slow-connections/` | `/behaviour/actions/timeouts-retries` | 3.2.0 busy button |  |
| F031 | Actions & commands | `long-tasks` | Long tasks (streamed progress) | `/ux-patterns/long-running-jobs/` | `/behaviour/actions/long-tasks` | 3.2.0 busy button | deep dive 3 Streaming with SSE |
| F032 | Actions & commands | `fluent-handlers` | Fluent buttons with handlers | `/java-ui-definition/` | `/behaviour/actions/fluent-handlers` | 3.2.0 busy button |  |
| F033 | Actions & commands | `action-panel-dispatch` | Action panel ("I want to…") | `/ux-patterns/action-panel/` | `/behaviour/actions/action-panel-dispatch` | 3.2.0 busy button |  |
| F034 | Navigation & routing | `route-params` | Route parameters & precedence | `/concepts/routes-and-mounts/` | `/behaviour/navigation/route-params` | — | deep dive 9 Routes |
| F035 | Navigation & routing | `deep-links` | Deep links & back / forward | `/concepts/routes-and-mounts/` | `/behaviour/navigation/deep-links` | — | deep dive 9 Routes |
| F036 | Navigation & routing | `row-route` | Row route (the way into a record) | `/concepts/routes-and-mounts/` | `/behaviour/navigation/row-route` | — |  |
| F037 | Navigation & routing | `peer-nav` | Peer navigation (previous / next) | `/ux-patterns/page-templates/` | `/behaviour/navigation/peer-nav` | — |  |
| F038 | Navigation & routing | `breadcrumb-trail` | Breadcrumbs | `/java-user-manual/advanced/breadcrumbs/` | `/behaviour/navigation/breadcrumb-trail` | — |  |
| F039 | Navigation & routing | `card-menus` | Card menus & rule leaves | `/java-user-manual/build/navigation-and-menus/` | `/behaviour/navigation/card-menus` | — |  |
| F040 | Navigation & routing | `shell-variants` | App shell variants | `/concepts/app-shell-and-menus/` | `/behaviour/navigation/shell-variants` | — |  |
| F041 | Navigation & routing | `chromeless` | Chromeless apps & the command center | `/ux-patterns/command-center/` | `/behaviour/navigation/chromeless` | — |  |
| F042 | Navigation & routing | `home-routes` | Home routes | `/concepts/routes-and-mounts/` | `/behaviour/navigation/home-routes` | — |  |
| F043 | Navigation & routing | `menus-in-code` | Menus and routes in code | `/java-user-manual/build/navigation-and-menus/` | `/behaviour/navigation/menus-in-code` | — |  |
| F044 | Navigation & routing | `not-found` | Not-found pages | `/ux-patterns/not-found/` | `/behaviour/navigation/not-found` | — |  |
| F045 | Listings & CRUD | `search-filters` | Search, filters (incl. date/number ranges), sorting & paging | `/ux-patterns/filters-and-listing/` | `/behaviour/listings/search-filters` | — | deep dive 6 Listings |
| F046 | Listings & CRUD | `saved-views` | Saved views & column chooser | `/ux-patterns/saved-views/` | `/behaviour/listings/saved-views` | — |  |
| F047 | Listings & CRUD | `totals-grouping` | Totals and grouping | `/ux-patterns/aggregates/` | `/behaviour/listings/totals-grouping` | — |  |
| F048 | Listings & CRUD | `inline-editing` | Inline editing on a CRUD listing | `/ux-patterns/inline-crud-editing/` | `/behaviour/listings/inline-editing` | 3.2.0 busy button |  |
| F049 | Listings & CRUD | `bulk-actions` | Bulk actions on selected rows | `/ux-patterns/bulk-actions/` | `/behaviour/listings/bulk-actions` | 3.2.0 busy button |  |
| F050 | Listings & CRUD | `drag-rows` | Drag rows to a drop zone | `/ux-patterns/drag-to-a-destination/` | `/behaviour/listings/drag-rows` | — |  |
| F051 | Listings & CRUD | `edit-in-drawer` | Edit in a drawer, save and next | `/ux-patterns/drawer/` | `/behaviour/listings/edit-in-drawer` | 3.2.0 busy button |  |
| F052 | Listings & CRUD | `optimistic-locking` | Optimistic locking | `/ux-patterns/optimistic-locking/` | `/behaviour/listings/optimistic-locking` | 3.2.0 busy button |  |
| F053 | Listings & CRUD | `export` | Exports (CSV, Excel) | `/java-ui-definition/` | `/behaviour/listings/export` | 3.2.0 busy button |  |
| F054 | Listings & CRUD | `capability-listings` | Capability listings & whole-row click | `/java-user-manual/build/capability-listings/` | `/behaviour/listings/capability-listings` | — | deep dive 6 Listings |
| F055 | Listings & CRUD | `grid-layouts` | Listing layouts | `/java-user-manual/build/listing-layout/` | `/behaviour/listings/grid-layouts` | — |  |
| F056 | Listings & CRUD | `crud-labels` | CRUD button labels and @Not* subtraction | `/java-user-manual/build/customizing-crud-and-listings/` | `/behaviour/listings/crud-labels` | — |  |
| F057 | Listings & CRUD | `audit-history` | Audit history and version diff | `/ux-patterns/audit-diff/` | `/behaviour/listings/audit-history` | — |  |
| F058 | Listings & CRUD | `column-widths` | Column widths | `/java-ui-definition/` | `/behaviour/listings/column-widths` | — |  |
| F059 | Listings & CRUD | `rest-listing` | A listing over a REST source | `/concepts/data-sources/` | `/behaviour/listings/rest-listing` | — |  |
| F060 | Overlays | `dialogs` | Dialogs and confirmations | `/java-ui-definition/components/dialog/` | `/behaviour/overlays/dialogs` | 3.2.0 busy button |  |
| F061 | Overlays | `drawers` | Drawers — general, bottom, modeless | `/ux-patterns/drawer/` | `/behaviour/overlays/drawers` | — |  |
| F062 | Overlays | `close-with-result` | Close with a result, nested overlays | `/ux-patterns/drawer/` | `/behaviour/overlays/close-with-result` | 3.2.0 busy button |  |
| F063 | Component communication | `event-bus` | Event bus — dispatchEvent and @SubscribeTo scopes | `/ux-patterns/component-communication/` | `/behaviour/communication/event-bus` | 3.2.0 busy button |  |
| F064 | Component communication | `master-detail` | Row selection driving a self-reloading island | `/ux-patterns/component-communication/` | `/behaviour/communication/master-detail` | — |  |
| F065 | Component communication | `embedded-orchestrators` | Embedded orchestrators | `/java-ui-definition/` | `/behaviour/communication/embedded-orchestrators` | — |  |
| F066 | Component communication | `component-adapters` | Component adapters | `/java-ui-definition/interfaces/component-adapter/` | `/behaviour/communication/component-adapters` | — |  |
| F067 | App-level | `app-context` | App context selectors | `/ux-patterns/app-context/` | `/behaviour/app/app-context` | — |  |
| F068 | App-level | `header-actions` | App header actions | `/ux-patterns/app-context/` | `/behaviour/app/header-actions` | — |  |
| F069 | App-level | `inbox-and-tasks` | Notification inbox & background work | `/ux-patterns/notification-inbox/` | `/behaviour/app/inbox-and-tasks` | — |  |
| F070 | App-level | `global-search` | Global search (⌘K) | `/ux-patterns/global-search/` | `/behaviour/app/global-search` | — |  |
| F071 | App-level | `command-center` | Command center | `/ux-patterns/command-center/` | `/behaviour/app/command-center` | — |  |
| F072 | App-level | `live-header-values` | Live header values | `/ux-patterns/live-header-values/` | `/behaviour/app/live-header-values` | 3.3 (re-check: live component) |  |
| F073 | App-level | `idle-session` | Idle-session warning | `/ux-patterns/idle-session/` | `/behaviour/app/idle-session` | — |  |
| F074 | App-level | `app-shortcuts` | App shortcuts & quick launch | `/ux-patterns/app-shortcuts/` | `/behaviour/app/app-shortcuts` | — |  |
| F075 | App-level | `theme-toggle` | Dark / light theme toggle | `/java-ui-definition/` | `/behaviour/app/theme-toggle` | — | Aura video (dark mode) |
| F076 | App-level | `i18n` | Translations (en / es) | `/define/yaml/translations/` | `/behaviour/app/i18n` | — | deep dive 15 Internationalisation |
| F077 | App-level | `permissions` | Permissions (role switcher) | `/define/yaml/permissions/` | `/behaviour/app/permissions` | — | deep dive 10 Security + N-min 7 |
| F078 | App-level | `session-expiry` | Session expiry (401 → retry) | `/ux-patterns/session-expiry/` | `/behaviour/app/session-expiry` | — |  |
| F079 | Data & sources (YAML) | `rest-sources` | REST source catalogue | `/concepts/data-sources/` | `/behaviour/data/rest-sources` | — | deep dive 8 REST sources |
| F080 | Data & sources (YAML) | `proxy-secrets` | Proxied sources and ${secret.X} | `/concepts/data-sources/` | `/behaviour/data/proxy-secrets` | — |  |
| F081 | Data & sources (YAML) | `sample-data` | Sample data mode | `/concepts/data-sources/` | `/behaviour/data/sample-data` | — |  |
| F082 | Data & sources (YAML) | `environments` | Environments overlay | `/deploy/environments/` | `/behaviour/data/environments` | — |  |
| F083 | Data & sources (YAML) | `rest-actions` | Writing from YAML (restAction) | `/concepts/action-catalogue/` | `/behaviour/data/rest-actions` | 3.2.0 busy button |  |
| F084 | Data & sources (YAML) | `action-catalogue` | Action catalogue | `/concepts/action-catalogue/` | `/behaviour/data/action-catalogue` | 3.2.0 busy button |  |
| F085 | Data & sources (YAML) | `field-type-catalogue` | Field types catalogue | `/java-ui-definition/` | `/behaviour/data/field-type-catalogue` | — |  |
| F086 | Data & sources (YAML) | `partials` | YAML partials | `/define/yaml/partials/` | `/behaviour/data/partials` | — |  |
| F087 | Data & sources (YAML) | `route-scopes` | Route scopes: state / appState / data / appData | `/concepts/routes-and-mounts/` | `/behaviour/data/route-scopes` | — | deep dive 2 App state and app data |
| F088 | Wizards | `branching` | Branching wizards | `/ux-patterns/wizard/` | `/behaviour/wizards/branching` | 3.2.0 busy button | deep dive 12 Wizards |
| F089 | Wizards | `progress-styles` | Wizard progress styles | `/ux-patterns/wizard/` | `/behaviour/wizards/progress-styles` | — | deep dive 12 Wizards |
| F090 | Wizards | `drafts` | Wizard drafts and resume | `/ux-patterns/wizard/` | `/behaviour/wizards/drafts` | 3.2.0 busy button |  |
| F091 | Wizards | `skippable-steps` | Skippable steps and beforeStepNavigate | `/ux-patterns/wizard/` | `/behaviour/wizards/skippable-steps` | 3.2.0 busy button |  |
| F092 | Wizards | `cross-step-state` | Cross-step state | `/ux-patterns/wizard/` | `/behaviour/wizards/cross-step-state` | 3.2.0 busy button |  |
| F093 | Resilience & accessibility | `pending-indicator` | Pending indicator, no double submit, retries | `/ux-patterns/slow-connections/` | `/behaviour/resilience-a11y/pending-indicator` | 3.2.0 busy button | N-min 10 Robust by default |
| F094 | Resilience & accessibility | `offline-banner` | Offline banner and reconnection | `/ux-patterns/slow-connections/` | `/behaviour/resilience-a11y/offline-banner` | — | N-min 10 + offline videos |
| F095 | Resilience & accessibility | `skeleton-loading` | Skeleton while a route loads | `/ux-patterns/slow-connections/` | `/behaviour/resilience-a11y/skeleton-loading` | — | N-min 10 |
| F096 | Resilience & accessibility | `focus-on-errors` | Focus moves to the first invalid field | `/ux-patterns/accessibility/` | `/behaviour/resilience-a11y/focus-on-errors` | 3.2.0 busy button |  |
| F097 | Resilience & accessibility | `live-regions` | Live-region announcements | `/ux-patterns/accessibility/` | `/behaviour/resilience-a11y/live-regions` | — |  |
| F098 | Resilience & accessibility | `skip-link` | Skip link and main landmark | `/ux-patterns/accessibility/` | `/behaviour/resilience-a11y/skip-link` | — |  |
| F099 | Resilience & accessibility | `error-boundary` | Error boundary | `/java-ui-definition/` | `/behaviour/resilience-a11y/error-boundary` | — |  |
| F100 | Distributed: mounts | `several-mounts` | Several mounts in one app | `/concepts/routes-and-mounts/` | `/distributed/mounts/several-mounts` | — |  |
| F101 | Distributed: mounts | `ui-modules` | In-process UI modules (mateu.ui.modules) | `/java-user-manual/build/using-external-mateu-uis/` | `/distributed/mounts/ui-modules` | — |  |
| F102 | Distributed: mounts | `static-bundle` | Static bundles (no backend) | `/deploy/static-ui/` | `/distributed/mounts/static-bundle` | — | N-min 3 No code at all + CDN video |
| F103 | Distributed: federation | `remote-menu` | RemoteMenu federation & deep links | `/java-user-manual/build/using-external-mateu-uis/` | `/distributed/federation/remote-menu` | — | deep dive 14 Federation + N-min 8 |
| F104 | Distributed: federation | `remote-element-imports` | Remote Element imports (CORS) | `/java-user-manual/build/using-external-mateu-uis/` | `/distributed/federation/remote-element-imports` | — |  |
| F105 | Distributed: federation | `static-remote` | A static-bundle remote in the shell | `/java-user-manual/build/using-external-mateu-uis/` | `/distributed/federation/static-remote` | — |  |
| F106 | Distributed: federation | `cross-backend` | A Python remote in the same shell | `/reference/parity/` | `/distributed/federation/cross-backend` | — | N-min 6 One wire, three languages |
| F107 | Distributed: federation | `route-collisions` | Route collisions between remotes | `/java-user-manual/build/using-external-mateu-uis/` | `/distributed/federation/route-collisions` | — |  |
| F108 | Distributed: micro frontends | `client-vs-server` | MicroFrontend — CLIENT vs SERVER resolution | `/java-ui-definition/components/micro-frontend/` | `/distributed/microfrontends/client-vs-server` | — | N-min 8 Architectures |
| F109 | Distributed: micro frontends | `embedded-chrome` | Embedded chrome — NONE / COMPACT / PAGE | `/java-ui-definition/components/micro-frontend/` | `/distributed/microfrontends/embedded-chrome` | — |  |
| F110 | Distributed: micro frontends | `fragment-cache` | Fragment cache (varyBy) | `/java-ui-definition/components/micro-frontend/` | `/distributed/microfrontends/fragment-cache` | — |  |
| F111 | Distributed: micro frontends | `content-slots` | @ContentSlot with fallback | `/java-ui-definition/components/content-slot/` | `/distributed/microfrontends/content-slots` | — |  |
| F112 | Distributed: identity & versions | `version-skew` | Version skew (X-Mateu-Build) | `/deploy/versions-across-teams/` | `/distributed/operations/version-skew` | — | N-min 14 Versions |
| F113 | Distributed: identity & versions | `identity-across-remotes` | Identity across remotes | `/java-user-manual/build/using-external-mateu-uis/` | `/distributed/operations/identity-across-remotes` | — |  |
| F114 | Distributed: identity & versions | `credential-scope` | Credential scope | `/java-user-manual/build/using-external-mateu-uis/` | `/distributed/operations/credential-scope` | — |  |
| F115 | Security & sign-in | `sign-in-providers` | Sign-in providers: redirect (GitHub…), OIDC (Keycloak), your framework | `/deploy/sign-in/` | `demo/demo-sign-in` | — | N-min 7 Identity (GitHub + Keycloak) |
| F116 | Security & sign-in | `bff-token-storage` | Token storage: memory token and the BFF provider (3.1) | `/java-user-manual/advanced/token-storage/` | `demo/demo-sign-in (bff profile)` | — |  |
| F117 | Security & sign-in | `step-up` | Step-up authentication for sensitive actions | `/java-user-manual/advanced/step-up/` | `demo/demo-sign-in` | 3.2.0 busy button |  |
| F118 | Security & sign-in | `server-side-security` | @EyesOnly / @ReadOnlyUnless and server-side refusals | `/java-user-manual/advanced/security/` | `/behaviour/app/permissions` | — | deep dive 10 Security |
| F119 | Security & sign-in | `yaml-permissions` | Permissions in YAML (access keys) | `/define/yaml/permissions/` | `/behaviour/app/permissions` | — |  |
| F120 | Uploads & files | `file-uploads` | File uploads end to end (size limits, storage, under a path prefix) | `/java-ui-definition/file-uploads/` | `/behaviour/forms/capture-and-images` | — |  |
| F121 | Uploads & files | `printing-documents` | Printing and documents (PDF) | `/ux-patterns/documents-and-printing/` | `demo/demo-admin-panel` | 3.2.0 busy button |  |
| F122 | Listings | `listing-exporters` | Excel / PDF exports with ListingExporter | `/java-user-manual/build/customizing-crud-and-listings/` | `/behaviour/listings/export` | 3.2.0 busy button |  |
| F123 | Themes & branding | `branding-tokens` | Branding and design tokens (accent strip, logo, colours) | `/design-systems/branding-and-design-tokens/` | `demo/demo-space` | — |  |
| F124 | Themes & branding | `dark-mode` | Dark mode and the colour-scheme toggle | `/ux-patterns/color-scheme/` | `/behaviour/app/theme-toggle` | — | Aura video (dark) |
| F125 | Themes & branding | `renderers-overview` | Renderers: one dependency changes the design system | `/design-systems/` | `demo/demo-space` | — | N-min 4 + Five design systems |
| F126 | Themes & branding | `bring-your-own-ds` | Bring your own design system (renderer contract) | `/design-systems/bring-your-own-design-system/` | `design-systems/renderer-contract` | — |  |
| F127 | i18n | `yaml-translations` | Translations in YAML and multilingual fields | `/define/yaml/translations/` | `/behaviour/app/i18n` | — | deep dive 15 (Java side) |
| F128 | Deployment modes | `static-ui-cdn` | Static UI and the renderer on a CDN | `/deploy/renderer-on-a-cdn/` | `demo/demo-static-bundle` | — | CDN video (native-demo ch03) |
| F129 | Deployment modes | `native-image` | Native image (GraalVM) and scale to zero | `/deploy/native-image/` | `demo/demo-native-cloud-run` | — | Cloud Run video (native-demo ch01) |
| F130 | Deployment modes | `under-a-path-prefix` | Under a path prefix / behind a proxy | `/deploy/under-a-path-prefix/` | `demo/demo-explorer` | — |  |
| F131 | Deployment modes | `install-as-app` | Install as an app (PWA) and push notifications | `/deploy/install-as-app/` | `demo/demo-explorer` | — |  |
| F132 | Deployment modes | `offline-web` | Offline on the web and the desktop | `/deploy/offline-on-the-web/` | `native/offline-walkthrough` | — | Offline videos (native-demo ch05, ch06) |
| F133 | Deployment modes | `white-label` | White-label phone and desktop apps | `/native/white-label/` | `-` | — | N-min 11 |
| F134 | Deployment modes | `local-tool` | A local tool (desktop, no server) | `/deploy/local-tool/` | `demo/demo-local-tool` | — |  |
| F135 | Deployment modes | `observability` | Observability: OpenTelemetry spans, client error log | `/deploy/observability/` | `demo/demo-explorer` | — | N-min 10 (partly) |
| F136 | Backends | `backend-spring-mvc` | Spring MVC | `/java-create-your-project/springboot-mvc/` | `demo/demo-vaadin-mvc` | — | framework clip |
| F137 | Backends | `backend-webflux` | Spring WebFlux | `/java-create-your-project/springboot-webflux/` | `demo/demo-vaadin-webflux` | — | framework clip |
| F138 | Backends | `backend-quarkus` | Quarkus | `/java-create-your-project/quarkus/` | `demo/demo-vaadin-quarkus` | — | framework clip |
| F139 | Backends | `backend-micronaut` | Micronaut | `/java-create-your-project/micronaut/` | `demo/demo-vaadin-micronaut` | — | framework clip (on Redwood) + OCI video |
| F140 | Backends | `backend-helidon` | Helidon MP | `/java-create-your-project/helidon/` | `demo/demo-vaadin-helidon-mp` | — | framework clip (on Redwood) |
| F141 | Backends | `backend-kotlin` | Kotlin | `/kotlin-user-manual/` | `demo/demo-vaadin-kotlin-mvc` | — |  |
| F142 | Backends | `backend-dotnet` | .NET (C#) | `/csharp-user-manual/` | `starters/dotnet` | — | deep dive 16 |
| F143 | Backends | `backend-python` | Python | `/python-user-manual/` | `starters/python` | — | deep dive 17 |
| F144 | Backends | `backend-typescript` | TypeScript | `/typescript-user-manual/` | `starters (ts)` | — |  |
| F145 | Backends | `backend-yaml` | YAML only, and the visual editor | `/define/yaml/quickstart/` | `demo/demo-starwars` | — | N-min 3 No code at all |
| F146 | Backends | `from-openapi` | A UI from an OpenAPI spec | `/define/yaml/from-openapi/` | `demo/demo-openapi` | — |  |
| F147 | AI & agents | `mcp-agent-operability` | Agent operability over MCP (describe, operate, author) | `/reference/agent-operability/` | `demo/demo-explorer (MCP on)` | — | N-min 9 AI-ready |
| F148 | AI & agents | `chat-panel` | The chat panel: prompt → generated screen | `/build-uis-with-ai/` | `frontend/promo (record-chat)` | — | promo videos (explainer/teaser) |
| F149 | AI & agents | `ai-skills` | Building UIs with an AI assistant (skills, references) | `/ai-assistant-reference/` | `-` | — |  |
| F150 | Tooling | `ide-plugins` | IDE plugins: IntelliJ and VS Code (preview, visual editor) | `/native/ide-tooling/` | `frontend/app/intellij-plugin` | — |  |
| F151 | Tooling | `visual-editor` | The visual editor | `/define/yaml/visual-editor/` | `demo/demo-app-definition` | — | N-min 3 (partly) |
| F152 | Tooling | `figma` | From Figma to YAML, Mateu Publish | `/design-systems/figma/` | `-` | — | N-min 12 |
| F153 | Tooling | `live-reload` | Live reload while you code | `/java-user-manual/build/live-reload/` | `demo/demo-explorer` | — |  |
| F154 | Tooling | `testing-uis` | Testing your UIs | `/quality/testing-your-uis/` | `-` | — | deep dive 13 |
| F155 | Native | `mateu-app` | The Mateu app (phone hub) | `/native/mateu-app/` | `-` | — | N-min 15 |
| F156 | Native | `desktop-app` | The Mateu desktop app | `/native/desktop-app/` | `-` | — | N-min 16 |
| F157 | Native | `react-native` | React Native renderer | `/native/react-native/` | `demo/demo-explorer` | — |  |
| F158 | Native | `offline-forms` | Offline forms and the sync protocol | `/native/offline-forms/` | `native/offline-walkthrough` | — | Offline videos (partly) |
| F159 | Architecture | `oracle-vb` | Inside Oracle Visual Builder | `/design-systems/oracle-redwood/` | `demo/demo-vb` | — | N-min 13; in the Redwood / VB series |
| F160 | Architecture | `versions-across-teams` | Versions across teams | `/deploy/versions-across-teams/` | `/distributed/operations/version-skew` | — | N-min 14 |
| F161 | Architecture | `escape-hatch` | Escaping the framework: custom web components, Element, RunJS | `/java-user-manual/advanced/escaping-the-framework/` | `/components/composition/element` | — |  |
| F162 | Architecture | `audit` | Audit trail | `/java-user-manual/advanced/audit/` | `/behaviour/listings/audit-history` | — |  |
| F163 | NEW | `busy-button` | The busy button (spinner + busy label, screen stays usable) | `/ux-patterns/slow-connections/` | `/behaviour/resilience-a11y/busy-button` | 3.2.0 | new feature: own video (owner 2026-12-21) |
| F164 | NEW | `live-component` | Live (server-pushed) updates | `(new page, 3.3)` | `(new Explorer entry, 3.3)` | 3.3 | new feature: own video |
| F165 | Security | `how-mateu-is-built-securely` | How Mateu is built securely (SDL, STRIDE, CI checks, NIST SSDF map: done / next) | `/reference/secure-development-lifecycle/` | `-` (no app) | — | new (owner 2026-12-22) |
| F166 | Security | `reporting-a-vulnerability` | Reporting a vulnerability, and how advisories work | `/reference/secure-development-lifecycle/` | `-` (no app) | — | new (owner 2026-12-22) |
| F167 | Security | `verifying-a-release` | Verifying what you download: checksums, provenance, SBOMs | `/reference/verify-downloads/` | `-` (no app) | — | new (owner 2026-12-22) |

## Security — F165–F167 (owner, 2026-12-22)

Three renderer-neutral videos from the secure-development-lifecycle work (`design/secure-development-lifecycle.md`), in
`chapters/security/<slug>/` (family `security`; the build key still carries the default renderer, `security-<slug>-lumo`).
No Explorer: terminal scenes run real commands on the recorded commit (the SDL page, `SECURITY.md`, the workflows, GitHub's
published advisories with `state=published` only, and the published 3.3.0 release: SHA256SUMS, gh attestation, Maven Central,
the SBOMs). Each folder has `FACTS.md` and `linkedin.md` (EN + ES post **drafts**; agents never post, the coordinator
publishes after the video is public). Render without the Explorer: `node scripts/record-live.mjs security/<slug> en` after
`tts`/`timeline`, then `SKIP_RECORD=1 KEEP=1 ./render.sh security/<slug> en`.

| Video | Status (2026-12-22) |
|---|---|
| F165, F166, F167 | rendered EN, frame-checked, NOT uploaded (see each FACTS.md for what is deliberately not shown) |

Found while recording F167 (in its FACTS.md): the guide's `gpg --verify` failed from an empty keyring, because it never fetched the
key. It is fixed by #1644, which fetches the key by fingerprint from keyserver.ubuntu.com (keys.openpgp.org serves it without a user
id). A signature scene can be added in a later take. Also, a Trivy scan of the 3.3.0 Maven SBOM reports 1 critical and 5 high
(tomcat-embed-core, jackson) with fixed versions available.
