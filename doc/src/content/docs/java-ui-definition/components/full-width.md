---
title: "FullWidth"
---

Stretches its child component across the full width of its container: the page, a column, a card.

## Basic usage

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
new FullWidth(myContent)
```

## Properties

| Property | Type | Default | Description |
|---|---|---|---|
| `content` | `Component` | — | The component to render full-width |
| `style` | String | `""` | Inline CSS |
| `cssClasses` | String | `""` | CSS class names |

## Example

```java
new FullWidth(
    VerticalLayout.builder()
        .content(List.of(
            new Text("Spans the width of its place"),
            heroImage
        ))
        .build()
)
```

## When to use

Use `FullWidth` for a component that would otherwise keep its natural width, such as a button that
should fill its column, or an image or banner that should reach both sides of the page's content.

It does not leave the place it is in: inside a column it fills that column, and on a page it stops at
the page's margins, not at the edges of the browser. For a page without margins, see
[`@PageWidth`](/ux-patterns/choosing-a-page-template/#step-2--data-density-from-the-content).

**See it live in the Explorer:** [Stacks & boxes](https://explorer.mateu.io/components/layout/stacks)
