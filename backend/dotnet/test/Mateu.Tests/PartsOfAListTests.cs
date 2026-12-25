using System.Net;
using System.Text;
using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>conformance/who-sees-what/parts.json: the classes a list declares go with that list. Java, Python and
/// TypeScript run the same table.</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class PartsOfAListTests
{
    private static readonly Dictionary<string, string?> Files = new()
    {
        ["nothing"] = null,
        ["role"] = null,
        ["address"] = "parts-list",
        ["record address"] = "parts-list/:id",
        ["address for a new one"] = "parts-list/new",
    };

    private static readonly string[] Parts = ["detail", "editor", "form", "row", "filters", "part", "deep", "line", "range", "shared", "kept", "inner", "innerrow", "selector", "selectorrow", "usual", "opened"];

    /// <summary>The dialog of a field opens only a list with a route in .NET, which is a page then.</summary>
    private static readonly string[] Nobody = ["selector", "usual"];

    private static readonly string[] Lists = ["inner", "selector", "usual"];

    private static JsonElement Table()
    {
        var at = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(at!.FullName, "conformance", "who-sees-what", "parts.json"))) at = at.Parent;
        return JsonDocument.Parse(File.ReadAllText(Path.Combine(at.FullName, "conformance", "who-sees-what", "parts.json"))).RootElement.GetProperty("closed by");
    }

    [Fact]
    public async Task What_a_list_declares_goes_with_it()
    {
        using var source = new HttpListener();
        source.Prefixes.Add("http://127.0.0.1:18936/");
        source.Start();
        _ = Task.Run(async () =>
        {
            while (source.IsListening)
            {
                var call = await source.GetContextAsync();
                call.Response.ContentType = "application/json";
                call.Response.Close(Encoding.UTF8.GetBytes("""[{"value":"SEVEN","label":"SEVEN"}]"""), true);
            }
        });
        var table = Table();
        Assert.Equal(Files.Keys, table.EnumerateObject().Select(way => way.Name));
        var wrong = new List<string>();
        foreach (var way in table.EnumerateObject())
        {
            var caller = "boss";
            var specs = Directory.CreateTempSubdirectory("parts-").FullName;
            File.WriteAllText(Path.Combine(specs, "routes.yaml"), "type: Routes\nroutes:\n"
                + string.Concat(new[] { "parts-kept", "parts-role-kept", Files[way.Name] }.OfType<string>().Select(at => $"  - {{route: '{at}', access: {{roles: [boss]}}}}\n")));
            var handler = new SyncHandler(new MateuRegistry(typeof(PartsPiece).Assembly), specsDir: specs,
                identity: () => new Identity([caller]) { Name = caller });
            var of = $"Mateu.Tests.{(way.Name == "role" ? "PartsForARole" : "Parts")}.Parts";
            // what a button opens without saying its class needs a role of its own
            foreach (var who in new[] { "boss", "staff" })
            {
                caller = who;
                if (await Ask(handler, of + "Untold", "untold") is var untold && untold != "options button") wrong.Add($"{way.Name} | untold | {who} | {untold}");
                if (await Ask(handler, of + "UntoldForTheBoss", "untold") is var own && own != (who == "boss" ? "options button" : "nothing")) wrong.Add($"{way.Name} | untold, for the boss | {who} | {own}");
            }
            foreach (var part in Parts)
            {
                var type = $"{of}{char.ToUpperInvariant(part[0])}{part[1..]}";
                caller = "boss";
                var boss = await Ask(handler, type, part);
                caller = "staff";
                var staff = await Ask(handler, type, part);
                var expected = way.Value.TryGetProperty(part, out var says) ? says.GetString() : way.Value.GetProperty("rest").GetString();
                if (boss != (Nobody.Contains(part) ? "nothing" : Lists.Contains(part) ? "rows" : "options button") || staff != (expected == "the same" ? boss : expected))
                    wrong.Add($"{way.Name} | {part} | {boss} | {staff}");
            }
        }
        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
    }

    private static async Task<string> Ask(SyncHandler handler, string type, string part)
    {
        if (Lists.Contains(part))
            return (await Run(handler, type, "search", [], part == "inner" ? "/_subresource/PartsDetail/inner" : null)).Contains("SEVEN") ? "rows" : "nothing";
        var gave = new List<string>();
        if ((await Run(handler, type, "__restfetch__", new() { ["_sourceKind"] = "options", ["_sourceId"] = "country" })).Contains("SEVEN")) gave.Add("options");
        WaySheet.Did.Clear();
        await Run(handler, type, "ring", []);
        if (WaySheet.Did.Count > 0) gave.Add("button");
        return gave.Count == 0 ? "nothing" : string.Join(' ', gave);
    }

    private static async Task<string> Run(SyncHandler handler, string type, string action, Dictionary<string, object?> says, string? at = null)
    {
        try
        {
            return JsonSerializer.Serialize(await handler.HandleAsync(new RunActionRqDto
            {
                ServerSideType = type, Route = at ?? "/ways-anyone", ConsumedRoute = "_empty", ActionId = action, InitiatorComponentId = "x",
                ComponentState = new Dictionary<string, object?> { ["id"] = "7" }, Parameters = says,
            }));
        }
        catch (MateuForbiddenException)
        {
            return "";
        }
    }
}
