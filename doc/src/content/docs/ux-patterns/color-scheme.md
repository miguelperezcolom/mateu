---
title: Default colour scheme
description: An app opens in light, dark or the device's scheme until the user flips the theme toggle — with no flash of the other scheme.
---

**Status:** ✅ Implemented (`@Experimental` since 3.0.22)

## Intent

Some apps belong in one scheme: a control-room console that runs all night is dark, a printed-form
back office is light. The app should say so, and still let the user choose for themselves.

## Solution

Declare the scheme the app opens in:

```java
@UI("")
@App(themeToggle = true, defaultColorScheme = ColorScheme.dark)
public class Console { ... }
```

```yaml
type: AppShell
themeToggle: true
defaultColorScheme: dark
```

| Value | Behaviour |
|---|---|
| `system` (default) | follow the device's preference (`prefers-color-scheme`) — what every app did before |
| `light` | light, whatever the device prefers |
| `dark` | dark, whatever the device prefers |

The ports: .NET `[App(DefaultColorScheme = ColorScheme.Dark)]`, Python
`@app(default_color_scheme=ColorScheme.DARK)`, TypeScript `@app(…, { defaultColorScheme: "dark" })`;
each port's code-authored `AppShell` and YAML shell take it too.

## The rule

The scheme a page is painted in is, in order:

1. **the user's own choice** — the theme toggle, kept per origin (`localStorage['mateu-theme']`;
   on a phone, the app's own storage);
2. **the app's default scheme** (`light` / `dark`);
3. **the device's preference**.

Flipping the toggle stores the opposite of what is shown; the app's default is never written to
storage, so changing it later reaches every user who never chose. Only while neither the user nor
the app decide does a change of the device's preference repaint the page. The rule is pinned by the
client corpus `conformance/client/color-scheme.json`, run by every client.

## No flash of the other scheme

The wire carries the default as `AppDto.defaultColorScheme`, but that arrives after the first
paint. So the served page also carries it in its head:

```html
<head><meta name="mateu-color-scheme" content="dark">…
```

The renderer's early theme script (`assets/mateu-theme.js`) reads it before the first frame. Java,
.NET, Python and TypeScript servers all write it — for `@App` classes and for YAML-only mounts —
and write nothing for `system`.

## Renderers

| Renderer | Behaviour |
|---|---|
| Vaadin, Aura | applied (early script + shell) |
| Primer, UI5 | applied (`react-renderer/shell/colorScheme.ts`) |
| React Native | applied until the user flips the toggle |
| IntelliJ plugin | reported only: the IDE's theme is the user's |
| Redwood, SLDS | **not applied** — these renderers are light only by design |
