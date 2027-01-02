package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import java.util.List;
import lombok.Builder;

/**
 * A conversation: a list of {@link MessageListItem}s.
 *
 * <p>With an {@code input} it is a whole conversation panel: it takes the height that is left on
 * the page, the messages scroll inside it and stay at the last one, and the input is always at the
 * bottom. {@code emptyText} is what it says before the first message.
 */
@Builder
public record MessageList(
    String id,
    List<MessageListItem> items,
    String style,
    String cssClasses,
    MessageInput input,
    String emptyText)
    implements Component {

  public MessageList(List<MessageListItem> items) {
    this(null, items, null, null);
  }

  public MessageList(String id, List<MessageListItem> items, String style, String cssClasses) {
    this(id, items, style, cssClasses, null, null);
  }
}
