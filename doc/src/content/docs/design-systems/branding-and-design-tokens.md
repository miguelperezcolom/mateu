---
title: "Branding & design tokens (make it look like your brand)"
description: "How a Mateu app takes on a corporate brand through a token layer — and, honestly, where the declarative model ends and an escape hatch begins."
---

The most credible criticism of a generated UI is *"will it look like our brand, or like the
framework?"*. The honest answer has two parts: **most of it is a token layer you set once**, and the
rest is an explicit, bounded escape hatch. This page covers both, so you can scope adoption with eyes
open.

## The brand is a token layer, set once

Because the UI is *declared* and the look lives in the renderer, branding is **CSS custom properties**,
not per-screen work. Set them once and every generated screen is on-brand at once — no screen is
touched. Mateu's production `mateu-vaadin` renderer themes through **Lumo variables** (`--lumo-*`), and
Mateu's own components read those variables (with fallbacks), so a corporate theme is a set of Lumo
overrides driven by your tokens. The renderer already ships its own look on top of Lumo (outlined
fields, softer corners, slate neutrals — see [the Vaadin renderer's look](/java-ui-definition/annotations/styling/#the-vaadin-renderers-look));
your brand tokens override it the same way they override stock Lumo.

A worked example ships in the repo: [`frontend/reference-renderer/brand-theme.css`](/design-systems/reference-renderer/)
themes a demo to a fictitious brand ("Acme") — a red `#D2232A` and a gold `#CA9C4E`. Its shape:

```css
:root {
  /* 1 · brand tokens (once) */
  --brand-red: #d2232a; --brand-gold: #ca9c4e; --brand-ink: #1f1a17; /* … */
}
/* 2 · map to Lumo → themes the production mateu-vaadin renderer */
html mateu-ui, html mateu-ui[theme] {
  --lumo-primary-color: var(--brand-red);
  --lumo-primary-text-color: #8f1418;
  --lumo-error-color: var(--brand-red);
  --lumo-border-radius-m: 10px;
  --lumo-font-family: var(--brand-font-body);
}
```

Put the Lumo overrides on `mateu-ui`, not on `:root`. The renderer re-declares Lumo's tokens on its
own `<mateu-ui>` element, so that a page embedding a Mateu app can't repaint it by accident
([embedding](/mateu-about/embed/)), and a closer declaration wins. `html mateu-ui[theme]` is one
selector more specific than the renderer's own rules, so it wins in light and dark mode and in both
looks (the default and `data-mateu-look="classic"`). For a token that should change only in dark
mode, use `html mateu-ui[theme~='dark']`.

Run the [reference renderer](/design-systems/reference-renderer/) and flip the **Theme** switch to see
the *same wire* rendered default vs. branded — the proof that brand is a layer, not a rewrite:

| Default | Brand tokens applied |
|---|---|
| ![Default theme](/images/docs/branding/brand-demo-default.png) | ![Brand theme](/images/docs/branding/brand-demo-brand.png) |

Nothing in the definition changed between the two — only the token layer. **Proven at scale:** Wefox ran
on Mateu with its own corporate design system in production.

### Optional looks for Vaadin with Lumo

Pick a look for the work people do most often. These are the same orders in
the same space, with the first row selected. Each look supports light and dark
mode, uses tabular figures in grid cells and marks selection at the leading edge.
The default appearance stays in place until you opt in.

| Look | Light | Dark |
| --- | --- | --- |
| **Lagoon** · everyday forms and lists. Teal actions, soft corners and a contrasting focus ring. | ![Lagoon purchase orders in light mode](/images/docs/branding/lagoon-light.png) | ![Lagoon purchase orders in dark mode](/images/docs/branding/lagoon-dark.png) |
| **Ledger** · repeated lookups. Indigo actions, shorter rows and 2rem medium controls fit more records in view. | ![Ledger purchase orders in light mode](/images/docs/branding/ledger-light.png) | ![Ledger purchase orders in dark mode](/images/docs/branding/ledger-dark.png) |
| **Lectura** · long records and reports. Warm surfaces, a local serif font stack and generous line spacing. | ![Lectura purchase orders in light mode](/images/docs/branding/lectura-light.png) | ![Lectura purchase orders in dark mode](/images/docs/branding/lectura-dark.png) |

Set one value on the application host (`mateu-ui` or `mateu-ux`) to leave other
apps on the page alone. The examples below can share a page.

```html
<mateu-ui baseUrl="/contacts" data-mateu-look="lagoon"></mateu-ui>
<mateu-ui baseUrl="/orders" data-mateu-look="ledger"></mateu-ui>
<mateu-ui baseUrl="/reports" data-mateu-look="lectura"></mateu-ui>
```

On a dedicated page, set `<html data-mateu-look="ledger">` to include overlays
mounted outside the app. A local look takes precedence inside the host.
Use `data-mateu-look="classic"` on a host to keep stock Lumo. To revert, restore
the previous value or remove the attribute to follow the surrounding page.
Compact view is independent and still overrides control sizes and spacing.

Customise a single preset with the same token overrides as the default look:

```css
html mateu-ui[data-mateu-look="ledger"] {
  --vaadin-grid-cell-padding: 0.25rem 0.75rem;
  --mateu-grid-header-color: var(--lumo-primary-text-color);
}
```

Custom elements can use `--mateu-subtle-background`, `--mateu-border-color` and
`--vaadin-focus-ring-color`. Lagoon also exposes paired attention colours:
`var(--mateu-lagoon-attention, var(--mateu-subtle-background))` for the
background and `var(--mateu-lagoon-attention-text, var(--lumo-body-text-color))`
for the label. Always name the state. Align amounts at the end of their column
and include the currency in the heading or value. The app controls column
widths, units, labels and page structure.

### The Aura renderer: brand it with Aura's tokens

[`mateu-vaadin-aura`](/design-systems/vaadin-aura/) themes the same renderer with Vaadin's Aura, and
there the brand is Aura's tokens, not Lumo's — the accent, the app background, the corner radius,
the type — on the page and on `mateu-ui`, the same selector rule as above:

```css
html, html mateu-ui, html mateu-ui[theme] {
  --aura-accent-color-light: var(--brand-red);
  --aura-accent-color-dark: #ff6b6b;
  --aura-base-radius: 5;
  --aura-font-family: var(--brand-font-body);
}
```

Mateu's own components follow them through the renderer's bridge (it declares the `--lumo-*` names
they read in Aura's terms); `--lumo-*` overrides do not theme the Aura renderer.

### Logos & fonts (bring your own asset)
Colour and type are tokens; the **logo is your trademark** — drop the official asset into the app
shell's `logo` slot rather than committing it to the framework. Corporate **webfonts** are licensed
assets: point the `--…-font-*` tokens at your self-hosted font. (The example uses safe fallbacks and
a placeholder wordmark, on purpose.)

## Where the token layer ends — the escape-hatch playbook

Tokens cover **visual style** (colour, type, spacing, radius). They do **not** cover **novel structure,
non-catalogue widgets, or bespoke micro-interactions/animation** — that is the honest ceiling of any
declarative model (production server-driven UI at Airbnb/DoorDash is layout-level by design too). For
those, Mateu has explicit, relegated escape hatches. Reach for the smallest one that fits:

| Need | Hatch | Cost |
|---|---|---|
| One field looks/behaves specially | **custom field** (stereotype + a web-component) | small; still declared |
| A one-off widget on a screen | **`Element`** (arbitrary custom element + attrs + events) | small; hand-written markup behind a Mateu node |
| Render a non-Mateu domain object as UI | **`ComponentAdapter`** | medium; you own the adapter + its round-trip |
| A whole screen must be bespoke | **custom renderer** for that component type in your DS | larger; you own that renderer surface |
| A pinch of client behaviour | **`run-js`** | small; last resort |

Every hatch **forfeits generation for that surface** (you now maintain code there) — which is exactly
why they are the exception, not the entry cost. See
[Escaping the framework](/java-user-manual/advanced/escaping-the-framework/) and
[Component adapter](/java-ui-definition/interfaces/component-adapter/).

## Scope guardrail (the decision rule)

State, in the adoption decision, which surfaces are in scope for Mateu — this turns a real gap into a
bounded, accepted risk:

- **Operational / back-office / internal tools** (CRUD, forms, wizards, dashboards, check-in, folios):
  declarative + theme. The gap here is negligible and the velocity payoff is largest. **Default yes.**
- **Brand-consistent customer-facing** with standard components: declarative + theme + the occasional
  custom field.
- **Design-led / marketing / booking flows** with bespoke motion and pixel-perfect art direction:
  escape hatch or keep hand-coded. **Default: out of scope for generation** — use Mateu where it wins.

Decision rule in one line: *consistent & operational → declarative + theme; bespoke & brand-led →
escape hatch or hand-coded.*

## Before adopting: prove it against your brand

Do this once, early, and the severity of the "design gap" stops being an opinion:

1. Build your **token layer** (map your palette/type to `--lumo-*`).
2. Reproduce **2–3 representative screens** spanning the spectrum: one operational (expected easy) and
   one deliberately design-led candidate.
3. Measure how much lands via the theme vs. needs an escape hatch — and write down the scope guardrail
   from what you find.
