using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class C2Rate
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";

    [Toolbar] public Message Publish() => new($"published {Id}");
    [Button] public Message Save() => new($"saved {Id}");
    [Action] public Message Undrawn() => new("undrawn");
}

[UI("c2-rates")]
public class C2Rates : IListing<C2Rate>, INavigable<C2Rate, string>
{
    public ListingData<C2Rate> Search(SearchRequest request) => ListingData.Of(new C2Rate { Id = "7", Name = "BAR" });
    public C2Rate View(string id) => id == "7" ? new C2Rate { Id = "7", Name = "BAR" } : throw new KeyNotFoundException(id);
}

[UI("c2-split"), SplitCrud]
public class C2Split : C2Rates;

[UI("c2-drawn")]
public class C2Drawn : IListing<C2Rate>, INavigable<object, string>
{
    public ListingData<C2Rate> Search(SearchRequest request) => ListingData.Of(new C2Rate { Id = "7" });
    public object View(string id) => new NotFound { Id = "mine", Title = "No such rate" };
}

public class C2Line
{
    public string Id { get; set; } = "";
    public string Concept { get; set; } = "";
    public ColumnAction Move { get; set; } = new("MoveLine", "Move");
}

[UI("c2-account")]
public class C2Account
{
    public List<C2Line> Lines { get; set; } = [new() { Id = "1", Concept = "Room" }, new() { Id = "2", Concept = "Minibar" }];

    public Message MoveLine(C2Line line) => new($"move {line.Concept}");
    public Message Hidden2(C2Line line) => new("never offered");
}

/// <summary>What case 2 found missing outside Java.</summary>
public class Case2PortsTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(Case2PortsTests).Assembly));

    private static string Ask(string route, string? action = null, Type? type = null,
        Dictionary<string, object?>? state = null, Dictionary<string, object?>? parameters = null)
    {
        try
        {
            return JsonSerializer.SerializeToNode(Handler.Handle(new RunActionRqDto
            {
                Route = route, ConsumedRoute = route.Split('/')[0], ActionId = action, ServerSideType = type?.FullName,
                InitiatorComponentId = "page", ComponentState = state ?? new(), Parameters = parameters ?? new(),
            }), Json)!.ToJsonString();
        }
        catch (Exception e) { return "refused: " + e.Message; }
    }

    private static JsonElement El(object value) => JsonSerializer.SerializeToElement(value);

    [Fact]
    public void The_record_page_draws_and_runs_the_details_buttons()
    {
        var page = Ask("c2-rates/7");
        Assert.Contains("\"action-on-view-publish\"", page);
        Assert.Contains("\"actionId\":\"save\"", page);
        Assert.Contains("published 7", Ask("c2-rates/7", "action-on-view-publish", typeof(C2Rates)));
        Assert.Contains("saved 7", Ask("c2-rates/7", "save", typeof(C2Rates)));
    }

    [Theory]
    [InlineData("undrawn")]
    [InlineData("action-on-view-undrawn")]
    [InlineData("action-on-view-save")]
    [InlineData("publish")]
    public void The_record_page_runs_only_the_declared_buttons(string action)
    {
        var answer = Ask("c2-rates/7", action, typeof(C2Rates));
        Assert.DoesNotContain("published 7", answer);
        Assert.DoesNotContain("saved 7", answer);
        Assert.DoesNotContain("\"undrawn\"", answer.Replace("refused: ", ""));
    }

    [Fact]
    public void A_missing_record_answers_the_not_found_page() =>
        Assert.Contains("\"NotFound\"", Ask("c2-rates/99"));

    [Fact]
    public void A_view_answering_NotFound_draws_it() => Assert.Contains("No such rate", Ask("c2-drawn/1"));

    [Fact]
    public void With_SplitCrud_the_record_opens_beside_the_list()
    {
        var opened = Ask("c2-split", "view", typeof(C2Split), parameters: new() { ["id"] = El("7") });
        Assert.Contains("\"Drawer\"", opened);
        Assert.Contains("action-on-view-publish", opened);
        Assert.DoesNotContain("cancel-view", opened);
    }

    [Fact]
    public void The_rows_of_a_forms_list_carry_buttons_that_run_the_forms_method()
    {
        var page = Ask("c2-account");
        Assert.Contains("\"dataType\":\"action\"", page);
        Assert.Contains("\"action-on-row-*\"", page);
        Assert.Contains("\"methodNameInCrud\":\"moveLine\"", page);
        var row = new { id = "2", concept = "Minibar", _rowNumber = 1 };
        var state = new Dictionary<string, object?> { ["lines"] = El(new object[] { new { id = "1", concept = "Room", _rowNumber = 0 }, row }) };
        var moved = Ask("c2-account", "action-on-row-moveLine", typeof(C2Account), state, new() { ["_clickedRow"] = El(row) });
        Assert.Contains("move Minibar", moved);
        var forged = Ask("c2-account", "action-on-row-hidden2", typeof(C2Account), state, new() { ["_clickedRow"] = El(row) });
        Assert.DoesNotContain("never offered", forged);
    }
}
