using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class IdsItem
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public static List<IdsItem> All => [.. Enumerable.Range(1, 5).Select(n => new IdsItem { Id = $"i{n}", Name = $"item {n}" })];
}

[UI("/ids/crud")]
public class IdsCrud : Crud<IdsItem>
{
    public override bool CsvExportable => true;
    public override IEnumerable<IdsItem> Fetch(string? search) => IdsItem.All;
}

[UI("/ids/listing")]
public class IdsListing : IListing<IdsItem>
{
    public static readonly List<string> Asked = [];

    public ListingData<IdsItem> Search(SearchRequest request)
    {
        Asked.AddRange(request.Ids);
        return ListingData<IdsItem>.From(IdsItem.All);
    }
}

[UI("/ids/paged")]
public class IdsPaged : IListing<IdsItem>
{
    public ListingData<IdsItem> Search(SearchRequest request) => new(IdsItem.All.Take(3).ToList(), 500);
}

/// <summary><c>?ids=A,B</c> on every listing (Java's IdSetFilter).</summary>
public class IdSetFilterTests
{
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(IdSetFilterTests).Assembly));

    private static JsonNode Run(Type type, object ids, string action = "search")
    {
        var route = "/" + ((UIAttribute)type.GetCustomAttributes(typeof(UIAttribute), false)[0]).Route.Trim('/');
        return JsonSerializer.SerializeToNode(Handler.Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route, ServerSideType = type.FullName, ActionId = action,
            ComponentState = new() { ["ids"] = ids },
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
    }

    private static JsonNode Page(JsonNode answer) => answer["fragments"]![0]!["data"]!["crud"]!["page"]!;

    private static List<string> Ids(JsonNode answer) => Page(answer)["content"]!.AsArray().Select(r => $"{r!["id"]}").ToList();

    [Theory]
    [InlineData(typeof(IdsCrud))]
    [InlineData(typeof(IdsListing))]
    public void Only_those_rows_are_shown(Type type)
    {
        foreach (var ids in new object[] { "i4, i2,,i2", new[] { "i4", "i2" } })
        {
            var answer = Run(type, ids);
            Assert.Equal(["i2", "i4"], Ids(answer));
            Assert.Equal(2, (int)Page(answer)["totalElements"]!);
        }
        Assert.Equal(5, Ids(Run(type, " ")).Count);
    }

    [Fact]
    public void The_search_is_told_the_ids()
    {
        IdsListing.Asked.Clear();
        Run(typeof(IdsListing), "i1,i3");
        Assert.Equal(["i1", "i3"], IdsListing.Asked);
    }

    [Fact]
    public void A_page_the_listing_paged_itself_is_narrowed()
    {
        var answer = Run(typeof(IdsPaged), "i2");
        Assert.Equal(["i2"], Ids(answer));
        Assert.Equal(1, (int)Page(answer)["totalElements"]!);
        // one that honoured the filter is left as it is, with its total
        Assert.Equal(500, (int)Page(Run(typeof(IdsPaged), "i1,i2,i3"))["totalElements"]!);
    }

    [Fact]
    public void An_export_holds_those_rows_only()
    {
        var answer = Run(typeof(IdsCrud), "i5", "export-csv");
        var csv = Encoding.UTF8.GetString(Convert.FromBase64String($"{answer["commands"]![0]!["data"]!["base64Content"]}"));
        Assert.Contains("item 5", csv);
        Assert.DoesNotContain("item 4", csv);
    }
}
