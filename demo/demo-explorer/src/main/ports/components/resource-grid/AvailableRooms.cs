// A disabled room stays visible alongside the available one.
using Mateu.Uidl;

[UI("available-rooms")]
public class AvailableRooms : IComponentTreeSupplier
{
    public IComponent Component() => new ResourceGrid
    {
        Columns = 2,
        Items =
        [
            new ResourceItem { Id = "102", Title = "Room 102", StatusLabel = "Free" },
            new ResourceItem { Id = "103", Title = "Room 103", StatusLabel = "Booked", Disabled = true },
        ],
    };
}
