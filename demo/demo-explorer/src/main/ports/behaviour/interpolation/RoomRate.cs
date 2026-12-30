// Read live field values in a section caption, field label and action.
using Mateu.Uidl;

[UI("room-rate"), Title("Room rate")]
public class RoomRate
{
    [Section("Rate for ${state.guest || 'a guest'}")] public string Guest { get; set; } = "Ada";
    public string Currency { get; set; } = "EUR";
    [Section("Stay"), Label("Price per night (${state.currency})")] public double Price { get; set; } = 120.0;
    public int Nights { get; set; } = 3;

    [Button("Charge ${state.nights} nights")]
    public Message Charge() => new($"{Guest} pays {Price * Nights} {Currency}", MessageVariant.Success);
}
