---
title: "Code"
description: Code in colour, with its spaces, a Copy button and line numbers — and what changed between two versions of it.
---

Shows a piece of code as it is written: monospaced, with its spaces and line breaks, in colour, with a
button that copies it. Give it the previous text too and it shows **what changed**.

Nothing in it is a template or HTML: `${state.hotel}` and `<b>` are shown as they are.

## Basic usage

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
Code.builder()
    .fileName("src/Rates.java")      // names the block, and its extension the language
    .code(source)
    .lineNumbers(true)
    .build()
```

```yaml
type: Code
language: json
code: |
  {"hotel": "Mirador", "rooms": 120}
```

## Properties

| Property | Type | Default | Description |
|---|---|---|---|
| `code` | String | — | The text |
| `language` | String | by the extension of `fileName` | `java`, `typescript`, `python`, `csharp`, `rust`, `json`, `yaml`, `xml`, `sql`, `bash`, `markdown`… With none, or one it does not know, the text has no colours |
| `fileName` | String | — | Shown over the code |
| `before` | String | — | The text `code` replaces: the difference between both is shown |
| `lineNumbers` | boolean | `false` | Each line says its number. Selecting the code does not take the numbers along |
| `firstLine` | int | `1` | The number of the first line, for a fragment of a longer file |
| `wrapLines` | boolean | `false` | Long lines go on below. Otherwise they scroll sideways, with the keyboard too |
| `lineActionId` | String | — | The action a line's number runs (below) |
| `style` | String | `""` | Inline CSS. With a `height` or a `max-height` the code scrolls inside |
| `cssClasses` | String | `""` | CSS class names |

## What changed

```java
Code.builder()
    .fileName("src/Rates.java")
    .before(pull.oldText())
    .code(pull.newText())
    .lineNumbers(true)
    .build()
```

Removed lines have a `−` and a red background, added ones a `+` and a green one. Long runs that did not change
are folded behind a button that says how many lines they are. An empty `before` shows a file that is new.

## Acting on a line

With a `lineActionId` each line's number is a button. The action gets `_line`, and in a difference `_side`:
`before` (a removed line, or the left number) or `after`.

```java
Component file = Code.builder().fileName("src/Rates.java").code(source).lineActionId("commentLine").build();

@Action
public Object commentLine(HttpRequest httpRequest) {
    int line = ((Number) httpRequest.runActionRq().parameters().get("_line")).intValue();
    return new Message("Comment on line " + line);
}
```

## When to use it

Examples, a configuration, a log, a request and its answer, a review of changes. For text with a small
snippet in it, [`Markdown`](/java-ui-definition/components/markdown/) is enough. To **edit** code use a field
with the `textarea` or `html` [stereotypes](/java-ui-definition/annotations/field-types/).

Very long texts are shown without colours (over 500,000 characters), and two versions with thousands of
different lines are shown as replaced. Every renderer draws it; the mobile app without colours.
