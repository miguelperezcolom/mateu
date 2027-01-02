package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * Where a message is written. On submit it dispatches {@code actionId} with the typed text as the
 * {@code message} parameter (the developer's @Action method reads it and, typically, appends to a
 * {@link MessageList}).
 *
 * <p>With {@code attachments} files can be picked, dropped or pasted: they go to {@code POST
 * /upload} and travel with the message as the {@code files} parameter (a list of {@code {id,
 * name}}). While {@code busy}, a Stop button that runs {@code stopActionId} takes the place of
 * Send.
 *
 * <p>{@code text} puts something in the box for the person to go on from — a question to ask again,
 * a suggestion. Each new text replaces what was written there, and the box takes the focus.
 */
@Builder
public record MessageInput(
    String id,
    String actionId,
    String style,
    String cssClasses,
    String placeholder,
    boolean attachments,
    boolean busy,
    String stopActionId,
    String text)
    implements Component {

  public MessageInput(String actionId) {
    this(null, actionId, null, null);
  }

  public MessageInput(String id, String actionId, String style, String cssClasses) {
    this(id, actionId, style, cssClasses, null, false, false, null, null);
  }
}
