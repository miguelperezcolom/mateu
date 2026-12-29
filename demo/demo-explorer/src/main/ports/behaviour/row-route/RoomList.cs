// Open the detail of a selected room using its identifier.
using Mateu.Uidl;

public class Room
{
    public string Id { get; set; } = "";
    public string Type { get; set; } = "";
    public string Status { get; set; } = "";
}

[UI("row-route"), Title("Rooms")]
public class RoomList : IListing<Room>, INavigable<Room, string>
{
    static readonly List<Room> Rows =
    [
        new() { Id = "101", Type = "Single", Status = "Ready" },
        new() { Id = "214", Type = "Sea-view double", Status = "Occupied" },
        new() { Id = "305", Type = "Suite", Status = "Cleaning" },
    ];

    public ListingData<Room> Search(SearchRequest request) => ListingData.From(Rows);
    public Room View(string id) => Rows.First(r => r.Id == id);
}
