package io.mateu.explorer.examples.components.state;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;

/** The action changes one number and refreshes the page. */
@Title("Visitors")
public class DeclaredGuestCount {
  public int count = 0;

  @Toolbar
  public DeclaredGuestCount arrive() {
    count++;
    return this;
  }
}
