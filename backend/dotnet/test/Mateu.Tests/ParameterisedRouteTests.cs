using System.Reflection;
using System.Reflection.Emit;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("/param-things/:thingId")]
[Title("Thing")]
public class ParamThingPage
{
    public string? ThingId { get; set; }
    public string Name { get; set; } = "unnamed";

    [Button]
    public Message Ping() => Message.Success("pinged " + ThingId);
}

[UI("/param-cust/:parent/orders")]
[Title("Orders")]
public class ParamOrders : Crud<ParamOrder>
{
    public string? Parent { get; set; }
    public override IEnumerable<ParamOrder> Fetch(string? search) => [new() { Id = "o1", Name = "of " + Parent }];
    public override ParamOrder View(string id) => new() { Id = id, Name = "of " + Parent };
    public override void Save(ParamOrder entity) { }
}

public class ParamOrder
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
}

public class ParamBill
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Note { get; set; }
}

public abstract class ParamBillStore : Crud<ParamBill>
{
    public static readonly List<(string Id, string Name, string? Note)> Saved = [];
    public override IEnumerable<ParamBill> Fetch(string? search) => [new() { Id = "b1", Name = "One", Note = "kept" }];
    public override void Save(ParamBill entity) => Saved.Add((entity.Id, entity.Name, entity.Note));
}

[UI("/param-owners/:id/bills")]
public class ParamOwnerBills : ParamBillStore
{
    public string? Id { get; set; }
}

public class ParamNoFilters;

[UI("/param-owners/:parent/notes")]
public class ParamOwnerNotes : Listing<ParamNoFilters, ParamBill>
{
    public string? Parent { get; set; }
    public override ListingData<ParamBill> Search(SearchRequest request) =>
        ListingData<ParamBill>.From([new ParamBill { Id = "n1", Name = "of " + Parent }]);
}

[UI("/param-owners/:parent/cards")]
public class ParamOwnerCards : IListing<ParamBill>
{
    public string? Parent { get; set; }
    public ListingData<ParamBill> Search(SearchRequest request) =>
        ListingData<ParamBill>.From([new ParamBill { Id = "n1", Name = "of " + Parent }]);
}

[UI("/param-owners/:number/codes")]
public class ParamOwnerCodes : IListing<ParamBill>
{
    public int Number { get; set; }
    public ListingData<ParamBill> Search(SearchRequest request) =>
        ListingData<ParamBill>.From([new ParamBill { Id = "n1", Name = "of " + Number }]);
}

[UI("/param-bills")]
public class ParamBills : ParamBillStore;

[UI("/param-bills/:id")]
public class ParamBillPage
{
    public string Id { get; set; } = "";
    public string? Note { get; set; } = "default";

    [Button]
    public Message Keep() => Message.Success($"note {Note ?? "none"}");
}

[UI("/param-hosts/:parent")]
public class ParamHost
{
    [ReadOnly] public string? Parent { get; set; }
    [Subresource] public ParamOwnerNotes? Notes { get; set; }
}

