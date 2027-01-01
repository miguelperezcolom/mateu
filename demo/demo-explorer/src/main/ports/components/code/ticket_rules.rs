// A file in colour with its line numbers; a line's number runs line_action_id with the line in _line.
use mateu::prelude::*;

#[ui("/ticket-rules", title = "Ticket rules")]
pub struct TicketRules {
    file: Component,
    change: Component,
}

impl Default for TicketRules {
    fn default() -> Self {
        Self {
            file: Code::new("def price(age: int) -> float:\n    return 0.0 if age < 6 else 19.0\n")
                .id("file")
                .file_name("rules/tickets.py")
                .line_numbers(true)
                .line_action_id("comment")
                .into(),
            change: Code::new("room: Klimt\ncapacity: 55\n")
                .id("change")
                .file_name("rooms.yaml")
                .before("room: Klimt\ncapacity: 40\n")
                .into(),
        }
    }
}

#[actions]
impl TicketRules {
    #[action]
    fn comment(&self) -> Message {
        Message::success("Commented")
    }
}
