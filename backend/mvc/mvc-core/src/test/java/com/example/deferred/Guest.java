package com.example.deferred;

import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.Identifiable;

/** A form with a part whose source fills a field a role locks and one everybody edits. */
public class Guest implements Identifiable {

  public String id;

  @ReadOnlyUnless(roles = "editor")
  public String name = "stored";

  public String notes = "stored notes";

  @HiddenInList
  @Load(
      url = "/service/guest",
      proxy = true,
      into = {"name", "notes"})
  public Component person = Card.builder().id("person").content(new Text("person")).build();

  @Override
  public String id() {
    return id;
  }
}
