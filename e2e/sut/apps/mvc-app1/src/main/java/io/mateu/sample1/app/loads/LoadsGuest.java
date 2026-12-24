package io.mateu.sample1.app.loads;

import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.Identifiable;

/** A form with a part that fills two of its fields; only a manager edits the name. */
public class LoadsGuest implements Identifiable {

  public String id = "1";

  @ReadOnlyUnless(roles = "manager")
  public String name;

  public String notes;

  @HiddenInList
  @Load(
      url = "/e2e-api/loads/guest",
      proxy = true,
      into = {"name", "notes"})
  public Component person = Card.builder().id("person").content(new Text("Guest record")).build();

  @Override
  public String id() {
    return id;
  }
}
