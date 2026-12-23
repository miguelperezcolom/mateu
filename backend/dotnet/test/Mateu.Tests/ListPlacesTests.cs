using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of the <c>places</c> and <c>children</c> of
/// <c>conformance/lists-in-tabs/page-kinds.json</c>: every place a page can show a list × every kind of list
/// keeps the parent the page gave it, and never answers for another, nor for none; and a child is saved under
/// it.</summary>
public sealed class ListPlacesTests
{
    // each test runs in its own async context: nothing is shared with the ones beside it
    private static readonly AsyncLocal<(List<string?> Store, List<string> Saved)?> Current = new();
    private static List<string?> Store => Current.Value!.Value.Store;
    private static List<string> Saved => Current.Value!.Value.Saved;
    public ListPlacesTests() => Current.Value = ([], []);

    public class Row
    {
        public string? Id { get; set; } = "r1";
    }

    public class NoFilters
    {
        public string? Text { get; set; }
    }

    private static IEnumerable<Row> Asked(string? parent)
    {
        Store.Add(parent);
        return [new Row()];
    }

    public abstract class CrudOf : Crud<Row>
    {
        public string? ParentId { get; set; }
        public override IEnumerable<Row> Fetch(string? searchText) => Asked(ParentId);
        public override Row? Get(string id) => Asked(ParentId).First();
        public override void Save(Row entity) => Store.Add(ParentId);
    }

    public abstract class ListingOf : Listing<NoFilters, Row>
    {
        public string? ParentId { get; set; }
        public override ListingData<Row> Search(SearchRequest request) => new([.. Asked(ParentId)], 1);
    }

    [UI("/lists/crud")] public class CrudAtHome : CrudOf;
    public class CrudHomeless : CrudOf;
    [UI("/lists/listing")] public class ListingAtHome : ListingOf;
    public class ListingHomeless : ListingOf;

    public class SubresourceCrudAtHome
    {
        public string? ParentId { get; set; }
        [Subresource(Context = ["parentId"])] public CrudAtHome? List { get; set; }
    }

