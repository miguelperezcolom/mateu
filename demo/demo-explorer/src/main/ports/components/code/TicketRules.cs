// A file in colour with its line numbers; a line's number runs LineActionId with the line in _line.
using Mateu.Uidl;

[UI("ticket-rules"), Title("Ticket rules")]
public class TicketRules
{
    public IComponent File { get; set; } = new Code
    {
        Id = "file",
        FileName = "rules/tickets.py",
        CodeText = "def price(age: int) -> float:\n    return 0.0 if age < 6 else 19.0\n",
        LineNumbers = true,
        LineActionId = "comment",
    };

    public IComponent Change { get; set; } = new Code
    {
        Id = "change",
        FileName = "rooms.yaml",
        Before = "room: Klimt\ncapacity: 40\n",
        CodeText = "room: Klimt\ncapacity: 55\n",
    };

    [Action] public Message Comment() => new("Commented");
}
