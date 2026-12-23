using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public record TextHeld { public string Open { get; init; } = "SAID"; [EyesOnly(Roles = ["boss"])] public string Own { get; init; } = "HUSH-in"; }
public record TextNamed : TextHeld { public override string ToString() => "NAMED"; }

[UI("text-wizard"), WizardLayout("accumulative")]
public class TextWizard : Wizard
{
    [Step(1)] public string Name { get; set; } = "NAME";
    [Step(1), EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "HUSH-7";
    [Step(1)] public TextHeld Held { get; set; } = new();
    [Step(1)] public TextNamed Named { get; set; } = new();
    [Step(2)] public string Two { get; set; } = "TWO";
    public override Message Complete() => new("done");
}

[UI("text-page")]
public class TextPage
{
    [HeaderBadge] public TextHeld Badge { get; set; } = new();
    [Kpi("Figure")] public TextHeld Figure { get; set; } = new();
    [Mateu.Uidl.Timestamp("At")] public TextHeld At { get; set; } = new();
    public Grid Grid { get; set; } = new() { Rows = [new TextHeld()] };
}

/// <summary>What the caller may not read is not in a text either: the recap of a wizard, a badge, a key figure, the
/// timestamp of a page, a grid a page fills by hand.</summary>
public sealed class ValuesAsTextTests
{
    private static string Ask(string role, Type type, string route, string action, Dictionary<string, object?> state) =>
        JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(typeof(TextPage).Assembly), identity: () => new Identity(Roles: [role])).Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route, InitiatorComponentId = "x", ServerSideType = type.FullName, ActionId = action,
            ComponentState = JsonSerializer.Deserialize<Dictionary<string, object?>>(JsonSerializer.Serialize(state))!, Parameters = [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web));

    [Fact]
    public void The_recap_of_a_wizard() =>
        Check(typeof(TextWizard), "/text-wizard", "next", new() { ["__step"] = 1, ["name"] = "NAME" }, "NAME", "NAMED", "Previous answers");

    [Fact]
    public void The_header_of_a_page_and_a_grid_filled_by_hand() => Check(typeof(TextPage), "/text-page", "", [], "SAID");

    private static void Check(Type type, string route, string action, Dictionary<string, object?> state, params string[] shown)
    {
        var (staff, boss) = (Ask("staff", type, route, action, state), Ask("boss", type, route, action, state));
        Assert.DoesNotContain("HUSH", staff);
        Assert.Contains("HUSH", boss);
        foreach (var text in shown) Assert.Contains(text, staff);
    }
}