/// <summary>A <c>:parameter</c> in a [UI] route (Java: @UI("/things/:id")): the route answers, and the
/// view gets the value.</summary>
public class ParameterisedRouteTests
{
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(ParameterisedRouteTests).Assembly));

    private static string Run(string route, string action = "", string? type = null, string consumed = "_empty") =>
        JsonSerializer.Serialize(Handler.Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = consumed, ServerSideType = type, ActionId = action,
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web));

    [Theory]
    [InlineData("_empty")]
    [InlineData("")]
    public void The_route_answers_and_the_view_gets_the_value(string consumed)
    {
        var json = Run("/param-things/7", consumed: consumed);
        Assert.DoesNotContain("Route not found", json);
        Assert.Contains("\"thingId\":\"7\"", json);
    }

    [Fact]
    public void Its_actions_see_the_value()
    {
        var json = Run("/param-things/7", "ping", typeof(ParamThingPage).FullName, "/");
        Assert.Contains("pinged 7", json);
    }

    [Fact]
    public void A_crud_below_a_parameter_lists_for_it()
    {
        var page = Run("/param-cust/42/orders");
        Assert.DoesNotContain("Route not found", page);
        var rows = Run("/param-cust/42/orders", "search", typeof(ParamOrders).FullName, "/param-cust/42/orders");
        Assert.Contains("of 42", rows);
    }

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static RunActionRqDto Request(string route, Type? type, string action, object? state) =>
        JsonSerializer.Deserialize<RunActionRqDto>(JsonSerializer.Serialize(new
        {
            route, consumedRoute = "/", serverSideType = type?.FullName, actionId = action, initiatorComponentId = "c",
            componentState = state ?? new { },
        }, Web), Web)!;

    private static JsonNode Ask(string route, Type? type = null, string action = "", object? state = null) =>
        JsonSerializer.SerializeToNode(Handler.Handle(Request(route, type, action, state)), Web)!;

    private static List<string> Navigated(JsonNode answer) => answer["commands"]!.AsArray()
        .Where(c => $"{c!["type"]}" == "NavigateTo").Select(c => $"{c!["data"]}").ToList();

    private static string Served(JsonNode answer) => $"{answer["fragments"]![0]!["component"]!["serverSideType"]}";

    [Fact]
    public async Task The_view_gets_the_value_over_http_too()
    {
        var page = await Handler.HandleAsync(Request("/param-things/7", null, "", null));
        Assert.Contains("\"thingId\":\"7\"", JsonSerializer.Serialize(page, Web));
        var pinged = await Handler.HandleAsync(Request("/param-things/7", typeof(ParamThingPage), "ping", null));
        Assert.Contains("pinged 7", JsonSerializer.Serialize(pinged, Web));
    }

    [Theory]
    [InlineData(null)]
    [InlineData(typeof(ParamOwnerBills))]
    public void A_save_below_a_parameter_updates_the_record_of_its_route(Type? sentAs)
    {
        ParamBillStore.Saved.Clear();
        var answer = Ask("/param-owners/42/bills/b1/edit", sentAs, "save", new { name = "Two" });
        Assert.Equal([("b1", "Two", "kept")], ParamBillStore.Saved);
        Assert.Equal(["/param-owners/42/bills"], Navigated(answer));
    }

    [Theory]
    [InlineData("edit", "/param-owners/42/bills/b1/edit")]
    [InlineData("cancel-view", "/param-owners/42/bills")]
    public void A_crud_below_a_parameter_moves_within_it(string action, string target) =>
        Assert.Equal([target], Navigated(Ask("/param-owners/42/bills/b1", typeof(ParamOwnerBills), action)));

    [Fact]
    public void The_parameter_of_the_list_is_not_the_id_of_a_new_record()
    {
        ParamBillStore.Saved.Clear();
        // this store gives the record no id
        Record.Exception(() => Ask("/param-owners/42/bills/new", null, "create", new { name = "New", id = (string?)null }));
        Assert.Equal([("", "New", null)], ParamBillStore.Saved);
    }

    [Theory]
    [InlineData("notes", null)]
    [InlineData("notes", typeof(ParamOwnerNotes))]
    [InlineData("codes", typeof(ParamOwnerCodes))]
    [InlineData("cards", null)]
    [InlineData("cards", typeof(ParamOwnerCards))]
    public void A_listing_gets_the_parameter(string list, Type? sentAs) =>
        Assert.Contains("of 42", Ask($"/param-owners/42/{list}", sentAs, "search").ToJsonString());

    [Fact]
    public void The_screens_of_a_crud_are_its_own()
    {
        Assert.Equal(typeof(ParamBillPage).FullName, Served(Ask("/param-bills/7")));
        Assert.Equal(typeof(ParamBills).FullName, Served(Ask("/param-bills/new")));
        Assert.Equal(typeof(ParamBills).FullName, Served(Ask("/param-bills/b1/edit")));
    }

    [Fact]
    public void The_address_says_whose_list_a_page_embeds()
    {
        var answer = Ask("/param-hosts/7", typeof(ParamHost), "", new { parent = "8" });
        Assert.Equal("7", $"{answer["fragments"]![0]!["state"]!["parent"]}");
    }

    /// <summary>Views in an assembly of their own: these routes would answer other tests' ones.</summary>
    private static MateuRegistry Routed(string root, string mount, params string[] routes)
    {
        var name = "Routes" + Guid.NewGuid().ToString("N");
        var module = AssemblyBuilder.DefineDynamicAssembly(new AssemblyName(name), AssemblyBuilderAccess.Run).DefineDynamicModule(name);
        void Define(string type, params (Type Attribute, string Value)[] attributes)
        {
            var built = module.DefineType(type, TypeAttributes.Public | TypeAttributes.Class);
            foreach (var (attribute, value) in attributes)
                built.SetCustomAttribute(new CustomAttributeBuilder(attribute.GetConstructor([typeof(string)])!, [value]));
            built.CreateType();
        }
        Define("Desk", (typeof(AppAttribute), "Desk"), (typeof(UIAttribute), mount));
        foreach (var route in routes) Define(route, (typeof(UIAttribute), route));
        Define(root, (typeof(AppAttribute), root)); // the last app is the root one
        return new MateuRegistry(module.Assembly);
    }

    [Fact]
    public void The_root_is_not_a_parameter()
    {
        var registry = Routed("Root", "/desk", "/:slug");
        foreach (var root in new[] { "", "/", "_empty" }) Assert.Equal("Root", registry.Resolve(null, root)!.Name);
        Assert.Equal("/:slug", registry.Resolve(null, "about")!.Name);
    }

    [Fact]
    public void A_page_a_mount_serves_by_name_wins()
    {
        var registry = Routed("Root", "/desk", "/bills", "/:area/:page");
        Assert.Equal("/bills", registry.Resolve(null, "/desk/bills")!.Name);
        Assert.Equal("/:area/:page", registry.Resolve(null, "/desk/other")!.Name);
    }
}
