using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public enum RvLevel { Low, HUSH_ENUM }

public class RvInner
{
    public string Note { get; set; } = "OPEN-INNER";
    [EyesOnly(Roles = ["boss"])] public string InnerSecret { get; set; } = "HUSH-inner";
    [Lookup] [EyesOnly(Roles = ["boss"])] public string InnerLookup { get; set; } = "HUSH-inner-lookup";
}

public class RvWholeInner
{
    public string Note { get; set; } = "HUSH-whole-inner";
}

public class RvLine
{
    public string Note { get; set; } = "OPEN-LINE";
    [EyesOnly(Roles = ["boss"])] public string LineSecret { get; set; } = "HUSH-line";
}

public class RvWholeLine
{
    public string Note { get; set; } = "HUSH-whole-line";
}

/// <summary>One restricted property of each kind, each with a value of its own.</summary>
public class RvEverything : ILookupLabelSupplier
{
    public string Id { get; set; } = "1";
    public string Name { get; set; } = "OPEN-NAME";
    [Lookup] public string Ref { get; set; } = "OPEN-REF";
    [EyesOnly(Roles = ["boss"])] public string Text { get; set; } = "HUSH-text";
    [EyesOnly(Roles = ["boss"])] public int Number { get; set; } = 777001;
    [EyesOnly(Roles = ["boss"])] public decimal Decimal { get; set; } = 777002m;
    [EyesOnly(Roles = ["boss"])] public DateOnly Day { get; set; } = new(2077, 7, 1);
    [EyesOnly(Roles = ["boss"])] public List<string> Tags { get; set; } = ["HUSH-tag"];
    [EyesOnly(Roles = ["boss"])] public RvWholeInner Inner { get; set; } = new();
    [EyesOnly(Roles = ["boss"])] public List<RvWholeLine> Lines { get; set; } = [new()];
    [Lookup] [EyesOnly(Roles = ["boss"])] public string Look { get; set; } = "HUSH-lookup";
    [Lookup] [EyesOnly(Roles = ["boss"])] public List<string> Lookups { get; set; } = ["HUSH-lookups"];
    [Kpi("Figure")] [EyesOnly(Roles = ["boss"])] public string Figure { get; set; } = "HUSH-kpi";
    [HeaderBadge] [EyesOnly(Roles = ["boss"])] public string Badge { get; set; } = "HUSH-badge";
    [Timestamp("At")] [EyesOnly(Roles = ["boss"])] public string At { get; set; } = "HUSH-timestamp";
    [EyesOnly(Roles = ["boss"])] public IComponent? Component { get; set; } = new Text("HUSH-component");
    [Aside] [EyesOnly(Roles = ["boss"])] public IComponent? Side { get; set; } = new Text("HUSH-aside");
    [Header] [EyesOnly(Roles = ["boss"])] public IComponent? Top { get; set; } = new Text("HUSH-header");
    [Footer] [EyesOnly(Roles = ["boss"])] public IComponent? Bottom { get; set; } = new Text("HUSH-footer");
    [Avatar] [EyesOnly(Roles = ["boss"])] public IComponent? Face { get; set; } = new Avatar { Name = "HUSH-avatar" };
    public RvInner Open { get; set; } = new();
    public List<RvLine> OpenLines { get; set; } = [new()];
    public string? Label(string fieldName, object id) => $"LABEL-{id}";
    public override string ToString() => Name;
}

[UI("rv-page")]
public class RvPage : RvEverything
{
    [Button] public object Again() => this;
    [Button] public void Nothing() { }
    [Button] public object Said() => new Message("done");
    [Button] public object Asked() => new Dialog { Content = new EmbeddedView(new RvEverything()) };
    [Button] public object Aided() => new Drawer { Content = new EmbeddedView(new RvEverything()) };
    [Button] public object Several() => new List<object> { new Message("done"), this };
}

[UI("rv-tree")]
public class RvTree : IComponentTreeSupplier
{
    [EyesOnly(Roles = ["boss"])] public string Secret { get; set; } = "HUSH-text";
    public IComponent Component() => new EmbeddedView(new RvEverything());
}

[UI("rv-blocks")]
public class RvBlocks
{
    public RvPage One { get; set; } = new();
    [EyesOnly(Roles = ["boss"])] public IComponent Two { get; set; } = new Text("HUSH-block");
}

