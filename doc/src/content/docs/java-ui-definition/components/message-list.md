---
title: "MessageList"
description: A conversation with an assistant or between people — messages, what each one holds, and the box to write in.
---

The messages of a conversation **your own code runs**. For a panel connected to an agent's endpoint there is
[`Chat` / `@AI`](/ai/); for a discussion with nested replies, [Comment thread](/ux-patterns/comment-thread/).

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

## A whole conversation

With an `input` the list takes the height that is left on the page: the messages scroll inside it, it stays at the
last one, and the box is always at the bottom. This is an assistant that writes its answer little by little:

```java
@UI("/assistant")
public class Assistant implements ComponentTreeSupplier {

  public record Said(boolean mine, String text) {}

  public List<Said> said = new ArrayList<>();
  public String answer = "";
  public boolean busy;

  @Override
  public Component component(HttpRequest httpRequest) {
    var items = new ArrayList<MessageListItem>();
    for (var each : said) {
      items.add(MessageListItem.builder()
          .mine(each.mine())
          .userName(each.mine() ? "You" : "Assistant")
          .text(each.text())
          .build());
    }
    if (busy) {
      items.add(MessageListItem.builder().userName("Assistant").text("${state.answer}").writing(true).build());
    }
    return MessageList.builder()
        .items(items)
        .emptyText("Ask about a booking, a rate or a guest.")
        .input(MessageInput.builder().actionId("send").placeholder("Ask the assistant").busy(busy).build())
        .build();
  }

  @Action(sse = true)
  public Flux<?> send(HttpRequest httpRequest) {
    said = new ArrayList<>(said);
    said.add(new Said(true, (String) httpRequest.runActionRq().parameters().get("message")));
    answer = "";
    busy = true;
    return Flux.concat(
        Flux.just(this), // the question, and the answer's place
        Flux.just("There are ", "three rooms ", "left.").delayElements(Duration.ofMillis(200))
            .map(piece -> {
              answer += piece;
              return new State(this); // only the text: the page is not drawn again
            }),
        Flux.defer(() -> {
          said.add(new Said(false, answer));
          busy = false;
          return Flux.just(this);
        }));
  }
}
```

The box sends with Enter; Shift+Enter starts a line (on the phone app the return key starts a line and the button sends). What is being written in it is kept while the answer arrives. On the phone app the files to attach are picked from the photo library.

On the Redwood renderer, a message whose content is a grid or another large component shows it below the message, and the page scrolls instead of the messages.

## Messages

| Property | Type | Description |
|---|---|---|
| `text` | `String` | Markdown. While `writing`, it takes the page's values (`${state.answer}`). An image in it is not fetched: put an `Image` in `content` |
| `userName`, `time` | `String` | Who and when |
| `userImg`, `userAbbr`, `userColorIndex` | | The avatar: an image, or initials |
| `id` | `String` | Tells a message from the rest when the list is drawn again |
| `mine` | `boolean` | On the side of whoever is reading |
| `content` | `List<Component>` | Under the text: a chart, a table, a form, a card that asks for a permission |
| `actions` | `List<Component>` | Under the message: Edit, Ask again… Small `tertiary` buttons |
| `writing` | `boolean` | Still being written |

## The list

| Property | Type | Description |
|---|---|---|
| `items` | `List<MessageListItem>` | The messages |
| `input` | `MessageInput` | The box to write in; the list becomes a whole conversation |
| `emptyText` | `String` | What it says before the first message |
| `style` | `String` | A `height` here replaces the height left on the page |

## The box: `MessageInput`

| Property | Type | Description |
|---|---|---|
| `actionId` | `String` | The action it runs, with the text as the `message` parameter |
| `placeholder` | `String` | What it asks for; also its name for a screen reader |
| `attachments` | `boolean` | Files are picked, dropped or pasted. They go to [`POST /upload`](/java-ui-definition/components/file-upload/#the-required-upload-endpoint) and travel as the `files` parameter: a list of `{id, name}` |
| `busy` | `boolean` | An answer is being written: nothing is sent |
| `stopActionId` | `String` | While `busy`, a Stop button that runs this action. It answers a request of its own, so what it changes must be somewhere both see (a store, a flag by conversation), not a field of the page |
| `text` | `String` | What the page puts in the box for the person to go on from: a question to ask again, a suggestion. Each new text replaces what was written and takes the focus; set it back to `null` when the message is sent |

It can also be used on its own, next to a `MessageList` without `input`.
