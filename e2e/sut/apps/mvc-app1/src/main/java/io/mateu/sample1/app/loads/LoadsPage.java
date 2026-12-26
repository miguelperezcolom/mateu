package io.mateu.sample1.app.loads;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;

/** Parts of a page: from a source, with an action, a field and a whole section. */
@UI("/loads")
@Title("Parts that load after the page")
public class LoadsPage extends LoadsGuest {

  @Section("Figures")
  @Load(url = "/e2e-api/loads/figures", proxy = true, resultPath = "total")
  public Component open =
      Card.builder().id("open").content(new Text("Open orders: ${state.open}")).build();

  @ReadOnly
  @Load(url = "/e2e-api/loads/figures", proxy = true, resultPath = "total")
  public String total;

  @Section("Stay")
  @Load(
      action = "loadStay",
      into = {"arrival", "nights"},
      section = true,
      reloadAfter = "save")
  public String arrival;

  public String nights;

  @Button
  public void loadStay() throws Exception {
    Thread.sleep(1500);
    arrival = "2027-01-02";
    nights = "3";
  }

  @Button
  public Message save() {
    return new Message("Saved: " + notes);
  }
}
