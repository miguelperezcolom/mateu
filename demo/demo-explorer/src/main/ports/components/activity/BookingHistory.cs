// Each event has a stable id and a timestamp.
using Mateu.Uidl;

[UI("booking-history")]
public class BookingHistory : IComponentTreeSupplier
{
    public IComponent Component() => new Timeline
    {
        Items =
        [
            new TimelineItem { Id = "1", Title = "Booked", Timestamp = "08:40" },
            new TimelineItem { Id = "2", Title = "Deposit paid", Timestamp = "09:10" },
        ],
    };
}