[UI("rv-dashboard")]
public class RvBoard : Dashboard
{
    public MetricCard Open => new() { Title = "OPEN-CARD", Value = "1" };
    [EyesOnly(Roles = ["boss"])] public MetricCard Card => new() { Title = "HUSH-card", Value = "777004" };
    [Panel(Title = "HUSH-panel")] [EyesOnly(Roles = ["boss"])] public IComponent Tile => new Text("HUSH-tile");
}

[UI("rv-plain-dashboard")]
public class RvPlainBoard
{
    public MetricCard Open => new() { Title = "OPEN-CARD", Value = "1" };
    [EyesOnly(Roles = ["boss"])] public MetricCard Card => new() { Title = "HUSH-card", Value = "777004" };
}

[UI("rv-welcome")]
public class RvHello : Welcome
{
    [Panel(Title = "OPEN-PANEL")] public IComponent Open => new Text("OPEN-TILE");
    [Panel(Title = "HUSH-panel")] [EyesOnly(Roles = ["boss"])] public IComponent Tile => new Text("HUSH-tile");
}

[UI("rv-item")]
public class RvItem : ItemOverview
{
    [EyesOnly(Roles = ["boss"])] public IComponent Key => new Text("HUSH-key");
    [Panel(Title = "OPEN-PANEL")] public IComponent Open => new Text("OPEN-TILE");
    [Panel(Title = "HUSH-panel")] [EyesOnly(Roles = ["boss"])] public IComponent Tile => new Text("HUSH-tile");
}

[UI("rv-panels")]
public class RvPanels : Foldout
{
    public IComponent Overview => new Text("OPEN-OVERVIEW");
    [Panel(Title = "HUSH-panel")] [EyesOnly(Roles = ["boss"])] public IComponent Tile => new Text("HUSH-tile");
}

[UI("rv-editable")]
public class RvEditable : AutoEditableView<RvEverything>
{
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "HUSH-own";
    public override RvEverything Load() => new();
    public override void Persist(RvEverything entity) { }
}

public abstract class RvStore : Crud<RvEverything>
{
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "HUSH-own";
    public override bool CsvExportable => true;
    protected virtual void Fetched() { }
    public override IEnumerable<RvEverything> Fetch(string? search)
    {
        Fetched();
        return [new()];
    }
    public override void Save(RvEverything entity)
    {
        if (entity.Name == "fail") throw new UserFacingException("not saved");
    }
    public override void Delete(string id) { }
}

[UI("rv-crud")]
public class RvRecords : RvStore;

[UI("rv-empty")]
public class RvEmpty : RvStore
{
    public override IEnumerable<RvEverything> Fetch(string? search) => [];
}

[UI("rv-drawer")]
public class RvInDrawer : RvStore
{
    public override bool EditInDrawer => true;
}

/// <summary>A list a page holds is about what the page says: here, something its reader may not read.</summary>
[UI("rv-held")]
public class RvHeld : RvStore
{
    [ThreadStatic] public static string? Asked;
    public string Scope { get; set; } = "OPEN-SCOPE";
    public RvHeld() => Own = "";
    protected override void Fetched() => Asked = $"{Scope}/{Own}";
    [ListToolbarButton] public object Again() { Fetched(); return this; }
    [ListToolbarButton] public object Broken() { Fetched(); throw new InvalidOperationException("it broke"); }
}

/// <summary>Its own property is anybody's; what the page takes it from is not.</summary>
[UI("rv-under")]
public class RvUnder : Crud<RvEverything>
{
    public string Scope { get; set; } = "OPEN-SCOPE";
    public string About { get; set; } = "";
    public override IEnumerable<RvEverything> Fetch(string? search)
    {
        RvHeld.Asked = $"{Scope}/{About}";
        return [new()];
    }
    public override void Save(RvEverything entity)
    {
        if (entity.Name == "fail") throw new UserFacingException("not saved");
    }
    public override void Delete(string id) { }
    [ListToolbarButton] public object Again() { Fetch(null); return this; }
    [ListToolbarButton] public object Broken() { Fetch(null); throw new InvalidOperationException("it broke"); }
}

[UI("rv-over")]
public class RvOver
{
    public string Name { get; set; } = "OPEN-NAME";
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "HUSH-own";
    [Subresource(Context = ["about=own"])] public RvUnder? List { get; set; }
}

[UI("rv-holder")]
public class RvHolder
{
    public string Name { get; set; } = "OPEN-NAME";
    public RvHeld List { get; set; } = new() { Own = "HUSH-own" };
}

