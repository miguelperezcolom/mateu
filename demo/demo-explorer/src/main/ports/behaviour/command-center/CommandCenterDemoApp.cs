// Open the command center and jump to Rooms with RMS.
using Mateu.Uidl;

[UI("/rooms"), Title("Rooms"), ReadOnly]
public class Rooms { public string Hint { get; set; } = "Open the command center with the round button at the bottom right."; }

[UI("/guests"), Title("Guests"), ReadOnly]
public class Guests { public string Hint { get; set; } = "Reached through the command center."; }

[App("Command center demo", CommandCenter = true)]
[AppShortcut(Route = "/rooms", Label = "Rooms", Code = "RMS")]
public class CommandCenterDemoApp : IGlobalSearchSupplier
{
    [MenuItem("Rooms")] public Rooms OpenRooms() => new();
    [MenuItem("Guests")] public Guests OpenGuests() => new();

    public IReadOnlyList<GlobalSearchResult> GlobalSearch(string searchText) => new[]
    {
        new GlobalSearchResult("Room 204", "Sea view, double", "/rooms", "Rooms"),
        new GlobalSearchResult("Ada Lovelace", "Checked in, room 204", "/guests", "Guests"),
    }.Where(r => r.Label.Contains(searchText ?? "", StringComparison.OrdinalIgnoreCase)).ToList();
}
