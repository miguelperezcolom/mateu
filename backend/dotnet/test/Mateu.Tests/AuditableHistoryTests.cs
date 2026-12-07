using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class AuditedProduct
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
}

/// <summary>An auditable crud: History opens its audit trail.</summary>
[UI("audited-prices"), Title("Prices")]
public class AuditedPricesCrud : Crud<AuditedProduct>, IAuditable
{
    internal static (string Text, AuditFilters Filters)? Seen;

    public override IEnumerable<AuditedProduct> Fetch(string? search) => [new() { Id = "P-1", Name = "Product 1" }];

    public ListingData<AuditEntry> History(string searchText, AuditFilters filters, Pageable pageable)
    {
        Seen = (searchText, filters);
        return ListingData.From(new List<AuditEntry>
        {
            new(new DateTime(2026, 11, 2, 10, 30, 0), "ada", "update", "P-1 price", "4.5", "5.0"),
        });
    }
}

/// <summary>An auditable crud naming its History button itself.</summary>
[UI("relabelled-prices")]
public class RelabelledPricesCrud : Crud<AuditedProduct>, IAuditable
{
    public override IEnumerable<AuditedProduct> Fetch(string? search) => [];
    public string HistoryLabel => "Changes";
    public ListingData<AuditEntry> History(string searchText, AuditFilters filters, Pageable pageable) =>
        ListingData.From(new List<AuditEntry>());
}

/// <summary>Java AuditableCrudHistorySyncTest, Python test_auditable_history.py.</summary>
[Collection(ProcessWideStateCollection.Name)]
public class AuditableHistoryTests
{
    private static UIIncrementDto Run(Type view, string route, string actionId, Dictionary<string, object?>? state = null) =>
        new SyncHandler(new MateuRegistry(typeof(AuditedPricesCrud).Assembly)).Handle(new RunActionRqDto
        {
            Route = route,
            ConsumedRoute = route,
            ServerSideType = view.FullName,
            ActionId = actionId,
            InitiatorComponentId = "c1_app",
            ComponentState = state ?? new(),
        });

    private static string Wire(UIIncrementDto increment) => JsonSerializer.Serialize(increment, new JsonSerializerOptions(JsonSerializerDefaults.Web));

    private static IEnumerable<ButtonDto> Buttons(ComponentDto node)
    {
        if (node is ClientSideComponentDto { Metadata: CrudMetadataDto crud })
            foreach (var b in crud.Toolbar) yield return b;
        var children = node switch
        {
            ClientSideComponentDto c => c.Children,
            ServerSideComponentDto s => s.Children,
            _ => [],
        };
        foreach (var child in children)
        foreach (var b in Buttons(child))
            yield return b;
    }

    [Fact]
    public void An_auditable_crud_offers_history()
    {
        var listing = (ServerSideComponentDto)Run(typeof(AuditedPricesCrud), "/audited-prices", "").Fragments[0].Component!;
        Assert.Contains(Buttons(listing), b => b is { Label: "History", ActionId: "history" });
        Assert.Contains(listing.Actions, a => a.Id == "history");
        var relabelled = Run(typeof(RelabelledPricesCrud), "/relabelled-prices", "").Fragments[0].Component!;
        Assert.Contains(Buttons(relabelled), b => b is { Label: "Changes", ActionId: "history" });
    }

    [Fact]
    public void History_opens_the_audit_dialog_and_its_listing_searches()
    {
        var history = Run(typeof(AuditedPricesCrud), "/audited-prices", "history");
        var fragment = Assert.Single(history.Fragments);
        Assert.Equal("Add", fragment.Action);
        var dialog = (DialogMetadataDto)((ClientSideComponentDto)fragment.Component!).Metadata;
        Assert.Equal("History", dialog.HeaderTitle);
        var island = (ServerSideComponentDto)dialog.Content!;
        // the island names the AUDITED view: a type the client may send back
        Assert.Equal(typeof(AuditedPricesCrud).FullName, island.ServerSideType);

        var search = Run(typeof(AuditedPricesCrud), island.Route, "search",
            new() { [IAuditable.IslandMarker] = JsonSerializer.SerializeToElement(true) });
        var wire = Wire(search);
        Assert.Contains("P-1 price", wire);
        Assert.DoesNotContain("Product 1", wire);
        Assert.Contains("2026-11-02T10:30", wire);
    }

    [Fact]
    public void The_dialogs_search_hands_the_history_its_text_and_filters()
    {
        Run(typeof(AuditedPricesCrud), "/audited-prices", "search", new()
        {
            [IAuditable.IslandMarker] = JsonSerializer.SerializeToElement(true),
            ["searchText"] = JsonSerializer.SerializeToElement("price"),
            ["action"] = JsonSerializer.SerializeToElement("update"),
        });
        Assert.Equal("price", AuditedPricesCrud.Seen?.Text);
        Assert.Equal("update", AuditedPricesCrud.Seen?.Filters.Action);
    }

    [Fact]
    public void The_crud_s_own_search_is_untouched()
    {
        var wire = Wire(Run(typeof(AuditedPricesCrud), "/audited-prices", "search"));
        Assert.Contains("Product 1", wire);
        Assert.DoesNotContain("P-1 price", wire);
    }
}
