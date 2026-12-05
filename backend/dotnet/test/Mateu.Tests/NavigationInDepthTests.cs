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
