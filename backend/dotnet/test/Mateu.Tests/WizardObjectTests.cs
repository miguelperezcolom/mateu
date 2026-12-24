using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class WoAddress
{
    public string? Street { get; set; }
    public string? City { get; set; }
}

[UI("wo-wizard")]
public class WoWizard : Wizard
{
    [Step(1)] public WoAddress Address { get; set; } = new() { Street = "Sol", City = "Palma" };
    [Step(2)] public string? Note { get; set; }
    public override Message Complete() => new("done");
}

public class WoRow { public string? Name { get; set; } }

[UI("wo-page")]
public class WoPage
{
    [DetailForm] public List<WoRow> Rows { get; set; } = [];
}

/// <summary>An object in a step of a wizard is the form of its fields, as in any other page: what its inputs read is in
/// the answer's state under the names they have (address-city), and what is typed in them reaches the object.</summary>
public class WizardObjectTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static JsonObject Ask(string route, Type type, string action, JsonObject state)
    {
        var fragment = new SyncHandler(new MateuRegistry(typeof(WoWizard).Assembly)).Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route, ActionId = action, ServerSideType = type.FullName,
            ComponentState = state.ToDictionary(kv => kv.Key, kv => (object?)JsonSerializer.SerializeToElement(kv.Value)),
        }).Fragments.FirstOrDefault();
        return new JsonObject
        {
            ["state"] = JsonSerializer.SerializeToNode(fragment?.State, Web), ["drawn"] = JsonSerializer.Serialize(fragment?.Component, Web),
        };
    }

    [Fact]
    public void Its_fields_are_drawn_filled_and_what_is_typed_reaches_it()
    {
        var first = Ask("wo-wizard", typeof(WoWizard), "", []);
        Assert.Contains("\"fieldId\":\"address-city\"", (string)first["drawn"]!);
        Assert.DoesNotContain("\"fieldId\":\"address\"", (string)first["drawn"]!);
        var state = first["state"]!.DeepClone().AsObject();
        Assert.Equal(("Palma", "Sol"), ((string)state["address-city"]!, (string)state["address"]!["street"]!));
        state["address-city"] = "Inca";
        var typed = Ask("wo-wizard", typeof(WoWizard), "next", state)["state"]!.DeepClone().AsObject();
        var back = Ask("wo-wizard", typeof(WoWizard), "back", typed)["state"]!;
        Assert.Equal(("Inca", "Sol"), ((string)back["address-city"]!, (string)back["address-street"]!));
    }

    [Fact]
    public void Selecting_a_row_does_not_say_the_rows_back()
    {
        // what is typed in a cell while the answer is on its way is newer than the rows of the request
        var row = new JsonObject { ["_rowNumber"] = 0, ["name"] = "a" };
        var state = Ask("wo-page", typeof(WoPage), "rows_selected", new JsonObject
        {
            ["rows"] = new JsonArray(row), ["rows_selected_items"] = new JsonArray(row.DeepClone()),
        })["state"];
        Assert.Null((state as JsonObject)?["rows"]);
        Assert.Equal("a", (string)state!["rows-name"]!);
    }
}
