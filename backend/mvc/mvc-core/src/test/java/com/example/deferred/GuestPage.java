package com.example.deferred;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.UI;

/** A page with an action of its own. */
@UI("/guest-page")
public class GuestPage extends Guest {
  @Button
  public void save() {
    DeferredApp.SAVED.add("page");
  }
}
