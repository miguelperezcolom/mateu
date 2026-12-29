// Compare the same eight planets as cards, a list and a master-detail view.
using Mateu.Uidl;

public class Planet
{
    public string Name { get; set; } = "";
    public string Type { get; set; } = "";
    public double DistanceAu { get; set; } = 0.0;
    public int Moons { get; set; } = 0;
}

[UI("grid-layouts"), Title("Planets as cards")]
public class Planets : IListing<Planet>
{
    static readonly List<Planet> Rows =
    [
        new() { Name = "Mercury", Type = "Rocky", DistanceAu = 0.39, Moons = 0 },
        new() { Name = "Venus", Type = "Rocky", DistanceAu = 0.72, Moons = 0 },
        new() { Name = "Earth", Type = "Rocky", DistanceAu = 1.0, Moons = 1 },
        new() { Name = "Mars", Type = "Rocky", DistanceAu = 1.52, Moons = 2 },
        new() { Name = "Jupiter", Type = "Gas giant", DistanceAu = 5.2, Moons = 95 },
        new() { Name = "Saturn", Type = "Gas giant", DistanceAu = 9.54, Moons = 146 },
        new() { Name = "Uranus", Type = "Ice giant", DistanceAu = 19.2, Moons = 28 },
        new() { Name = "Neptune", Type = "Ice giant", DistanceAu = 30.06, Moons = 16 },
    ];

    public ListingData<Planet> Search(SearchRequest request) => ListingData.From(Rows);
    public IReadOnlyList<string> GridLayouts() => ["cards", "list", "masterDetail"];
}
