---
title: "Code"
description: Code in colour, with its spaces, a Copy button and line numbers — what changed between two versions of it, and comments under its lines.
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
| `sideBySide` | boolean | `false` | With `before`: the two texts in two columns, when there is room (below) |
| `lineActionId` | String | — | The action a line's number runs (below) |
| `notes` | `List<CodeNote>` | — | What is drawn under some lines (below) |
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

With `sideBySide(true)` the old text is on the left and the new one on the right, and the lines that changed face
each other. Long lines go on below. When the component is less than 700 pixels wide (a phone, a narrow panel) both
texts are drawn together, as without it.

## Acting on a line

With a `lineActionId` each line's number is a button. The action gets `_line` and `_endLine`, and in a difference
`_side`: `before` (a removed line, or the left number) or `after`.

- A click sends the same number in both.
- With Shift, it sends the lines from the last one clicked to this one, on the same side.
- With the keyboard, all the numbers are one stop of the Tab key. The arrows, Home and End go from line to line;
  Enter is a click and Shift+Enter a click with Shift.
- On a touch screen only one line can be picked: there is no gesture for several yet.

```java
Component file = Code.builder().fileName("src/Rates.java").code(source).lineActionId("commentLine").build();

@Action
public Object commentLine(HttpRequest httpRequest) {
    int line = ((Number) httpRequest.runActionRq().parameters().get("_line")).intValue();
    return new Message("Comment on line " + line);
}
```

## Notes under the lines

A `CodeNote` draws any component under the lines it talks about, and marks them:

```java
Component file = Code.builder()
    .fileName("src/Rates.java")
    .code(source)
    .lineNumbers(true)
    .notes(List.of(
        CodeNote.builder()
            .line(12)
            .endLine(14)
            .content(CommentThread.builder()
                .comments(List.of(Comment.builder().author("Ana").text("Why twice?").build()))
                .build())
            .build()))
    .build();
```

```yaml
type: Code
fileName: rates.json
code: |
  {"hotel": "Mirador",
   "rooms": 120}
notes:
  - line: 2
    content: {type: Text, text: "Since the new wing."}
```

| Property of `CodeNote` | Type | Default | Description |
|---|---|---|---|
| `line` | int | — | The line, as the code numbers it (from `firstLine`) |
| `endLine` | int | `line` | The last line. The note is drawn under it |
| `side` | String | `after` | In a difference, the text the lines are of: `before` or `after`. Side by side, the note is in that column; with no `side` it takes both |
| `content` | Component | — | A `CommentThread`, a form with its buttons, any component. With none the lines are only marked |

A field in a note is a field of the page, and its buttons run the page's actions. Drawing the page again with the
same code keeps the scroll, what the person unfolded and what is being written in a note. A note in a folded run
unfolds the lines around it, and one about a line that is not there is drawn at the end of the code.

## Recipe: review a change

The comments are kept in the page and sent together: a list in its state is all it takes. The line being commented
is state too, and the form is one more note.

