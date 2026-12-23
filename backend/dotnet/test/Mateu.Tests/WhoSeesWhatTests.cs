using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class PlacesPage
{
    public string Open { get; set; } = "OPENVAL";
    public string Own { get; set; } = "HUSH-own";
    public string Fixed { get; set; } = "server";

    [Button] public Message Act() => new("HUSH-acted");
    [Button] public Message Tell() => new($"fixed={Fixed}");
}

[UI("own-page")]
public class PlacesOwnPage : PlacesPage;

[UI("other-page")]
public class PlacesOtherPage
{
    public string Name { get; set; } = "other";
}

[UI("host-page")]
public class PlacesHostPage
{
    internal static Func<object> Opened = () => new PlacesPage();

    public string Name { get; set; } = "host";

    [Button] public object Dialog() => new Dialog { HeaderTitle = "d", Content = new EmbeddedView(Opened()) };
    [Button] public object Drawer() => new Drawer { HeaderTitle = "d", Content = new EmbeddedView(Opened()) };
}

/// <summary>conformance/who-sees-what/places.json: every place of a YAML definition where a key says who
/// sees, changes or runs something. Java, Python and TypeScript run the same table.</summary>
public sealed class WhoSeesWhatTests
{
    private static readonly JsonObject Table = Read();

    private static JsonObject Read()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "who-sees-what"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "who-sees-what", "places.json")))!;
    }

    public static IEnumerable<object[]> Cases() =>
        from p in Table["places"]!.AsArray()
        from key in Table["keys"]![$"{p!["keys"]}"]!.AsArray()
        select new object[] { $"{p!["place"]}", $"{key}" };

    [Theory]
    [MemberData(nameof(Cases))]
    public void The_key_counts_there(string place, string key)
    {
        var p = Table["places"]!.AsArray().First(x => $"{x!["place"]}" == place)!;
        var dir = Directory.CreateTempSubdirectory("places-").FullName;
        try
        {
            foreach (var (name, text) in p["files"]!.AsObject())
            {
                var path = Path.Combine(dir, name);
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                File.WriteAllText(path, $"{text}".Replace("<key>", key).Replace("{page}", typeof(PlacesPage).FullName));
            }
            var route = $"{p["at"] ?? "/p"}";
            string Ask(string role)
            {
                var handler = new SyncHandler(new MateuRegistry(typeof(PlacesPage).Assembly), specsDir: dir,
                    identity: () => new Identity(Roles: [role]));
                try
                {
                    return JsonSerializer.Serialize(handler.Handle(new RunActionRqDto
                    {
                        Route = route, ConsumedRoute = "_empty", InitiatorComponentId = "x",
                        ServerSideType = p["typed"] is null ? "" : typeof(PlacesPage).FullName!, ActionId = $"{p["action"]}",
                        ComponentState = p["state"].Deserialize<Dictionary<string, object?>>() ?? [],
                    }), new JsonSerializerOptions(JsonSerializerDefaults.Web));
                }
                catch (UserFacingException e) { return e.Message; }
                catch (MateuForbiddenException) { return "403"; }
            }
            Assert.DoesNotContain("HUSH", Ask("staff"));
            if (p["boss"] is null) Assert.Contains("HUSH", Ask("boss"));
        }
        finally { Directory.Delete(dir, true); }
    }

    [Fact]
    public void A_lock_that_closes_what_it_is_on_is_said()
    {
        static string Of(string yaml) => string.Join(",", YamlAccess.ClosingLocks(YamlComponentBuilder.Deserialize(yaml)));
        Assert.Equal("readOnlyUnless", Of("type: Routes\nroutes:\n  - {route: p, readOnlyUnless: boss, layout: page.yaml}\n"));
        Assert.Equal("", Of("layout:\n  type: VerticalLayout\n  readOnlyUnless: boss\n  content: [{type: Text, text: hi}]\n"));
        Assert.Equal("disabledUnless", Of("layout: {type: Text, text: hi}\nactions:\n  - {id: go, disabledUnless: boss}\n"));
    }

    public static IEnumerable<object[]> Guards() =>
        from g in Table["anyRoute"]!["guards"]!.AsArray() where g!["only"] is null select new object[] { $"{g!["guard"]}" };

    [Theory]
    [MemberData(nameof(Guards))]
    public void It_stays_closed_whatever_the_request_names(string guard)
    {
        var any = Table["anyRoute"]!;
        var g = any["guards"]!.AsArray().First(x => $"{x!["guard"]}" == guard)!;
        var names = new Dictionary<string, string>
        {
            ["{class}"] = ($"{g["class"]}" == "page" ? typeof(PlacesPage) : typeof(PlacesOwnPage)).FullName!,
            ["{other}"] = typeof(PlacesOtherPage).FullName!,
            ["{host}"] = typeof(PlacesHostPage).FullName!,
        };
        PlacesHostPage.Opened = $"{g["class"]}" == "page" ? () => new PlacesPage() : () => new PlacesOwnPage();
        var dir = Directory.CreateTempSubdirectory("places-").FullName;
        try
        {
            foreach (var (name, text) in g["files"]!.AsObject())
                File.WriteAllText(Path.Combine(dir, name), $"{text}".Replace("{page}", typeof(PlacesPage).FullName)
                    .Replace("{class}", names["{class}"]));
            string Ask(string role, string route, string consumed, string type, string action, Dictionary<string, object?>? state = null)
            {
                var handler = new SyncHandler(new MateuRegistry(typeof(PlacesPage).Assembly), specsDir: dir,
                    identity: () => new Identity(Roles: [role]));
                try
                {
                    return JsonSerializer.Serialize(handler.Handle(new RunActionRqDto
                    {
                        Route = route, ConsumedRoute = consumed, InitiatorComponentId = "x",
                        ServerSideType = names.GetValueOrDefault(type, ""), ActionId = action, ComponentState = state ?? [],
                    }), new JsonSerializerOptions(JsonSerializerDefaults.Web));
                }
                catch (UserFacingException e) { return e.Message; }
                catch (MateuForbiddenException) { return "403"; }
            }
            List<string> Strings(string key) => any[key]!.AsArray().Select(x => $"{x}").ToList();
            var open = g["open"] is { } o ? $"{o}" : null;
            var seen =
                (from route in Strings("routes").Concat(g["routes"]?.AsArray().Select(x => $"{x}") ?? []) where route != open && !g["skip"]!.AsArray().Any(x => $"{x}" == route)
                 from consumed in Strings("consumed")
                 from type in Strings("types")
                 from action in new[] { "", "act" }
                 where Ask("staff", route, consumed, type, action).Contains("HUSH")
                 select $"{(action == "" ? "read" : action)} at '{route}', consumed '{consumed}', type '{type}'").ToList();
            Assert.Empty(seen);
            var at = $"{g["at"]}";
            Assert.Contains("HUSH-own", Ask("boss", at, "", "", ""));
            Assert.Contains("HUSH-acted", Ask("boss", at, "", "{class}", "act"));
            foreach (var action in Strings("hostActions"))
            {
                Assert.Contains("HUSH-own", Ask("boss", "/host-page", "", "{host}", action));
                if (g["hosted"] is null) Assert.DoesNotContain("HUSH", Ask("staff", "/host-page", "", "{host}", action));
            }
            if ($"{g["class"]}" != "page" && g["hosted"] is null)
            {
                Assert.Contains("fixed=server", Ask("staff", "/host-page", "", "{class}", "tell", new() { ["fixed"] = "forged" }));
                Assert.Contains("fixed=forged", Ask("boss", "/host-page", "", "{class}", "tell", new() { ["fixed"] = "forged" }));
            }
            // a class with no route of its own does not run by its name here
            if ($"{g["class"]}" != "page") Assert.Equal(g["hosted"]?.GetValue<bool>() ?? true,
                Ask("staff", "/host-page", "", "{class}", "tell").Contains("fixed="));
            if (open is not null) Assert.Contains("HUSH-acted", Ask("staff", open, "", "{class}", "act"));
        }
        finally { Directory.Delete(dir, true); }
    }
}
