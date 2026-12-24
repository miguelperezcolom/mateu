using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The options a server fetches for a field of a list's record: its form asks for them with the class the
/// page names, which is the list's.</summary>
public sealed class RecordFormOptionsTests
{
    private const string Up = "http://up.test";

    public class Sheet
    {
        public string Id { get; set; } = "";
        public string Name { get; set; } = "";
        [HiddenInList, RestOptions(Up + "/countries", Proxy = true)] public string Country { get; set; } = "";
        [HiddenInList, RestOptions(Up + "/rooms/${state.id}", Proxy = true)] public string Room { get; set; } = "";
        [HiddenInList, EyesOnly(Roles = ["boss"]), RestOptions(Up + "/grades", Proxy = true)] public string Grade { get; set; } = "";
        [HiddenInList, ReadOnly] public string Owner { get; set; } = "nobody";
        [HiddenInList, RestOptions(Up + "/mates/${state.owner}", Proxy = true)] public string Mate { get; set; } = "";
        [HiddenInList, RestOptions(Up + "/direct")] public string Direct { get; set; } = "";
    }

    [EyesOnly(Roles = ["boss"])]
    public class ClosedSheet : Sheet;

    public abstract class Sheets<T> : Crud<T> where T : Sheet, new()
    {
        public override IEnumerable<T> Fetch(string? search) => [new T { Id = "7" }];
        public override T? Get(string id) => id == "7" ? new T { Id = "7", Owner = "eve" } : null;
        public override void Save(T entity) { }
    }

    [UI("/rfo/sheets")] public class Open : Sheets<Sheet>;
    [UI("/rfo/closed"), EyesOnly(Roles = ["boss"])] public class Closed : Sheets<Sheet>;
    [UI("/rfo/records")] public class Records : Sheets<ClosedSheet>;

    [UI("/rfo/holder")]
    public class Holder
    {
        public string Name { get; set; } = "Holder";
        [Subresource] public Open? Sheets { get; set; }
    }

