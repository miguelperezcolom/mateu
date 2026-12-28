// The C# twin (Mateu.NET): an IRouteEntrySupplier with the same RouteEntry model (path params,
// fixed and default params). Same precedence: fixed > client state > path > query > defaults.
using Mateu.Core;
using Mateu.Uidl;

[Title("Rate quote"), ReadOnly]
public class RateQuote
{
    public string Hotel { get; set; } = ""; // from the path: rates/:hotel
    public string Currency { get; set; } = ""; // a default the query string may override
    public int Nights { get; set; } // a default the query string may override
    public string Channel { get; set; } = ""; // pinned by the route
}

public class RateRoutes : IRouteEntrySupplier
{
    public IReadOnlyList<RouteEntry> Routes() =>
    [
        new("rates/web/:hotel", null, typeof(RateQuote).FullName,
            FixedParams: new Dictionary<string, object?> { ["channel"] = "web" },
            DefaultParams: new Dictionary<string, object?> { ["currency"] = "EUR", ["nights"] = 1 }),
        new("rates/agents/:hotel", null, typeof(RateQuote).FullName,
            FixedParams: new Dictionary<string, object?> { ["channel"] = "travel agents" },
            DefaultParams: new Dictionary<string, object?> { ["currency"] = "EUR", ["nights"] = 1 }),
    ];
}
