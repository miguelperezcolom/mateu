// The TypeScript twin (@mateu-io/server): a @toolbar method is a button that runs it.
import { Message, title, toolbar, ui } from "@mateu-io/server";

@ui("declared-buttons")
@title("Buttons")
export class DeclaredButtons {
  @toolbar({ buttonStyle: "primary", order: 1 })
  sayHello() { return Message.success(`Hello! It is ${new Date().toLocaleTimeString("en-GB")}`); }

  @toolbar({ color: "warning", order: 2 })
  warnMe() { return Message.warning("This is a warning toast"); }

  @toolbar({ color: "error", order: 3 })
  fail() { return Message.error("Errors stay until you close them"); }

  @toolbar({ group: "save", groupPrimary: true, buttonStyle: "primary", order: 4 })
  save() { return Message.success("Saved"); }

  @toolbar({ group: "save", order: 5 })
  saveAsDraft() { return Message.success("Saved as a draft"); }

  @toolbar({ label: "CSV", group: "Export", order: 6 })
  exportCsv() { return Message.success("Exported to CSV"); }

  @toolbar({ label: "PDF", group: "Export", order: 7 })
  exportPdf() { return Message.success("Exported to PDF"); }
}
