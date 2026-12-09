using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;
using Required = System.ComponentModel.DataAnnotations.RequiredAttribute;

namespace Mateu.Tests;

public class BulkBarLine
{
    public string Sku { get; set; } = "";
    public int Quantity { get; set; }
}

[UI("bulk-bar-record"), Title("Bulk bar record")]
public class BulkBarRecord
{
    public static readonly List<string> Calls = [];

    [Section("Header", Dense = true, Columns = 3)]
    public string Number { get; set; } = "A-1";
    // required and empty: a page button is refused, a bulk-bar action is not validated
    [Required] public string? Customer { get; set; }

    [Section("Lines")]
    public List<BulkBarLine> Lines { get; set; } = [new() { Sku = "L1", Quantity = 1 }];

    // named so that its selection key sorts BEFORE lines_selected_items: the server must read
    // the bulk button's OWN grid, not the first selection it finds
    public List<BulkBarLine> Accessories { get; set; } = [];

    [Button(ForGrid = "lines", Selection = Selection.One)]
    public Message SplitLine(List<BulkBarLine> picked)
    {
        Calls.Add("split:" + string.Join(",", picked.Select(l => l.Sku)));
        return Message.Success("Split");
    }

    [Button] public void Print() => Calls.Add("print");
}

[UI("bulk-bar-plain-listing"), Title("Plain")]
public class BulkBarPlainBooks : IListing<Wire.Book>
{
    public ListingData<Wire.Book> Search(SearchRequest request) => ListingData.From(Wire.Books.All());
}

/// <summary>Wave 1 §4: the dense header ([Section(Dense = true)]), a grid's bulk bar
/// ([Button(ForGrid)]) and a listing's [BulkBar].</summary>
public class BulkBarTests
{
    private static SyncHandler Handler() => new(new MateuRegistry(typeof(BulkBarRecord).Assembly));

    private static UIIncrementDto Run(string actionId, Dictionary<string, object?>? state = null) =>
        Handler().Handle(new RunActionRqDto
        {
            Route = "bulk-bar-record", ConsumedRoute = "bulk-bar-record", ActionId = actionId,
            ServerSideType = typeof(BulkBarRecord).FullName,
            ComponentState = (state ?? new()).ToDictionary(kv => kv.Key,
                kv => (object?)JsonSerializer.SerializeToElement(kv.Value)),
        });

    private static IEnumerable<ComponentDto> Walk(ComponentDto c) => c switch
    {
        ClientSideComponentDto cs => new[] { c }.Concat(cs.Children.SelectMany(Walk))
            .Concat(cs.Metadata is CardMetadataDto { Content: { } content } ? Walk(content) : []),
        ServerSideComponentDto ss => new[] { c }.Concat(ss.Children.SelectMany(Walk)),
        _ => [c],
    };

    private static (ServerSideComponentDto Server, List<ComponentDto> All) Load()
    {
        var server = (ServerSideComponentDto)Run("").Fragments![0].Component!;
        return (server, server.Children.SelectMany(Walk).ToList());
    }

    private static FormFieldMetadataDto Field(List<ComponentDto> all, string id) =>
        all.OfType<ClientSideComponentDto>().Select(c => c.Metadata).OfType<FormFieldMetadataDto>()
            .Single(f => f.FieldId == id);

    [Fact]
    public void A_dense_section_lays_its_fields_out_as_read_only_property_cells()
    {
        var (_, all) = Load();
        var number = Field(all, "number");
        Assert.True(number.PropertyCell);
        Assert.True(number.ReadOnly);
        Assert.False(Field(all, "lines").PropertyCell);
        var layout = all.OfType<ClientSideComponentDto>().Select(c => c.Metadata).OfType<FormLayoutMetadataDto>()
            .First(l => l.MaxColumns == 3);
        Assert.False(layout.LabelsAside);
    }

    [Fact]
    public void A_for_grid_button_rides_on_its_grid_not_in_the_button_row_and_is_not_validated()
    {
        var (server, all) = Load();
        var bulk = Field(all, "lines").BulkActions!;
        Assert.Equal(["splitLine"], bulk.Select(b => b.ActionId));
        Assert.Equal("selectionCount == 1", bulk[0].EnabledWhen);
        Assert.Null(Field(all, "accessories").BulkActions);
        var page = (PageMetadataDto)((ClientSideComponentDto)server.Children[0]).Metadata;
        Assert.Equal(["print"], page.Buttons.Select(b => b.ActionId));
        Assert.False(server.Actions.Single(a => a.Id == "splitLine").ValidationRequired);
        Assert.True(server.Actions.Single(a => a.Id == "print").ValidationRequired);
    }

    [Fact]
    public void A_bulk_action_receives_its_grid_selection_and_is_checked_against_it()
    {
        BulkBarRecord.Calls.Clear();
        var oneLine = new List<object> { new { sku = "L1", quantity = 1 } };
        var twoAccessories = new List<object> { new { sku = "X1", quantity = 1 }, new { sku = "X2", quantity = 1 } };
        Run("splitLine", new() { ["lines_selected_items"] = oneLine, ["accessories_selected_items"] = twoAccessories });
        Assert.Equal(["split:L1"], BulkBarRecord.Calls);
        var refused = Assert.Throws<UserFacingException>(() => Run("splitLine", new()
        {
            ["lines_selected_items"] = new List<object>(), ["accessories_selected_items"] = new List<object> { oneLine[0] },
        }));
        Assert.Equal("Select one row", refused.Message);
    }

    [Fact]
    public void A_listing_asks_for_its_bulk_bar_with_the_attribute()
    {
        static CrudMetadataDto Crud(Type t) =>
            Walk(new SyncHandler(new MateuRegistry(t.Assembly)).Handle(new RunActionRqDto { ServerSideType = t.FullName })
                .Fragments![0].Component!).OfType<ClientSideComponentDto>()
                .Select(c => c.Metadata).OfType<CrudMetadataDto>().Single();
        Assert.True(Crud(typeof(Wire.BulkBarBooks)).BulkBar);
        Assert.False(Crud(typeof(BulkBarPlainBooks)).BulkBar);
    }
}
