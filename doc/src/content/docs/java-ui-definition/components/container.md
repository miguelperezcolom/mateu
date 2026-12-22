---
title: "Container"
---

Wraps **one** component, to give it a style of its own (a background, a border, some padding) or to group it.

## Basic usage

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
new Container(myContent)
```

## Properties

| Property | Type | Default | Description |
|---|---|---|---|
| `content` | `Component` | — | The component to wrap |
| `style` | String | `""` | Inline CSS |
| `cssClasses` | String | `""` | CSS class names |

## Example

```java
new Container(
    VerticalLayout.builder()
        .content(List.of(
            new Text("Top"),
            new Text("Bottom")
        ))
        .build()
)
```

## How wide it is

On Vaadin a container is centred and never wider than 1200 px:

- directly on a page or in a card, it fills the width, up to those 1200 px;
- inside a vertical or horizontal layout, it is as wide as its content.

The other renderers draw the box alone, and the layout around it decides the width. To limit the width
on every renderer, say so in `style` (`max-width: 60rem`). The width of a whole page is
[`@PageWidth`](/ux-patterns/choosing-a-page-template/#step-2--data-density-from-the-content), not a
container.

For several children, use `Div` or a [layout](/java-ui-definition/layouts/). To make a component take
all the width of its place, use [FullWidth](/java-ui-definition/components/full-width/).

**See it live in the Explorer:** [Stacks & boxes](https://explorer.mateu.io/components/layout/stacks)
