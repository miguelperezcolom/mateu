using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("required-signup")]
public class RequiredSignup : Wizard
{
    public static readonly List<string> Calls = [];
    [Step(1), Required] public string Name { get; set; } = "";
    [Step(1)] public string Nickname { get; set; } = "";
    [Step(1), Required, ReadOnly] public string Code { get; set; } = "";
    [Step(2), Required] public string Plan { get; set; } = "";

    public override Message Complete()
    {
        Calls.Add($"complete {Name}/{Plan}");
        return new Message("done");
    }
}

/// <summary>A wizard step is left forward only with its required fields filled in. The browser
/// checks them first (Next is validationRequired); the server checks them again — the browser is
/// neither trusted nor the only client (Java's WizardActionDispatcher.requiredMissing → "Fill in
/// the required fields: …"). Back requires nothing.</summary>
public class WizardRequiredTests
{
    private static JsonElement El(string raw) => JsonDocument.Parse(raw).RootElement;

    private static UIIncrementDto Run(string action, Dictionary<string, object?> state)
    {
        RequiredSignup.Calls.Clear();
        return new SyncHandler(new MateuRegistry(typeof(RequiredSignup).Assembly)).Handle(new RunActionRqDto
        {
            Route = "required-signup", ConsumedRoute = "required-signup", ActionId = action,
            ServerSideType = typeof(RequiredSignup).FullName, ComponentState = state,
        });
    }

    private static List<string> Texts(UIIncrementDto increment) => increment.Messages.Select(m => m.Text).ToList();

    private static int? StepOf(UIIncrementDto increment) =>
        JsonSerializer.SerializeToNode(increment.Fragments.FirstOrDefault()?.State)?["__step"]?.GetValue<int>();

    [Fact]
    public void Next_with_a_required_field_empty_stays_and_names_it()
    {
        var answer = Run("next", new() { ["__step"] = El("1"), ["name"] = El("\"  \"") });
        Assert.Equal(["Fill in the required fields: Name"], Texts(answer));
        Assert.NotEqual(2, StepOf(answer));
    }

    [Fact]
    public void Next_with_them_filled_in_moves_on()
    {
        // the read-only required field asks for nothing: the user cannot fill it in
        var answer = Run("next", new() { ["__step"] = El("1"), ["name"] = El("\"Ada\"") });
        Assert.Empty(Texts(answer));
        Assert.Equal(2, StepOf(answer));
    }

    [Fact]
    public void The_last_Next_does_not_complete_over_an_empty_required_field()
    {
        var answer = Run("next", new() { ["__step"] = El("2"), ["name"] = El("\"Ada\""), ["plan"] = El("\"\"") });
        Assert.Equal(["Fill in the required fields: Plan"], Texts(answer));
        Assert.Empty(RequiredSignup.Calls);
        Run("next", new() { ["__step"] = El("2"), ["name"] = El("\"Ada\""), ["plan"] = El("\"pro\"") });
        Assert.Equal(["complete Ada/pro"], RequiredSignup.Calls);
    }

    [Fact]
    public void Back_requires_nothing()
    {
        var answer = Run("back", new() { ["__step"] = El("2"), ["name"] = El("\"Ada\""), ["plan"] = El("\"\"") });
        Assert.Empty(Texts(answer));
        Assert.Equal(1, StepOf(answer));
    }
}
