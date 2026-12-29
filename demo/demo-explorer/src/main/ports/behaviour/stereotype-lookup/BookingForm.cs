// Search by guest name and keep only the guest id in the booking.
using Mateu.Uidl;

[UI("stereotype-lookup"), Title("Booking")]
public class BookingForm : IOptionsSupplier, ILookupLabelSupplier
{
    static readonly Dictionary<string, string> Guests = new()
    {
        ["g1"] = "Ada Lovelace", ["g2"] = "Alan Turing", ["g3"] = "Grace Hopper",
        ["g4"] = "Margaret Hamilton", ["g5"] = "Linus Torvalds"
    };

    [Lookup] public string GuestId { get; set; } = "g2";

    public IReadOnlyList<Option> Options(string fieldName) =>
        Guests.Select(g => new Option(g.Key, g.Value)).ToList();

    public string? Label(string fieldName, object id) => Guests.GetValueOrDefault(id.ToString() ?? "");

    [Button] public Message Book() => new("Booking for guest id " + GuestId);
}
