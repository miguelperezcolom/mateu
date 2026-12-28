package io.mateu.explorer.examples.components.mediaandbadges;

import io.mateu.uidl.annotations.Avatar;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.fluent.Component;

/** The avatar appears in the page header. */
@Title("Guest")
public class DeclaredGuestPortrait {

  @Avatar
  public Component avatar = new io.mateu.uidl.data.Avatar("Ada Lovelace");

  public String room = "102";
}
