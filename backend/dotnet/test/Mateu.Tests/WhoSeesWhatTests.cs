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

/// <summary>Nobody uses it: that it is there does not take the route of its parent, nor what the file of it says.</summary>
public class PlacesOwnSubPage : PlacesOwnPage;
public class PlacesOwnSiblingPage : PlacesOwnPage;
[UI("own-sub-page")] public class PlacesOwnRoutedPage : PlacesOwnPage;

[UI("above")] public abstract class PlacesAbove : PlacesPage;
public class PlacesFirstBelow : PlacesAbove;
public class PlacesSecondBelow : PlacesAbove;

[UI("other-page")]
public class PlacesOtherPage
{
    public string Name { get; set; } = "other";
}

[UI("holds-field")]
public class PlacesHoldsField
{
    public PlacesPage Held { get; set; } = (PlacesPage)PlacesHostPage.Opened();

    [Button] public Message Kept() => Of(Held);

    internal static Message Of(params PlacesPage[] held) =>
        new(held.Length > 0 && held.All(one => one is { Own: "HUSH-own", Fixed: "server" }) ? "is-kept" : "is-changed");
}

[UI("holds-list")]
public class PlacesHoldsList
{
    public List<PlacesPage> Many { get; set; } = [(PlacesPage)PlacesHostPage.Opened()];

    [Button] public Message Kept() => PlacesHoldsField.Of([.. Many]);
}

public class PlacesMiddle
{
    public PlacesPage Held { get; set; } = (PlacesPage)PlacesHostPage.Opened();
}

[UI("holds-nested")]
public class PlacesHoldsNested
{
    public PlacesMiddle Mid { get; set; } = new();

    [Button] public Message Kept() => PlacesHoldsField.Of(Mid.Held);
}

public class PlacesGroup
{
    public List<PlacesPage> Many { get; set; } = [(PlacesPage)PlacesHostPage.Opened()];
}

[UI("holds-lists")]
public class PlacesHoldsLists
{
    public List<PlacesGroup> Groups { get; set; } = [new()];

    [Button] public Message Kept() => PlacesHoldsField.Of([.. Groups.SelectMany(g => g.Many)]);
}

[UI("host-page")]
public class PlacesHostPage
{
    [Button] public object Holder() => new Dialog { HeaderTitle = "d", Content = new EmbeddedView(new PlacesHoldsField()) };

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
            ["{holds-field}"] = typeof(PlacesHoldsField).FullName!,
            ["{holds-list}"] = typeof(PlacesHoldsList).FullName!,
            ["{holds-nested}"] = typeof(PlacesHoldsNested).FullName!,
            ["{holds-lists}"] = typeof(PlacesHoldsLists).FullName!,
            ["{below}"] = typeof(PlacesOwnRoutedPage).FullName!,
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
            // a class below it, at a route of its own
            if (g["hosted"]?.GetValue<bool>() ?? true)
            {
                string Below(string role, string action, Dictionary<string, object?>? state = null) => Ask(role, "/own-sub-page", "", "{below}", action, state);
                Assert.DoesNotContain("HUSH", Below("staff", ""));
                Assert.Contains("OPENVAL", Below("staff", ""));
                Assert.Contains("fixed=server", Below("staff", "tell", new() { ["fixed"] = "forged" }));
                Assert.Contains("fixed=forged", Below("boss", "tell", new() { ["fixed"] = "forged" }));
                Assert.DoesNotContain("HUSH", Below("staff", "act"));
                Assert.Contains("HUSH-acted", Below("boss", "act"));
            }
            var at = $"{g["at"]}";
            Assert.Contains("HUSH-own", Ask("boss", at, "", "", ""));
            Assert.Contains("HUSH-acted", Ask("boss", at, "", "{class}", "act"));
            foreach (var action in Strings("hostActions"))
            {
                Assert.Contains("HUSH-own", Ask("boss", "/host-page", "", "{host}", action));
                if (g["hosted"] is null) Assert.DoesNotContain("HUSH", Ask("staff", "/host-page", "", "{host}", action));
            }
            if (g["hosted"] is null)
            {
                var shown = new List<string>();
                foreach (var holder in any["holders"]!.AsArray())
                {
                    var (where, type) = ($"{holder!["at"]}", $"{holder["type"]}");
                    Dictionary<string, object?> State(JsonNode it) => JsonSerializer.Deserialize<Dictionary<string, object?>>(
                        holder["state"]!.ToJsonString().Replace("\"\\u003Cit\\u003E\"", it.ToJsonString()).Replace("\"<it>\"", it.ToJsonString()))!;
                    if (!Ask("boss", where, "", type, "").Contains("HUSH-own")) shown.Add($"boss does not see it at {where}");
                    if (Ask("staff", where, "", type, "").Contains("HUSH")) shown.Add($"staff sees it at {where}");
                    foreach (var it in any["posts"]!.AsArray())
                        if (!Ask("staff", where, "", type, "kept", State(it!)).Contains("is-kept")) shown.Add($"staff changes it at {where} ({holder["case"]}) with {it!.ToJsonString()}");
                    if (!Ask("boss", where, "", type, "kept", State(any["changes"]!)).Contains("is-changed")) shown.Add($"boss does not change it at {where}");
                }
                if (Ask("staff", "/host-page", "", "{host}", $"{any["heldIn"]}").Contains("HUSH")) shown.Add("staff sees it in the dialog of a page that has it");
                if (!Ask("boss", "/host-page", "", "{host}", $"{any["heldIn"]}").Contains("HUSH-own")) shown.Add("boss does not see it in the dialog of a page that has it");
                Assert.Empty(shown);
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

    [Fact]
    public void A_subclass_does_not_take_the_route_of_its_parent()
    {
        var registry = new MateuRegistry(typeof(PlacesOwnPage).Assembly);
        Assert.Equal(typeof(PlacesOwnPage), registry.Resolve(null, "own-page"));
        // and what the file of that route says is said of both
        Assert.Contains("own-page", registry.RoutesOf(typeof(PlacesOwnPage).FullName!));
        Assert.Contains("own-page", registry.RoutesOf(typeof(PlacesOwnSubPage).FullName!));
        Assert.Equal(typeof(PlacesOwnRoutedPage), registry.Resolve(null, "own-sub-page"));
        // one nobody can make leaves its route to a class below it
        Assert.False(registry.Resolve(null, "above")!.IsAbstract);
        foreach (var type in new[] { typeof(PlacesAbove), typeof(PlacesFirstBelow), typeof(PlacesSecondBelow) })
            Assert.Contains("above", registry.RoutesOf(type.FullName!));
    }
}
