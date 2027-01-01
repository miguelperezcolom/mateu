package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import java.util.List;
import lombok.Builder;

/**
 * One entry of a {@link MessageList}: Markdown text, the author name and (optional) a timestamp,
 * avatar image, avatar abbreviation and a colour index (0-6) for the generated avatar.
 *
 * <p>{@code id} tells an entry from the rest when the list is drawn again; {@code mine} puts it on
 * the side of whoever is reading; {@code content} holds components under the text (a chart, a form,
 * a permission to give); {@code actions} what can be done with the entry (small buttons below it);
 * and {@code writing} says it is still being written: its {@code text} takes the page's values
 * ({@code ${state.answer}}), so an answer can arrive little by little without drawing the page
 * again.
 */
@Builder
public record MessageListItem(
    String text,
    String userName,
    String time,
    String userImg,
    String userAbbr,
    Integer userColorIndex,
    String id,
    boolean mine,
    List<? extends Component> content,
    List<? extends Component> actions,
    boolean writing) {

  public MessageListItem(String text, String userName) {
    this(text, userName, null, null, null, null);
  }

  public MessageListItem(
      String text,
      String userName,
      String time,
      String userImg,
      String userAbbr,
      Integer userColorIndex) {
    this(text, userName, time, userImg, userAbbr, userColorIndex, null, false, null, null, false);
  }
}
