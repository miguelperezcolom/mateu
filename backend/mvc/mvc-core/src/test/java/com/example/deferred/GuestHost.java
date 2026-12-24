package com.example.deferred;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Inline;
import io.mateu.uidl.annotations.UI;

/** Its save takes the view's in it along. */
@UI("/guest-host")
public class GuestHost {
  public String title = "stay";

  @Inline(participatesInHostSave = true)
  public GuestView guest = new GuestView();

  @Button
  public void save() {
    DeferredApp.SAVED.add("host");
  }
}