    public class SectionCrudAtHome : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        public SubresourceCrudAtHome? Section { get; set; }
        public void OnHydrated() => Section = new() { ParentId = ParentId };
    }

    public class HeldCrudAtHome : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        public CrudAtHome? List { get; set; }
        public void OnHydrated() => List = new() { ParentId = ParentId };
    }

    public class TreeCrudAtHome : IComponentTreeSupplier
    {
        public string? ParentId { get; set; }
        public IComponent Component() => new VerticalLayout { Content = [new EmbeddedView(new CrudAtHome { ParentId = ParentId })] };
    }

    [UI("/lists/opening-crud")]
    public class OpeningCrudAtHome
    {
        public string? ParentId { get; set; }
        [Button] public Dialog Dialog() => new() { HeaderTitle = "d", Content = new EmbeddedView(new CrudAtHome { ParentId = ParentId }) };
        [Button] public Drawer Drawer() => new() { HeaderTitle = "d", Content = new EmbeddedView(new CrudAtHome { ParentId = ParentId }) };
        [Button] public object Returned() => new CrudAtHome { ParentId = ParentId };
    }

    public class SubresourceCrudHomeless
    {
        public string? ParentId { get; set; }
        [Subresource(Context = ["parentId"])] public CrudHomeless? List { get; set; }
    }

    public class SectionCrudHomeless : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        public SubresourceCrudHomeless? Section { get; set; }
        public void OnHydrated() => Section = new() { ParentId = ParentId };
    }

    public class HeldCrudHomeless : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        public CrudHomeless? List { get; set; }
        public void OnHydrated() => List = new() { ParentId = ParentId };
    }

    public class TreeCrudHomeless : IComponentTreeSupplier
    {
        public string? ParentId { get; set; }
        public IComponent Component() => new VerticalLayout { Content = [new EmbeddedView(new CrudHomeless { ParentId = ParentId })] };
    }

    [UI("/lists/opening-crud-homeless")]
    public class OpeningCrudHomeless
    {
        public string? ParentId { get; set; }
        [Button] public Dialog Dialog() => new() { HeaderTitle = "d", Content = new EmbeddedView(new CrudHomeless { ParentId = ParentId }) };
        [Button] public Drawer Drawer() => new() { HeaderTitle = "d", Content = new EmbeddedView(new CrudHomeless { ParentId = ParentId }) };
        [Button] public object Returned() => new CrudHomeless { ParentId = ParentId };
    }

    public class SubresourceListingAtHome
    {
        public string? ParentId { get; set; }
        [Subresource(Context = ["parentId"])] public ListingAtHome? List { get; set; }
    }

    public class SectionListingAtHome : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        public SubresourceListingAtHome? Section { get; set; }
        public void OnHydrated() => Section = new() { ParentId = ParentId };
    }

    public class HeldListingAtHome : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        public ListingAtHome? List { get; set; }
        public void OnHydrated() => List = new() { ParentId = ParentId };
    }

    public class TreeListingAtHome : IComponentTreeSupplier
    {
        public string? ParentId { get; set; }
        public IComponent Component() => new VerticalLayout { Content = [new EmbeddedView(new ListingAtHome { ParentId = ParentId })] };
    }

    [UI("/lists/opening-listing")]
    public class OpeningListingAtHome
    {
        public string? ParentId { get; set; }
        [Button] public Dialog Dialog() => new() { HeaderTitle = "d", Content = new EmbeddedView(new ListingAtHome { ParentId = ParentId }) };
        [Button] public Drawer Drawer() => new() { HeaderTitle = "d", Content = new EmbeddedView(new ListingAtHome { ParentId = ParentId }) };
        [Button] public object Returned() => new ListingAtHome { ParentId = ParentId };
    }

    public class SubresourceListingHomeless
    {
        public string? ParentId { get; set; }
        [Subresource(Context = ["parentId"])] public ListingHomeless? List { get; set; }
    }

    public class SectionListingHomeless : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        public SubresourceListingHomeless? Section { get; set; }
        public void OnHydrated() => Section = new() { ParentId = ParentId };
    }

    public class HeldListingHomeless : IPostHydrationHandler
    {
        public string? ParentId { get; set; }
        public ListingHomeless? List { get; set; }
        public void OnHydrated() => List = new() { ParentId = ParentId };
    }

    public class TreeListingHomeless : IComponentTreeSupplier
    {
        public string? ParentId { get; set; }
        public IComponent Component() => new VerticalLayout { Content = [new EmbeddedView(new ListingHomeless { ParentId = ParentId })] };
    }

    [UI("/lists/opening-listing-homeless")]
    public class OpeningListingHomeless
    {
        public string? ParentId { get; set; }
        [Button] public Dialog Dialog() => new() { HeaderTitle = "d", Content = new EmbeddedView(new ListingHomeless { ParentId = ParentId }) };
        [Button] public Drawer Drawer() => new() { HeaderTitle = "d", Content = new EmbeddedView(new ListingHomeless { ParentId = ParentId }) };
        [Button] public object Returned() => new ListingHomeless { ParentId = ParentId };
    }

    private static readonly string[] Places = ["subresource", "held", "section", "dialog", "drawer", "tree", "returned"];
    private static readonly Dictionary<string, Type> Lists = new()
    {
        ["crud"] = typeof(CrudAtHome),
        ["crud-homeless"] = typeof(CrudHomeless),
        ["listing"] = typeof(ListingAtHome),
        ["listing-homeless"] = typeof(ListingHomeless),
    };

    private static Type PageOf(string place, string list)
    {
        var prefix = place switch { "subresource" => "Subresource", "held" => "Held", "section" => "Section", "tree" => "Tree", _ => "Opening" };
        return typeof(ListPlacesTests).GetNestedType(prefix + Lists[list].Name)!;
    }

    /// <summary>What .NET draws no list for (an EmbeddedView is for overlays there, a list with no route held in
    /// a property is refused): nothing there answers for anybody.</summary>
    private static readonly HashSet<string> NotDrawn =
    [
        .. Lists.Keys.Select(list => $"tree/{list}"),
        "held/crud-homeless", "held/listing-homeless", "returned/crud-homeless", "returned/listing-homeless",
    ];

    /// <summary>Drawn, but the server knows no page of that type to ask: it says so, and no store is asked.</summary>
    private static readonly HashSet<string> Unreachable =
    [
        "dialog/crud-homeless", "dialog/listing-homeless", "drawer/crud-homeless", "drawer/listing-homeless",
        "subresource/listing-homeless", "section/listing-homeless", "returned/listing",
    ];

    public class Child
    {
        public string? Id { get; set; }
        public string? ParentId { get; set; }
        public string? MoveTo { get; set; }
    }

    public abstract class ChildrenOf : Crud<Child>
    {
        public string? ParentId { get; set; }
        public override IEnumerable<Child> Fetch(string? searchText) => [];
        public override Child? Get(string id) => new() { Id = id, ParentId = "A" };
        public override void Save(Child entity)
        {
            if (string.IsNullOrEmpty(entity.Id)) entity.Id = "c1";
            Saved.Add($"{ParentId}/{entity.ParentId}/{entity.MoveTo}");
        }
    }

    [UI("/lists/children")] public class Children : ChildrenOf;
    public class RoutedChildren : ChildrenOf;

    public class Family
    {
        public string? ParentId { get; set; }
        [Subresource(Context = ["parentId"])] public Children? List { get; set; }
    }

    public class Routes : IRouteEntrySupplier
    {
        IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() =>
        [
            RouteEntry.Of("places/family/:parentId", typeof(Family).FullName!),
            RouteEntry.Of("places/family/:parentId/children", typeof(RoutedChildren).FullName!),
            .. (from place in Places from list in Lists.Keys select PageOf(place, list)).Distinct()
                .Select(page => RouteEntry.Of($"places/{page.Name}/:parentId", page.FullName!)),
        ];
    }

    private static readonly JsonObject Spec = ReadSpec();

    private static JsonObject ReadSpec()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (!Directory.Exists(Path.Combine(dir!.FullName, "conformance", "lists-in-tabs"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir.FullName, "conformance", "lists-in-tabs", "page-kinds.json")))!;
    }

    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(ListPlacesTests).Assembly));

    private static JsonNode Send(string route, string consumed, Type type, string action, Dictionary<string, object?> state) =>
        JsonSerializer.SerializeToNode(Handler.Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = consumed, ServerSideType = type.FullName, ActionId = action, ComponentState = state,
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private static IEnumerable<JsonObject> Objects(JsonNode? tree) => tree switch
    {
        JsonObject o => new[] { o }.Concat(o.SelectMany(e => Objects(e.Value))),
        JsonArray a => a.SelectMany(Objects),
        _ => [],
    };

    private static Dictionary<string, object?> Json(string state) => JsonSerializer.Deserialize<Dictionary<string, object?>>(state)!;

    private static (string Route, Dictionary<string, object?> State)? Drawn(string place, string list, string state)
    {
        var page = PageOf(place, list);
        var route = $"/places/{page.Name}/A";
        var answer = Send(route, route, page, place is "dialog" or "drawer" or "returned" ? place : "", Json(state));
        Store.Clear();
        var found = Objects(answer).Where(o => $"{o["serverSideType"]}" == Lists[list].FullName && o.ContainsKey("children")).ToList();
        var node = found.FirstOrDefault(o => o["initialData"] is JsonObject { Count: > 0 }) ?? found.FirstOrDefault();
        return node is null ? null
            : ($"{node["route"]}" is { Length: > 0 } own ? own : route, node["initialData"].Deserialize<Dictionary<string, object?>>() ?? []);
    }

    private static void Ask(string list, (string Route, Dictionary<string, object?> State) drawn) =>
        Send(drawn.Route, drawn.Route.Split('?')[0], Lists[list], "search", drawn.State);

    private static void AskOrBeRefused(string list, (string Route, Dictionary<string, object?> State) drawn)
    {
        try { Ask(list, drawn); }
        catch (MateuForbiddenException)
        {
            // refused: nobody's rows
        }
    }

    [Fact]
    public void Every_place_and_every_list_is_walked()
    {
        Assert.Equal(Spec["places"]!["names"]!.AsArray().Select(n => $"{n}").Order(), Places.Order());
        Assert.Equal(((JsonObject)Spec["places"]!["lists"]!).Select(l => l.Key).Order(), Lists.Keys.Order());
        Assert.Equal(["embedded", "route"], Spec["children"]!["from"]!.AsArray().Select(n => $"{n}"));
    }

    public static IEnumerable<object[]> Cases() => from place in Places from list in Lists.Keys select new object[] { place, list };

    [Theory]
    [MemberData(nameof(Cases))]
    public void A_list_keeps_the_parent_its_page_gave_it(string place, string list)
    {
        if (NotDrawn.Contains($"{place}/{list}"))
        {
            try { Assert.Null(Drawn(place, list, "{}")); }
            catch (Exception refused) when (refused is NotSupportedException or InvalidOperationException)
            {
                // said where it is declared
            }
            return;
        }
        var drawn = Drawn(place, list, "{}");
        Assert.True(drawn is not null, "the list is drawn");
        if (Unreachable.Contains($"{place}/{list}"))
        {
            AskOrBeRefused(list, drawn!.Value);
            Assert.Empty(Store);
            return;
        }
        Ask(list, drawn!.Value);
        Assert.Equal(["A"], Store.Distinct());
        // without its seal it is refused, or answers for its own parent: never for none
        Store.Clear();
        AskOrBeRefused(list, (Regex.Replace(drawn.Value.Route, "&_seal=[^&]*", ""),
            drawn.Value.State.Where(e => e.Key != "_seal").ToDictionary(e => e.Key, e => e.Value)));
        Assert.All(Store, parent => Assert.Equal("A", parent));
        Store.Clear();
        if (Drawn(place, list, """{"parentId":"B","section":{"parentId":"B"}}""") is { } forged) AskOrBeRefused(list, forged);
        Assert.All(Store, parent => Assert.Equal("A", parent));
    }

    [Theory]
    [InlineData("embedded", "create", "/new")]
    [InlineData("embedded", "save", "/c1/edit")]
    [InlineData("route", "create", "/new")]
    [InlineData("route", "save", "/c1/edit")]
    public void A_child_is_saved_under_the_parent_its_list_is_of(string from, string action, string inner)
    {
        var state = Json("""{"parentId":"B","moveTo":"B"}""");
        if (action == "save") state["id"] = "c1";
        if (from == "embedded")
        {
            var page = Send("/places/family/A", "_empty", typeof(Family), "", []);
            var island = Objects(page).First(o => $"{o["serverSideType"]}" == typeof(Children).FullName && o["initialData"] is JsonObject { Count: > 0 });
            var parts = $"{island["route"]}".Split('?', 2);
            var sent = island["initialData"].Deserialize<Dictionary<string, object?>>()!;
            sent["_islandRoute"] = inner;
            foreach (var (k, v) in state) sent[k] = v;
            Send($"{parts[0]}{inner}?{parts[1]}", parts[0], typeof(Children), action, sent);
        }
        else Send("/places/family/A/children" + inner, "/places/family/A/children", typeof(RoutedChildren), action, state);
        Assert.Equal(["A/A/B"], Saved);
    }
}