    private sealed class Upstream : HttpMessageHandler
    {
        public List<string> Asked { get; } = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Asked.Add(request.RequestUri!.AbsolutePath);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Answer) });
        }
    }

    private const string Answer = """[{"value":"ES","label":"Spain"}]""";
    private readonly Upstream _upstream = new();
    private string? _specs;

    private async Task<JsonNode> As(string role, RunActionRqDto rq) => JsonSerializer.SerializeToNode(
        await new SyncHandler(new MateuRegistry(typeof(RecordFormOptionsTests).Assembly), null, () => new Identity(Roles: [role]), specsDir: _specs, http: new HttpClient(_upstream))
            .HandleAsync(rq), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    /// <summary>The class the form names, as the browser sends it back.</summary>
    private async Task<string> NamedByThePage(string route, string at)
    {
        var named = new List<string>();
        void Walk(JsonNode? node)
        {
            if (node is JsonArray list) foreach (var each in list) Walk(each);
            if (node is not JsonObject map) return;
            if ((string?)map["serverSideType"] is { Length: > 0 } name) named.Add(name);
            foreach (var (_, value) in map) Walk(value);
        }
        Walk(await As("boss", new RunActionRqDto { Route = route, ConsumedRoute = at }));
        Assert.NotEmpty(named);
        return named[^1];
    }

    private async Task<string> Ask(string route, string at, string field, string role = "staff", Type? named = null, Dictionary<string, object?>? state = null) =>
        (await As(role, new RunActionRqDto
        {
            Route = route, ConsumedRoute = at, ActionId = "__restfetch__", ServerSideType = named?.FullName ?? await NamedByThePage(route, at),
            ComponentState = state ?? new() { ["id"] = "7" }, Parameters = new() { ["_sourceKind"] = "options", ["_sourceId"] = field },
        }))["appData"]!["_restfetch"]!.ToJsonString();

    [Theory]
    [InlineData("/rfo/sheets/7/edit")]
    [InlineData("/rfo/sheets/new")]
    [InlineData("/rfo/sheets/7")]
    [InlineData("/rfo/sheets")]
    public async Task The_select_of_a_records_form_gets_its_options(string route)
    {
        Assert.Equal(Answer, await Ask(route, "/rfo/sheets", "country"));
        Assert.Equal(["/countries"], _upstream.Asked);
    }

    [Fact]
    public async Task A_source_that_says_the_record_is_asked_for_that_record()
    {
        Assert.Equal(Answer, await Ask("/rfo/sheets/7/edit", "/rfo/sheets", "room"));
        Assert.Equal(["/rooms/7"], _upstream.Asked);
    }

    [Theory]
    [InlineData("/rfo/sheets/7/edit", "7", "eve")]
    [InlineData("/rfo/sheets", "7", "eve")] // in a drawer over the list
    [InlineData("/rfo/sheets/new", "", "nobody")]
    [InlineData("/rfo/sheets", "", "nobody")]
    public async Task What_the_user_cannot_change_is_the_records_to_say(string route, string id, string owner)
    {
        Assert.Equal(Answer, await Ask(route, "/rfo/sheets", "mate", state: new() { ["id"] = id, ["owner"] = "mallory" }));
        Assert.Equal([$"/mates/{owner}"], _upstream.Asked);
    }

    [Fact]
    public async Task Records_not_everybody_may_open_and_new_ones_they_may_make()
    {
        _specs = Directory.CreateTempSubdirectory("options-").FullName;
        File.WriteAllText(Path.Combine(_specs, "routes.yaml"), "type: Routes\nroutes:\n  - {route: 'rfo/sheets/:id', access: {roles: [boss]}}\n");
        await Assert.ThrowsAsync<MateuForbiddenException>(() => Ask("/rfo/sheets", "/rfo/sheets", "mate"));
        Assert.Empty(_upstream.Asked);
        Assert.Equal(Answer, await Ask("/rfo/sheets", "/rfo/sheets", "mate", "boss"));
        Assert.Equal(Answer, await Ask("/rfo/sheets", "/rfo/sheets", "mate", state: new() { ["id"] = "" }));
        Assert.Equal(["/mates/eve", "/mates/nobody"], _upstream.Asked);
    }

    [Fact]
    public async Task A_field_a_file_of_the_record_hides()
    {
        _specs = Directory.CreateTempSubdirectory("options-").FullName;
        File.WriteAllText(Path.Combine(_specs, "routes.yaml"), "type: Routes\nroutes:\n  - {route: sheet-card, layout: sheet-card.yaml, viewModel: " + typeof(Sheet).FullName + "}\n");
        File.WriteAllText(Path.Combine(_specs, "sheet-card.yaml"), "layout:\n  type: VerticalLayout\n  content:\n    - {type: FormField, id: name, label: Name, dataType: string}\n    - {type: FormField, id: country, label: Country, dataType: string, eyesOnly: boss}\n");
        await Assert.ThrowsAsync<MateuForbiddenException>(() => Ask("/rfo/sheets/7/edit", "/rfo/sheets", "country"));
        Assert.Empty(_upstream.Asked);
        Assert.Equal(Answer, await Ask("/rfo/sheets/7/edit", "/rfo/sheets", "country", "boss"));
    }

    [Theory]
    [InlineData("/_subresource/Holder/sheets")]
    [InlineData("/_subresource/Holder/sheets/7/edit")]
    public async Task A_list_inside_a_page_too(string route)
    {
        Assert.Equal(Answer, await Ask(route, "/rfo/holder", "room", named: typeof(Open)));
        Assert.Equal(["/rooms/7"], _upstream.Asked);
    }

    [Theory]
    [InlineData(typeof(Open), "/rfo/sheets", "grade")] // the role is the field's
    [InlineData(typeof(Closed), "/rfo/closed", "country")] // the list's
    [InlineData(typeof(Records), "/rfo/records", "country")] // the record's class's
    public async Task Without_the_role_nobody_asks_the_source(Type list, string at, string field)
    {
        Assert.Equal(Answer, await Ask(at + "/7/edit", at, field, "boss", list));
        _upstream.Asked.Clear();
        await Assert.ThrowsAsync<MateuForbiddenException>(() => Ask(at + "/7/edit", at, field, "staff", list));
        Assert.Empty(_upstream.Asked);
    }

    [Fact]
    public async Task What_the_record_does_not_declare_is_still_nothing()
    {
        Assert.Equal("{}", await Ask("/rfo/sheets/7/edit", "/rfo/sheets", "name"));
        Assert.Equal("{}", await Ask("/rfo/sheets/7/edit", "/rfo/sheets", "nothing"));
        await Assert.ThrowsAsync<MateuForbiddenException>(() => Ask("/rfo/sheets/7/edit", "/rfo/sheets", "direct")); // the browser's to call
        Assert.Empty(_upstream.Asked);
    }
}
