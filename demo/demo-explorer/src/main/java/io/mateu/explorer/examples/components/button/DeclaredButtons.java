package io.mateu.explorer.examples.components.button;

import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.ButtonColor;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Message;
import java.time.LocalTime;

/** Buttons DECLARED: a method annotated with {@code @Toolbar} is a button that runs it. */
@Title("Buttons")
public class DeclaredButtons {

  @Toolbar(buttonStyle = ButtonStyle.primary, order = 1)
  public Message sayHello() {
    return Message.success("Hello! It is " + LocalTime.now().withNano(0));
  }

  @Toolbar(buttonColor = ButtonColor.warning, order = 2)
  public Message warnMe() {
    return Message.warning("This is a warning toast");
  }

  @Toolbar(buttonColor = ButtonColor.error, order = 3)
  public Message fail() {
    return Message.error("Errors stay until you close them");
  }

  @Toolbar(group = "save", groupPrimary = true, buttonStyle = ButtonStyle.primary, order = 4)
  public Message save() {
    return Message.success("Saved");
  }

  @Toolbar(group = "save", order = 5)
  public Message saveAsDraft() {
    return Message.success("Saved as a draft");
  }

  @Toolbar(group = "Export", order = 6)
  @Label("CSV")
  public Message exportCsv() {
    return Message.success("Exported to CSV");
  }

  @Toolbar(group = "Export", order = 7)
  @Label("PDF")
  public Message exportPdf() {
    return Message.success("Exported to PDF");
  }
}
