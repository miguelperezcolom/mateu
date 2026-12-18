---
title: "Quality and testing: the conformance matrix"
description: "How every Mateu component is checked in every renderer and against every backend — rendering, geometry, accessibility, keyboard, interactions, contract equality, visual changes and fuzzing — and how to run it with one command."
---

Mateu draws one model with many renderers (Vaadin, Vaadin Aura, Redwood, Primer, SAP Fiori,
Salesforce SLDS, React Native, the desktop app) and serves it from many backends (Spring MVC,
Spring WebFlux, Quarkus, Micronaut, Helidon, .NET, Python, TypeScript, or a static bundle). A
component that looks right in one combination can be cut, unreadable or broken in another. The
**conformance matrix** looks at every component in every combination, automatically, on every pull
request and every night.

## What it checks

The matrix opens a **gallery**: one page per documented component, in all its variants and states —
empty, disabled, read-only, required, with a validation error, very long texts, right-to-left and
CJK text, many items — and one page per page template (welcome, dashboard, collection-detail,
overviews, hero search, wizard, foldout, data management, message pages, empty states…). The
gallery is written in YAML, so every backend serves exactly the same screens.

For each page, renderer, backend and view (light and dark; desktop, tablet, phone and 320 px, which
is what a desktop at 400 % zoom shows):

| Check | What fails it |
|---|---|
| Renders | an error text, an "unsupported component" placeholder, a blank screen, an error the server answered |
| Geometry | a control or label cut off, content drawn on top of other content, the page scrolling sideways, phone tap targets under 24 px |
| Accessibility | any axe-core WCAG 2.2 A/AA violation, contrast included, in light and dark |
| Keyboard | a control the Tab key never reaches, a keyboard trap, focus that cannot be seen, focus hidden under a sticky header or footer |
| Text spacing and motion | content cut or overlapping with WCAG 1.4.12 text spacing; endless animations with *reduce motion* on |
| Console | a JavaScript error, an uncaught exception, a failed Mateu request |
| Interactions | a tab that cannot be selected, a disclosure that does not open, a text box that ignores typing, plus each page's own tasks: a refused save marks the field, says why, announces it and moves focus there; an overlay opens, closes with Esc and gives focus back |
| Contract | a backend answering a different wire than the reference backend for the same page |
| Visual | a screenshot that changed since the last nightly run (reported, with the diff image) |
| Fuzzing | generated component trees — valid ones, and ones with a deliberate defect such as an unknown type, wrong value types, a 20 000-character text, 120 levels of nesting or an HTML/script payload — must never crash the renderer, run the payload or leave a blank screen |

Known findings are listed per renderer and may only shrink: a new finding fails the run, and a
fixed one has to be removed from the list, so every fix is recorded. All backends are held to the
same list, because a backend must never change what a renderer draws.

The parts of user experience that need judgement — Nielsen's heuristics per page template,
adherence to each design system's own guidelines, the same behaviour on every renderer — are
reviewed from the matrix's screenshots with a written checklist (`.claude/skills/ux-audit` in the
repository).

## Run it locally

From a clone of the repository, with Java 21, Maven, Node 24 and Python 3.12:

```bash
conformance/matrix/run.sh
```

That builds what it needs, starts the gallery on Spring MVC, Python and TypeScript, runs the
contract diff and the browser matrix with the Vaadin renderer, and writes
`conformance/matrix/report/index.html`. To choose renderers and backends:

```bash
conformance/matrix/run.sh --renderers vaadin,aura,primer --backends mvc,webflux,python
conformance/matrix/run.sh --all --full          # everything, all views, 100 fuzz cases
conformance/matrix/run.sh --routes button,grid  # just some gallery pages
node conformance/matrix/fuzz-gen.mjs --seed 1017 --invalid   # print one fuzz case to reproduce it
```

`--all` covers the six web renderers and the nine backends (.NET runs in a container if the SDK is
not installed). Renderers are run **pairwise**: every renderer on Spring MVC, and Vaadin on every
backend — the contract diff proves the backends answer the same wire, so the full product adds
little (`--product` runs it anyway).

## In CI

- **Pull requests** that touch the framework run the fast subset: Vaadin on Spring MVC and on
  Python, desktop and phone, the contract diff between Spring MVC, Python and TypeScript, 16 fuzz
  cases, and a visual diff against the last nightly run, summarised on the pull request's checks
  page with the full HTML report as an artifact.
- **Every night** the full matrix runs — every web renderer, every backend, every view, 100 fuzz
  cases — and an issue labelled `conformance-matrix` is opened (or updated) with the summary and the
  commands to reproduce each failure.

## What is not covered yet

- **React Native** is checked through its web build, which shows its layout, names and roles but
  not native gestures, the on-screen keyboard or VoiceOver/TalkBack.
- **The desktop app and the IntelliJ plugin** draw with Swing, which a browser cannot drive; they
  keep their own renderer tests and smoke tests.
- **Redwood inside Oracle Visual Builder** needs Oracle's runtime; the self-hosted Redwood renderer
  is what the matrix checks.
- Flows that need code behind them (CRUD, long-running jobs, slow connections, session expiry,
  optimistic locking) are covered by the end-to-end suites on the Java test app rather than the
  YAML gallery.
