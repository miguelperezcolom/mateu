using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Core.Export;
using Mateu.Core.Mcp;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public record TextHeld { public string Open { get; init; } = "SAID"; [EyesOnly(Roles = ["boss"])] public string Own { get; init; } = "HUSH-in"; }
public record TextNamed : TextHeld { public override string ToString() => "NAMED"; }

[UI("text-wizard"), WizardLayout("accumulative")]
public class TextWizard : Wizard
{
    [Step(1)] public string Name { get; set; } = "NAME";
    [Step(1), EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "HUSH-7";
    [Step(1)] public TextHeld Held { get; set; } = new();
    [Step(1)] public TextNamed Named { get; set; } = new();
    [Step(2)] public string Two { get; set; } = "TWO";
    public override Message Complete() => new("done");
}

[UI("text-page")]
public class TextPage
{
    [HeaderBadge] public TextHeld Badge { get; set; } = new();
    [Kpi("Figure")] public TextHeld Figure { get; set; } = new();
    [Mateu.Uidl.Timestamp("At")] public TextHeld At { get; set; } = new();
    public Grid Grid { get; set; } = new() { Rows = [new TextHeld()] };
}

public class TextStay
{
    public string Id { get; set; } = "1";
    public string Name { get; set; } = "SAID";
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "HUSH-9";
    public string Filed { get; set; } = "HUSH-file";
    public TextHeld Held { get; set; } = new();
}

[UI("text-stays")]
public class TextStays : Crud<TextStay>
{
    public override bool CsvExportable => true;
    public override bool ExcelExportable => true;
    public override bool PdfExportable => true;
    public override IEnumerable<TextStay> Fetch(string? search) => [new()];
    public override TextStay? Get(string id) => new();
}

public sealed class TextExporter(ExportFormat format) : IListingExporter
{
    public ExportFormat Format => format;
    public ExportedFile Export(ListingExport export) => new(Encoding.UTF8.GetBytes(
        string.Join('\n', export.Rows.SelectMany(r => export.Columns.Select(c => c.Label + "=" + c.TextOf(r))))));
}

public class TextRow
{
    public string Id { get; set; } = "";
    [Status] public TextHeld Held { get; set; } = new();
    public TextHeld Plain { get; set; } = new();
}

[UI("text-rows")]
public class TextRows : Crud<TextRow>
{
    public override IEnumerable<TextRow> Fetch(string? search) =>
        new[] { ("r1", "HUSH-b"), ("r2", "HUSH-a"), ("r3", "HUSH-c") }
            .Select(r => new TextRow { Id = r.Item1, Held = new() { Own = r.Item2 }, Plain = new() { Own = r.Item2 } });
}

public interface ITextHeld;
public record struct TextStruct(string Open, [property: EyesOnly(Roles = ["boss"])] string Own);
public record TextShared(string Open, [property: EyesOnly(Roles = ["boss"])] string Own) : ITextHeld;

/// <summary>The same object, held in each of the ways a property can hold one.</summary>
public class TextShape
{
    public string Id { get; set; } = "";
    public object Any { get; set; } = "";
    public ITextHeld? Shared { get; set; }
    public TextStruct? Maybe { get; set; }
    [GroupBy] public (string, TextShared) Pair { get; set; }
    public Tuple<string, TextShared>? Old { get; set; }
    public KeyValuePair<string, TextShared> Entry { get; set; }
    public (string, (int, List<TextShared>, TextShared)) Deep { get; set; }
    public TextWorked Worked { get; set; } = new(1);
    public TextNamed Named { get; set; } = new();
}

/// <summary>What is hidden is worked out: there is nothing to write.</summary>
public record TextWorked(int From)
{
    [EyesOnly(Roles = ["boss"])] public string Own => $"HUSH-{From}";
}

[UI("text-keys")]
public class TextKeys
{
    internal static string? Text = "-";
    internal static string[] Keys = [];

    [Button] public void Look()
    {
        var map = new Dictionary<object, int> { [new TextShared("SAID", "HUSH")] = 1, ["open"] = 2 };
        Text = SyncHandler.Said(map);
        Keys = [.. ((Dictionary<string, object?>)ReadableValues.Of(map)!).Keys];
    }
}

[UI("text-shapes")]
public class TextShapes : Crud<TextShape>
{
    public override bool CsvExportable => true;
    public override bool ExcelExportable => true;
    public override IEnumerable<TextShape> Fetch(string? search) => new[] { ("r1", "HUSH-b"), ("r2", "HUSH-a"), ("r3", "HUSH-c") }.Select(r =>
    {
        var held = new TextShared("SAID", r.Item2);
        return new TextShape
        {
            Id = r.Item1, Any = held, Shared = held, Maybe = new("SAID", r.Item2), Pair = ("k", held), Old = Tuple.Create("k", held),
            Entry = new("k", held), Deep = ("k", (1, [held], held)),
        };
    });
}

[UI("text-pieces")]
public class TextPieces
{
    public CustomComponent Custom { get; set; } = new("x-part") { Props = new Dictionary<string, object> { ["it"] = new TextHeld() } };
    public FormField Field { get; set; } = new() { FieldId = "f", Label = "F", InitialValue = new TextHeld() };
    public MicroFrontend Remote { get; set; } = new("/r", "/x") { AppState = new Dictionary<string, object?> { ["it"] = new TextHeld() } };
    public ContextMenu Menu { get; set; } = new() { Wrapped = new Text("t"), Menu = [new MenuOption("M") { ItemData = new TextHeld() }] };

