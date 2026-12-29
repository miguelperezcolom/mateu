// Both routes share the view and pin different channels.
using Mateu.Core;
using Mateu.Uidl;

[Title("Rate quote"), ReadOnly]
public class RateQuote
{
    public string Hotel { get; set; } = "";
    public string Currency { get; set; } = "";
    public int Nights { get; set; }
    public string Channel { get; set; } = "";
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
