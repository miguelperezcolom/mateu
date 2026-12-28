// Fields with the same tab name share a panel.
using Mateu.Uidl;

[UI("booking-tabs"), Title("Booking")]
public class BookingTabs
{
    [Tab("Stay")]
    public string Guest { get; set; } = "Ada Lovelace";

    [Tab("Stay")]
    public string Room { get; set; } = "102";

    [Tab("Contact")]
    public string Email { get; set; } = "ada@example.com";
}
