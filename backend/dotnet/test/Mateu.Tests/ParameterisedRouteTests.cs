using System.Text.Json;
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
}
