using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class NrRate
{
    public string Name { get; set; } = "SEEN-rate";
    [EyesOnly(Roles = ["boss"])] public string Cost { get; set; } = "HUSH-cost";
}

public class NrRow
{
    public string Title { get; set; } = "SEEN-title";
    public NrRate Rate { get; set; } = new();
}

[UI("nr-rows")]
public class NrForm
{
    [DetailForm] public List<NrRow> Rows { get; set; } = [];
}

public record NrItem(string Id, int Stars);

[UI("nr-items")]
public class NrItems : IListing<NrItem>
{
    public ListingData<NrItem> Search(SearchRequest request) =>
        ListingData.From<NrItem>([new("SEEN-b", 2), new("SEEN-c", 3), new("SEEN-a", 1), new("SEEN-d", 1)]);
}

/// <summary>What a new row starts with, and the order of a listing the engine sorts itself.</summary>
public class NewRowAndSortTests
{
    private static string Ask(string role, Type view, string route, string action, Dictionary<string, object?> state) =>
        JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(view.Assembly), identity: () => new Identity(Roles: [role]))
            .Handle(new RunActionRqDto
            {
                Route = route, ConsumedRoute = "_empty", ServerSideType = view.FullName, ActionId = action,
                InitiatorComponentId = "x", ComponentState = state,
            }));

    [Theory]
    [InlineData("staff", false)]
    [InlineData("boss", true)]
    public void A_new_row_says_of_the_object_inside_it_only_what_the_caller_may_see(string role, bool all)
    {
        var said = Ask(role, typeof(NrForm), "nr-rows", "rows_add", new() { ["rows"] = JsonSerializer.Deserialize<object>("[]") });
        Assert.Contains("SEEN-title", said);
        Assert.Contains("SEEN-rate", said);
        Assert.Equal(all, said.Contains("HUSH-cost"));
    }

    [Theory]
    [InlineData("""[{"fieldId":"stars","direction":"descending"},{"fieldId":"id","direction":"ascending"}]""", "SEEN-c SEEN-b SEEN-a SEEN-d")]
    [InlineData("""[{"fieldId":"stars","direction":"ascending"},{"fieldId":"id","direction":"descending"}]""", "SEEN-d SEEN-a SEEN-b SEEN-c")]
    [InlineData("""[{"fieldId":"id","direction":"descending"}]""", "SEEN-d SEEN-c SEEN-b SEEN-a")]
    public void A_listing_that_answers_everything_is_sorted_both_ways(string sort, string expected)
    {
        var said = Ask("staff", typeof(NrItems), "nr-items", "search", new() { ["sort"] = JsonSerializer.Deserialize<object>(sort), ["size"] = 10 });
        Assert.Equal(expected, string.Join(" ", System.Text.RegularExpressions.Regex.Matches(said, "SEEN-[a-d]").Select(m => m.Value).Distinct()));
    }
}
