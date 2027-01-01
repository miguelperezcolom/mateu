---
name: mateu-ux-review
description: Review the UX of a running app made with Mateu — whether each screen looks good and makes sense first, then a verdict per layer (information architecture, UX, graphic design) from a list of checkable rules, task walkthroughs and accessibility — with evidence for every finding, P1 to P3 priorities, and generator faults told apart from app faults. Use when asked to review, evaluate or audit the UX or usability of a Mateu app, a Mateu renderer or an operations console built with Mateu. Triggers on UX review, usability review, heuristic evaluation, does this screen look good, does this screen make sense, information architecture review, visual design review, is this UI usable, review the console, UX audit, synthetic users, cognitive walkthrough.
---

# Reviewing the UX of a Mateu app

Answer one question: **do these screens look good and make sense to the people who work with them?**
The rules and the manuals behind them are the means. A screen can pass every rule and still need
work; say so when it does.

The rules are in [reference/rules.md](reference/rules.md), each with an id to cite. Their sources,
how each one is checked and which manual wins when two disagree are in
`https://mateu.io/ux-patterns/ux-rules/`
([source](https://github.com/miguelperezcolom/mateu/blob/master/doc/src/content/docs/ux-patterns/ux-rules.md)).

This is a review, not a repair: do not change the app or the generator unless asked to.

## Before you touch anything: demo data only

> **Create, edit, delete, retry, cancel and bulk actions are exercised on demo data only.**

- Find out what the app is connected to before pressing a button: its profile, its database, the
  address. "It is only a test" is not evidence.
- If it is production, or you cannot tell, **only look**: open screens, filter, sort, open a dialog
  and cancel it. Never confirm one. List what you could not exercise as *not reviewed*.
- Opening a screen can act too (an `OnLoad` action, a screen that marks things as read). Look at the
  network calls of the first load before walking the rest.
- Actions that reach out of the app (send an email, call a partner, start a process) need an
  isolated environment, not just demo rows.
- Screenshots can show personal data. Do not publish them, or put them in a public repository,
  without checking.

## 1. Fix the scope

Write down, in a few lines:

- **who** uses the app and for what. If nobody says, write your assumption and mark it as one;
- the **version**, the **renderer** and its design system: judge Fiori by Fiori, Redwood by Redwood;
- **themes and widths**: light and dark if it has both, 1440 and 390 pixels wide at least;
- **3 to 7 tasks** the users do most, as goals, without saying where to click ("find yesterday's
  failed orders and retry one").

Then choose a **small set of screens first**: a listing, a record, a form, a wizard, a dashboard, a
list with its detail, and the menu. Finish those before going wide. Many Mateu screens come from the
same defaults, so a fault in seven screens is usually the fault of the whole app.

## 2. Run it, with realistic data

Start the app with the **mateu-run** skill. Three tidy rows hide most problems, so the demo data
needs, at least:

- hundreds of rows in one listing, and one listing with none;
- long names, missing values, large and negative amounts, old and recent dates;
- every state a record can have, the bad ones included.

## 3. Look at each screen as a whole

**Do this before reading any rule.** Open the screen in a real browser, take a screenshot
([screenshot.mjs](../mateu-run/scripts/screenshot.mjs) does it from the command line) and look at
the picture, not at the DOM. An empty accessibility tree or a clean axe report says nothing about
how it looks.

Answer in plain words, one or two sentences each:

1. **Does it look good?** What the eye meets first, spacing, alignment, density, balance, the use of
   the width, anything stranded or out of scale.
2. **Does it make sense?** What the screen is for, what matters most, what to do next; whether the
   order, the groups and the words are the user's; whether anything is empty or said twice; whether
   this is the right pattern for the task.

Then give a verdict: **good**, **acceptable** or **needs work**, with the reason. Do not soften it:
"works, but it looks like a database form" is a useful verdict. The `SCR` rules describe what good
and bad look like and give you ids to cite.

**Look hardest at the defaults.** Find out which screens come from a plain class or a short YAML file
with no layout hints. That is what most developers will ship, so judge it as a finished screen. If
an ordinary screen only reads well after adding hints, the default has a finding.

## 4. Go layer by layer

A screen has three layers. Take them **in this order**, and give each one a verdict of its own (good,
acceptable or needs work) with the reason:

| Layer | Rules | How |
|---|---|---|
| 1. **Information architecture**: is it about the right thing, and is each thing in its place? | `IA` | See below |
| 2. **UX**: can people do the work quickly and without mistakes? | `LST`, `REC`, `FRM`, `WIZ`, `DSH`, `NAV`, `MSG`, `STA`, `ACT`, `A11Y` | The groups that apply, and the tasks of step 5 |
| 3. **Graphic design**: does the look help? | `GD` | On the screenshots, light and dark; blur one for GD-01 |

The verdict of the screen is never better than its worst layer. A fault in one layer often shows in the
next: six equal buttons look like a graphic problem, and are a problem of priorities. Report it where
it starts.

**The information architecture pass.** Do it before the other two, because it can make them pointless:

1. Say the main task of the screen in one sentence that starts with a verb. If you cannot, that is the
   first finding (IA-01).
2. Write the ORCA table of the screen from what it shows: its **o**bjects, their **r**elationships,
   the **c**alls to action and the **a**ttributes.
3. Rank the attributes and the actions by how much the tasks of step 1 need them. The ranking is yours,
   so mark it as assumed unless somebody who does the work confirmed it.
4. Compare the ranking with the screen: title, header, tabs, default columns, buttons, "More". Every
   difference is a candidate finding (IA-03 to IA-06, IA-10).
5. Follow every relationship. Can the related record be opened? Does the way end anywhere (IA-07,
   IA-08)? Does the same object look and work the same on every screen (IA-13)?
6. Count the steps of the most frequent task and compare them with the others (IA-14).

`https://mateu.io/ux-patterns/designing-a-screen/` has the method, what each result becomes in Mateu,
and an example worked out.

For each rule write *yes*, *no* or *does not apply*; nothing is skipped in silence. Measure what can be measured (contrast, target size, sideways
scrolling, focus) instead of judging it by eye.

An automated rule in the docs is proved on Mateu's own test screens, not on this app.

## 5. Walk the tasks

Do each task **knowing only its goal**: no code, no docs. Do it as a first-time user with a mouse,
again with the keyboard only, and again at phone width if people use it there. At every step ask:

1. Will they know what to do now?
2. Will they see the control that does it?
3. Will they connect it with what they want?
4. Once pressed, will they understand the answer?

A *no* is a finding. Count steps, wrong turns and errors, and make one mistake on purpose (a missing
field, a wrong filter, a link to something deleted) to see how one gets out of it.

If you use another agent as the first-time user, give it only the goal and the address. This
simulates people; it does not replace them, so never report it as user testing.

## 6. Write the findings

Keep these three apart:

| Say | When |
|---|---|
| **Observed** | You saw it or measured it. Give the screenshot, the number or the steps. |
| **Assumed** | You infer it, from the code or from experience. Say what would confirm it. |
| **Not reviewed** | You could not open it, or it was not safe to try. Say why. |

No evidence, no finding: write it as an assumption or leave it out. Reproduce a finding once more
before you write it down, after a reload.

### Whose fault is it?

Screens made with Mateu have two authors. Decide it for every finding:

| It is | When | Goes to |
|---|---|---|
| **generator** | A plain class or YAML with the same shape gives the same fault, on any app. Contrast, focus, spacing, default order and default texts are usually here. | Mateu: an issue with the smallest class or YAML that shows it |
| **app** | It goes away by changing what the app declares: labels, the order of the fields, the number of columns, the pattern, the messages, the data. | The app, with the change to make |
| **both** | The app could avoid it, but the default led there. | Both: the workaround for the app, the better default for Mateu |
| **upstream** | It is inside the design system's own component. | Mateu, to work around or report |

To tell them apart, rebuild the screen in miniature: one class or YAML file with the same shape and
no hints. If the fault is there, it is the generator's. If you did not do it, write *app (assumed)*
or *generator (assumed)*. Two more signs: the same fault on unrelated screens points to the
generator, and one that shows on a single renderer points to that renderer.

### Priorities

| Priority | Meaning |
|---|---|
| **P1** | blocks or misleads the user, or fails WCAG AA |
| **P2** | slows the user down or causes recoverable errors |
| **P3** | polish: inconsistency, visual noise, sub-optimal default |

Rate what it does to the user, not how easy it is to fix.

## 7. The report

Use [reference/report-template.md](reference/report-template.md). In this order:

1. **The answer**: do the screens look good and make sense? The three things to fix first.
2. **Screens**: one row each, with the verdict of each layer, the reason and the screenshot.
3. **The three layers**: what was found in information architecture, UX and graphic design.
4. **Findings**: one row each, worst first, with the same columns as Mateu's own reviews.
5. **Tasks**: steps, errors, completed or not.
6. **What was not reviewed**, and what was assumed.

Group faults with one cause into one finding and list the screens it affects: one default to fix is
more useful than thirty rows. Say what works well too, so nobody breaks it while fixing the rest.

Inside the Mateu repository, reviews live in `design/ux-review/`, and `e2e/ux/` has the tools to
photograph and measure a whole app (`catalogue.mjs`, `contact-sheet.mjs`, `tasks.mjs`,
`zoom-forced.mjs`). Read the earlier findings first, so that you do not report a known one as new.

## Related

- **mateu-run** — start the app and take screenshots.
- **mateu-screen** — choose the right pattern when SCR-08 or IA-01 fails.
- **mateu**, **mateu-yaml**, **mateu-dotnet**, **mateu-python**, **mateu-typescript**, **mateu-rust** — fix the findings that belong to the app.
