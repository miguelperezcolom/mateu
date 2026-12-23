---
title: High-density screens
description: Pack more information on a single page for operational workflows where every pixel counts.
---

**Status:** ✅ Implemented — `@Compact`

## Intent

Pack the maximum amount of relevant information on a single screen so operational users can work without scrolling or switching context.

## Problem

Standard-density forms are designed for casual or occasional users: generous spacing, large controls, generous whitespace. That trade-off reverses for high-frequency operational screens — hotel check-in, call-centre detail views, trading dashboards, warehouse picking stations — where experienced users know the layout and pay the cost of scrolling or multiple tabs in every single action they take.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Annotate the page class with `@Compact`.

```java
@UI("/checkin/:id")
@Compact
@Style(StyleConstants.FULL_WIDTH_WITH_PADDING)
@Zones({
    @Zone(name = "left",  width = "64%"),
    @Zone(name = "right", width = "36%")
})
public class CheckInForm { ... }
```

`@Compact` injects a Lumo CSS custom-property block onto the page container. Because Vaadin's design tokens cascade through shadow DOM, every component inside is automatically condensed:

- Form layout inter-row gap reduced from ~`1em` to `0.2rem`
- Control heights compressed (`--lumo-size-*` reduced by ~25 %)
- Spacing tokens reduced proportionally
- Field labels rendered at `xs` font size with tighter line height
- Form-layout minimum column width reduced to `7em` (allows more columns at the same viewport width)
- Grid/table rows rendered with Vaadin's built-in `compact` row theme

Font size is intentionally left at the normal Lumo value so body text stays legible.

![High-density form — 4 columns with compact spacing](/images/docs/ux-patterns/high-density.png)

## The whole app at once — `@App(density)`

`@Compact` condenses one page. A back office that is dense everywhere declares it once on the app:

```java
@UI("")
@App(density = Density.COMPACT, densityToggle = true)
public class BackOffice { ... }
```

### Denser still — `Density.DENSE`

For staff who work all day on one screen, `@App(density = Density.DENSE)` (experimental, YAML
`density: dense`) puts the labels above short fields, uses smaller text and rows of about 26px, and fits a
month of days of a `MatrixGrid` or a `PlanningBoard` on a laptop. It is never inferred. With
`densityToggle` the switch goes between dense and the ordinary density. A phone, a touch screen or a
window narrower than 768px draws it as `COMPACT`, and follows the window when it is resized. Redwood
draws it; the other renderers draw it as `COMPACT` for now. .NET `[App(Density = Density.Dense)]`, Python
`@app(density=Density.DENSE)`, TypeScript `@app({ density: "dense" })`; on the wire `"density": "dense"`.

Every screen of the app — the shell's menu and header, forms and listings — then uses the compact
preset of the design system it is drawn with (Lumo/Aura size tokens, UI5's compact content density,
SLDS and Primer small sizes, JET's compact variants on Redwood — Spectra page templates untouched —,
a tighter theme scale on React Native, smaller rows in IntelliJ). The font size never shrinks.
`densityToggle = true` adds a **Compact view** switch next to the theme toggle so each user can go
back to the ordinary density; it is off unless the app turns it on, and the user's choice is kept on
the device (`localStorage['mateu-density']` on the web). `@Compact` on a page still applies to that
page in an ordinary app.

YAML: `density: COMPACT` and `densityToggle: true` on a `type: AppShell`. .NET
`[App(Density = Density.Compact, DensityToggle = true)]`, Python `@app(density="compact",
density_toggle=True)`, TypeScript `@app({ density: "compact", densityToggle: true })`. On the wire:
`App.density` (`"compact"` or absent) and `App.densityToggle` (case `density-app`; which density a
renderer applies: `conformance/client/density.json`).

## Combining with other patterns

`@Compact` pairs naturally with:

| Technique | Why |
|---|---|
| `@Zones` | Two or three columns side by side maximise the use of horizontal space |
| `@Style(StyleConstants.FULL_WIDTH_WITH_PADDING)` | Extend the form to the full viewport width instead of the default `900px` cap |
| `@Tab` | Group secondary information into tabs so the primary data stays visible |
| `@PlainText` on read-only fields | Eliminates input chrome (border, background) for display-only values |
| `@ReadOnly` | Locks the form when the user is inspecting, not editing |

## Structure example

```
┌────────────────────────────────────────────────────────────┐
│  Locator  Hotel  Agency  Stay  Board  Balance              │  ← header strip
├──────────────────────────────┬─────────────────────────────┤
│ Overview              col×8  │ Amounts (grid)              │
│  Waiting  RateRef  Type …    │                             │
├──────────────────────────────┤ Room                        │
│ Check-in              col×6  │  Room no  Beds  Status …    │
│  Room no  Type  Upgrade …    │                             │
├──────────────────────────────┤ Guest history               │
│ Guests (grid)                │  Loyalty  Last hotel …      │
├──────────────────────────────┤                             │
│ Customer             col×8   │ Folios / Deposits           │
│  [Profile] [Company] …       │  Credit  Card  Balance …    │
└──────────────────────────────┴─────────────────────────────┘
```

## Partial compact

If only part of a page needs high density (e.g. a single section with a dense grid inside a normal-density page) apply `StyleConstants.COMPACT` directly via `@Style` on that field or element rather than the whole class:

```java
@Style(StyleConstants.COMPACT)
List<LineItem> lines;
```

## Principles served

- **Minimize navigation** — all relevant data visible in one screen, no scrolling or tab-switching
- **Workflow over screens** — the screen is shaped around the operational task, not the data model
- **Keyboard-first** — high-density users rely on tab order and keyboard shortcuts; `@Compact` does not affect focus or tab stops

**See it live in the Explorer:** [High density (@Compact)](https://explorer.mateu.io/behaviour/form-layout/compact)
