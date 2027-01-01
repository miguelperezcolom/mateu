# A file in colour with its line numbers; a line's number runs line_action_id with the line in _line.
from mateu_ui.uidl import Message, action, title, ui
from mateu_ui.uidl.components import Code, Component


@ui("ticket-rules")
@title("Ticket rules")
class TicketRules:
    file: Component = Code(
        id="file",
        file_name="rules/tickets.py",
        code="def price(age: int) -> float:\n    return 0.0 if age < 6 else 19.0\n",
        line_numbers=True,
        line_action_id="comment",
    )
    change: Component = Code(
        id="change",
        file_name="rooms.yaml",
        before="room: Klimt\ncapacity: 40\n",
        code="room: Klimt\ncapacity: 55\n",
    )

    @action()
    def comment(self):
        return Message.success("Commented")
