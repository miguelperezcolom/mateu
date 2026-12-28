package io.mateu.explorer.examples.components.tabsandaccordions;

import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Title;

/** Fields with the same tab name share a panel. */
@Title("Booking")
public class DeclaredBookingTabs {

  @Tab("Stay")
  public String guest = "Ada Lovelace";

  @Tab("Stay")
  public String room = "102";

  @Tab("Contact")
  public String email = "ada@example.com";
}
