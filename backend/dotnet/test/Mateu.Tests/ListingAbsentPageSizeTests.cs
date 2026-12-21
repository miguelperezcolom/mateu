using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class UnsizedRow { public string Id { get; set; } = ""; }

[UI("unsized-rows")]
public class UnsizedRows : IListing<UnsizedRow>
{
    [ThreadStatic] public static Pageable? Seen;

    public ListingData<UnsizedRow> Search(SearchRequest request)
    {
        Seen = request.Pageable;
        return ListingData.From(Enumerable.Range(0, 1000).Select(i => new UnsizedRow { Id = "r" + i }).ToList());
    }
}

/// <summary>A search that names no page size is not a search for every row (Java's
/// SearchRequestBuilder passed <c>size = 0</c> through, which a store's default find reads as
/// "every row"). This port was not affected: no size — absent, null, blank, not a number — is the
/// default page, and 0, a negative size or one past the maximum is the maximum. The test pins it.</summary>
public class ListingAbsentPageSizeTests
{
    private static JsonElement J(string json) => JsonDocument.Parse(json).RootElement;

    private static (int Seen, int Rows) Search(Dictionary<string, object?> state)
    {
        UnsizedRows.Seen = null;
        var answer = new SyncHandler(new MateuRegistry(typeof(UnsizedRows).Assembly)).Handle(new RunActionRqDto
        {
            Route = "/unsized-rows", ConsumedRoute = "/unsized-rows", ActionId = "search",
            ServerSideType = typeof(UnsizedRows).FullName!, ComponentState = state, Parameters = new(),
        });
        var rows = JsonSerializer.SerializeToNode(answer.Fragments[0].Data)!["crud"]!["page"]!["content"]!.AsArray().Count;
        return (UnsizedRows.Seen!.Size, rows);
    }

    [Fact]
    public void A_search_with_no_size_is_bounded_like_any_other()
    {
        foreach (var state in new Dictionary<string, object?>[]
                 {
                     new(), new() { ["size"] = null }, new() { ["size"] = J("null") }, new() { ["size"] = J("\"\"") },
                     new() { ["page"] = J("0") }, new() { ["size"] = J("\"abc\"") },
                 })
        {
            var (seen, rows) = Search(state);
            Assert.InRange(seen, 1, 50);
            Assert.Equal(seen, rows);
        }
        foreach (var size in new[] { "0", "-1", "100000" })
        {
            var (seen, rows) = Search(new() { ["size"] = J(size) });
            Assert.Equal(SyncHandler.MaxPageSize, seen);
            Assert.Equal(SyncHandler.MaxPageSize, rows);
        }
        Assert.Equal((50, 50), Search(new() { ["size"] = J("50") }));
    }
}
