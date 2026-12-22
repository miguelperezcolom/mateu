---
title: "HeroSection"
---

The band that opens a landing or welcome page: a short line, a big title, a subtitle and, under them, whatever invites the user to act. It stands on a deep tone or beside an image.

![A centred hero on the ocean tone, with a button, and one with an image](/images/docs/hero-section/hero-section.png)

For a whole page there is less to write: a class that extends [`Welcome`](/ux-patterns/welcome-page/) or [`HeroSearch`](/ux-patterns/hero-search/) draws its hero from the methods it overrides, and `@WelcomeBanner` puts one on any page. Use the component when you compose the page yourself.

## Basic usage

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
HeroSection.builder()
    .overline("Winter 2026")
    .title("Stay three nights, pay two")
    .subtitle("Every weekend from December to February")
    .tone(HeroTone.pine)
    .centered(true)
    .content(List.of(
        Button.builder()
            .label("Book the offer")
            .actionId("bookOffer")
            .buttonStyle(ButtonStyle.primary)
            .callable(() -> Message.success("Offer 3x2 added to the booking"))
            .build()))
    .build()
```

In YAML:

```yaml
- type: HeroSection
  overline: Winter 2026
  title: Stay three nights, pay two
  subtitle: Every weekend from December to February
  tone: pine
  centered: true
  content:
    - {type: Button, label: See the offer, buttonStyle: primary, actionable: {type: RouteLink, route: offers}}
```

## Properties

| Property | Type | Default | Description |
|---|---|---|---|
| `title` | String | — | The big title |
| `subtitle` | String | — | One line under the title |
| `overline` | String | — | A short line above the title: a greeting, a season, the area the page belongs to (experimental) |
| `tone` | `HeroTone` | `auto` | The band's colour (experimental), see below |
| `centered` | boolean | false | Centres the texts and the content |
| `image` | String | — | URL of a picture, see below |
| `height` | String | `12rem` | Minimum height, as a CSS length; the band grows with its content |
| `content` | `List<Component>` | — | Components under the subtitle, side by side: buttons, a search box |
| `id` | String | — | Component id |
| `style` | String | — | Inline CSS |
| `cssClasses` | String | — | CSS class names |

## Tone

`HeroTone` has nine deep colours, all with light text: `ocean`, `pine`, `lilac`, `teal`, `rose`, `pebble`, `slate`, `plum` and `sienna`. `auto` leaves the choice to the renderer: on Vaadin, a dark shade of the app's accent colour.

## Image

```java
HeroSection.builder()
    .title("Grand Hotel Mirador")
    .subtitle("Over the bay since 1928")
    .image("/images/bay.svg")
    .height("14rem")
    .build()
```

On Vaadin the picture sits at the end side of the band and the texts at the start, so `centered` does not apply. The other renderers put it behind the texts, darkened to keep them readable.

## Tip

One hero per page, at the top. For a message inside a page use a [Notice](/ux-patterns/notice/) or a [CalloutCard](/ux-patterns/callout-card/).

**See it live in the Explorer:** [Entity header & hero](https://explorer.mateu.io/components/display/headers)
