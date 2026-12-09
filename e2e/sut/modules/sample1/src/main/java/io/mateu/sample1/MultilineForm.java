package io.mateu.sample1;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Multiline;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;
import lombok.Getter;
import lombok.Setter;

/**
 * Fixture for an editable {@code @Multiline} string: a text area, so the line breaks the user types
 * reach the server (a one-line text field turned them into spaces). The message escapes them, so
 * the test can read them in a toast.
 */
@UI("/multiline")
@Title("Multiline")
@Getter
@Setter
public class MultilineForm {

  @Multiline String notes = "";

  @Button
  public Message show() {
    return new Message("notes=" + String.valueOf(notes).replace("\n", "\\n"));
  }
}
