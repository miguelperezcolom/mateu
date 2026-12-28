// The C# twin (Mateu.NET): the row's properties are the columns; each interface adds one thing.
using Mateu.Uidl;

public class Artwork
{
    public string Title { get; set; } = "";
    public string Artist { get; set; } = "";
    public int Year { get; set; }

    [Status, StatusMapping("On display", StatusType.Success), StatusMapping("On loan", StatusType.Info)]
    [StatusMapping("In conservation", StatusType.Warning)]
    public string Status { get; set; } = "";
}

public class ArtworkFilters { public string? Artist { get; set; } }

[UI("artworks"), Title("Artworks"), PageSize(5)]
public class Artworks : IListing<Artwork>, ISearchable, IFilterable<ArtworkFilters>
{
    static Artwork A(string title, string artist, int year, string status) =>
        new() { Title = title, Artist = artist, Year = year, Status = status };

    static readonly Artwork[] Rows =
    [
        A("The Starry Night", "Vincent van Gogh", 1889, "On display"),
        A("Sunflowers", "Vincent van Gogh", 1888, "On loan"),
        A("Las Meninas", "Diego Velázquez", 1656, "On display"),
        A("The Kiss", "Gustav Klimt", 1908, "In conservation"),
        A("Water Lilies", "Claude Monet", 1916, "On display"),
        A("Girl with a Pearl Earring", "Johannes Vermeer", 1665, "On loan"),
        A("The Night Watch", "Rembrandt", 1642, "In conservation"),
        A("The Garden of Earthly Delights", "Hieronymus Bosch", 1500, "On display"),
    ];

    // Mateu sorts and pages what is returned
    public ListingData<Artwork> Search(SearchRequest request)
    {
        var artist = request.Filters<ArtworkFilters>()?.Artist ?? "";
        return ListingData.From(Rows
            .Where(r => $"{r.Title} {r.Artist}".Contains(request.SearchText, StringComparison.OrdinalIgnoreCase))
            .Where(r => r.Artist.Contains(artist, StringComparison.OrdinalIgnoreCase))
            .ToList());
    }
}
