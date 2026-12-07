using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

// [WizardLayout] (Java's @WizardLayout(WizardLayoutMode.ACCORDION | ACCUMULATIVE)): the wizard's
// steps as accordion panels, or the current step under a recap of the completed ones. Mirrors
// Java's WizardSyncTest layout variants.

[UI("wl-accordion"), Title("Accordion wizard"), WizardLayout("accordion")]
public class WlAccordionWizard : Wizard
{
    [Step(1)] public string? First { get; set; } = "one";
    [Step(2)] public string? Second { get; set; } = "two";
    [Step(3), PlainText] public string? Recap { get; set; } = "done";

    public override string? CompletionActionLabel => "Complete";
    public override Message Complete() => new("done");
}

[UI("wl-accumulative"), Title("Accumulative wizard"), WizardLayout("accumulative")]
public class WlAccumulativeWizard : Wizard
{
    [Step(1)] public string? First { get; set; }
    [Step(2)] public string? Second { get; set; }
    [Step(3)] public bool Agreed { get; set; }
    [Step(4), PlainText] public string? Recap { get; set; } = "done";

    public override string? CompletionActionLabel => "Complete";
    public override Message Complete() => new("done");

    // branching: the second step only applies when the first answer asks for it
    public override bool StepApplies(int step) => step != 2 || First == "more";

    public override string? StepTitle(int step) => step switch
    {
        1 => "One",
        2 => "Two",
        3 => "Three",
        _ => null,
    };
}

public class WizardLayoutTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static UIIncrementDto Run(Type wizard, string route, string? actionId, Dictionary<string, object?> state) =>
        new SyncHandler(new MateuRegistry(typeof(WlAccordionWizard).Assembly)).Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route, ActionId = actionId,
            ServerSideType = wizard.FullName, InitiatorComponentId = "ux_main",
            ComponentState = state, Parameters = [],
        });

    private static Dictionary<string, object?> At(int step, params (string Key, object? Value)[] values)
    {
        var state = new Dictionary<string, object?> { ["__step"] = JsonDocument.Parse(step.ToString()).RootElement.Clone() };
        foreach (var (k, v) in values) state[k] = v;
        return state;
    }

    private static IEnumerable<JsonObject> Objects(JsonNode? node)
    {
        switch (node)
        {
            case JsonObject o:
                yield return o;
                foreach (var (_, v) in o)
                    foreach (var x in Objects(v)) yield return x;
                break;
            case JsonArray a:
                foreach (var v in a)
                    foreach (var x in Objects(v)) yield return x;
                break;
        }
    }

    private static List<JsonObject> All(UIIncrementDto inc) =>
        Objects(JsonNode.Parse(JsonSerializer.Serialize(inc, Json))).ToList();

    private static List<JsonObject> Metadata(UIIncrementDto inc, string type) =>
        All(inc).Where(o => o["metadata"] is JsonObject m && (string?)m["type"] == type).ToList();

    private static List<string?> Texts(UIIncrementDto inc) =>
        All(inc).Where(o => (string?)o["type"] == "Text").Select(o => (string?)o["text"]).ToList();

    [Fact]
    public void An_accordion_wizard_renders_one_panel_per_step_with_only_the_current_one_active()
    {
        var inc = Run(typeof(WlAccordionWizard), "/wl-accordion", null, []);

        Assert.Single(Metadata(inc, "AccordionLayout"));
        var panels = Metadata(inc, "AccordionPanel").Select(o => o["metadata"]!).ToList();
        Assert.Equal(3, panels.Count);
        Assert.True((bool?)panels[0]["active"] ?? false);
        Assert.False((bool?)panels[0]["disabled"] ?? false);
        Assert.False((bool?)panels[1]["active"] ?? false);
        Assert.True((bool?)panels[1]["disabled"] ?? false);
        Assert.True((bool?)panels[2]["disabled"] ?? false);
        // an upcoming step renders no form: its blank fields must not pollute the state
        var fieldIds = All(inc).Where(o => (string?)o["type"] == "FormField").Select(o => (string?)o["fieldId"]).ToList();
        Assert.Equal(["first"], fieldIds);
    }

    [Fact]
    public void A_completed_accordion_step_is_collapsed_and_read_only()
    {
        var inc = Run(typeof(WlAccordionWizard), "/wl-accordion", "next", At(1, ("first", "uno")));

        var panels = Metadata(inc, "AccordionPanel").Select(o => o["metadata"]!).ToList();
        Assert.False((bool?)panels[0]["active"] ?? false);
        Assert.False((bool?)panels[0]["disabled"] ?? false);
        Assert.True((bool?)panels[1]["active"] ?? false);
        var fields = All(inc).Where(o => (string?)o["type"] == "FormField").ToList();
        Assert.True((bool?)fields.Single(f => (string?)f["fieldId"] == "first")["readOnly"] ?? false);
        Assert.False((bool?)fields.Single(f => (string?)f["fieldId"] == "second")["readOnly"] ?? false);
    }

    [Fact]
    public void An_accumulative_wizard_shows_a_previous_answers_recap_once_a_step_is_completed()
    {
        var first = Run(typeof(WlAccumulativeWizard), "/wl-accumulative", null, []);
        Assert.DoesNotContain("Previous answers", Texts(first));

        // "uno" does not ask for step 2, so Next goes to step 3 and the recap shows step 1 only
        var third = Run(typeof(WlAccumulativeWizard), "/wl-accumulative", "next", At(1, ("first", "uno")));
        var texts = Texts(third);
        Assert.Contains("Previous answers", texts);
        Assert.Contains("One", texts);
        Assert.Contains("First:", texts);
        Assert.Contains("uno", texts);
        Assert.DoesNotContain("Two", texts);
    }

    [Fact]
    public void The_recap_leaves_out_steps_that_do_not_apply_and_values_left_blank()
    {
        // at step 3 with "uno": step 2 does not apply, so its stale answer is not recapped
        var inc = Run(typeof(WlAccumulativeWizard), "/wl-accumulative", null,
            At(3, ("first", "uno"), ("second", "stale")));
        var texts = Texts(inc);
        Assert.Contains("uno", texts);
        Assert.DoesNotContain("stale", texts);

        // nothing answered yet → no recap card at all
        var empty = Run(typeof(WlAccumulativeWizard), "/wl-accumulative", null, At(3, ("first", ""), ("second", "")));
        Assert.DoesNotContain("Previous answers", Texts(empty));
    }

    [Fact]
    public void The_recap_writes_values_as_Java_does()
    {
        Assert.Equal("true", ReflectionMapper.AnswerText(true));
        Assert.Equal("2.0", ReflectionMapper.AnswerText(2.0));
        Assert.Equal("2.5", ReflectionMapper.AnswerText(2.5));
        Assert.Equal("3", ReflectionMapper.AnswerText(3));
        Assert.Null(ReflectionMapper.AnswerText(null));
    }

    [Fact]
    public void An_unknown_layout_is_refused()
    {
        Assert.Throws<ArgumentException>(() => new WizardLayoutAttribute("carousel"));
        Assert.Equal("accordion", new WizardLayoutAttribute("ACCORDION").Mode);
    }
}
