using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class C5Row
{
    public string Id { get; set; } = "1";
}

[UI("c5-plain")]
public class C5Plain : IListing<C5Row>
{
    public ListingData<C5Row> Search(SearchRequest request) => ListingData.Of(new C5Row());
}

[UI("c5-feed"), InfiniteScrolling]
public class C5Feed : C5Plain;

[UI("c5-asks"), SearchFirst]
public class C5Asks : C5Plain;

[UI("c5-opens"), InfiniteScrolling, SearchFirst, BulkBar]
public class C5Opens : C5Plain, INavigable<C5Row, string>
{
    public C5Row View(string id) => new();
}

[UI("c5-edits"), InfiniteScrolling, SearchFirst]
public class C5Edits : C5Plain, IEditable<C5Row, string>
{
    public C5Row Edit(string id) => new();
    public string Save(C5Row editor) => "1";
}

[UI("c5-holder")]
public class C5Holder
{
    public bool Show { get; set; }
    [Hidden("!state.show")] public IComponent Ruled { get; set; } = new Text("ruled content");
    public IComponent Plain { get; set; } = new Text("plain content");
}

public enum C5City { palma, madrid }

[UI("c5-app"), App("Selectors")]
public class C5Selectors
{
    [AppContext("City", DefaultValue = "madrid")] public C5City City { get; set; }
    [AppContext("Other")] public C5City Other { get; set; }
}

[UI("c5-code")]
public class C5Code
{
    public const string Source = "if (a) {\n\tb = \"${state.x} <b>\";\n}\n";

    public IComponent File { get; set; } = new Code { Id = "file", CodeText = Source, Before = "", FileName = "A.java", LineActionId = "comment" };
    public IComponent Bare { get; set; } = new Code { FirstLine = 1 };
    public IComponent Board { get; set; } = new Kanban { Columns = [new KanbanColumn { Id = "a", Title = "A", Limit = 5 }, new KanbanColumn { Id = "b", Title = "B" }] };

    [Action] public Message Comment() => new("ok");
}

/// <summary>What the cases added in Java (ports 4).</summary>
public class Case5PortsTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(Case5PortsTests).Assembly));

    private static JsonNode Ask(string route) => JsonSerializer.SerializeToNode(Handler.Handle(new RunActionRqDto
    {
        Route = route, ConsumedRoute = route, ComponentState = new(), Parameters = new(), InitiatorComponentId = "page",
    }), Json)!;

    private static IEnumerable<JsonObject> All(JsonNode? node)
    {
        if (node is JsonArray array)
            foreach (var found in array.SelectMany(All)) yield return found;
        if (node is not JsonObject members) yield break;
        yield return members;
        foreach (var found in members.SelectMany(m => All(m.Value))) yield return found;
    }

    private static List<JsonObject> OfType(JsonNode answer, string type) =>
        All(answer).Where(n => n["type"] is JsonValue v && v.ToString() == type).ToList();

    private static int Searches(JsonNode answer) => OfType(answer, "OnLoad").Count(t => t["actionId"]?.ToString() == "search");

    [Fact]
    public void A_listing_scrolls_without_end_and_waits_for_the_query_when_it_says_so()
    {
        Assert.NotEqual("true", OfType(Ask("c5-plain"), "Crud")[0]["infiniteScrolling"]?.ToJsonString());
        Assert.Equal(1, Searches(Ask("c5-plain")));
        Assert.Equal("true", OfType(Ask("c5-feed"), "Crud")[0]["infiniteScrolling"]!.ToJsonString());
        Assert.Equal(0, Searches(Ask("c5-asks")));
    }

    [Fact]
    public void A_navigable_or_editable_listing_keeps_what_its_class_says()
    {
        var opens = Ask("c5-opens");
        var crud = OfType(opens, "Crud")[0];
        Assert.True((bool)crud["infiniteScrolling"]!);
        Assert.True((bool)crud["bulkBar"]!);
        Assert.Equal(0, Searches(opens));
        Assert.True((bool)OfType(Ask("c5-edits"), "Crud")[0]["infiniteScrolling"]!);
        Assert.Equal(0, Searches(Ask("c5-edits")));
    }

    [Fact]
    public void A_component_with_a_rule_carries_the_name_the_rule_says()
    {
        var ids = All(Ask("c5-holder")).Where(n => n["metadata"]?["type"]?.ToString() == "CustomField")
            .Select(n => n["id"]!.ToString());
        Assert.Equal(["ruled", "fieldId"], ids);
    }

    [Fact]
    public void A_context_selector_says_its_default_only_when_it_has_one()
    {
        var selectors = All(Ask("c5-app")).First(n => n["contextSelectors"] is not null)["contextSelectors"]!.AsArray();
        Assert.Equal("madrid", selectors[0]!["defaultValue"]!.ToString());
        Assert.False(selectors[1]!.AsObject().ContainsKey("defaultValue"));
    }

    [Fact]
    public void The_code_travels_untouched_and_its_line_action_is_advertised()
    {
        var answer = Ask("c5-code");
        var codes = OfType(answer, "Code");
        Assert.Equal(["type", "code", "before", "fileName", "lineActionId"], codes[0].Select(m => m.Key).OrderBy(k => Array.IndexOf(new[] { "type", "code", "before", "fileName", "lineActionId" }, k)));
        Assert.Equal(C5Code.Source, codes[0]["code"]!.ToString());
        Assert.Equal("", codes[0]["before"]!.ToString());
        Assert.Equal(["code", "type"], codes[1].Select(m => m.Key).Order(StringComparer.Ordinal));
        Assert.Contains("comment", answer["fragments"]![0]!["component"]!["actions"]!.AsArray().Select(a => a!["id"]!.ToString()));
        var columns = OfType(answer, "Kanban")[0]["columns"]!.AsArray();
        Assert.Equal(5, (int)columns[0]!["limit"]!);
        Assert.False(columns[1]!.AsObject().ContainsKey("limit"));
    }
}