[UI("rv-built")]
public class RvBuilt : IComponentTreeSupplier
{
    public IComponent Component() => new EmbeddedView(new RvHeld { Own = "HUSH-own" });
}

[UI("rv-wizard")]
public class RvWizard : Wizard
{
    [Step(1)] public string? Email { get; set; } = "OPEN-EMAIL";
    [Step(1)] [EyesOnly(Roles = ["boss"])] public string? Own { get; set; } = "HUSH-own";
    [Step(2)] public string? Plan { get; set; }
    [Step(2)] [Lookup] [EyesOnly(Roles = ["boss"])] public string? Next { get; set; } = "HUSH-lookup";
    public override Message Complete() => new("done");
}

[UI("rv-app")] [App("Shop")]
public class RvApp
{
    [Widget] [EyesOnly(Roles = ["boss"])] public IComponent Tool => new Text("HUSH-widget");
    [MenuItem("One")] public RvPage One() => new();
}

/// <summary>A value the caller may not read is in no answer, wherever the object that holds it is
/// drawn: none of the values above may be anywhere in the raw answer (Java's
/// RestrictedValueNowhereSyncTest).</summary>
public class RestrictedValueNowhereTests
{
    private static readonly Regex Restricted = new(@"HUSH[-_][A-Za-z-]+|77700\d|2077-07-0\d");

    private static readonly Dictionary<string, Type> Views = new()
    {
        ["rv-page"] = typeof(RvPage), ["rv-tree"] = typeof(RvTree), ["rv-blocks"] = typeof(RvBlocks),
        ["rv-dashboard"] = typeof(RvBoard), ["rv-plain-dashboard"] = typeof(RvPlainBoard), ["rv-welcome"] = typeof(RvHello),
        ["rv-item"] = typeof(RvItem), ["rv-panels"] = typeof(RvPanels), ["rv-editable"] = typeof(RvEditable),
        ["rv-crud"] = typeof(RvRecords), ["rv-drawer"] = typeof(RvInDrawer), ["rv-empty"] = typeof(RvEmpty),
        ["rv-held"] = typeof(RvHeld), ["rv-holder"] = typeof(RvHolder), ["rv-under"] = typeof(RvUnder), ["rv-over"] = typeof(RvOver), ["rv-built"] = typeof(RvBuilt), ["rv-wizard"] = typeof(RvWizard),
        ["rv-app"] = typeof(RvApp),
    };

    // one per caller: a seal opens where it was made
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, SyncHandler> Handlers = new();

    private static string Answer(string role, RunActionRqDto rq) =>
        JsonSerializer.Serialize(
            Handlers.GetOrAdd(role, r => new SyncHandler(new MateuRegistry(typeof(RvPage).Assembly), null,
                () => new Identity(Roles: [r]) { Name = "ann" })).Handle(rq),
            new JsonSerializerOptions(JsonSerializerDefaults.Web));

    internal static IEnumerable<string> Routes => Views.Keys.Select(route => "/" + route);

    internal static string Call(string route, string action, string role)
    {
        var fails = action.StartsWith("fail:");
        var consumed = "/" + route.Split('/')[1];
        try
        {
            return Answer(role, new RunActionRqDto
            {
                Route = route, ConsumedRoute = consumed, ActionId = action.Replace("fail:", ""),
                ServerSideType = Views[route.Split('/')[1]].FullName!,
                ComponentState = new()
                {
                    ["id"] = JsonSerializer.SerializeToElement("1"),
                    ["name"] = JsonSerializer.SerializeToElement(fails ? "fail" : "OPEN-NAME"),
                },
                Parameters = new()
                {
                    ["id"] = JsonSerializer.SerializeToElement("1"),
                    ["_clickedRow"] = JsonSerializer.SerializeToElement(new { id = "1", name = "OPEN-NAME" }),
                },
            });
        }
        catch (Exception e)
        {
            // what the crud's own Save says to its user
            return e.InnerException is UserFacingException said ? said.Message : "refused: " + e;
        }
    }

    /// <summary>What of the restricted values an answer carries, in the open or inside a file or a token.</summary>
    internal static List<string> RestrictedIn(string answer)
    {
        var found = new SortedSet<string>(StringComparer.Ordinal);
        LookInto(answer.Replace("\\u002B", "+"), "", 0, found);
        return found.ToList();
    }

