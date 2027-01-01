// A file in colour with its line numbers; a line's number runs lineActionId with the line in _line.
import { action, Code, Message, title, ui } from "@mateu-io/server";

@ui("ticket-rules")
@title("Ticket rules")
export class TicketRules {
  file = new Code({
    id: "file",
    fileName: "rules/tickets.py",
    code: "def price(age: int) -> float:\n    return 0.0 if age < 6 else 19.0\n",
    lineNumbers: true,
    lineActionId: "comment",
  });
  change = new Code({
    id: "change",
    fileName: "rooms.yaml",
    before: "room: Klimt\ncapacity: 40\n",
    code: "room: Klimt\ncapacity: 55\n",
  });

  @action()
  comment() {
    return Message.success("Commented");
  }
}