/// <summary>A form under a line of the code: its field is the page's and its button runs an action of the page.</summary>
public class CodeReviewTests
{
    [UI("c5-review")]
    public class ReviewPage : IComponentTreeSupplier
    {
        public string Comment { get; set; } = "";
        public string Said { get; set; } = "";

        public IComponent Component() => new Code
        {
            CodeText = "a", Before = "b", SideBySide = true,
            Notes =
            [
                new CodeNote
                {
                    Line = 1,
                    Content = new VerticalLayout
                    {
                        Content = [new FormField { FieldId = "comment" }, new Button("Say", "say"), new Text(Said)],
                    },
                },
            ],
        };

        [Action] public object Say()
        {
            Said = "Said: " + Comment;
            return this;
        }
    }

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(CodeReviewTests).Assembly));

    private static JsonNode Run(string action, Dictionary<string, object?> state) =>
        JsonSerializer.SerializeToNode(Handler.Handle(new RunActionRqDto
        {
            Route = "c5-review", ConsumedRoute = "c5-review", ActionId = action, ServerSideType = typeof(ReviewPage).FullName,
            ComponentState = state, Parameters = new(), InitiatorComponentId = "page",
        }), Json)!;

    private static IEnumerable<JsonObject> Nodes(JsonNode? node) => node switch
    {
        JsonObject o => new[] { o }.Concat(o.SelectMany(m => Nodes(m.Value))),
        JsonArray a => a.SelectMany(Nodes),
        _ => [],
    };

    [Xunit.Fact]
    public void A_note_holds_a_form_whose_field_and_action_are_the_pages()
    {
        var first = Run("", new());
        var code = Nodes(first).First(n => n["type"]?.ToString() == "Code");
        Assert.True((bool)code["sideBySide"]!);
        var note = code["notes"]![0]!.AsObject();
        Assert.Equal(1, (int)note["line"]!);
        Assert.False(note.ContainsKey("endLine"));
        Assert.Equal(["comment"], Nodes(code["notes"]).Where(n => n["type"]?.ToString() == "FormField")
            .Select(n => n["fieldId"]!.ToString()));
        Assert.Contains("say", first["fragments"]![0]!["component"]!["actions"]!.AsArray().Select(a => a!["id"]!.ToString()));
        var answer = Run("say", new() { ["comment"] = "Why?" });
        Assert.Contains(Nodes(answer), n => n["text"]?.ToString() == "Said: Why?");
    }
}
