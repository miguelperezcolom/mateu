# The Python twin (mateu-ui): a @toolbar method is a button that runs it.
from datetime import datetime

from mateu_ui.uidl import Message, title, toolbar, ui


@ui("declared-buttons")
@title("Buttons")
class DeclaredButtons:
    @toolbar(button_style="primary", order=1)
    def say_hello(self) -> Message:
        return Message.success(f"Hello! It is {datetime.now():%H:%M:%S}")

    @toolbar(button_color="warning", order=2)
    def warn_me(self) -> Message:
        return Message.warning("This is a warning toast")

    @toolbar(button_color="error", order=3)
    def fail(self) -> Message:
        return Message.error("Errors stay until you close them")

    @toolbar(group="save", group_primary=True, button_style="primary", order=4)
    def save(self) -> Message:
        return Message.success("Saved")

    @toolbar(group="save", order=5)
    def save_as_draft(self) -> Message:
        return Message.success("Saved as a draft")

    @toolbar("CSV", group="Export", order=6)
    def export_csv(self) -> Message:
        return Message.success("Exported to CSV")

    @toolbar("PDF", group="Export", order=7)
    def export_pdf(self) -> Message:
        return Message.success("Exported to PDF")