```java
@UI("/review")
@Title("Review a change")
public class ChangeReview implements ComponentTreeSupplier {

  public record Remark(int line, int endLine, String side, String text) {}

  static final String BEFORE = "room: Klimt\ncapacity: 40\nguide: Ana\n";
  static final String AFTER = "room: Klimt\ncapacity: 55\nguide: Ana\naudio: true\n";

  public List<Remark> remarks = new ArrayList<>(); // not sent yet
  public int line;                                 // being commented; 0: none
  public int endLine;
  public String side = "after";
  public String comment = "";

  @Override
  public Component component(HttpRequest httpRequest) {
    var notes = new ArrayList<CodeNote>();
    for (var remark : remarks) {
      var thread = CommentThread.builder()
          .comments(List.of(Comment.builder()
              .author("You").timestamp("Not sent yet").text(remark.text()).build()))
          .build();
      notes.add(new CodeNote(remark.line(), remark.endLine(), remark.side(), thread));
    }
    if (line > 0) {
      notes.add(new CodeNote(line, endLine, side, form()));
    }
    Component top = remarks.isEmpty()
        ? new Text("Click a line's number to comment on it, and another with Shift for several.")
        : Button.builder().label("Send " + remarks.size() + " comments").actionId("send")
            .buttonStyle(ButtonStyle.primary).build();
    return VerticalLayout.builder().spacing(true).fullWidth(true).content(List.of(
        top,
        Code.builder().id("change").fileName("rooms.yaml").before(BEFORE).code(AFTER)
            .sideBySide(true).lineNumbers(true).lineActionId("commentOn").notes(notes)
            .style("width: 100%;").build()))
        .build();
  }

  private static Component form() {
    return VerticalLayout.builder().fullWidth(true).spacing(true).content(List.of(
        FormField.builder().id("comment").label("Comment").dataType(FieldDataType.string)
            .stereotype(FieldStereotype.textarea).style("width: 100%;").build(),
        HorizontalLayout.builder().spacing(true).content(List.of(
            Button.builder().label("Add to the review").actionId("add")
                .buttonStyle(ButtonStyle.primary).build(),
            Button.builder().label("Cancel").actionId("cancel")
                .buttonStyle(ButtonStyle.tertiary).build())).build()))
        .build();
  }

  @Action
  public Object commentOn(HttpRequest httpRequest) {
    var parameters = httpRequest.runActionRq().parameters();
    line = ((Number) parameters.get("_line")).intValue();
    endLine = ((Number) parameters.get("_endLine")).intValue();
    side = (String) parameters.get("_side");
    return List.of(this, UICommand.focus("comment")); // ready to write
  }

  @Action
  public Object add() {
    if (comment.isBlank()) {
      return Message.error("").withFieldError("comment", "Write the comment first");
    }
    remarks = new ArrayList<>(remarks);
    remarks.add(new Remark(line, endLine, side, comment.strip()));
    return cancel();
  }

  @Action
  public Object cancel() {
    line = 0;
    comment = "";
    return this;
  }

  @Action
  public Object send() {
    var sent = remarks.size();
    // save them here, all at once
    remarks = new ArrayList<>();
    return List.of(this, Message.success(sent + " comments sent"));
  }
}
```

The comments live in the open page: closing it loses them. To keep them for another day, save each one as a draft
in `add()`. The [Explorer](https://explorer.mateu.io/components/display/code) has this screen with removable
comments and the ones already sent.

## When to use it

Examples, a configuration, a log, a request and its answer, a review of changes. For text with a small
snippet in it, [`Markdown`](/java-ui-definition/components/markdown/) is enough. To **edit** code use a field
with the `textarea` or `html` [stereotypes](/java-ui-definition/annotations/field-types/).

Very long texts are shown without colours (over 500,000 characters), and two versions with thousands of
different lines are shown as replaced.

## Where it works

| | Vaadin | Redwood | Primer, UI5, SLDS | Mobile app | IntelliJ |
|---|---|---|---|---|---|
| The code, Copy, line numbers | ✅ | ✅ | ✅ | ✅ without colours | ✅ without colours |
| Its difference (`before`) | ✅ | ✅ | ✅ | ✅ | only `code` is shown |
| `lineActionId` | ✅ | ✅ | ✅ | ✅ | not yet |
| `sideBySide` | ✅ | ✅ | ✅ | drawn together | not yet |
| `notes` | ✅ | ✅, across both columns | ✅ | ✅, and the code wraps | ✅ |
| Several lines with Shift (`_endLine`) | ✅ | ✅ | ✅ | one line a tap | not yet |

Redwood draws each note between two pieces of the code. IntelliJ draws no difference, so a note about the previous
text goes at the end and says so.

In the server, `sideBySide` and `notes` are in all five: Java, C# (`SideBySide`, `Notes` of `CodeNote`), Python
(`side_by_side`, `notes`), TypeScript (`sideBySide`, `notes`), Rust (`side_by_side`, `CodeNote::new(line)`) and YAML.
A note's fields and buttons are the page's in every one. The Explorer's *Review a change* has the screen in each.
