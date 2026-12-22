---
title: "BulletedList"
---

A plain bulleted list of texts, for something the user only reads: what a room includes, the notes on a booking, the preferences of a guest.

## Basic usage

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
BulletedList.builder()
    .items(List.of("Free Wi-Fi", "Airport shuttle", "Pets welcome"))
    .build()
```

In YAML:

```yaml
- type: BulletedList
  items: [Free Wi-Fi in every room, Airport shuttle every 30 minutes, Pets welcome under 10 kg]
```

## Properties

| Property | Type | Default | Description |
|---|---|---|---|
| `items` | `List<String>` | — | The texts, one per bullet. They are plain text: Markdown and HTML in them are shown as written |
| `id` | String | — | Component id |
| `style` | String | — | Inline CSS |
| `cssClasses` | String | — | CSS class names |

## A field of a page

On a page of fields there is nothing to build: put `@BulletedList` on a `List<String>` field and its value is drawn the same way, under the field's label. It is read-only.

```java
@BulletedList
List<String> amenities = List.of("Free Wi-Fi", "Airport shuttle", "Pets welcome");
```

It is short for `@Stereotype(FieldStereotype.bulletedList)`. The annotation (`io.mateu.uidl.annotations`) and the component (`io.mateu.uidl.data`) have the same name, so a class that uses both writes one of them with its package.

## When to use something else

- Each line has a state (done, pending, failed): [StatusList](/ux-patterns/status-list/).
- The user ticks the lines: [Checklist](/ux-patterns/checklist/).
- The lines carry links, bold text or a second level: a list in [Markdown](/java-ui-definition/components/markdown/).
- The lines are records with fields: a [Grid](/java-ui-definition/components/grid/).

**See it live in the Explorer:** [Text, Markdown, links & lists](https://explorer.mateu.io/components/display/text)
