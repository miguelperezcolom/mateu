using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/lists-in-tabs/page-kinds.json</c>: the parent of an embedded
/// list comes from the page's address for EVERY kind of page. The kinds are read off the framework's own
/// types, so a new one fails here until it is covered; and nothing but <see cref="PageScope"/> may bind a
/// request to a page.</summary>
public sealed class PageKindsTests
{
    // each test runs in its own async context: nothing is shared with the ones beside it
    private static readonly AsyncLocal<List<string?>?> Current = new();
    private static List<string?> Store => Current.Value!;
    public PageKindsTests() => Current.Value = [];

    public class Row
    {
        public string? Id { get; set; } = "r1";
        public string? Name { get; set; } = "row";
    }

    public abstract class ListOf : Crud<Row>
    {
        public string? ParentId { get; set; }
        public override IEnumerable<Row> Fetch(string? searchText)
        {
            Store.Add(ParentId);
            return [new Row()];
        }
        public override Row? Get(string id)
        {
            Store.Add(ParentId);
            return new Row();
        }
        public override void Save(Row entity) => Store.Add(ParentId);
    }

    [UI("/kinds/rows")] public class Rows : ListOf;
    [UI("/kinds/built-rows")] public class BuiltRows : ListOf;
    public class OwnRows : ListOf;

    public class Plain
    {
        [ReadOnly] public string? ParentId { get; set; }
        [Subresource(Context = ["parentId"])] public Rows? List { get; set; }
    }

    private static IComponent Embedded(string? parent) => new EmbeddedView(new Plain { ParentId = parent });
    private static Dialog Opens(string? parent) => new() { HeaderTitle = "d", Content = Embedded(parent) };

    public class Section
    {
        [ReadOnly] public string? ParentId { get; set; } = "A";
        [Subresource(Context = ["parentId"])] public Rows? List { get; set; }
    }

    public class SectionPage
    {
        public string? Title { get; set; } = "section";
        public Section Section { get; set; } = new();
    }

    public class WizardPage : Wizard
    {
        [ReadOnly, Step(1)] public string? ParentId { get; set; }
        [Subresource(Context = ["parentId"]), Step(1)] public Rows? List { get; set; }
        public override Message Complete() => new("done");
    }

    public class LaterStep : Wizard
    {
        [ReadOnly, Step(1)] public string? ParentId { get; set; }
        [Step(1)] public string? Note { get; set; } = "";
        [Subresource(Context = ["parentId"]), Step(2)] public Rows? List { get; set; }
        [Step(3)] public string? More { get; set; } = "";
        public override Message Complete() => new("done");
    }

    public class MasterDetail : MasterDetailView
    {
        [ReadOnly] public string? ParentId { get; set; }
        [Subresource(Context = ["parentId"])] public Rows? List { get; set; }
        protected override void Load() { }
    }

    [UI("/kinds/master-detail-home")]
    public class MasterDetailHome : MasterDetailView
    {
        [ReadOnly] public string? ParentId { get; set; } = "A";
        [Subresource(Context = ["parentId"])] public Rows? List { get; set; }
        protected override void Load() { }
    }

    [UI("/kinds/editable-view")]
    public class Editable : EditableView<Plain, Plain>
    {
        [ReadOnly] public string? ParentId { get; set; } = "A";
        public override Plain View() => new() { ParentId = ParentId };
        public override Plain Editor() => View();
        public override void Save(Plain editor) { }
    }

    public class OverviewPage : GeneralOverview<Row>
    {
        [ReadOnly] public string? ParentId { get; set; }
        protected override IReadOnlyList<Option> SwitcherOptions() => [new("1", "one")];
        protected override Row? Load(string id) => new();
        protected override IComponent Overview(Row row) => Embedded(ParentId);
    }

    public class Collection : CollectionDetail<Row>
    {
        [ReadOnly] public string? ParentId { get; set; }
        protected override IEnumerable<Row> Rows(string? search) => [new Row()];
        protected override string? IdOf(Row row) => row.Id;
        protected override string TitleOf(Row row) => row.Name!;
        protected override IComponent Detail(Row row) => Embedded(ParentId);
        protected override IComponent EmptyDetail() => Embedded(ParentId);
    }

    public class Tree : IComponentTreeSupplier
    {
        public string? ParentId { get; set; }
        public IComponent Component() => new VerticalLayout { Content = [Embedded(ParentId)] };
    }

