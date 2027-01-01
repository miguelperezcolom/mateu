---
title: "Markdown"
---

Renders Markdown-formatted text as HTML. Useful for rich content, documentation sections, and formatted messages.

## Basic usage

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

```java
Markdown.builder()
    .markdown("# Hello\n\nThis is **bold** and _italic_ text.")
    .build()
```

## Properties

| Property | Type | Default | Description |
|---|---|---|---|
| `markdown` | String | — | Markdown source text |
| `style` | String | `""` | Inline CSS |
| `cssClasses` | String | `""` | CSS class names |

## Examples

```java
// Simple paragraph
var simple = Markdown.builder()
    .markdown("This is a **simple** example.")
    .build();

// Multi-line with headings and lists
var gettingStarted = Markdown.builder()
    .markdown("""
        ## Getting started
        
        1. Install the library
        2. Configure your backend
        3. Define your first `@UI` class
        
        > **Tip:** you can mix declarative and fluent components freely.
        """)
    .build();

// From a resource file
String content = new String(
    getClass().getResourceAsStream("/docs/readme.md").readAllBytes()
);
var readme = Markdown.builder().markdown(content).build();
```

## Values of the page

`${state.x}` and `${data.x}` take the value the page has, as in a `Text`, and follow it: a text that is being
written (an `@Action(sse = true)` that emits `new State(this)`) appears as it comes, without drawing the page
again. The value is Markdown too. Inside code a `${…}` is left as it is written.

```java
@Hidden String answer = "";

Callable<Component> reply = () -> Markdown.builder().markdown("${state.answer}").build();
```

## Code and task lists

A fenced block that says its language gets its colours (` ```json `), and every block has a Copy
button. For a whole file, line numbers or a difference use [`Code`](/java-ui-definition/components/code/). `- [ ]` and `- [x]` are drawn as
boxes, which are not for ticking: that is a field's job.

## Tip

When building help panels, release notes, or any user-facing rich content, `Markdown` is more maintainable than constructing nested `Text` components by hand.

**See it live in the Explorer:** [Text, Markdown, links & lists](https://explorer.mateu.io/components/display/text)
