package io.mateu.explorer.examples.behaviour.capabilitylistings;

import io.mateu.uidl.annotations.Title;

/**
 * The same books without a pager: {@code infiniteScrolling()} asks for the next ones as the user
 * nears the last row.
 */
@Title("Books, without a pager")
public class EndlessBooks extends Books {

  @Override
  public boolean infiniteScrolling() {
    return true;
  }
}