    public class TreeList : IComponentTreeSupplier
    {
        public string? ParentId { get; set; }
        public IComponent Component() => new VerticalLayout { Content = [new EmbeddedView(new BuiltRows { ParentId = ParentId })] };
    }

    public class Rec
    {
        public string? Id { get; set; } = "1";
        public string? ParentId { get; set; } = "A";
        [Subresource(Context = ["parentId"])] public Rows? List { get; set; }
    }

    [UI("/kinds/records")]
    public class Records : Crud<Rec>
    {
        public override IEnumerable<Rec> Fetch(string? searchText) => [new Rec()];
        public override Rec? Get(string id) => new();
        [ViewToolbarButton] public void Touch() { }
    }

    public class RenamedPath : IPostHydrationHandler
    {
        public string? Ref { get; set; }
        public BuiltRows? List { get; set; }
        public void OnHydrated() => List = new BuiltRows { ParentId = Ref };
    }

    public class SectionPath : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        public Plain? Section { get; set; }
        public void OnHydrated() => Section = new Plain { ParentId = ParentId };
    }

    public class Renamed : IPostHydrationHandler
    {
        [ReadOnly] public string? Ref { get; set; }
        public BuiltRows? List { get; set; }
        public void OnHydrated() => List = new BuiltRows { ParentId = Ref ??= "A" };
    }

    public class RenamedTree : IComponentTreeSupplier, IPostHydrationHandler
    {
        [ReadOnly] public string? Ref { get; set; }
        public void OnHydrated() => Ref ??= "A";
        public IComponent Component() => new VerticalLayout { Content = [new EmbeddedView(new BuiltRows { ParentId = Ref })] };
    }

    public class RenamedAction : IPostHydrationHandler
    {
        [ReadOnly] public string? Ref { get; set; }
        public void OnHydrated() => Ref ??= "A";
        [Button] public Dialog Open() => Opens(Ref);
    }

    public class Converted
    {
        public int? Num { get; set; }
        [Button] public Dialog Open() => Opens($"{Num}");
    }

    public class Opening
    {
        public string? ParentId { get; set; }
        [Button] public Drawer Drawer() => new() { HeaderTitle = "d", Content = Embedded(ParentId) };
        [Button] public Dialog Dialog() => Opens(ParentId);
    }

    public class Streaming
    {
        public string? ParentId { get; set; }
        [Button] public LongTaskRun Run() => LongTask.Create("t").Run(_ => Later());
        private async IAsyncEnumerable<object> Later()
        {
            await Task.Yield();
            yield return Opens(ParentId);
        }
    }

    // ── What the state may do to a property the user cannot edit ─────────────────

    public class Emptied : IPostHydrationHandler
    {
        [ReadOnly] public string? Ref { get; set; } = "A";
        public BuiltRows? List { get; set; }
        public void OnHydrated() => List = new BuiltRows { ParentId = Ref };
    }

    public class SwitchedOff : IPostHydrationHandler
    {
        [ReadOnly] public bool Locked { get; set; } = true;
        public BuiltRows? List { get; set; }
        public void OnHydrated() => List = new BuiltRows { ParentId = Locked ? "A" : "B" };
    }

    public class AskedOff : IPostHydrationHandler
    {
        [ReadOnly] public bool Locked { get; set; }
        public BuiltRows? List { get; set; }
        public void OnHydrated() => List = new BuiltRows { ParentId = Locked ? "B" : "A" };
    }

    public class Inside
    {
        [ReadOnly] public string? Ref { get; set; } = "A";
    }

    public class Around
    {
        public Inside Inner { get; set; } = new();
    }

    public class AskedInside : IPostHydrationHandler
    {
        public Around Outer { get; set; } = new();
        public BuiltRows? List { get; set; }
        public void OnHydrated() => List = new BuiltRows { ParentId = Outer.Inner.Ref };
    }

    [UI("/states/asked-loaded")]
    public class AskedLoaded : MasterDetailView
    {
        [ReadOnly] public string? Ref { get; set; }
        public BuiltRows? List { get; set; }
        protected override void Load() => List = new BuiltRows { ParentId = Ref ??= "A" };
    }

    /// <summary>.NET draws no view inside a tree: what its code says is read all the same.</summary>
    public class AskedComposed : IComponentTreeSupplier
    {
        [ReadOnly] public string? Ref { get; set; }
        public IComponent Component() => new Text(Ref ??= "A");
    }

    public class Told
    {
        [ReadOnly] public string? Ref { get; set; }
        public string? Note { get; set; } = "";
    }

    [UI("/states/flattened-home")]
    public class Flattened
    {
        public Told Section { get; set; } = new();
        [Button] public Flattened Fill()
        {
            Section.Ref = "A";
            return this;
        }
        [Button] public Dialog Open() => Opens(Section.Ref);
    }

    [UI("/states/derived-home")]
    public class Derived
    {
        [ReadOnly] public string? Ref { get; set; }
        [ReadOnly] public string? Other { get; set; }
        [Button] public Derived Derive()
        {
            Other = Ref;
            return this;
        }
        [Button] public Dialog Open() => Opens(Other);
    }

    public class Unsaved
    {
        public string? Id { get; set; }
        [Subresource(Context = ["parentId=id"])] public Rows? List { get; set; }
    }

    /// <summary>A list with no route of its own: it answers on <c>_subresource/&lt;page&gt;/&lt;property&gt;</c>.</summary>
    public class Homeless : ListOf;

    public class UnsavedToo
    {
        public string? Id { get; set; }
        [Subresource(Context = ["parentId=id"])] public Homeless? List { get; set; }
    }

    [UI("/states/unsaved-too")]
    public class NewRecordToo : Crud<UnsavedToo>
    {
        public override IEnumerable<UnsavedToo> Fetch(string? searchText) => [];
        public override UnsavedToo? Get(string id) => null;
    }

    [UI("/states/unsaved")]
    public class NewRecord : Crud<Unsaved>
    {
        public override IEnumerable<Unsaved> Fetch(string? searchText) => [];
        public override Unsaved? Get(string id) => null;
    }

    private static int _clock;

    public class Changing : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        [ReadOnly] public string? Updated { get; set; }
        [ReadOnly] public decimal Amount { get; set; }
        [ReadOnly] public DateOnly Day { get; set; }
        public void OnHydrated()
        {
            var now = Interlocked.Increment(ref _clock);
            (Updated, Amount, Day) = ($"{now}", now + 0.50m, new DateOnly(2026, 1, 1).AddDays(now % 300));
        }
        [Button] public Dialog Open() => Opens(ParentId);
    }

    public class Opened
    {
        [ReadOnly] public string? Ref { get; set; }
        [Button] public Dialog Open() => Opens(Ref);
    }

    public class Opener
    {
        [Button] public Dialog Open() => new() { HeaderTitle = "d", Content = new EmbeddedView(new Opened { Ref = "A" }) };
    }

    /// <summary>kind → its page, the action asked for, the list drawn.</summary>
    private static readonly Dictionary<string, (Type Page, string Action, Type List)> Kinds = new()
    {
        ["plain"] = (typeof(Plain), "", typeof(Rows)),
        ["section"] = (typeof(SectionPage), "", typeof(Rows)),
        ["wizard"] = (typeof(WizardPage), "", typeof(Rows)),
        ["wizard-next"] = (typeof(LaterStep), "next", typeof(Rows)),
        ["master-detail"] = (typeof(MasterDetail), "", typeof(Rows)),
        ["master-detail-home"] = (typeof(MasterDetailHome), "", typeof(Rows)),
        ["editable-view"] = (typeof(Editable), "", typeof(Rows)),
        ["overview"] = (typeof(OverviewPage), "", typeof(Rows)),
        ["collection-detail"] = (typeof(Collection), "", typeof(Rows)),
        ["tree"] = (typeof(Tree), "", typeof(Rows)),
        ["tree-list"] = (typeof(TreeList), "", typeof(BuiltRows)),
        ["record"] = (typeof(Records), "", typeof(Rows)),
        ["record-action"] = (typeof(Records), "action-on-view-touch", typeof(Rows)),
        ["own-list"] = (typeof(OwnRows), "search", typeof(OwnRows)),
        ["renamed-path"] = (typeof(RenamedPath), "", typeof(BuiltRows)),
        ["section-path"] = (typeof(SectionPath), "", typeof(Rows)),
        ["renamed"] = (typeof(Renamed), "", typeof(BuiltRows)),
        ["renamed-tree"] = (typeof(RenamedTree), "", typeof(BuiltRows)),
        ["renamed-action"] = (typeof(RenamedAction), "open", typeof(Rows)),
        ["converted"] = (typeof(Converted), "open", typeof(Rows)),
        ["streamed"] = (typeof(Streaming), "run", typeof(Rows)),
        ["drawer"] = (typeof(Opening), "drawer", typeof(Rows)),
        ["dialog"] = (typeof(Opening), "dialog", typeof(Rows)),
    };

    private static readonly Dictionary<string, Type> States = new()
    {
        ["emptied"] = typeof(Emptied), ["emptied-path"] = typeof(Opening), ["flattened"] = typeof(Flattened),
        ["switched-off"] = typeof(SwitchedOff), ["asked-off"] = typeof(AskedOff), ["asked-inside"] = typeof(AskedInside), ["asked-loaded"] = typeof(AskedLoaded), ["asked-composed"] = typeof(AskedComposed), ["derived"] = typeof(Derived), ["changing"] = typeof(Changing), ["opened"] = typeof(Opener), ["new-record"] = typeof(NewRecord),
    };

    /// <summary>The framework's base types of a page → the kind that stands for it.</summary>
    private static readonly Dictionary<string, string> Bases = new()
    {
        ["Wizard"] = "wizard", ["ImportWizard`1"] = "wizard", ["MasterDetailView"] = "master-detail", ["EditableView`2"] = "editable-view",
        ["AutoEditableView`1"] = "editable-view", ["GeneralOverview`1"] = "overview", ["CollectionDetail`1"] = "collection-detail",
        ["Crud`1"] = "own-list", ["HeroSearch`1"] = "own-list", ["Listing`2"] = "own-list", ["HeroSearch`2"] = "own-list", ["SmartSearchPage`2"] = "own-list",
        // trees built by the framework from the page's own members: bound and checked as `tree`
        ["Dashboard"] = "tree", ["Foldout"] = "tree", ["ItemOverview"] = "tree", ["Welcome"] = "tree", ["TodoList`1"] = "tree",
        ["CalendarPage"] = "tree", ["GanttPage"] = "tree", ["DataManagement"] = "tree",
    };

    /// <summary>The kinds whose address names another property than <c>parentId</c>.</summary>
    private static readonly Dictionary<string, string> Parameter = new()
    {
        ["renamed-path"] = "ref", ["renamed"] = "other", ["renamed-tree"] = "other", ["renamed-action"] = "other", ["converted"] = "num",
    };

    /// <summary>The kinds .NET draws with no list, however it is declared: a wizard's step has no islands.</summary>
    private static readonly string[] DrawNoList = ["wizard", "wizard-next"];

    /// <summary>The kinds whose tree .NET cannot draw a view in (EmbeddedView is for overlays there).</summary>
    private static readonly string[] CannotEmbed = ["overview", "collection-detail", "tree", "tree-list", "renamed-tree"];

    private static bool HasHome(Type page) => page.GetCustomAttribute<UIAttribute>() is not null;

    public class Routes : IRouteEntrySupplier
    {
        IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() =>
        [
            .. Kinds.Where(k => !HasHome(k.Value.Page))
                .Select(k => RouteEntry.Of($"kinds/{k.Key}/:{Parameter.GetValueOrDefault(k.Key, "parentId")}", k.Value.Page.FullName!)),
            .. States.Values.Append(typeof(Opened)).Where(t => t != typeof(Opening) && t != typeof(NewRecord))
                .Select(t => RouteEntry.Of(t == typeof(Changing) ? "states/Changing/:parentId" : $"states/{t.Name}", t.FullName!)),
        ];
    }

    private static readonly DirectoryInfo Repo = FindRepo();
    private static readonly JsonObject Spec = (JsonObject)JsonNode.Parse(File.ReadAllText(
        Path.Combine(Repo.FullName, "conformance", "lists-in-tabs", "page-kinds.json")))!;

    private static DirectoryInfo FindRepo()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (!Directory.Exists(Path.Combine(dir!.FullName, "conformance", "lists-in-tabs"))) dir = dir.Parent;
        return dir;
    }

    private static readonly AsyncLocal<Dictionary<string, string>?> Query = new();
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(PageKindsTests).Assembly)) { RequestQuery = () => Query.Value ?? [] };

    private static JsonNode Send(RunActionRqDto rq) =>
        JsonSerializer.SerializeToNode(Handler.Handle(rq), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private static IEnumerable<JsonObject> Objects(JsonNode? tree) => tree switch
    {
        JsonObject o => new[] { o }.Concat(o.SelectMany(e => Objects(e.Value))),
        JsonArray a => a.SelectMany(Objects),
        _ => [],
    };

    private static Dictionary<string, object?> StateOf(JsonNode? state) => state.Deserialize<Dictionary<string, object?>>()!;
    private static Dictionary<string, object?> Json(string state) => JsonSerializer.Deserialize<Dictionary<string, object?>>(state)!;

    /// <summary>What the SSE endpoint streams: the rest of the task is drawn once the request is over.</summary>
    private static async Task<JsonNode> Streamed(RunActionRqDto rq)
    {
        var slot = SyncHandler.BeginStream();
        var all = new JsonArray(Send(rq));
        await foreach (var item in Handler.ContinueStream(slot, e => throw e, CancellationToken.None))
            all.Add(JsonSerializer.SerializeToNode(item, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        return all;
    }

    /// <summary>What the list's store is asked for when it searches with what the page gave it.</summary>
    private static string? Asked(JsonNode answer, Type rows)
    {
        var island = Objects(answer).First(o => $"{o["serverSideType"]}" == rows.FullName && o["initialData"] is JsonObject { Count: > 0 });
        Store.Clear();
        var route = $"{island["route"]}";
        Send(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route.Split('?')[0], ServerSideType = rows.FullName,
            ActionId = "search", ComponentState = StateOf(island["initialData"]),
        });
        return Store[^1];
    }

    private static void Refused(JsonNode answer, Type rows)
    {
        Assert.Throws<MateuForbiddenException>(() => Asked(answer, rows));
        Assert.Empty(Store);
    }

    public static IEnumerable<object[]> Cases() => from kind in Kinds.Keys from forged in new[] { false, true } select new object[] { kind, forged };

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task The_list_of_every_kind_of_page_answers_for_the_address(string kind, bool forged)
    {
        var (page, action, rows) = Kinds[kind];
        var says = kind == "converted" ? "1" : "A"; // what the address names: a number there
        var home = page.GetCustomAttribute<UIAttribute>()?.Route;
        var route = page == typeof(Records) ? "/kinds/records/1" : home ?? $"/kinds/{kind}/{says}";
        var rq = new RunActionRqDto
        {
            Route = route, ConsumedRoute = home ?? route, ServerSideType = page.FullName, ActionId = action,
            ComponentState = forged
                ? Json("""{"parentId":"B","section":{"parentId":"B"},"id":"1","__step":1,"ref":"B","num":"07"}""") : [],
        };
        // no list, no parent to mistake. Should one of them draw it some day, its case is walked from then on
        if (CannotEmbed.Contains(kind))
        {
            Assert.Throws<NotSupportedException>(() => Send(rq));
            return;
        }
        if (DrawNoList.Contains(kind))
        {
            Assert.DoesNotContain(Objects(Send(rq)), o => $"{o["serverSideType"]}" == rows.FullName);
            return;
        }
        var answer = kind == "streamed" ? await Streamed(rq) : Send(rq);
        if (kind == "own-list")
        {
            Assert.Equal("A", Store[^1]);
            return;
        }
        if (forged && Spec["kinds"]![kind]!["forbidden"] is not null)
        {
            Refused(answer, rows);
            return;
        }
        Assert.Equal(says, Asked(answer, rows));
        // and when nobody has said yet what the type is: a fresh link
        if (action.Length == 0 && page != typeof(Records))
            Assert.Equal(says, Asked(Send(rq with { ServerSideType = null, ConsumedRoute = "_empty" }), rows));
    }

    private static JsonNode Page(Type type, string action = "", Dictionary<string, object?>? state = null)
    {
        var route = type == typeof(Changing) ? "/states/Changing/A" : type == typeof(Opening) ? "/kinds/dialog/A" : $"/states/{type.Name}";
        return Send(new RunActionRqDto { Route = route, ConsumedRoute = route, ServerSideType = type.FullName, ActionId = action, ComponentState = state ?? [] });
    }

    /// <summary>The state a browser holds after <paramref name="answer"/>: what the page was answered with.</summary>
    private static Dictionary<string, object?> SentBack(JsonNode answer, Type type) =>
        StateOf(Objects(answer).First(o => $"{o["serverSideType"]}" == type.FullName && o["initialData"] is JsonObject { Count: > 0 })["initialData"]);

    private static void AnswersForAOrIsRefused(JsonNode answer, Type rows)
    {
        Store.Clear();
        try { Assert.Equal("A", Asked(answer, rows)); }
        catch (MateuForbiddenException) { Assert.Empty(Store); }
    }

    [Theory]
    [InlineData("\"\"")]
    [InlineData("null")]
    [InlineData("0")]
    [InlineData("false")]
    public void What_the_page_or_its_address_says_is_not_emptied(string empty)
    {
        Assert.Equal("A", Asked(Page(typeof(Emptied)), typeof(BuiltRows)));
        AnswersForAOrIsRefused(Page(typeof(Emptied), "", Json($$"""{"ref":{{empty}}}""")), typeof(BuiltRows));
        AnswersForAOrIsRefused(Page(typeof(Opening), "dialog", Json($$"""{"parentId":{{empty}}}""")), typeof(Rows));
    }

    [Fact]
    public void A_property_the_user_cannot_edit_is_not_switched_off()
    {
        Assert.Equal("A", Asked(Page(typeof(SwitchedOff)), typeof(BuiltRows)));
        Refused(Page(typeof(SwitchedOff), "", Json("""{"locked":false}""")), typeof(BuiltRows));
    }

    [Fact]
    public void The_query_string_does_not_switch_on_what_the_page_says_is_off()
    {
        Query.Value = new() { ["locked"] = "true" };
        var answer = Page(typeof(AskedOff));
        Query.Value = null;
        Assert.Equal("A", Asked(answer, typeof(BuiltRows)));
    }

    [Theory]
    [InlineData("outer-inner-ref")]
    [InlineData("outer.inner.ref")]
    public void The_query_string_says_nothing_of_a_property_inside_a_section(string name)
    {
        Query.Value = new() { [name] = "B" };
        var answer = Page(typeof(AskedInside));
        Query.Value = null;
        // drawn without its seal it is refused; never of B
        try { Assert.Equal("A", Asked(answer, typeof(BuiltRows))); }
        catch (MateuForbiddenException) { }
        Assert.Equal("A", Asked(Page(typeof(AskedInside)), typeof(BuiltRows)));
    }

    [Fact]
    public void The_query_string_does_not_win_over_what_the_page_fills_later()
    {
        Query.Value = new() { ["ref"] = "B" };
        var loaded = Page(typeof(AskedLoaded));
        var composed = Page(typeof(AskedComposed));
        Query.Value = null;
        Assert.Equal("A", Asked(loaded, typeof(BuiltRows)));
        Assert.DoesNotContain("\"B\"", composed["fragments"]!.ToJsonString());
    }

    [Fact]
    public void What_a_doubtful_page_derives_is_not_sealed()
    {
        var state = SentBack(Page(typeof(Derived), "derive", Json("""{"ref":"B"}""")), typeof(Derived));
        Assert.Equal("B", $"{state["other"]}");
        state.Remove("ref");
        Refused(Page(typeof(Derived), "open", state), typeof(Rows));
    }

    /// <summary>The server says so — it drew a creation form —, never the request.</summary>
    [Theory]
    [InlineData("{}", typeof(NewRecord), typeof(Rows))]
    [InlineData("""{"id":"B","parentId":"B"}""", typeof(NewRecord), typeof(Rows))]
    [InlineData("{}", typeof(NewRecordToo), typeof(Homeless))]
    [InlineData("""{"id":"B","parentId":"B"}""", typeof(NewRecordToo), typeof(Homeless))]
    public void The_list_of_a_record_not_stored_yet_is_empty(string state, Type page, Type rows)
    {
        var home = page.GetCustomAttribute<UIAttribute>()!.Route;
        var answer = Send(new RunActionRqDto
        {
            Route = home + "/new", ConsumedRoute = home, ServerSideType = page.FullName, ComponentState = Json(state),
        });
        var island = Objects(answer).First(o => $"{o["serverSideType"]}" == rows.FullName && o["initialData"] is JsonObject { Count: > 0 });
        JsonNode Ask(string action, string inner = "", bool markers = true)
        {
            var sent = StateOf(island["initialData"]).Where(e => markers || e.Key == "_seal").ToDictionary(e => e.Key, e => e.Value);
            var parts = $"{island["route"]}".Split('?', 2);
            foreach (var (k, v) in Json(state)) sent[k] = v;
            return Send(new RunActionRqDto { Route = parts[0] + inner + (markers ? "?" + parts[1] : ""), ConsumedRoute = parts[0], ServerSideType = rows.FullName, ActionId = action, ComponentState = sent });
        }
        Assert.Empty(Ask("search")["fragments"]![0]!["data"]!["crud"]!["page"]!["content"]!.AsArray());
        Assert.NotEmpty(Ask("")["fragments"]!.AsArray());
        Assert.Equal("Save the record first", $"{Ask("new")["messages"]![0]!["text"]}");
        // it is the seal that says so, not the markers beside it
        foreach (var (action, inner) in new[] { ("search", ""), ("save", ""), ("", "/r1"), ("", "/r1/edit"), ("save", "/r1") })
            foreach (var markers in new[] { true, false })
                Assert.DoesNotContain(Objects(Ask(action, inner, markers)), o => $"{o["id"]}" == "r1");
        Assert.Empty(Store);
    }

    [Fact]
    public void A_flattened_key_is_checked_as_the_binder_reads_it()
    {
        var state = SentBack(Page(typeof(Flattened), "fill"), typeof(Flattened));
        Assert.Equal("A", Asked(Page(typeof(Flattened), "open", state), typeof(Rows)));
        Refused(Page(typeof(Flattened), "open", new(state) { ["section"] = Json("""{"s":{"ref":"A"}}""")["s"], ["section-ref"] = "B" }), typeof(Rows));
    }

    [Fact]
    public void A_property_that_changes_on_every_request_keeps_the_list()
    {
        var state = SentBack(Page(typeof(Changing)), typeof(Changing));
        Assert.Equal("A", Asked(Page(typeof(Changing), "open", state), typeof(Rows)));
        Refused(Page(typeof(Changing), "open", new(state) { ["updated"] = "-1" }), typeof(Rows));
        Refused(Page(typeof(Changing), "open", new(state) { ["amount"] = Json("""{"n":99999}""")["n"] }), typeof(Rows));
    }

    [Fact]
    public void A_page_an_action_opened_keeps_what_it_was_given()
    {
        var state = SentBack(Page(typeof(Opener), "open"), typeof(Opened));
        Assert.Equal("A", Asked(Page(typeof(Opened), "open", state), typeof(Rows)));
        Refused(Page(typeof(Opened), "open", new(state) { ["ref"] = "B" }), typeof(Rows));
    }

    [Fact]
    public void Every_kind_of_page_the_framework_has_is_covered()
    {
        Assert.Equal(((JsonObject)Spec["kinds"]!).Select(k => k.Key).Order(), Kinds.Keys.Order());
        Assert.Equal(((JsonObject)Spec["states"]!).Select(k => k.Key).Order(), States.Keys.Order());
        var pages = typeof(IComponentTreeSupplier).Assembly.GetExportedTypes()
            .Where(t => t is { IsClass: true, IsAbstract: true, IsSealed: false } && !typeof(Attribute).IsAssignableFrom(t)
                        && !typeof(IComponent).IsAssignableFrom(t) && !typeof(IComponentAdapter).IsAssignableFrom(t))
            .Where(t => !Regex.IsMatch(t.Name, "(Supplier|Provider|Store|Storage|Handler|Step|Base|Listener|Strategy|Outcome)$"));
        Assert.Empty(pages.Select(t => t.Name).Except(Bases.Keys)); // a new kind of page: add it to Bases and, with a page of its own, to page-kinds.json
    }

    [Fact]
    public void Only_the_binder_binds()
    {
        var core = Path.Combine(Repo.FullName, "backend", "dotnet", "src", "Mateu.Core");
        foreach (var file in Directory.GetFiles(core, "*.cs"))
            // the binder, and what it lays over the values the server has
            if (Path.GetFileName(file) is not ("SyncHandler.State.cs" or "SyncHandler.Held.cs"))
                Assert.DoesNotMatch(@"\b(BindStateValues|BindInner|LaidRows|Laid)\(", File.ReadAllText(file));
    }

    [Fact]
    public void A_page_filled_any_other_way_gives_its_list_no_seal()
    {
        // a kind of page that takes the request's state by itself fails CLOSED
        using var request = PageScope.Resume(new PageScope.Request
        {
            Route = "/kinds/plain/A", Loading = true, Address = new Dictionary<string, object?> { ["parentId"] = "A" }, Query = null,
        });
        var page = new Plain { ParentId = "B" };
        Assert.False(PageScope.Vouched(page));
        Assert.Null(ScopeSeals.Issue(typeof(Rows), "Plain.list", new Dictionary<string, object?> { ["parentId"] = "B" }, true, page));
    }
}
