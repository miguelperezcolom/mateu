# Dispatch Sync and the two Export menu items from the header.
from mateu_ui.uidl import app, menu_item, ui, title, read_only, AppHeaderAction, AppActionsSupplier, Message


@ui("/welcome")
@title("Header actions")
@read_only
class Welcome:
    hint: str = "Use Sync and the Export menu on the app header above."


@ui("/header-actions")
@app("Header actions demo")
class HeaderActionsDemoApp(AppActionsSupplier):
    @menu_item("Welcome")
    def welcome(self) -> Welcome:
        return Welcome()

    def app_actions(self):
        return [
            AppHeaderAction("syncNow", "Sync", "vaadin:refresh"),
            AppHeaderAction.menu("Export", "vaadin:download", [
                AppHeaderAction("exportPdf", "As PDF"),
                AppHeaderAction("exportCsv", "As CSV"),
            ]),
        ]

    def sync_now(self) -> Message:
        return Message("Synced with the server")

    def export_pdf(self) -> Message:
        return Message("Exported as PDF")

    def export_csv(self) -> Message:
        return Message("Exported as CSV")