    private static void LookInto(string text, string where, int depth, SortedSet<string> found)
    {
        foreach (Match m in Restricted.Matches(text)) found.Add(where + m.Value);
        if (depth == 4) return;
        foreach (Match token in Regex.Matches(text, "[A-Za-z0-9+/_-]{12,}"))
        {
            var plain = token.Value.Replace('-', '+').Replace('_', '/');
            var bytes = new byte[plain.Length];
            if (Convert.TryFromBase64String(plain + new string('=', (4 - plain.Length % 4) % 4), bytes, out var size))
                LookInto(Encoding.UTF8.GetString(bytes, 0, size), "encoded:", depth + 1, found);
        }
    }

    [Theory]
    [InlineData("/rv-page", "")]
    [InlineData("/rv-page", "again")]
    [InlineData("/rv-page", "nothing")]
    [InlineData("/rv-page", "said")]
    [InlineData("/rv-page", "asked")]
    [InlineData("/rv-page", "aided")]
    [InlineData("/rv-page", "several")]
    [InlineData("/rv-tree", "")]
    [InlineData("/rv-blocks", "")]
    [InlineData("/rv-dashboard", "")]
    [InlineData("/rv-plain-dashboard", "")]
    [InlineData("/rv-welcome", "")]
    [InlineData("/rv-item", "")]
    [InlineData("/rv-panels", "")]
    [InlineData("/rv-editable", "")]
    [InlineData("/rv-editable", "edit")]
    [InlineData("/rv-editable", "save")]
    [InlineData("/rv-crud", "")]
    [InlineData("/rv-crud", "search")]
    [InlineData("/rv-crud", "export-csv")]
    [InlineData("/rv-crud/1", "")]
    [InlineData("/rv-crud/1/edit", "")]
    [InlineData("/rv-crud/new", "")]
    [InlineData("/rv-crud/1/edit", "save")]
    [InlineData("/rv-crud/1/edit", "fail:save")]
    [InlineData("/rv-empty/new", "create")]
    [InlineData("/rv-drawer", "new")]
    [InlineData("/rv-drawer", "view")]
    [InlineData("/rv-drawer", "edit")]
    [InlineData("/rv-drawer", "save")]
    [InlineData("/rv-drawer", "fail:save")]
    [InlineData("/rv-wizard", "")]
    [InlineData("/rv-wizard", "wizard-next")]
    [InlineData("/rv-app", "")]
    [InlineData("/rv-holder", "")]
    [InlineData("/rv-built", "")]
    public void No_answer_carries_a_value_the_caller_may_not_read(string route, string action)
    {
        var answer = Call(route, action, "clerk");
        Assert.DoesNotMatch("^refused|Something went wrong|\"NotFound\"", answer);
        var where = Restricted.Matches(answer).Select(m => answer[Math.Max(0, m.Index - 110)..(m.Index + m.Length)]);
        Assert.True(RestrictedIn(answer).Count == 0, string.Join("\n", where));
    }

    /// <summary>The theory above says something only if the values are there for who may read them.</summary>
    [Fact]
    public void Who_may_read_them_gets_them()
    {
        var page = RestrictedIn(Call("/rv-page", "", "boss"));
        foreach (var value in new[]
                 {
                     "HUSH-text", "777001", "777002", "2077-07-01", "HUSH-tag", "HUSH-whole-inner", "HUSH-whole-line", "HUSH-lookup",
                     "HUSH-lookups", "HUSH-kpi", "HUSH-badge", "HUSH-timestamp", "HUSH-component", "HUSH-aside", "HUSH-header",
                     "HUSH-footer", "HUSH-avatar", "HUSH-inner", "HUSH-inner-lookup", "HUSH-line",
                 })
            Assert.Contains(value, page);
        foreach (var route in Views.Keys.Where(r => r is not ("rv-crud" or "rv-drawer" or "rv-empty" or "rv-held" or "rv-under")))
            Assert.True(RestrictedIn(Call("/" + route, "", "boss")).Count > 0, route);
        Assert.Contains("HUSH-text", RestrictedIn(Call("/rv-crud/1/edit", "", "boss")));
        Assert.Contains("HUSH-text", RestrictedIn(Call("/rv-crud", "search", "boss")));
        Assert.Contains("encoded:HUSH-text", RestrictedIn(Call("/rv-crud", "export-csv", "boss")));
        Assert.Contains("HUSH-text", RestrictedIn(Call("/rv-drawer", "edit", "boss")));
    }

