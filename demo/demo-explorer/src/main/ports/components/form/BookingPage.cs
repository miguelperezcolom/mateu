// The C# twin (Mateu.NET): properties are the form; attributes put some of them in its header.
using Mateu.Uidl;

[UI("booking"), Overline("Reservations"), Title("Booking HB-20431")]
[Subtitle("Lucía Fernández · 3 nights · Deluxe sea view"), FormLayout(Columns = 2)]
public class BookingPage
{
    [Timestamp("Last updated")]
    public string Updated { get; set; } = "8 Nov 2026, 10:42";

    [HeaderBadge("success")]
    public string Status { get; set; } = "Confirmed";

    [HeaderBadge("contrast")]
    public string Payment { get; set; } = "Prepaid";

    [Kpi("Arrival")]
    public string Arrival { get; set; } = "14 Nov 2026";

    [Kpi("Total")]
    public string Total { get; set; } = "€ 1,284.00";

    public string Guest { get; set; } = "Lucía Fernández";

    public int Adults { get; set; } = 2;

    [Toolbar(ButtonStyle = "primary")]
    public Message SendConfirmation() => Message.Success("Confirmation sent to lucia.fernandez@example.com");
}
