package io.mateu.explorer.examples.components.notices;

import io.mateu.uidl.annotations.Notice;
import io.mateu.uidl.annotations.Title;

/** The field holds the message and its marker sets the tone. */
@Title("Front desk")
public class DeclaredDeskNotices {

  @Notice(theme = "info")
  public String arrivals = "42 arrivals today";

  @Notice(theme = "warning")
  public String rooms = "3 rooms need cleaning";
}