    /// <summary>Its next request is rebuilt from what its page sent.</summary>
    [Theory]
    [MemberData(nameof(OfHeld))]
    public void A_list_a_page_holds_is_still_about_what_the_page_said(string page, string role, string action)
    {
        var drawnPage = Call(page, "", role);
        if (role == "clerk") Assert.Empty(RestrictedIn(drawnPage));
        using var drawn = JsonDocument.Parse(drawnPage);
        var type = page == "/rv-over" ? typeof(RvUnder) : typeof(RvHeld);
        var home = page == "/rv-over" ? "/rv-under" : "/rv-held";
        var island = Served(drawn.RootElement, type.FullName!)!.Value;
        var route = island.GetProperty("route").GetString()!;
        if (!route.Contains('?')) route = home;
        var state = StateOf(island);
        if (action.StartsWith("fail:"))
            foreach (var (k, v) in new Dictionary<string, object?> { ["_islandRoute"] = action == "fail:create" ? "/new" : "/1/edit", ["name"] = "fail", ["id"] = "1" })
                state[k] = v;
        var row = new Dictionary<string, object?> { ["id"] = "1", ["name"] = "OPEN-NAME" };
        RvHeld.Asked = null;
        string answer;
        try
        {
            answer = Answer(role, new RunActionRqDto
            {
                Route = route, ConsumedRoute = route, ActionId = action.Replace("fail:", ""), ServerSideType = type.FullName!, ComponentState = state,
                Parameters = new Dictionary<string, object?> { ["crud_selected_items"] = new object[] { row }, ["_clickedRow"] = row, ["id"] = "1" },
            });
        }
        catch (Exception e) when (e is System.Reflection.TargetInvocationException or InvalidOperationException or UserFacingException) { answer = e.ToString(); }
        if (action == "search" || action.Contains("row")) Assert.Equal("OPEN-SCOPE/HUSH-own", RvHeld.Asked);
        if (role == "clerk") Assert.True(RestrictedIn(answer).Count == 0, answer);
        // and what it answered is enough for the request after it
        if (!answer.StartsWith('{')) return;
        using var said = JsonDocument.Parse(answer);
        if (Served(said.RootElement, type.FullName!) is not { } again) return;
        RvHeld.Asked = null;
        Answer(role, new RunActionRqDto { Route = home, ActionId = "search", ServerSideType = type.FullName!, ComponentState = StateOf(again) });
        Assert.Equal("OPEN-SCOPE/HUSH-own", RvHeld.Asked);
    }

    public static IEnumerable<object[]> OfHeld() =>
        from page in new[] { "/rv-holder", "/rv-built", "/rv-over" }
        from role in new[] { "clerk", "boss" }
        from action in new[] { "", "new", "view", "fail:create", "fail:save", "search", "action-on-row-again", "action-on-row-broken" }
        select new object[] { page, role, action };

    /// <summary>The search of a list the clerk's page drew, its seal changed on the way back.</summary>
    internal static string WithSpoiledSeal(string page, Func<string, string> spoil)
    {
        using var drawn = JsonDocument.Parse(Call(page, "", "clerk"));
        var type = page == "/rv-over" ? typeof(RvUnder) : typeof(RvHeld);
        var state = StateOf(Served(drawn.RootElement, type.FullName!)!.Value);
        state["_seal"] = spoil(((JsonElement)state["_seal"]!).GetString()!);
        try
        {
            return Answer("clerk", new RunActionRqDto
            {
                Route = page == "/rv-over" ? "/rv-under" : "/rv-held", ActionId = "search", ServerSideType = type.FullName!, ComponentState = state,
            });
        }
        catch (Exception e) { return "refused: " + e; }
    }

    internal static Dictionary<string, object?> StateOf(JsonElement island) =>
        island.GetProperty("initialData").EnumerateObject().ToDictionary(e => e.Name, e => (object?)e.Value.Clone());

    internal static JsonElement? Served(JsonElement node, string type)
    {
        if (node.ValueKind == JsonValueKind.Object)
        {
            if (node.TryGetProperty("serverSideType", out var t) && t.ValueEquals(type)
                && node.TryGetProperty("initialData", out var data) && data.ValueKind == JsonValueKind.Object) return node;
            foreach (var member in node.EnumerateObject())
                if (Served(member.Value, type) is { } found) return found;
        }
        if (node.ValueKind == JsonValueKind.Array)
            foreach (var item in node.EnumerateArray())
                if (Served(item, type) is { } found) return found;
        return null;
    }
}
