// Compute the Hotels menu and bind each hotel code to the same record page.
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;

[App("Hotel chain", Variant = "MENU_ON_LEFT")]
public class HotelChainApp : IMenuSupplier
{
    static readonly string[] Hotels = ["Palma", "Ibiza", "Lisbon"];

    public IReadOnlyList<MenuItemDto> Menu() =>
    [
        new($"Hotels ({Hotels.Length})", "/hotels", "")
        {
            Submenus = Hotels.Select(h => new MenuItemDto(h, "/hotels/" + h.ToLowerInvariant(), "")).ToList()
        }
    ];
}

[ReadOnly]
public class HotelPage
{
    public string Code { get; set; } = "";
    public string Rooms { get; set; } = "120";
}

public class HotelRoutes : IRouteEntrySupplier
{
    public IReadOnlyList<RouteEntry> Routes() => [RouteEntry.Of("hotels/:code", typeof(HotelPage).FullName)];
}
