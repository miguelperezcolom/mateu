// Dispatch Sync and the two Export menu items from the header.
import { app, menuItem, ui, title, readOnly, AppHeaderAction, Message } from "@mateu-io/server";

@ui("/welcome")
@title("Header actions")
@readOnly()
export class Welcome {
  hint = "Use Sync and the Export menu on the app header above.";
}

@ui("/header-actions")
@app("Header actions demo")
export class HeaderActionsDemoApp {
  @menuItem({ label: "Welcome", view: Welcome })
  welcome(): void {}

  appActions() {
    return [
      new AppHeaderAction("syncNow", "Sync", "vaadin:refresh"),
      AppHeaderAction.menu("Export", "vaadin:download", [
        new AppHeaderAction("exportPdf", "As PDF"), new AppHeaderAction("exportCsv", "As CSV")
      ])
    ];
  }
  syncNow() { return Message.success("Synced with the server"); }
  exportPdf() { return new Message("Exported as PDF"); }
  exportCsv() { return new Message("Exported as CSV"); }
}
