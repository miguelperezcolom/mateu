---
title: UX rules
description: The checkable rules behind Mateu's UX reviews, starting with whether a whole screen looks good and makes sense, each with its source, how it is checked and the pattern it belongs to.
---

**Status:** ✅ Rule set defined (December 2026). It has not been run as a whole yet; some rules are already automated, as each table says.

## Intent

[How Mateu's UX is evaluated](/ux-patterns/how-ux-is-evaluated/) describes the methods. This page
gives them a fixed list to work from: each rule has an id that a finding can cite, and is phrased so
that **yes** means the screen passes.

The aim is that a screen made with Mateu **looks good and makes sense** to the person who works with
it. The design manuals are the means. A screen can pass every rule about its parts and still be a
poor screen, so a review starts with the [whole screen](#the-whole-screen) and only then goes to the
parts.

To design a screen rather than review one, start with
[Designing a screen](/ux-patterns/designing-a-screen/).

## How to use the rules

1. Open the screen in a real browser, with realistic data, and look at it before reading any rule.
2. Answer two questions in plain words: *does it look good?* and *does it make sense?*
3. Give the screen a verdict, with the reason. Give one for each of the
   [three layers](/ux-patterns/designing-a-screen/) too, in this order: information architecture
   (the `IA` rules), UX (the groups about parts and tasks) and graphic design (the `GD` rules). The
   screen is only as good as its worst layer.

   | Verdict | Meaning |
   |---|---|
   | **Good** | Someone new to the screen knows what it is for and what to do, and nothing looks off. |
   | **Acceptable** | It works and reads well enough; there is something you would improve. |
   | **Needs work** | It is hard to tell what matters, the order or the pattern is wrong, or it looks unfinished. |

4. Then go through the groups that apply. Skip a rule that does not apply, and say so.

A broken rule is a finding, with the P1, P2 or P3 of the
[method page](/ux-patterns/how-ux-is-evaluated/#how-findings-are-handled). A "needs work" verdict is
a finding too, even when no rule is broken.

**Look hardest at the default.** Most screens are a plain class or a short YAML file with no layout
hints, so what Mateu infers is what most users see. If a hint such as `@Section` or `@Compact` is
needed to make an ordinary screen readable, the default has a finding.

### How each rule is checked

| In the tables | Meaning |
|---|---|
| **Automated** | A test that runs on pull requests fails when the rule is broken on the screens it covers. |
| **Partly** | A test covers one case, one renderer or one half of the rule; the rest is looked at. |
| **Automatable** | A script could decide it; none does yet. |
| **Judgement** | Someone has to look. |

The suites named in the tables are in the repository's
[`e2e` folder](https://github.com/miguelperezcolom/mateu/tree/master/e2e):

| Name | What it is | Where it runs |
|---|---|---|
| **matrix** | Opens about fifty screens and measures each one, axe included (`tests/ux/ux-catalogue.spec.ts`). Findings already known are kept in a baseline, so it fails on **new** ones only. | Six web renderers |
| **tasks** | Everyday tasks done in a browser (`tests/ux/ux-tasks.spec.ts`) | Six web renderers |
| **renderer** | What every web renderer must do (`tests/renderer`) | Six web renderers |
| **shared**, **journeys** | Detailed behaviour (`tests/shared`, `tests/journeys`) | Vaadin; the accessibility spec also on Aura |
| **token guard** | Fails when a fixed colour, spacing or text size is added to Mateu's own components (`scripts/check-design-tokens.mjs`) | The sources, not a screen |
| **network probe** | A slow or broken connection (`*slow-network-probe.mjs`) | Six web renderers |

An automated rule is proved on those screens, not on yours. Check it on your own app too.

## Which manual wins

The rules come from several manuals, and they do not always agree. Two things settle it:

- **How it looks and how its controls behave: the renderer's own design system.** Redwood for the
  Redwood renderer, SAP Fiori for UI5, Lightning for SLDS, Primer for Primer, Lumo or Aura for
  Vaadin. A Mateu app should look like a well-made app of that system, so never report "Carbon does
  it differently" against a Fiori screen.
- **How the interaction works: one answer for every renderer**, from the table below.

| Question | What the manuals say | What Mateu follows, and why |
|---|---|---|
| Disable Save until the form is valid? | [PatternFly][pf-form] recommends it for short forms. [Primer][pr-save] and [GOV.UK][gov-button] advise against it. | **Save stays enabled.** Pressing it says what is missing; a grey button does not. |
| Disable an action that needs a selection? | [Carbon][ca-disabled] keeps it visible and disabled. | **Disabled, with the reason readable.** Nothing has been typed that could be lost. |
| When to validate? | [PatternFly][pf-form] also validates fields as they are completed. [GOV.UK][gov-valid] and [Primer][pr-forms] wait for the submit. | **On submit first**, then as the user corrects. Never before the user has finished with the field. |
| Error summary, or focus on the field? | [GOV.UK][gov-summary] always shows a summary and focuses it. [Primer][pr-forms] focuses the first invalid field when there is no summary. | **Focus on the first rejected field**, opening the tab or section that hides it. Back-office forms are used many times a day, so the shortest way back matters most. |
| How to mark required fields? | [PatternFly][pf-form] uses an asterisk. [GOV.UK][gov-question] marks only the optional ones. [Carbon][ca-forms] marks whichever is the minority. | **The design system's own mark**, the same on every form. |
| One column of fields, or several? | [NN/g][nn-forms] and [Primer][pr-forms] prefer one. [Redwood][rw-choose] offers full-width layouts for dense work. | **Several columns when there is room**, one on a phone, because Mateu's users compare many short values. The reading order must stay obvious ([FRM-04](#create-and-edit-forms)). |
| Toasts? | [Primer][pr-notif] discourages them. [PatternFly][pf-alert], [Carbon][ca-notif] and [Lightning][sl-msg] use them. | **Toasts for short confirmations only.** An error the user must fix is shown where it is fixed. |
| Confirm a delete, or offer Undo? | [NN/g][nn-confirm] prefers undo where it is possible. [Carbon][ca-actions] goes by how much is lost. | **Undo when the app can restore**, otherwise a confirmation. |
| How many facts in a record's header? | [Fiori][sap-header] suggests up to five. [Redwood][rw-ace] allows four. | **Five at most, four on Redwood.** |
| Wizard steps open in any order? | [PatternFly][pf-wizard] keeps later steps disabled. [Redwood][rw-guided] allows both. | **In order by default**, with Back always open. |

## The whole screen

Look first, with realistic data and at the size people use. All of these are judgement; each says
what good and bad look like.

| Id | Is this true of the screen? | Good | Bad | Source and Mateu page |
|---|---|---|---|---|
| SCR-01 | Within five seconds, a newcomer can say what the screen is for. | The title and the first lines name the work: "Orders to confirm", with the orders under it. | A title that is the name of a class, or a page of fields with nothing that says whose they are. | [NN/g][nn-ten], [ISO 9241-110][iso] → [Page templates](/ux-patterns/page-templates/) |
| SCR-02 | The most important thing is what the eye meets first. | Blur your eyes: the title, the key figure or the rows still stand out. | Everything has the same weight, or a toolbar or a decoration is the loudest thing. | [NN/g][nn-hier] → [Entity header](/ux-patterns/entity-header/) |
| SCR-03 | The next thing to do is obvious, and at most one action is the primary one. | One filled button with a clear verb; the rest are quieter. | Five equal buttons, or two filled ones competing. | [PatternFly][pf-button], [GOV.UK][gov-button] → [Choosing a page template](/ux-patterns/choosing-a-page-template/) |
| SCR-04 | Fields and columns come in the order the work needs. | What identifies the record first, then what is decided on, then the details. | Alphabetical order, database order, or the city three fields away from the postcode. | [NN/g][nn-tables], [NN/g][nn-forms] → [Layout inference](/ux-patterns/layout-inference/) |
| SCR-05 | Things that belong together are close, and groups are clearly apart. | The gap between groups is larger than the gap inside them, and the same everywhere. | An even rain of fields, or a label as close to the field above as to its own. | [NN/g][nn-prox], [NN/g][nn-white] → [Partial forms](/ux-patterns/partial-forms/) |
| SCR-06 | Labels use the words of the people who work with it. | "Arrival", "Amount due". | "Arrival dt", "PENDING_REVIEW", "customerId", or a label that repeats the entity on every field. | [NN/g][nn-real], [NN/g][nn-copy] → [Choosing a page template](/ux-patterns/choosing-a-page-template/) |
| SCR-07 | Everything on the screen earns its place. | Each block tells the user something new. | An empty card, a column with the same value in every row, the title shown twice, a section holding one field. | [NN/g][nn-aesth] → [Layout inference](/ux-patterns/layout-inference/) |
| SCR-08 | The pattern suits the task. | A list to compare records, a form to change one, a wizard for a rare task with several steps. | A wizard for three fields, cards for rows that must be compared, a dashboard of links. | [Redwood][rw-choose], [Lightning][sl-layout] → [Choosing a page template](/ux-patterns/choosing-a-page-template/) |
| SCR-09 | Edges line up. | Title, toolbar, filters and content share the same left edge; fields share theirs. | Each block starts at a slightly different place. | [NN/g][nn-princ], [PatternFly][pf-table] → [Page templates](/ux-patterns/page-templates/) |
| SCR-10 | The density fits the work. | Many rows in view for someone who scans hundreds; room to read for someone who decides on one. | Five rows on a large monitor, or a form where nothing can breathe. | [Redwood][rw-choose] → [High density](/ux-patterns/high-density/) |
| SCR-11 | The width is well used. | Tables take what they need; text and short forms stop at a readable width. | A two-digit field a metre wide, or a wide table squeezed beside empty space. | [Redwood][rw-choose] → [Page templates](/ux-patterns/page-templates/) |
| SCR-12 | Nothing is stranded or out of scale. | Blocks balance; the last row of fields or tiles looks intended. | One tile alone on a row, a giant icon, a lone button far from what it acts on. | [NN/g][nn-princ] → [Dashboard](/ux-patterns/dashboard/) |
| SCR-13 | Size and colour are few, and each means something. | Up to three text sizes; colour marks status or the main action. | Six sizes, or badges in five colours for values that are all normal. | [NN/g][nn-hier] → [Color scheme](/ux-patterns/color-scheme/) |
| SCR-14 | It still holds with real data. | A long name, 500 rows, a missing value and a large amount all look right. | It was only good with three tidy rows. | [Carbon][ca-overflow] → [Listing cells](/ux-patterns/listing-cells/) |
| SCR-15 | It looks like the rest of the app and like a well-made app of its design system. | Same header, same place for actions, same words for the same thing. | Each screen looks like the work of a different team. | [NN/g][nn-ten], [ISO 9241-110][iso] → [Page templates](/ux-patterns/page-templates/) |

## Information architecture

What the screen is about and where each thing goes. Check these before the look: a well-drawn screen
about the wrong thing still needs work. [Designing a screen](/ux-patterns/designing-a-screen/) shows
how to work them out.

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| IA-01 | The screen has one main task, and it can be said in one sentence that starts with a verb. | [NN/g][nn-task] | **Judgement** | [Choosing a page template](/ux-patterns/choosing-a-page-template/) |
| IA-02 | Pages and menu entries are the things people work with (bookings, invoices), named as they name them, not tables or modules of the system. | [OOUX][oo-ala], [NN/g][nn-real] | **Judgement** | [Designing a screen](/ux-patterns/designing-a-screen/) |
| IA-03 | The header of a record says who it is, what state it is in and what is wrong with it, if anything, with three to five key figures and the actions; nothing else. | [Fiori][sap-header], [Redwood][rw-ace] | **Automatable** for the count and the state; which figures is judgement | [Entity header](/ux-patterns/entity-header/) |
| IA-04 | Tabs come in the order of how often they are used; the first one, open by default, is where the main task is done, not a "General" tab. | [NN/g][nn-tabs] | **Judgement** | [Designing a screen](/ux-patterns/designing-a-screen/) |
| IA-05 | What has to be compared or used together is on the same tab, and nothing critical is only in a tab that is closed at first. | [NN/g][nn-tabs] | **Judgement** | [Foldout](/ux-patterns/foldout/) |
| IA-06 | The attributes were ranked, and the rank decides where each one goes: title, key figure, first columns, last columns, detail, or hidden. | [OOUX][oo-ala], [NN/g][nn-disc] | **Judgement** | [Column chooser](/ux-patterns/column-chooser/) |
| IA-07 | Every related record that has a page of its own can be opened from here. | [OOUX][oo-ala] | **Automatable** — look for names of other records with no link | [Navigation](/ux-patterns/navigation/) |
| IA-08 | There are no dead ends: every screen offers a next step or a way on, besides the browser's Back. | [OOUX][oo-ala], [NN/g][nn-ten] | **Automatable** — look for screens with no link and no action in the content | [Navigation](/ux-patterns/navigation/) |
| IA-09 | Each action sits with the thing it acts on: the record's in its header, a row's in its row, a selection's in the bulk bar. | [OOUX][oo-orca], [NN/g][nn-prox] | **Judgement** | [Bulk actions](/ux-patterns/bulk-actions/) |
| IA-10 | Frequent actions are in view; rare ones are under "More", and the menu does not hide the one people came for. | [NN/g][nn-disc] | **Judgement** | [Designing a screen](/ux-patterns/designing-a-screen/) |
| IA-11 | A tab or a menu entry whose content needs attention says so, with a count or a warning, before it is opened. | [NN/g][nn-ten], [Carbon][ca-status] | **Judgement** | [Designing a screen](/ux-patterns/designing-a-screen/) |
| IA-12 | A tab, link or menu entry has a name that lets people predict what is behind it, in one or two words when it can. | [NN/g][nn-scent], [NN/g][nn-tabs] | **Judgement** | [Navigation](/ux-patterns/navigation/) |
| IA-13 | The same object looks and works the same wherever it appears: same name, same way to open it, same actions, same colours for its states. | [NN/g][nn-consist] | **Judgement** | [Designing a screen](/ux-patterns/designing-a-screen/) |
| IA-14 | The most frequent task takes the fewest steps. | [NN/g][nn-cost], [NN/g][nn-task] | **Automatable** — script the tasks and compare their steps | [How UX is evaluated](/ux-patterns/how-ux-is-evaluated/#4-task-metrics) |

## Listing and filters

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| LST-01 | The first column is a name or code people recognise, not a technical id. | [NN/g][nn-tables] | **Partly** — shared `undo-delete`, one listing | [Filters and listing](/ux-patterns/filters-and-listing/) |
| LST-02 | The columns in view are the ones needed to choose a row; the others can be added. | [NN/g][nn-tables] | **Judgement** | [Column chooser](/ux-patterns/column-chooser/) |
| LST-03 | Numbers are aligned to the right, and every heading is aligned with its values. | [GOV.UK][gov-table], [PatternFly][pf-table] | **Partly** — unit test `columnAlign.test.ts`; tasks, one listing | [Listing cells](/ux-patterns/listing-cells/) |
| LST-04 | Dates, amounts, states and yes/no values are written for people, in their locale, never as stored. | [NN/g][nn-real] | **Automatable** — look for ISO dates, `true`, upper-case constants | [Listing cells](/ux-patterns/listing-cells/) |
| LST-05 | It is visible that the list is filtered and by what, and each filter can be removed on its own. | [NN/g][nn-tables], [PatternFly][pf-filter] | **Automatable** | [Filters and listing](/ux-patterns/filters-and-listing/) |
| LST-06 | Opening a record and coming back finds the list as it was: filters, order and page. | [NN/g][nn-ten] | **Partly** — tasks check the place in the list, without filters | [Filters and listing](/ux-patterns/filters-and-listing/) |
| LST-07 | Typing in the search box what a row shows finds that row. | [NN/g][nn-tables] | **Automated** — tasks | [Filters and listing](/ux-patterns/filters-and-listing/) |
| LST-08 | Sorting by a heading sorts the whole collection, not just the page in view. | [Carbon][ca-table] | **Automated** — renderer `listing-sort` | [Filters and listing](/ux-patterns/filters-and-listing/) |
| LST-09 | A value that does not fit leaves the other columns in place, and it can still be read in full. | [Carbon][ca-overflow] | **Partly** — tasks check the columns; reading it in full is looked at | [Listing cells](/ux-patterns/listing-cells/) |
| LST-10 | A row opens its record with a click and with Enter, and its own actions are in view without scrolling sideways. | [PatternFly][pf-table], [WCAG 2.1.1][w-keyboard] | **Automated** — shared `row-click-opens-record`, `row-actions-visible` | [Filters and listing](/ux-patterns/filters-and-listing/) |
| LST-11 | Headings stay in view while the rows scroll, and a wide table scrolls inside its own area, never the page. | [NN/g][nn-tables], [WCAG 1.4.10][w-reflow] | **Automated** — matrix, tasks, shared `listing-defaults-to-a-table` | [High density](/ux-patterns/high-density/) |

## Record view

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| REC-01 | The title names this record ("Order 1042"), not only its type. | [PatternFly][pf-detail] | **Automatable** — two records must not share a title | [Entity header](/ux-patterns/entity-header/) |
| REC-02 | The header holds the few facts people look for first (five at most, four on Redwood), the status among them. | [Fiori][sap-header], [Redwood][rw-ace] | **Automatable** for the count; which facts is judgement | [Entity header](/ux-patterns/entity-header/) |
| REC-03 | Read-only values look like values, not like fields that refuse to be edited. | [GOV.UK][gov-list] | **Judgement** | [Item overview](/ux-patterns/item-overview/) |
| REC-04 | A long record is split into named sections or tabs that can be reached directly. | [Fiori][sap-header], [Redwood][rw-ace] | **Automated** — renderer `forms` (sections index, tabs) | [Sections index](/ux-patterns/sections-index/) |
| REC-05 | A record opened from its list has previous and next, and a clear way back. | [Redwood][rw-detail], [Redwood][rw-item] | **Automated** — tasks | [General overview](/ux-patterns/general-overview/) |
| REC-06 | In a list with its detail beside it, the chosen row stays marked and the detail is titled after it; on a phone one is shown at a time, with a way back. | [PatternFly][pf-detail] | **Partly** — renderer `collection-detail-tree` checks the mark; not the phone | [Collection detail](/ux-patterns/collection-detail/) |

## Create and edit forms

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| FRM-01 | Every field has a visible label that stays when you type; a placeholder is not its label. | [NN/g][nn-place], [WCAG 3.3.2][w-labels] | **Partly** — matrix finds fields with no name at all | [Create and edit](/ux-patterns/create-and-edit/) |
| FRM-02 | You can tell which fields are required before saving, and the mark is the same on every form. | [PatternFly][pf-form], [Carbon][ca-forms] | **Automatable** | [Create and edit](/ux-patterns/create-and-edit/) |
| FRM-03 | The width of a field suggests what goes in it. | [GOV.UK][gov-text], [Primer][pr-forms] | **Automatable** — compare the width with the type and maximum length | [Layout inference](/ux-patterns/layout-inference/) |
| FRM-04 | The order in which to fill the fields is obvious, also with several columns. | [NN/g][nn-forms] | **Judgement** | [Layout inference](/ux-patterns/layout-inference/) |
| FRM-05 | A form that does not fit on one screen is divided into groups with a heading. | [NN/g][nn-forms], [Carbon][ca-forms] | **Automatable** | [Partial forms](/ux-patterns/partial-forms/) |
| FRM-06 | A rejected save says what is wrong next to each field, and takes you to the first one, even inside another tab. | [GOV.UK][gov-error], [Primer][pr-forms], [WCAG 3.3.1][w-error] | **Automated** — tasks, shared `accessibility` | [Create and edit](/ux-patterns/create-and-edit/) |
| FRM-07 | Each error says how to fix it, without blame or jargon ("Enter an arrival date", not "Invalid value"). | [NN/g][nn-error], [GOV.UK][gov-error] | **Judgement** | [Messages](/ux-patterns/messages/) |
| FRM-08 | A rejected or failed save keeps everything that was typed. | [GOV.UK][gov-valid], [Primer][pr-save] | **Partly** — journeys `crud`, network probe (Retry) | [Create and edit](/ux-patterns/create-and-edit/) |
| FRM-09 | Nothing is marked as wrong before the user has finished with it. | [NN/g][nn-error] | **Automatable** | [Create and edit](/ux-patterns/create-and-edit/) |
| FRM-10 | Save can be pressed while something is missing, and the answer says what. | [Primer][pr-save], [GOV.UK][gov-button] | **Automated** — tasks | [Create and edit](/ux-patterns/create-and-edit/) |
| FRM-11 | There is one Save, it covers everything on the screen, and pressing it twice saves once. | [Primer][pr-save], [GOV.UK][gov-button] | **Automated** — tasks, network probe | [Advanced create and edit](/ux-patterns/advanced-create-and-edit/) |
| FRM-12 | Leaving with unsaved changes asks first; leaving without changes does not. | [Fiori][sap-leave] | **Automated** — shared `confirm-dirty`, `drawer-validation` | [Create and edit](/ux-patterns/create-and-edit/) |
| FRM-13 | If someone else changed the record, the save says so and lets the user choose. | [Fiori][sap-draft] | **Automated** — journeys `crud` | [Concurrent edit conflicts](/ux-patterns/optimistic-locking/) |
| FRM-14 | What the app already knows is filled in, not asked again. | [NN/g][nn-forms], [WCAG 3.3.7][w-redundant] | **Judgement** | [Wizard](/ux-patterns/wizard/) |

## Wizard

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| WIZ-01 | It is a wizard because the task is rare, or has steps that depend on each other; otherwise it is a form. | [NN/g][nn-wizard], [Redwood][rw-guided] | **Judgement** | [Wizard](/ux-patterns/wizard/) |
| WIZ-02 | The steps have names, and you can see which one you are in and how many are left. | [NN/g][nn-wizard], [Redwood][rw-guided] | **Automatable** | [Progress steps](/ux-patterns/progress-steps/) |
| WIZ-03 | Going back keeps what was typed, with the Back button and with the browser's. | [Redwood][rw-guided], [NN/g][nn-wizard] | **Partly** — shared `wizard-walk` covers the button | [Wizard](/ux-patterns/wizard/) |
| WIZ-04 | A refused step says why, and one click continues once it is fixed. | [NN/g][nn-error] | **Automated** — shared `wizard-walk` | [Wizard](/ux-patterns/wizard/) |
| WIZ-05 | The last button says what it does ("Create order"), not "Next" or "OK". | [Redwood][rw-guided], [NN/g][nn-wizard] | **Automatable** | [Wizard](/ux-patterns/wizard/) |
| WIZ-06 | If the result is hard to undo, the answers can be reviewed and changed before committing. | [GOV.UK][gov-check], [WCAG 3.3.4][w-prevention] | **Judgement** | [Wizard](/ux-patterns/wizard/) |
| WIZ-07 | Leaving halfway asks, or keeps a draft. | [PatternFly][pf-wizard], [NN/g][nn-wizard] | **Automatable** | [Wizard](/ux-patterns/wizard/) |
| WIZ-08 | It ends by saying what happened and where to go next. | [Redwood][rw-guided] | **Partly** — renderer `forms` checks there is a result | [Wizard](/ux-patterns/wizard/) |

## Dashboard

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| DSH-01 | It answers its main question at a glance, with the most important figure at the top. | [Carbon][ca-dash], [NN/g][nn-dash] | **Judgement** | [Dashboard](/ux-patterns/dashboard/) |
| DSH-02 | Every figure says what it measures, in what unit and over what period. | [PatternFly][pf-dash] | **Partly** — the server logs a hint when a key figure has no period | [Stat](/ux-patterns/stat/) |
| DSH-03 | Values to compare are drawn as lengths or positions (bars, lines), not as areas or angles. | [NN/g][nn-dash] | **Judgement** | [Trend chart](/ux-patterns/trend-chart/) |
| DSH-04 | A series has the same colour in every chart, and can be told apart without colour. | [Carbon][ca-dash], [WCAG 1.4.1][w-color] | **Automatable** for the colours | [Trend chart](/ux-patterns/trend-chart/) |
| DSH-05 | A figure that calls for action leads to the records behind it. | [PatternFly][pf-dash] | **Automatable** | [Dashboard](/ux-patterns/dashboard/) |

## Navigation and shell

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| NAV-01 | The menu marks where you are, and only there. | [NN/g][nn-menu] | **Automated** — shared `shell-menu` | [Navigation](/ux-patterns/navigation/) |
| NAV-02 | On a wide window the main menu is in view, not behind a button. | [NN/g][nn-menu] | **Automatable** | [Navigation](/ux-patterns/navigation/) |
| NAV-03 | Menu entries are short, start with different words and name things people look for. | [NN/g][nn-menu], [NN/g][nn-copy] | **Judgement** | [Navigation](/ux-patterns/navigation/) |
| NAV-04 | Each screen has its own address: reloading it or sending the link lands in the same place. | [Primer][pr-nav] | **Automated** — renderer `shell`, `drill-down` | [Navigation](/ux-patterns/navigation/) |
| NAV-05 | The browser's Back returns to the previous screen. | [NN/g][nn-ten] | **Automated** — tasks, renderer `drill-down` | [Navigation](/ux-patterns/navigation/) |
| NAV-06 | Below the first level, a trail shows the levels above by name; the current page is last and is not a link. | [NN/g][nn-bread] | **Partly** — renderer `drill-down` checks the names | [Deep nesting](/ux-patterns/deep-nesting/) |
| NAV-07 | The browser tab names the screen, so several open tabs can be told apart. | [WCAG 2.4.2][w-title] | **Automated** — shared `shell-header` | [Accessibility](/ux-patterns/accessibility/) |
| NAV-08 | People who use it all day have a faster way: search, shortcuts, saved views. | [NN/g][nn-ten], [NN/g][nn-complex] | **Automated** for the command palette — shared `shell-header`; the rest is looked at | [Global search](/ux-patterns/global-search/) |
| NAV-09 | A menu entry that opens a submenu says so: it carries an arrow, and an entry that goes straight to a page does not. | [NN/g][nn-menu] | **Automated** — shared `shell-menu`; the Primer, UI5 and SLDS conformance probes | [Navigation](/ux-patterns/navigation/#top-navigation-bar) |
| NAV-10 | A dialog or a drawer never opens another form over itself; only a short question, such as whether to discard changes, may stand on top. | [KDE][kde-dialog], [Apple][ap-modal] | **Automatable** — count the open dialogs | [Drawer](/ux-patterns/drawer/) |

## Messages and errors

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| MSG-01 | After every action you can tell that it worked. | [NN/g][nn-ten], [Lightning][sl-msg] | **Partly** — renderer `actions`, one screen | [Messages](/ux-patterns/messages/) |
| MSG-02 | It is said once, in one place, and not at all if the screen already shows it. | [Primer][pr-notif], [NN/g][nn-aesth] | **Automatable** — count the announcements after an action | [Messages](/ux-patterns/messages/) |
| MSG-03 | A message is as prominent as the problem: by the field, in the section, or over the page. | [Lightning][sl-msg], [Carbon][ca-notif] | **Judgement** | [Notice](/ux-patterns/notice/) |
| MSG-04 | Errors and messages with a button stay until the user closes them. | [Carbon][ca-notif], [WCAG 2.2.1][w-timing] | **Automatable** | [Messages](/ux-patterns/messages/) |
| MSG-05 | An unexpected error is explained in plain words, with a reference to report; no code, no stack trace. | [NN/g][nn-error] | **Automated** — renderer `actions` | [Messages](/ux-patterns/messages/) |
| MSG-06 | The kind of message and the status of a record are given in words or with an icon, not only with colour. | [Carbon][ca-status], [WCAG 1.4.1][w-color] | **Automatable** | [Status list](/ux-patterns/status-list/) |
| MSG-07 | A toast does not cover what the user needs next, and no more than three pile up. | [PatternFly][pf-alert] | **Automatable** | [Messages](/ux-patterns/messages/) |

## Empty, loading and error states

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| STA-01 | While data is on its way the screen says it is loading, never that there is nothing. | [NN/g][nn-empty] | **Automated** — shared `listing-loading-state` | [Empty states and skeletons](/ux-patterns/empty-states-and-skeletons/) |
| STA-02 | "Nothing created yet", "nothing matches your search" and "you have no access" are told apart. | [Fiori][sap-empty], [PatternFly][pf-empty] | **Automatable** | [Empty states and skeletons](/ux-patterns/empty-states-and-skeletons/) |
| STA-03 | An empty screen offers the next step: create the first one, or clear the filters. | [NN/g][nn-empty], [PatternFly][pf-empty] | **Automatable** | [Empty states and skeletons](/ux-patterns/empty-states-and-skeletons/) |
| STA-04 | A control shows at once that it was pressed, and a wait shows one indicator, not two. | [NN/g][nn-time], [Primer][pr-load] | **Automated** — network probe, shared `single-loading-indicator` | [Slow connections](/ux-patterns/slow-connections/) |
| STA-05 | Work longer than ten seconds shows how far it is, and can be left running or cancelled. | [NN/g][nn-time], [Primer][pr-load] | **Automated** — shared `long-task` | [Long-running jobs](/ux-patterns/long-running-jobs/) |
| STA-06 | What fails to load says so in its place and offers a retry; the rest of the screen works. | [Primer][pr-degraded] | **Partly** — network probe, whole page only | [Slow connections](/ux-patterns/slow-connections/) |
| STA-07 | The loading placeholder has the shape of what is coming, so nothing jumps. | [Carbon][ca-load], [NN/g][nn-skel] | **Automatable** — measure the layout shift | [Empty states and skeletons](/ux-patterns/empty-states-and-skeletons/) |
| STA-08 | A record that does not exist is named as missing, with a way back to its list. | [NN/g][nn-error] | **Automated** — shared `not-found` | [Not found](/ux-patterns/not-found/) |

## Bulk and destructive actions

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| ACT-01 | An action that needs a selection is disabled without one, and says why. | [Carbon][ca-disabled] | **Automated** — tasks, shared `bulk-action-buttons` | [Bulk actions](/ux-patterns/bulk-actions/) |
| ACT-02 | The number of selected rows is shown, and the selection can be cleared in one go. | [PatternFly][pf-bulk] | **Automated** — tasks, shared `bulk-bar` | [Dense header and bulk bar](/ux-patterns/dense-header-and-bulk-bar/) |
| ACT-03 | "Select all" says whether it means this page or every result. | [PatternFly][pf-bulk] | **Automatable** | [Bulk actions](/ux-patterns/bulk-actions/) |
| ACT-04 | A destructive action looks different from the safe ones and never takes the focus by itself. | [GOV.UK][gov-button], [ARIA APG][apg-dialog] | **Partly** — unit test `confirmationTexts.test.ts` | [Bulk actions](/ux-patterns/bulk-actions/) |
| ACT-05 | The confirmation says what will happen and to which or how many records. | [NN/g][nn-confirm], [Fiori][sap-delete] | **Automatable** — look for the name or the count | [Bulk actions](/ux-patterns/bulk-actions/) |
| ACT-06 | Its buttons say what they do ("Delete", "Keep"), not "Yes" and "No". | [NN/g][nn-confirm] | **Partly** — unit test `confirmationTexts.test.ts`, deletes only | [Bulk actions](/ux-patterns/bulk-actions/) |
| ACT-07 | Everyday actions do not ask for confirmation; what can be restored offers Undo. | [NN/g][nn-confirm], [Carbon][ca-actions] | **Partly** — shared `undo-delete` checks Undo | [Undo](/ux-patterns/undo/) |
| ACT-08 | Afterwards the user is back in the list, with the same filters, and told how many were changed. | [Carbon][ca-actions] | **Automated** — shared `undo-delete` | [Bulk actions](/ux-patterns/bulk-actions/) |

## Accessibility and keyboard

The full statement, criterion by criterion, is the
[accessibility conformance report](/quality/accessibility-conformance/). These are the rules to check
on every screen.

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| A11Y-01 | Text has enough contrast (4.5:1, or 3:1 when large) in every theme. | [WCAG 1.4.3][w-contrast] | **Automated** — matrix | [Color scheme](/ux-patterns/color-scheme/) |
| A11Y-02 | Field borders, icons and chart marks have 3:1 against what is around them. | [WCAG 1.4.11][w-nontext] | **Automatable** | [Color scheme](/ux-patterns/color-scheme/) |
| A11Y-03 | Everything the mouse can do, the keyboard can do too, dragging included. | [WCAG 2.1.1][w-keyboard], [WCAG 2.5.7][w-drag] | **Partly** — shared `accessibility` covers clickable elements | [Keyboard shortcuts](/ux-patterns/keyboard-shortcuts/) |
| A11Y-04 | You can always see where the focus is, and nothing covers it. | [WCAG 2.4.7][w-focus], [WCAG 2.4.11][w-obscured] | **Automatable** | [Accessibility](/ux-patterns/accessibility/) |
| A11Y-05 | Tab follows the reading order, and the first stop can skip to the content. | [WCAG 2.4.3][w-order], [WCAG 2.4.1][w-bypass] | **Partly** — shared `accessibility` checks the skip link | [Accessibility](/ux-patterns/accessibility/) |
| A11Y-06 | Every control, image and chart has a name that says what it is. | [WCAG 4.1.2][w-name], [WCAG 1.1.1][w-alt] | **Automated** — matrix | [Accessibility](/ux-patterns/accessibility/) |
| A11Y-07 | A dialog or drawer takes the focus, keeps it, closes with Escape and gives it back. | [ARIA APG][apg-dialog] | **Automated** — shared `accessibility` | [Drawer](/ux-patterns/drawer/) |
| A11Y-08 | What changes without moving the focus is announced. | [WCAG 4.1.3][w-status] | **Partly** — shared `accessibility` covers navigation and the regions that announce | [Messages](/ux-patterns/messages/) |
| A11Y-09 | What you press measures at least 24 by 24 pixels, or has that room around it. | [WCAG 2.5.8][w-target] | **Automated** — matrix | [Accessibility](/ux-patterns/accessibility/) |
| A11Y-10 | At 390 pixels wide, or with large zoom, nothing is cut or hidden and the page does not scroll sideways. | [WCAG 1.4.10][w-reflow], [WCAG 1.4.4][w-resize] | **Automated** — matrix; zoom with `e2e/ux/zoom-forced.mjs` | [Accessibility](/ux-patterns/accessibility/) |

## Graphic design

How it looks, once what goes where is settled. The renderer's design system decides the values
([which manual wins](#which-manual-wins)); these rules check that the screen uses them well.

| Id | Is this true? | Source | How it is checked | Mateu page |
|---|---|---|---|---|
| GD-01 | With the screenshot blurred, the title, the key figures and the main action still stand out, and nothing less important does. | [NN/g][nn-hier] | **Judgement** — blur the screenshot by 5 to 10 pixels | [Entity header](/ux-patterns/entity-header/) |
| GD-02 | Every text size belongs to the design system's scale, and a screen uses few of them: about three, small labels apart. | [NN/g][nn-hier], [GOV.UK][gov-type] | **Partly** — the token guard stops fixed sizes in Mateu's own components; counting them on a screen is automatable | [How UX is evaluated](/ux-patterns/how-ux-is-evaluated/#visual-consistency-rules) |
| GD-03 | Every gap is a step of one spacing scale, and gaps of the same kind are equal. | [Carbon][ca-space], [Refactoring UI][ref-ui] | **Partly** — the token guard stops fixed spacing in Mateu's own components | [How UX is evaluated](/ux-patterns/how-ux-is-evaluated/#visual-consistency-rules) |
| GD-04 | There is one left edge: title, tabs, toolbar, table and fields start on it, or on one clear indent. | [NN/g][nn-princ], [Carbon][ca-tabs] | **Automatable** — count the distinct left positions of the blocks | [Page templates](/ux-patterns/page-templates/) |
| GD-05 | Figures in a column are aligned to the right and all their digits have the same width (tabular figures), with the same number of decimals. | [GOV.UK][gov-table], [Butterick][pt-fig] | **Partly** — the alignment, as in LST-03; not the digits or the decimals | [Listing cells](/ux-patterns/listing-cells/) |
| GD-06 | Every figure shows its unit or currency, in the cell or in the heading. | [PatternFly][pf-dash] | **Automatable** | [Stat](/ux-patterns/stat/) |
| GD-07 | Colour always means something, status or the main action, and what is normal has none. | [Carbon][ca-color], [NN/g][nn-hier] | **Judgement** | [Status list](/ux-patterns/status-list/) |
| GD-08 | Nothing is said with colour alone: a word, an icon or a shape says it too. | [WCAG 1.4.1][w-color], [Carbon][ca-status] | **Automatable** | [Status list](/ux-patterns/status-list/) |
| GD-09 | The density is that of a tool used all day: rows and fields are compact with a mouse, and larger where people touch the screen. | [Fiori][sap-density], [Carbon][ca-type] | **Partly** — matrix checks the 24-pixel minimum on a phone; the rest is looked at | [High density](/ux-patterns/high-density/) |
| GD-10 | Space separates the groups; a border or a box is there only when space is not enough, and never a box inside a box. | [NN/g][nn-region], [Refactoring UI][ref-ui] | **Judgement** | [Partial forms](/ux-patterns/partial-forms/) |
| GD-11 | All the icons come from one set, in one size for each use, and have a label unless everybody knows them. | [Carbon][ca-icons], [NN/g][nn-icon] | **Automatable** for the set and the size | [How UX is evaluated](/ux-patterns/how-ux-is-evaluated/#visual-consistency-rules) |
| GD-12 | It was looked at in light and in dark, when the renderer has both, and reads equally well: no surface left in the other theme. | [NN/g][nn-dark] | **Partly** — matrix measures contrast in both; a panel left light is looked at | [Color scheme](/ux-patterns/color-scheme/) |
| GD-13 | Empty space looks intended: it separates or frames something, and does not look like something failed to load. | [Carbon][ca-space], [NN/g][nn-princ] | **Judgement** | [Empty states and skeletons](/ux-patterns/empty-states-and-skeletons/) |
| GD-14 | Labels are quieter than their values, and secondary text is quieter than the main text but still readable. | [Refactoring UI][ref-ui], [WCAG 1.4.3][w-contrast] | **Partly** — matrix measures the contrast; the weight is looked at | [Entity header](/ux-patterns/entity-header/) |
| GD-15 | A badge marks the exception: when most rows carry the same one, it is plain text. | [NN/g][nn-hier], [Carbon][ca-color] | **Automatable** — count the badges by value | [Status list](/ux-patterns/status-list/) |
| GD-16 | No card, row or event has a coloured bar on its edge: a colour with a meaning is a soft background or a dot beside the text. Only the selected one may carry a mark. | [NN/g][nn-aesth] | **Automatable** — Mateu's renderers draw none | [Kanban](/ux-patterns/kanban/) |

## Sources

Every page linked above was opened in December 2026 and is paraphrased here. The links go to the
original, which says more and has the examples. Some limits:

- **ISO 9241-110:2020** is a paid standard and iso.org refuses automated requests. Only its
  [public preview][iso] was read: the scope and the names of the seven principles. Where a table
  cites it, it cites a principle (self-descriptiveness, conformity with user expectations), not a
  recommendation.
- **SAP Fiori**: the design guideline site refuses automated requests. SAP's public SAPUI5
  documentation, which describes the same floorplans, was read instead.
- **IBM Carbon**: the site did not answer, so its public source repository was read and is what the
  links point to.
- **Oracle Redwood**: the public guide needs a browser that runs scripts. The pages on choosing a
  template, detail pages, item overview, advanced create and edit, and guided process were read. The
  pages for the dashboard and collection detail templates open with little more than a summary, so no
  rule rests on them.
- **Salesforce Lightning**: the guidelines of version 1 were read.
- **Object-Oriented UX**: Sophia Prater's 2015 article and the public page about the ORCA process
  were read. That page names the four steps without detailing them, and the course and the workbook
  are paid, so the rules rest on the article and on the names of the steps.
- **Refactoring UI** is a paid book. Only its public contents page was read, so it is cited for a
  principle that a chapter title states, always next to another source.
- Microsoft Fluent, Material and Atlassian were not consulted for this list.

## Run a review

The **`mateu-ux-review`** skill of the [Mateu plugin](/build-uis-with-ai/) runs a review with these
rules on a running app, and tells what Mateu should fix from what the app should fix.

## Related

- [Designing a screen](/ux-patterns/designing-a-screen/) — the same three layers, used to make a screen.
- [How Mateu's UX is evaluated](/ux-patterns/how-ux-is-evaluated/) — the methods, the priorities and the results so far.
- [UX patterns](/ux-patterns/) — the catalogue these rules belong to.
- [Accessibility conformance](/quality/accessibility-conformance/) — the WCAG 2.2 report.

[nn-ten]: https://www.nngroup.com/articles/ten-usability-heuristics/
[nn-hier]: https://www.nngroup.com/articles/visual-hierarchy-ux-definition/
[nn-princ]: https://www.nngroup.com/articles/principles-visual-design/
[nn-prox]: https://www.nngroup.com/articles/gestalt-proximity/
[nn-white]: https://www.nngroup.com/articles/form-design-white-space/
[nn-real]: https://www.nngroup.com/articles/match-system-real-world/
[nn-copy]: https://www.nngroup.com/articles/ui-copy/
[nn-aesth]: https://www.nngroup.com/articles/aesthetic-minimalist-design/
[nn-tables]: https://www.nngroup.com/articles/data-tables/
[nn-forms]: https://www.nngroup.com/articles/web-form-design/
[nn-place]: https://www.nngroup.com/articles/form-design-placeholders/
[nn-error]: https://www.nngroup.com/articles/error-message-guidelines/
[nn-confirm]: https://www.nngroup.com/articles/confirmation-dialog/
[nn-empty]: https://www.nngroup.com/articles/empty-state-interface-design/
[nn-wizard]: https://www.nngroup.com/articles/wizards/
[nn-dash]: https://www.nngroup.com/articles/dashboards-preattentive/
[nn-time]: https://www.nngroup.com/articles/response-times-3-important-limits/
[nn-skel]: https://www.nngroup.com/articles/skeleton-screens/
[nn-menu]: https://www.nngroup.com/articles/menu-design/
[nn-bread]: https://www.nngroup.com/articles/breadcrumbs/
[nn-complex]: https://www.nngroup.com/articles/complex-application-design/
[nn-task]: https://www.nngroup.com/articles/task-analysis/
[nn-tabs]: https://www.nngroup.com/articles/tabs-used-right/
[nn-disc]: https://www.nngroup.com/articles/progressive-disclosure/
[nn-consist]: https://www.nngroup.com/articles/consistency-and-standards/
[nn-cost]: https://www.nngroup.com/articles/interaction-cost-definition/
[nn-scent]: https://www.nngroup.com/articles/information-scent/
[nn-region]: https://www.nngroup.com/articles/common-region/
[nn-icon]: https://www.nngroup.com/articles/icon-usability/
[nn-dark]: https://www.nngroup.com/articles/dark-mode/
[oo-ala]: https://alistapart.com/article/object-oriented-ux/
[oo-orca]: https://www.ooux.com/what-is-ooux
[ref-ui]: https://www.refactoringui.com/
[pt-fig]: https://practicaltypography.com/alternate-figures.html
[iso]: https://cdn.standards.iteh.ai/samples/75258/83c8cf072187487686645aad04eff40e/ISO-9241-110-2020.pdf
[w-alt]: https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html
[w-color]: https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html
[w-contrast]: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
[w-resize]: https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html
[w-reflow]: https://www.w3.org/WAI/WCAG22/Understanding/reflow.html
[w-nontext]: https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html
[w-keyboard]: https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html
[w-timing]: https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html
[w-bypass]: https://www.w3.org/WAI/WCAG22/Understanding/bypass-blocks.html
[w-title]: https://www.w3.org/WAI/WCAG22/Understanding/page-titled.html
[w-order]: https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html
[w-focus]: https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html
[w-obscured]: https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html
[w-drag]: https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html
[w-target]: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
[w-error]: https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html
[w-labels]: https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html
[w-prevention]: https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html
[w-redundant]: https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html
[w-name]: https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html
[w-status]: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html
[apg-dialog]: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
[kde-dialog]: https://develop.kde.org/hig/components/navigation/dialog/
[ap-modal]: https://developer.apple.com/design/human-interface-guidelines/modality
[pf-button]: https://www.patternfly.org/components/button/design-guidelines/
[pf-table]: https://www.patternfly.org/components/table/design-guidelines/
[pf-filter]: https://www.patternfly.org/patterns/filters/design-guidelines/
[pf-detail]: https://www.patternfly.org/patterns/primary-detail/design-guidelines/
[pf-form]: https://www.patternfly.org/components/forms/form/design-guidelines/
[pf-wizard]: https://www.patternfly.org/components/wizard/design-guidelines/
[pf-dash]: https://www.patternfly.org/patterns/dashboard/design-guidelines/
[pf-alert]: https://www.patternfly.org/components/alert/design-guidelines/
[pf-empty]: https://www.patternfly.org/components/empty-state/design-guidelines/
[pf-bulk]: https://www.patternfly.org/patterns/bulk-selection/
[pr-forms]: https://primer.style/product/ui-patterns/forms/
[pr-save]: https://primer.style/product/ui-patterns/saving/
[pr-nav]: https://primer.style/product/ui-patterns/navigation/
[pr-notif]: https://primer.style/product/ui-patterns/notification-messaging/
[pr-load]: https://primer.style/product/ui-patterns/loading/
[pr-degraded]: https://primer.style/product/ui-patterns/degraded-experiences/
[gov-button]: https://design-system.service.gov.uk/components/button/
[gov-error]: https://design-system.service.gov.uk/components/error-message/
[gov-summary]: https://design-system.service.gov.uk/components/error-summary/
[gov-valid]: https://design-system.service.gov.uk/patterns/validation/
[gov-text]: https://design-system.service.gov.uk/components/text-input/
[gov-question]: https://design-system.service.gov.uk/patterns/question-pages/
[gov-check]: https://design-system.service.gov.uk/patterns/check-answers/
[gov-list]: https://design-system.service.gov.uk/components/summary-list/
[gov-table]: https://design-system.service.gov.uk/components/table/
[gov-type]: https://design-system.service.gov.uk/styles/type-scale/
[sl-layout]: https://v1.lightningdesignsystem.com/guidelines/layout/
[sl-msg]: https://v1.lightningdesignsystem.com/guidelines/messaging/overview/
[ca-table]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/components/data-table/usage.mdx
[ca-forms]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/patterns/forms-pattern/index.mdx
[ca-disabled]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/patterns/disabled-states/index.mdx
[ca-notif]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/patterns/notification-pattern/index.mdx
[ca-load]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/patterns/loading-pattern/index.mdx
[ca-actions]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/patterns/common-actions/index.mdx
[ca-dash]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/data-visualization/dashboards/index.mdx
[ca-status]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/patterns/status-indicator-pattern/index.mdx
[ca-overflow]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/patterns/overflow-content/index.mdx
[ca-space]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/elements/spacing/overview.mdx
[ca-type]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/elements/typography/overview.mdx
[ca-color]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/elements/color/overview.mdx
[ca-icons]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/elements/icons/usage.mdx
[ca-tabs]: https://github.com/carbon-design-system/carbon-website/blob/main/src/pages/components/tabs/usage.mdx
[sap-density]: https://github.com/SAP-docs/sapui5/blob/main/docs/04_Essentials/content-densities-e54f729.md
[sap-header]: https://github.com/SAP-docs/sapui5/blob/main/docs/06_SAP_Fiori_Elements/elements-of-the-object-page-642c36c.md
[sap-delete]: https://github.com/SAP-docs/sapui5/blob/main/docs/06_SAP_Fiori_Elements/configuring-the-delete-dialog-84e4f89.md
[sap-leave]: https://github.com/SAP-docs/sapui5/blob/main/docs/06_SAP_Fiori_Elements/confirmation-popups-9a53662.md
[sap-draft]: https://github.com/SAP-docs/sapui5/blob/main/docs/06_SAP_Fiori_Elements/draft-handling-ed9aa41.md
[sap-empty]: https://github.com/SAP-docs/sapui5/blob/main/docs/06_SAP_Fiori_Elements/displaying-an-illustrated-message-when-no-data-is-found-f9925b6.md
[rw-choose]: https://redwood.oracle.com/?pageId=GUIDEG10&page=shell&shell=content-page
[rw-detail]: https://redwood.oracle.com/?pageId=GUIDEG15&page=shell&shell=content-page
[rw-ace]: https://redwood.oracle.com/?pageId=GUIDEC7&page=shell&shell=content-page
[rw-item]: https://redwood.oracle.com/?pageId=GUIDEC26&page=shell&shell=content-page
[rw-guided]: https://redwood.oracle.com/?pageId=GUIDEC9&page=shell&shell=content-page
