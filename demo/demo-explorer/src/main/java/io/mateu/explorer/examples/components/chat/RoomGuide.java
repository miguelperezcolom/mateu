package io.mateu.explorer.examples.components.chat;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.data.Badge;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonSize;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.MessageInput;
import io.mateu.uidl.data.MessageList;
import io.mateu.uidl.data.MessageListItem;
import io.mateu.uidl.data.State;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import reactor.core.publisher.Flux;

/**
 * A whole conversation run by this class: a {@link MessageList} with its {@code input}. The answer
 * is a stream: the question first, then only the text as it is written, then the finished message.
 */
public class RoomGuide implements ComponentTreeSupplier {

  /** One message: whose, and what. */
  public record Said(boolean mine, String text) {}

  public List<Said> said =
      new ArrayList<>(
          List.of(
              new Said(true, "Where is the Klimt room?"),
              new Said(false, "On the **second floor**, past the café.")));

  public String answer = "";
  public boolean busy;

  @Override
  public Component component(HttpRequest httpRequest) {
    var items = new ArrayList<MessageListItem>();
    for (var each : said) {
      items.add(
          MessageListItem.builder()
              .mine(each.mine())
              .userName(each.mine() ? "You" : "Guide")
              .text(each.text())
              .content(each.mine() ? null : List.of(new Badge("Open now")))
              .actions(each.mine() ? null : List.of(small("Thank the guide", "thank")))
              .build());
    }
    if (busy) {
      items.add(
          MessageListItem.builder()
              .userName("Guide")
              .text("${state.answer}")
              .writing(true)
              .build());
    }
    return MessageList.builder()
        .items(items)
        .emptyText("Ask where something is.")
        .input(
            MessageInput.builder()
                .actionId("ask")
                .placeholder("Ask the guide")
                .busy(busy)
                .build())
        .style("height: 32rem;")
        .build();
  }

  private static Component small(String label, String actionId) {
    return Button.builder()
        .label(label)
        .actionId(actionId)
        .buttonStyle(ButtonStyle.tertiary)
        .size(ButtonSize.small)
        .build();
  }

  @Action(sse = true)
  public Flux<?> ask(HttpRequest httpRequest) {
    said = new ArrayList<>(said);
    said.add(
        new Said(true, String.valueOf(httpRequest.runActionRq().parameters().get("message"))));
    answer = "";
    busy = true;
    return Flux.concat(
        Flux.just(this),
        Flux.fromArray("Follow the **blue line**: two rooms on, on your left.".split("(?<= )"))
            .delayElements(Duration.ofMillis(120))
            .map(
                word -> {
                  answer += word;
                  return new State(this);
                }),
        Flux.defer(
            () -> {
              said.add(new Said(false, answer));
              busy = false;
              return Flux.just(this);
            }));
  }

  @Action
  public Message thank() {
    return Message.success("The guide says you are welcome");
  }
}
