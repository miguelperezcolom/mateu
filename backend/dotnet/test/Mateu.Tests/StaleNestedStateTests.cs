using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests.StaleNested;

public class SnHotel
{
    public string? Name { get; set; } = "Hotel 42";
    public SnConditions Conditions { get; set; } = new();

    [Toolbar]
    public Message Save() =>
        new($"season={Conditions.Prices.Season} rate={Conditions.Prices.Rate} offers={Conditions.Offers}");
}

public class SnConditions
{
    public SnPrices Prices { get; set; } = new();
    public string? Offers { get; set; } = "none";
}

public class SnPrices
{
    public string? Season { get; set; } = "Low";
    public string? Rate { get; set; } = "BAR";
}

public class SnRoutes : IRouteEntrySupplier
{
    public IReadOnlyList<RouteEntry> Routes() => [RouteEntry.Of("_sn/hotel", typeof(SnHotel).FullName!)];
}

/// <summary>The web client sends, for a nested level, the nested-map copies at every prefix taken
/// BEFORE the edit (<c>conditions: {prices: {season: ""}}</c>, <c>conditions-prices: {season: ""}</c>)
/// beside the dash-flattened keys carrying the edit (<c>conditions-prices-season: "High"</c>). The
/// flattened key wins at any depth; what only the nested copies carry is kept. (Java's
/// DeepNestingSyncTest.theFlattenedKeysWinOverTheStaleNestedCopiesAClientSendsBesideThem.)</summary>
public class StaleNestedStateTests
{
    [Fact]
    public void The_flattened_keys_win_over_the_stale_nested_copies_a_client_sends_beside_them()
    {
        const string state = """
            {"name":"Hotel 42",
             "conditions":{"prices":{"season":"","rate":"NRF"},"offers":"early"},
             "conditions-prices":{"season":"","rate":"NRF"},
             "conditions-prices-season":"High"}
            """;
        var handler = new SyncHandler(new MateuRegistry(typeof(SnHotel).Assembly));
        var increment = handler.Handle(new RunActionRqDto
        {
            Route = "/_sn/hotel",
            ConsumedRoute = "/_sn/hotel",
            ServerSideType = typeof(SnHotel).FullName,
            ActionId = "save",
            ComponentState = JsonSerializer.Deserialize<Dictionary<string, object?>>(state)!,
        });
        var wire = JsonNode.Parse(JsonSerializer.Serialize(increment, new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;
        var texts = wire["messages"]!.AsArray().Select(m => m!["text"]!.GetValue<string>()).ToList();
        // the edit (flattened, two levels down) wins; the nested-only values survive
        Assert.Contains("season=High rate=NRF offers=early", texts);
    }
}
