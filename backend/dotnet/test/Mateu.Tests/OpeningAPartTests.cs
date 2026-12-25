using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>A request that names a class to open it is judged as one that runs something on it, and before anything of it is
/// created or read. Java, Python and TypeScript have the same test (OpeningAPart).</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class OpeningAPartTests
{
    private static readonly string[] OfTheDetail = ["OfTheDetail /_level/Detail/lazy", "Nested ", "Nested /r1", "Dialog ",
        "Inner ", "Inner /r1", "Inner /r1/edit", "Inner /_subresource/Detail/inner"];

    private const string Shows = """
        layout:
          type: VerticalLayout
          content:
            - {type: FormField, id: nested, dataType: string}
            - {type: Button, label: Open, actionId: open}
        """;

    private const string Hides = """
        layout:
          type: VerticalLayout
          content:
            - {type: FormField, id: nested, dataType: string, eyesOnly: {roles: [boss]}}
            - {type: Button, label: Open, actionId: open}
        actions:
          - {id: open, access: {roles: [boss]}}
        """;

    private static async Task<List<string>> Opened(string role, string of, string? closed, string[] parts, string? file = null)
    {
        var specs = Directory.CreateTempSubdirectory("opening-").FullName;
        var prefix = of == "Opening" ? "Opening" : "RoleOpening";
        var routes = $"type: Routes\nroutes:\n  - {{route: '{closed ?? "opening-none"}', access: {{roles: [boss]}}}}\n";
        if (file is not null)
        {
            File.WriteAllText(Path.Combine(specs, "holder.yaml"), file);
            routes += $"  - {{route: 'opening-bound', layout: holder.yaml, viewModel: 'Mateu.Tests.{of}.{prefix}Holder'}}\n";
        }
        File.WriteAllText(Path.Combine(specs, "routes.yaml"), routes);
        var handler = new SyncHandler(new MateuRegistry(typeof(OpeningLoads).Assembly), specsDir: specs,
            identity: () => new Identity([role]) { Name = role });
        var opened = new List<string>();
        foreach (var part in parts)
            foreach (var action in new[] { "", null })
            {
                WaySheet.Did.Clear();
                var (type, at) = (part.Split(' ')[0], part.Split(' ')[1]);
                try
                {
                    var answer = await handler.HandleAsync(new RunActionRqDto
                    {
                        ServerSideType = $"Mateu.Tests.{of}.{prefix}{type}", Route = at.Replace("/Detail/", $"/{prefix}Detail/").Replace("/Page/", $"/{prefix}Page/"), ConsumedRoute = "_empty", ActionId = action!, InitiatorComponentId = "x",
                        ComponentState = new Dictionary<string, object?> { ["id"] = "7" }, Parameters = [],
                    });
                    opened.Add(part);
                    Assert.True(type == "Inner" || WaySheet.Did.Count > 0, $"{part} drew nothing for {role}: {System.Text.Json.JsonSerializer.Serialize(answer)}");
                }
                catch (MateuForbiddenException)
                {
                    Assert.True(WaySheet.Did.Count == 0, $"{part} was read");
                }
            }
        return opened.Distinct().ToList();
    }

    [Theory]
    [InlineData("Opening", null)]
    [InlineData("Opening", "opening")]
    [InlineData("Opening", "opening/:id")]
    [InlineData("OpeningForARole", null)]
    public async Task What_only_a_list_holds_goes_with_it(string of, string? closed)
    {
        Assert.Equal(OfTheDetail, await Opened("boss", of, closed, OfTheDetail));
        Assert.Equal(of == "Opening" && closed is null ? OfTheDetail : [], await Opened("staff", of, closed, OfTheDetail));
    }

    [Fact]
    public async Task What_an_open_page_holds_opens()
    {
        string[] parts = ["OfThePage /_level/Page/lazy", "OfThePageToo "];
        foreach (var role in new[] { "boss", "staff" }) Assert.Equal(parts, await Opened(role, "Opening", "opening", parts));
    }

    /// <summary>conformance/who-sees-what/opening.json: the other three servers read it too.</summary>
    [Theory]
    [InlineData("held by an open page", null, "OfThePage /_level/Page/lazy")]
    [InlineData("held by a closed page", "opening-page", "OfThePage /_level/Page/lazy")]
    [InlineData("held by a closed page, and registered", "opening-page", "OfThePageToo ")]
    [InlineData("held by a closed page, with a role of its own", "opening-page", "OfThePageForTheBoss /_level/Page/own")]
    public async Task What_only_a_page_holds(string way, string? closed, string part)
    {
        var at = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(at!.FullName, "conformance", "who-sees-what", "opening.json"))) at = at.Parent;
        var says = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(at.FullName, "conformance", "who-sees-what", "opening.json")))
            .RootElement.GetProperty("dotnet").GetProperty(way).GetString();
        Assert.Equal([part], await Opened("boss", "Opening", closed, [part]));
        Assert.Equal(says == "the same" ? [part] : [], await Opened("staff", "Opening", closed, [part]));
    }

    [Theory]
    [InlineData("Opening", "opening/:id")]
    [InlineData("OpeningForARole", null)]
    public async Task What_the_file_of_a_page_keeps_from_somebody_is_not_shown_to_them(string of, string? closed)
    {
        string[] parts = ["Nested ", "Dialog "];
        foreach (var role in new[] { "boss", "staff" }) Assert.Equal(parts, await Opened(role, of, closed, parts, Shows));
        Assert.Equal(parts, await Opened("boss", of, closed, parts, Hides));
        Assert.Empty(await Opened("staff", of, closed, parts, Hides));
    }

    [Theory]
    [InlineData("OpeningByAddress", "/opening-by-address")]
    [InlineData("OpeningByItsRole", "/opening-by-role")]
    public async Task A_role_on_the_class_closes_what_a_closed_page_holds(string page, string address)
    {
        var specs = Directory.CreateTempSubdirectory("opening-").FullName;
        File.WriteAllText(Path.Combine(specs, "routes.yaml"), "type: Routes\nroutes:\n  - {route: 'opening-by-address', access: {roles: [boss]}}\n");
        var caller = "boss";
        var handler = new SyncHandler(new MateuRegistry(typeof(OpeningLoads).Assembly), specsDir: specs,
            identity: () => new Identity([caller]) { Name = caller });
        async Task<string> Ask(string who, string part, string at, string? action, bool id)
        {
            caller = who;
            WaySheet.Did.Clear();
            try
            {
                var answer = System.Text.Json.JsonSerializer.Serialize(await handler.HandleAsync(new RunActionRqDto
                {
                    ServerSideType = $"Mateu.Tests.Opening.{part}", Route = at, ConsumedRoute = "_empty", ActionId = action!, InitiatorComponentId = "x",
                    ComponentState = id ? new Dictionary<string, object?> { ["id"] = "7" } : [], Parameters = [],
                }));
                return WaySheet.Did.Count > 0 || answer.Contains(part) ? "answers" : "unknown";
            }
            catch (MateuForbiddenException)
            {
                return WaySheet.Did.Count > 0 ? "read" : "refused";
            }
        }
        (string Part, string At)[] owns = [("OpeningOfThePageForTheBoss", $"/_level/{page}/form"), ("OpeningListForTheBoss", $"/_subresource/{page}/list")];
        // the role holder reads both, where the page has them
        Assert.Equal("answers", await Ask("boss", owns[0].Part, owns[0].At, "", true));
        Assert.Equal("answers", await Ask("boss", owns[1].Part, owns[1].At, "search", true));
        var given = new List<string>();
        foreach (var (part, own) in owns)
            foreach (var at in new[] { own, "", "/7", address })
                foreach (var action in new[] { "", null, "ring", "search" })
                    foreach (var id in new[] { true, false }) given.Add(await Ask("staff", part, at, action, id));
        Assert.Equal(64, given.Count);
        // away from its page the server does not know the class
        Assert.All(given, one => Assert.Contains(one, new[] { "refused", "unknown" }));
        Assert.True(given.Count(one => one == "refused") >= 32, string.Join(' ', given));
    }
}