    [Button] public object Tell() => new object[]
    {
        UICommandDto.DispatchEvent("told", new Dictionary<string, object?> { ["it"] = new TextHeld() }),
        new Dialog { HeaderTitle = "D", Content = new CustomComponent("x-part") { Props = new Dictionary<string, object> { ["it"] = new[] { new TextHeld() } } } },
    };
}

/// <summary>What the caller may not read is not in a text either: the recap of a wizard, a badge, a key figure, the
/// timestamp of a page, a grid a page fills by hand, an object given to a component or to a command, a cell with a
/// status, the order and the filters of a list, an exported file, what the MCP tools answer.</summary>
public sealed class ValuesAsTextTests
{
    private static string Ask(string role, Type type, string route, string action, Dictionary<string, object?> state) =>
        JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(typeof(TextPage).Assembly), identity: () => new Identity(Roles: [role])).Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route, InitiatorComponentId = "x", ServerSideType = type.FullName, ActionId = action,
            ComponentState = JsonSerializer.Deserialize<Dictionary<string, object?>>(JsonSerializer.Serialize(state))!, Parameters = [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web));

    [Fact]
    public void The_recap_of_a_wizard() =>
        Check(typeof(TextWizard), "/text-wizard", "next", new() { ["__step"] = 1, ["name"] = "NAME" }, "NAME", "NAMED", "Previous answers");

    [Fact]
    public void The_header_of_a_page_and_a_grid_filled_by_hand() => Check(typeof(TextPage), "/text-page", "", [], "SAID");

    [Fact]
    public void An_object_given_to_a_component() => Check(typeof(TextPieces), "/text-pieces", "", [], "SAID", "x-part");

    [Fact]
    public void An_object_given_to_a_command() => Check(typeof(TextPieces), "/text-pieces", "tell", [], "SAID", "told", "x-part");

    [Fact]
    public void A_cell_with_a_status() => Check(typeof(TextRows), "/text-rows", "search", [], "SAID", "r1");

    [Theory]
    [InlineData("""{"sort":[{"fieldId":"plain","direction":"ascending"}]}""", "r1,r2,r3", "r2,r1,r3")]
    [InlineData("""{"plain":"TextHeld { Open = SAID, Own = HUSH-a }"}""", "", "r2")]
    public void The_order_and_the_filters_of_a_list(string state, string staff, string boss)
    {
        foreach (var (role, expected) in new[] { ("staff", staff), ("boss", boss) })
        {
            var answer = Ask(role, typeof(TextRows), "/text-rows", "search", JsonSerializer.Deserialize<Dictionary<string, object?>>(state)!);
            var ids = System.Text.RegularExpressions.Regex.Matches(answer, "\"id\":\"(r\\d)\"").Select(m => m.Groups[1].Value);
            Assert.Equal(expected, string.Join(',', ids));
        }
    }

    [Theory]
    [InlineData("any"), InlineData("shared"), InlineData("maybe"), InlineData("pair"), InlineData("old"), InlineData("entry"), InlineData("deep")]
    public void The_order_of_a_list_by_each_way_to_hold_it(string field)
    {
        var state = new Dictionary<string, object?> { ["sort"] = new[] { new { fieldId = field, direction = "ascending" } } };
        string Order(string role) => string.Join(',', System.Text.RegularExpressions.Regex
            .Matches(Ask(role, typeof(TextShapes), "/text-shapes", "search", state), "\"id\":\"(r\\d)\"").Select(m => m.Groups[1].Value));
        Assert.Equal("r1,r2,r3", Order("staff"));
        Assert.DoesNotContain("HUSH", Ask("staff", typeof(TextShapes), "/text-shapes", "search", state));
        // the groups are of the whole list, also when the page has one row of it
        state["size"] = 1;
        Assert.DoesNotContain("HUSH", Ask("staff", typeof(TextShapes), "/text-shapes", "search", state));
        state.Remove("size");
        if (field is "any" or "shared" or "maybe") Assert.Equal("r2,r1,r3", Order("boss"));
    }

    [Fact]
    public void A_key_of_a_map_that_hides_something_is_no_text_and_names_no_entry()
    {
        new SyncHandler(new MateuRegistry(typeof(TextPage).Assembly), identity: () => new Identity(Roles: ["staff"])).Handle(new RunActionRqDto
        {
            Route = "/text-keys", ConsumedRoute = "/text-keys", InitiatorComponentId = "x", ServerSideType = typeof(TextKeys).FullName,
            ActionId = "look", ComponentState = [], Parameters = [],
        });
        Assert.Null(TextKeys.Text);
        Assert.Equal(["open"], TextKeys.Keys);
    }

    [Theory]
    [InlineData("export-csv")]
    [InlineData("export-excel")]
    public void An_exported_file_with_each_way_to_hold_it(string action) => WithFile(handler =>
    {
        string File(string role)
        {
            var answer = System.Text.Json.Nodes.JsonNode.Parse(JsonSerializer.Serialize(handler(role).Handle(new RunActionRqDto
            {
                Route = "/text-shapes", ConsumedRoute = "/text-shapes", InitiatorComponentId = "x", ServerSideType = typeof(TextShapes).FullName,
                ActionId = action, ComponentState = [], Parameters = [],
            }), new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;
            return Encoding.UTF8.GetString(Convert.FromBase64String($"{answer["commands"]![0]!["data"]!["base64Content"]}"));
        }
        Assert.DoesNotContain("HUSH", File("staff"));
        Assert.Contains("NAMED", File("staff"));
        Assert.Contains("HUSH", File("boss"));
    });

    private static void Check(Type type, string route, string action, Dictionary<string, object?> state, params string[] shown)
    {
        var (staff, boss) = (Ask("staff", type, route, action, state), Ask("boss", type, route, action, state));
        Assert.DoesNotContain("HUSH", staff);
        Assert.Contains("HUSH", boss);
        foreach (var text in shown) Assert.Contains(text, staff);
    }

    private const string File = """
        viewModel: Mateu.Tests.TextStay
        layout:
          type: VerticalLayout
          content:
            - {type: FormField, id: name, dataType: string}
            - {type: FormField, id: filed, dataType: string, eyesOnly: {roles: [boss]}}
        """;

    private static void WithFile(Action<Func<string, SyncHandler>> test)
    {
        var dir = Directory.CreateTempSubdirectory("text-").FullName;
        try
        {
            System.IO.File.WriteAllText(Path.Combine(dir, "text-stay.yaml"), File);
            test(role => new SyncHandler(new MateuRegistry(typeof(TextPage).Assembly), specsDir: dir, identity: () => new Identity(Roles: [role]))
            {
                Exporters = new MateuExporters([new TextExporter(ExportFormat.Excel), new TextExporter(ExportFormat.Pdf)]),
            });
        }
        finally
        {
            Directory.Delete(dir, true);
        }
    }

    [Theory]
    [InlineData("mateu_describe_screen", """{"route":"text-stays/1"}""")]
    [InlineData("mateu_describe_screen", """{"route":"text-stays/1/edit"}""")]
    [InlineData("mateu_search", """{"route":"text-stays"}""")]
    [InlineData("mateu_search", """{"route":"text-stays","searchText":"SAID"}""")]
    [InlineData("mateu_run_action", """{"route":"text-wizard","actionId":"next","componentState":{"__step":1,"name":"NAME"}}""")]
    public void The_mcp_tools(string tool, string arguments) => WithFile(handler =>
    {
        string Tool(string role) => McpJsonRpc.HandleAsync(new JsonObject
        {
            ["jsonrpc"] = "2.0", ["id"] = 1, ["method"] = "tools/call",
            ["params"] = new JsonObject { ["name"] = tool, ["arguments"] = JsonNode.Parse(arguments) },
        }, new McpService(handler(role), new JsonSerializerOptions(JsonSerializerDefaults.Web))).GetAwaiter().GetResult()!.ToJsonString();
        var (staff, boss) = (Tool("staff"), Tool("boss"));
        Assert.DoesNotContain("HUSH", staff);
        Assert.DoesNotContain("isError\":true", staff);
        Assert.Contains("HUSH", boss);
    });

    [Theory]
    [InlineData("export-csv")]
    [InlineData("export-excel")]
    [InlineData("export-pdf")]
    public void An_exported_file(string action) => WithFile(handler =>
    {
        string Written(string role)
        {
            var answer = handler(role).Handle(new RunActionRqDto
            {
                Route = "/text-stays", ConsumedRoute = "/text-stays", InitiatorComponentId = "x", ServerSideType = typeof(TextStays).FullName,
                ActionId = action, ComponentState = [], Parameters = [],
            });
            var data = JsonSerializer.SerializeToElement(Assert.Single(answer.Commands).Data, new JsonSerializerOptions(JsonSerializerDefaults.Web));
            return Encoding.UTF8.GetString(Convert.FromBase64String(data.GetProperty("base64Content").GetString()!));
        }
        var (staff, boss) = (Written("staff"), Written("boss"));
        Assert.DoesNotContain("HUSH", staff);
        Assert.Contains("SAID", staff);
        foreach (var hush in (string[])["HUSH-9", "HUSH-file", "HUSH-in"]) Assert.Contains(hush, boss);
    });
}
