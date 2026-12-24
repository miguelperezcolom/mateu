using System.Net;
using System.Text;
using System.Text.Json;
using Mateu.AspNetCore;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Mateu.Tests;

/// <summary>conformance/who-sees-what/ways.json: who gets what from a list, by what closes it. Java, Python and
/// TypeScript run the same table.</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class WaysTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private sealed record Way(Type List, Type Record, string At, string RecordAt, string? File);

    private static readonly Dictionary<string, Way> Ways = new()
    {
        ["open"] = new(typeof(WayOpenSheets), typeof(WayOpenSheet), "/way-open", "", null),
        ["address"] = new(typeof(WayAddressSheets), typeof(WayAddressSheet), "/way-address", "", "{route: 'way-address', access: {roles: [boss]}}"),
        ["record address"] = new(typeof(WayRecordSheets), typeof(WayRecordSheet), "/way-record", "", "{route: 'way-record/:id', access: {roles: [boss]}}"),
        ["address for a new one"] = new(typeof(WayNewSheets), typeof(WayNewSheet), "/way-new", "", "{route: 'way-new/new', access: {roles: [boss]}}"),
        ["role"] = new(typeof(WayRoleSheets), typeof(WayRoleSheet), "/way-role", "", null),
        ["address, and an adapter draws its record"] = new(typeof(WayAddressAdaptedSheets), typeof(WayAddressAdaptedSheet), "/way-addressadapted", "", "{route: 'way-addressadapted', access: {roles: [boss]}}"),
        ["record address, and an adapter draws its record"] = new(typeof(WayRecordAdaptedSheets), typeof(WayRecordAdaptedSheet), "/way-recordadapted", "", "{route: 'way-recordadapted/:id', access: {roles: [boss]}}"),
        ["role, and an adapter draws its record"] = new(typeof(WayRoleAdaptedSheets), typeof(WayRoleAdaptedSheet), "/way-roleadapted", "", null),
        ["role, and the routes file gives its record an address for it"] = new(typeof(WayFileSheets), typeof(WayFileSheet), "/way-file", "/way-file-sheet/7", "{route: 'way-file-sheet/:id', viewModel: Mateu.Tests.WayFileSheet, access: {roles: [boss]}}"),
        ["role, and the routes file gives its record an open address"] = new(typeof(WayFileOpenSheets), typeof(WayFileOpenSheet), "/way-fileopen", "/way-fileopen-sheet/7", "{route: 'way-fileopen-sheet/:id', viewModel: Mateu.Tests.WayFileOpenSheet}"),
        ["role, and a button of an open page answers its record"] = new(typeof(WayAnsweredSheets), typeof(WayAnsweredSheet), "/way-answered", "", null),
        ["role, and a button for that role answers its record"] = new(typeof(WayForTheRoleSheets), typeof(WayForTheRoleSheet), "/way-fortherole", "", null),
        ["role, and a method that is no button answers its record"] = new(typeof(WayNoButtonSheets), typeof(WayNoButtonSheet), "/way-nobutton", "", null),
        ["role, and an open page shows its record"] = new(typeof(WayShownSheets), typeof(WayShownSheet), "/way-shown", "", null),
        ["role, and an open list has its records"] = new(typeof(WayTwiceSheets), typeof(WayTwiceSheet), "/way-twice", "", null),
        ["role of the page"] = new(typeof(WayInPageSheets), typeof(WayInPageSheet), "/_subresource/WayInPagePage/sheets", "", null),
        ["address of the page"] = new(typeof(WayAtPageSheets), typeof(WayAtPageSheet), "/_subresource/WayAtPagePage/sheets", "", "{route: 'way-atpage', access: {roles: [boss]}}"),
        ["address of the page, and one of its own for the list"] = new(typeof(WayOwnTooSheets), typeof(WayOwnTooSheet), "/_subresource/WayOwnTooPage/sheets", "", "{route: 'way-owntoo', access: {roles: [boss]}}\n  - {route: way-owntoo-list, viewModel: Mateu.Tests.WayOwnTooSheets, access: {roles: [boss]}}"),
        ["role of the field"] = new(typeof(WayInFieldSheets), typeof(WayInFieldSheet), "/_subresource/WayInFieldPage/sheets", "", null),
        ["role of the app"] = new(typeof(WayInAppSheets), typeof(WayInAppSheet), "/way-inapp/sheets", "", null),
        ["address of the app"] = new(typeof(WayAtAppSheets), typeof(WayAtAppSheet), "/way-atapp/sheets", "", "{route: 'way-atapp', access: {roles: [boss]}}"),
        ["role of the menu entry"] = new(typeof(WayInMenuSheets), typeof(WayInMenuSheet), "/way-inmenu/sheets", "", null),
    };

    private const string Record = """{"id":"7","name":"X"}""";

    private static readonly Dictionary<string, (string Of, string Action, string State, string Says)> Asked = new()
    {
        ["button"] = ("record", "ring", Record, "{}"),
        ["nested button"] = ("record", "nested-form-action-extra-accept", Record, "{}"),
        ["options"] = ("record", "__restfetch__", Record, """{"_sourceKind":"options","_sourceId":"country"}"""),
        ["options by record"] = ("record", "__restfetch__", Record, """{"_sourceKind":"options","_sourceId":"room"}"""),
        ["options by the list"] = ("list", "__restfetch__", Record, """{"_sourceKind":"options","_sourceId":"room"}"""),
        ["data"] = ("record", "__restfetch__", Record, """{"_sourceKind":"data","_sourceId":""}"""),
        ["call"] = ("record", "__restfetch__", Record, """{"_sourceKind":"action","_sourceId":"call"}"""),
        ["rows"] = ("list", "search", "{}", "{}"),
        ["delete"] = ("list", "delete", $$"""{"crud_selected_items":[{{Record}}]}""", "{}"),
        ["undo"] = ("list", "restore-deleted", "{}", """{"_restoreIds":["7"]}"""),
        ["download"] = ("app", "_offline-pull", "{}", """{"dataset":"DATASET"}"""),
        ["offer"] = ("app", "_offline-manifest", "{}", "{}"),
        ["again"] = ("app", "_offline-pull", "{}", """{"dataset":"DATASET","cursor":"1"}"""),
        ["send new"] = ("app", "_offline-push", "{}", """{"dataset":"DATASET","change":{"key":"9","op":"create","record":{"id":"9","name":"X"},"changedFields":{"id":"9","name":"X"}}}"""),
        ["send deleted"] = ("app", "_offline-push", "{}", """{"dataset":"DATASET","change":{"key":"7","op":"delete"}}"""),
        ["send"] = ("app", "_offline-push", "{}", """{"dataset":"DATASET","change":{"key":"7","op":"update","record":{"id":"7","name":"X"},"changedFields":{"name":"X"}}}"""),
    };

    private static Dictionary<string, Dictionary<string, string>> Table()
    {
        var at = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(at!.FullName, "conformance", "who-sees-what", "ways.json"))) at = at.Parent;
        using var table = JsonDocument.Parse(File.ReadAllText(Path.Combine(at.FullName, "conformance", "who-sees-what", "ways.json")));
        return table.RootElement.GetProperty("dotnet").Deserialize<Dictionary<string, Dictionary<string, string>>>()!;
    }

    [Fact]
    public async Task What_closes_a_list_says_who_gets_what_from_it()
    {
        using var source = new HttpListener();
        source.Prefixes.Add("http://127.0.0.1:18934/");
        source.Start();
        _ = Task.Run(async () =>
        {
            while (source.IsListening)
            {
                var call = await source.GetContextAsync();
                WaySheet.Did.Add("called " + call.Request.RawUrl);
                call.Response.ContentType = "application/json";
                call.Response.Close(Encoding.UTF8.GetBytes("""[{"value":"SEVEN","label":"SEVEN"}]"""), true);
            }
        });
        var table = Table();
        Assert.Equal(Ways.Keys, table.Keys);
        var wrong = new List<string>();
        foreach (var (name, says) in table)
        {
            var caller = "boss";
            var handler = Server(Ways[name].File, () => caller == "" ? null : new Identity([caller]) { Name = caller });
            var closed = new HashSet<string>();
            foreach (var (request, asked) in Asked)
            {
                caller = "boss";
                var boss = await Ask(handler, Ways[name], asked);
                caller = "staff";
                var staff = await Ask(handler, Ways[name], asked);
                var expected = says.GetValueOrDefault(request, says["rest"]);
                if (boss == "nothing" != (expected == "nobody") || staff != (expected == "the same" ? boss : "nothing"))
                    wrong.Add($"MX | {name} | {request} | {boss} | {staff}");
                if (staff == "nothing" && boss != "nothing") closed.Add(request);
            }
            // nobody has signed in: a device keeps what it has, and what it could not send waits
            if (closed.Contains("offer")) continue;
            caller = "";
            foreach (var request in closed.Where(r => r.StartsWith("send", StringComparison.Ordinal)))
                Assert.Equal("sign in", await Ask(handler, Ways[name], Asked[request]));
            if (closed.Contains("again") && closed.Contains("send new"))
                Assert.Equal("kept", await Ask(handler, Ways[name], Asked["again"]));
        }
        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
    }

    /// <summary>A real server, and nobody signed in: 401, which a device waits on; 403 would empty it.</summary>
    [Fact]
    public async Task A_change_of_someone_not_signed_in_waits()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Environment.EnvironmentName = "Production";
        builder.Services.AddMateu(typeof(WaySheet).Assembly);
        await using var app = builder.Build();
        app.MapMateu();
        await app.StartAsync();
        var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        using var http = new HttpClient { BaseAddress = new Uri(address) };
        var body = JsonSerializer.Serialize(new
        {
            route = "", actionId = "_offline-push", serverSideType = typeof(WaysOther).FullName, initiatorComponentId = "app",
            parameters = new { dataset = "ways-wayrole", change = new { key = "7", op = "delete", changeId = "waits" } },
        });
        using var response = await http.PostAsync("/mateu/v3/sync/ways-other", new StringContent(body, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private static SyncHandler Server(string? file, Func<Identity?> caller)
    {
        var specs = Directory.CreateTempSubdirectory("ways-").FullName;
        File.WriteAllText(Path.Combine(specs, "routes.yaml"), "type: Routes\nroutes:\n" + (file is null ? "  []\n" : $"  - {file}\n"));
        return new SyncHandler(new MateuRegistry(typeof(WaySheet).Assembly), specsDir: specs, identity: caller);
    }

    private static async Task<string> Ask(SyncHandler handler, Way way, (string Of, string Action, string State, string Says) asked)
    {
        WaySheet.Did.Clear();
        var dataset = ((OfflineAttribute)way.List.GetCustomAttributes(typeof(OfflineAttribute), false)[0]).Dataset;
        var (type, at) = asked.Of switch
        {
            "app" => (typeof(WaysOther), ""),
            "list" => (way.List, way.At),
            _ => (way.Record, way.RecordAt == "" ? "/ways-anyone" : way.RecordAt),
        };
        string answer;
        try
        {
            answer = JsonSerializer.Serialize(await handler.HandleAsync(new RunActionRqDto
            {
                ServerSideType = type.FullName, Route = at, ConsumedRoute = "_empty", ActionId = asked.Action, InitiatorComponentId = "x",
                ComponentState = JsonSerializer.Deserialize<Dictionary<string, object?>>(asked.State, Web)!,
                Parameters = JsonSerializer.Deserialize<Dictionary<string, object?>>(asked.Says.Replace("DATASET", dataset), Web)!,
            }), Web);
        }
        catch (MateuForbiddenException refused)
        {
            if (refused.Status == 401) return "sign in";
            answer = "";
        }
        if (answer.Contains("\"nextCursor\":\"1\"") && !answer.Contains("SEVEN")) return "kept";
        var gives = answer.Contains("SEVEN") || (asked.Action == "_offline-manifest" && answer.Contains($"\"{dataset}\""));
        return WaySheet.Did.Count == 0 && !gives ? "nothing" : string.Join(", ", WaySheet.Did) + (gives ? " SEVEN" : "");
    }
}
