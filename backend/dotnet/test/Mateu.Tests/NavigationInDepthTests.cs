using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>Navigating datasets in depth, phase 1 — the .NET mirror of Java's
/// NavigationInDepthSyncTest, over the SAME fixture (backend/shared/core/src/test/resources/
/// navigation-in-depth): <c>display: page | slot</c> on a child route, the <c>route</c> scope
/// (<c>_routeParams</c> in each drawn view's data, <c>${route.x}</c> on the proxied leg and in the
/// window title) and relative row routes (a bare rowRoute naming a level below → <c>./…</c>).</summary>
public class NavigationInDepthTests
{
    private static readonly Dictionary<string, object?> None = new();

    private static string FixtureSpecs()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, "backend", "shared", "core", "src", "test", "resources",
                "navigation-in-depth", "specs", "ui");
            if (Directory.Exists(candidate)) return candidate;
            candidate = Path.Combine(dir.FullName, "shared", "core", "src", "test", "resources",
                "navigation-in-depth", "specs", "ui");
            if (Directory.Exists(candidate)) return candidate;
        }
        throw new DirectoryNotFoundException("navigation-in-depth fixture not found");
    }

    private static JsonNode Load(string route)
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(Form).Assembly), specsDir: FixtureSpecs());
        var increment = handler.Handle(new RunActionRqDto { Route = route, ConsumedRoute = "_empty", ActionId = "" });
        return JsonNode.Parse(JsonSerializer.Serialize(increment, new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;
    }

    private static JsonNode? RouteParamsOf(JsonNode wire) =>
        wire["fragments"]!.AsArray().Select(f => f?["data"]?["_routeParams"]).FirstOrDefault(p => p is not null);

    private static List<string> RowRoutesOf(JsonNode wire)
    {
        var found = new List<string>();
        void Walk(JsonNode? node)
        {
            switch (node)
            {
                case JsonObject o:
                    foreach (var (k, v) in o)
                    {
                        if (k == "rowRoute" && v is JsonValue s) found.Add(s.GetValue<string>());
                        else Walk(v);
                    }
                    break;
                case JsonArray a:
                    foreach (var v in a) Walk(v);
                    break;
            }
        }
        Walk(wire);
        return found;
    }

    [Fact]
    public void Routes_yaml_carries_display()
    {
        var routes = new RouteRegistry(FixtureSpecs());
        Assert.Equal("page", routes.Match("nid/customers/acme/orders")!.Entry.Display);
        Assert.Null(routes.Match("nid/customers/acme")!.Entry.Display);
    }

    [Fact]
    public void A_deep_page_carries_the_path_parameters_of_every_level()
    {
        var p = RouteParamsOf(Load("/nid/customers/acme/orders/1234/lines/3"))!;
        Assert.Equal("acme", p["customerId"]!.GetValue<string>());
        Assert.Equal("1234", p["orderId"]!.GetValue<string>());
        Assert.Equal("3", p["lineId"]!.GetValue<string>());
    }

    [Fact]
    public void The_window_is_named_from_the_route_scope()
    {
        var wire = Load("/nid/customers/acme/orders/1234");
        Assert.Contains(wire["commands"]!.AsArray(),
            c => c?["type"]?.GetValue<string>() == "SetWindowTitle" && c["data"]?.GetValue<string>() == "Order 1234");
    }

    [Fact]
    public void A_route_without_parameters_carries_no_route_scope() =>
        Assert.Null(RouteParamsOf(Load("/nid/customers")));

    [Fact]
    public void A_bare_row_route_that_names_a_level_below_becomes_relative()
    {
        Assert.Equal(["./orders/${row.id}"], RowRoutesOf(Load("/nid/customers/acme")));
        Assert.Equal(["./lines/${row.id}", "products/${row.id}"], RowRoutesOf(Load("/nid/customers/acme/orders/1234")));
        Assert.Equal(["nid/customers/${row.id}"], RowRoutesOf(Load("/nid/customers")));
        Assert.Equal(["./${row.id}"], RowRoutesOf(Load("/nid/customers/acme/orders")));
    }

    [Fact]
    public void A_page_child_is_not_a_tab_and_is_not_rendered_by_the_master()
    {
        var routes = new RouteRegistry(Path.Combine(Path.GetTempPath(), "mateu-nid-" + Guid.NewGuid().ToString("N")),
        [
            new RouteEntry("customers/:customerId", null, typeof(NidMaster).FullName, None, None,
                Children:
                [
                    RouteEntry.Of("notes", "x.Notes"),
                    RouteEntry.Of("shipments", "x.Shipments") with
                    {
                        Display = "page",
                        Children = [RouteEntry.Of(":shipmentId", "x.Shipment")],
                    },
                ]),
        ]);
        var registry = new MateuRegistry(typeof(NavigationInDepthTests).Assembly);
        using var _ = RoutedTabs.Begin("/customers/7", [], routes, registry);
        Assert.Equal(["/customers/7/notes"], RoutedTabs.VisibleChildrenOf(routes, "/customers/7").Select(c => c.Path));
        Assert.NotNull(RoutedTabs.PendingAppAncestor(routes, registry, "/customers/7/notes", "_empty"));
        Assert.Null(RoutedTabs.PendingAppAncestor(routes, registry, "/customers/7/shipments", "_empty"));
        Assert.Null(RoutedTabs.PendingAppAncestor(routes, registry, "/customers/7/shipments/9", "_empty"));
        var scope = RoutedTabs.RouteParamsOf(routes, "/customers/7/shipments/9");
        Assert.Equal("7", scope["customerId"]);
        Assert.Equal("9", scope["shipmentId"]);
    }

    // ── phase 2: the trail ───────────────────────────────────────────────────────────────────

    private static JsonNode? TrailOf(JsonNode wire) =>
        wire["fragments"]!.AsArray().Select(f => f?["data"]?["_trail"]).FirstOrDefault(p => p is not null);

    private static List<string> Crumbs(JsonNode trail) =>
        trail.AsArray().Select(l => $"{l!["route"]} | {l["label"]?.GetValue<string>() ?? "<none>"} | {l["kind"]}").ToList();

    [Fact]
    public void A_deep_page_carries_the_trail_of_every_level()
    {
        Assert.Equal(
        [
            "/nid/customers | Customers | collection",
            // `${data.customer.name}` is not cheap on a deep link: the client fills it
            "/nid/customers/acme | <none> | record",
            "/nid/customers/acme/orders | Orders of acme | collection",
            "/nid/customers/acme/orders/1234 | Order 1234 | record",
            // the route's own title wins over its layout's
            "/nid/customers/acme/orders/1234/lines/3 | Line 3 of 1234 | record",
        ], Crumbs(TrailOf(Load("/nid/customers/acme/orders/1234/lines/3"))!));
    }

    [Fact]
    public void A_top_level_route_carries_no_trail() =>
        Assert.Null(TrailOf(Load("/nid/customers")));

    [Fact]
    public void Routes_yaml_carries_title_and_kind()
    {
        var routes = new RouteRegistry(FixtureSpecs());
        var customer = routes.Match("nid/customers/acme")!.Entry;
        Assert.Equal("${data.customer.name}", customer.Title);
        Assert.Equal("record", customer.LevelKindOrInferred());
        Assert.Equal("collection", routes.Match("nid/customers")!.Entry.LevelKindOrInferred());
        Assert.Equal("collection", (RouteEntry.Of("x/:id", null) with { Kind = "Collection" }).LevelKindOrInferred());
    }

    [Fact]
    public void A_label_is_filled_only_from_the_route_scope()
    {
        Assert.Equal("Order 7", SyncHandler.TrailLabel("Order ${route.orderId}", new Dictionary<string, object?> { ["orderId"] = "7" }));
        Assert.Equal("1-2", SyncHandler.TrailLabel("${ route.a }-${route.b}", new Dictionary<string, object?> { ["a"] = "1", ["b"] = "2" }));
        Assert.Null(SyncHandler.TrailLabel("${data.customer.name}", None));
        Assert.Null(SyncHandler.TrailLabel("Order ${route.missing}", None));
        Assert.Equal("Orders", SyncHandler.TrailLabel("Orders", None));
        Assert.Null(SyncHandler.TrailLabel("  ", None));
        Assert.Equal("Sales orders", SyncHandler.SegmentLabel("a/sales-orders"));
        Assert.Null(SyncHandler.SegmentLabel("a/:id"));
    }

    [Fact]
    public void A_view_model_declares_its_level_kind()
    {
        var dir = Path.Combine(Path.GetTempPath(), "mateu-trail-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            File.WriteAllText(Path.Combine(dir, "routes.yaml"), $"""
                routes:
                  - route: lvl/items
                    viewModel: {typeof(TrailLevelItems).FullName}
                    children:
                      - route: ":id"
                        viewModel: {typeof(TrailLevelItem).FullName}
                """);
            var handler = new SyncHandler(new MateuRegistry(typeof(NavigationInDepthTests).Assembly), specsDir: dir);
            var increment = handler.Handle(new RunActionRqDto { Route = "/lvl/items/9", ConsumedRoute = "_empty", ActionId = "" });
            var wire = JsonNode.Parse(JsonSerializer.Serialize(increment, new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;
            Assert.Equal(["/lvl/items | Items | record", "/lvl/items/9 | Item | record"], Crumbs(TrailOf(wire)!));
        }
        finally
        {
            Directory.Delete(dir, true);
        }
    }

    [Fact]
    public void A_proxied_url_reads_the_route_scope_and_a_route_value_never_chooses_the_origin()
    {
        var route = new Dictionary<string, object?> { ["customerId"] = "a b", ["host"] = "https://evil" };
        Assert.Equal("https://api.example.com/customers/a%20b/orders?from=0",
            UrlTemplate.Interpolate("https://api.example.com/customers/${route.customerId}/orders?from=${route.orderId ?? 0}",
                expr => UrlTemplate.ValueOf(expr, None, route, _ => null)));
        Assert.Throws<ArgumentException>(() =>
            UrlTemplate.Interpolate("${route.host}/x", expr => UrlTemplate.ValueOf(expr, None, route, _ => null)));
    }
}

[App("Nid master", Variant = AppVariant.Tabs)]
public class NidMaster
{
    public string? CustomerId { get; set; }
}

[Title("Items")]
[Level(LevelKind.Record)]
public class TrailLevelItems
{
    public string? Note { get; set; }
}

[Title("Item")]
public class TrailLevelItem
{
    public string? Id { get; set; }

    [Fact]
    public void A_general_overview_that_is_a_level_gives_its_records_to_the_trail_and_draws_no_switcher()
    {
        // phase 5 (design/navigation-in-depth.md §8): the breadcrumb's switcher replaces the page's own
        var dir = Path.Combine(Path.GetTempPath(), "mateu-nidgo-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(dir, "routes.yaml"), """
            type: Routes
            routes:
              - route: nidgo/units
                title: Units
                kind: collection
                children:
                  - route: overview
                    viewModel: Mateu.Tests.RequisitionOverview
                    display: page
                    kind: record
            """);
        try
        {
            var handler = new SyncHandler(new MateuRegistry(typeof(RequisitionOverview).Assembly), specsDir: dir);
            var increment = handler.Handle(new RunActionRqDto
            {
                Route = "/nidgo/units/overview?record=r2", ConsumedRoute = "_empty", ActionId = "",
            });
            var wire = JsonNode.Parse(JsonSerializer.Serialize(increment, new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;
            var trail = wire["fragments"]!.AsArray().Select(f => f?["data"]?["_trail"]).First(t => t is not null)!.AsArray();
            var level = trail[^1]!;
            Assert.Equal("/nidgo/units/overview", level["route"]!.GetValue<string>());
            var siblings = level["siblings"]!.AsArray()
                .Select(s => s!["route"]!.GetValue<string>() + " | " + s["label"]!.GetValue<string>()).ToList();
            Assert.Equal(["/nidgo/units/overview?record=r1 | Requisition 204", "/nidgo/units/overview?record=r2 | Requisition 205"], siblings);
            var text = wire.ToJsonString();
            Assert.DoesNotContain("\"fieldId\":\"record\"", text);
            Assert.Contains("Vision Services", text);
        }
        finally
        {
            Directory.Delete(dir, true);
        }
    }
}
