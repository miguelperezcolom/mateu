using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public record WizHeld
{
    public string Open { get; set; } = "";
    public string Own { get; set; } = "own-new";
    public string Fixed { get; set; } = "fixed-new";
}

public record WizNamed
{
    public string Open { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "own-7";
    public override string ToString() => "Named n7";
}

public record WizCodedHeld
{
    public string Open { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "own-new";
    [ReadOnlyUnless(Roles = ["boss"])] public string Fixed { get; set; } = "fixed-new";
}

[UI("w-files-steps")]
public class WizFiled : Wizard
{
    [Step(1)] public string Name { get; set; } = "one";
    [Step(1)] public string Mark { get; set; } = "mark-7";
    [Step(1)] public WizHeld Held { get; set; } = new() { Open = "o7", Own = "own-7", Fixed = "fixed-7" };
    [Step(1)] public WizNamed Named { get; set; } = new();
    [Step(2)] public string More { get; set; } = "more";
    public override Message Complete() => new($"finished {Mark}|{Held.Open}/{Held.Own}/{Held.Fixed}.");
}

[UI("w-files-accumulative"), WizardLayout("accumulative")]
public class WizFiledSoFar : WizFiled;

[UI("w-code-steps")]
public class WizCoded : Wizard
{
    [Step(1)] public string Name { get; set; } = "one";
    [Step(1), EyesOnly(Roles = ["boss"])] public string Mark { get; set; } = "mark-7";
    [Step(1)] public WizCodedHeld Held { get; set; } = new() { Open = "o7", Own = "own-7", Fixed = "fixed-7" };
    [Step(1)] public WizNamed Named { get; set; } = new();
    [Step(2)] public string More { get; set; } = "more";
    public override Message Complete() => new($"finished {Mark}|{Held.Open}/{Held.Own}/{Held.Fixed}.");
}

[UI("w-code-accumulative"), WizardLayout("accumulative")]
public class WizCodedSoFar : WizCoded;

/// <summary>The <c>wizard</c> cases of conformance/who-sees-what/places.json: a wizard keeps what its page put in it and
/// its user is not shown or may not change, and no answer says it.</summary>
public sealed class WizardKeepsWhatIsHiddenTests
{
    private static readonly JsonObject Table = Read();

    private static JsonObject Read()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (!Directory.Exists(Path.Combine(dir!.FullName, "conformance"))) dir = dir.Parent;
        return JsonNode.Parse(File.ReadAllText(Path.Combine(dir.FullName, "conformance", "who-sees-what", "places.json")))!["wizard"]!.AsObject();
    }

    public static IEnumerable<object[]> Cases() =>
        from type in new[] { typeof(WizFiled), typeof(WizFiledSoFar), typeof(WizCoded), typeof(WizCodedSoFar) }
        from role in new[] { "staff", "boss" }
        from one in Table["cases"]!.AsArray()
        where role == "staff" || one!["forged"] is null
        select new object[] { type, role, $"{one!["case"]}" };

    [Theory, MemberData(nameof(Cases))]
    public void A_wizard_keeps_what_its_user_is_not_shown(Type type, string role, string name)
    {
        var one = Table["cases"]!.AsArray().Single(c => $"{c!["case"]}" == name)!;
        var dir = Directory.CreateTempSubdirectory("wizard-").FullName;
        try
        {
            if (type.IsAssignableTo(typeof(WizFiled)))
                foreach (var (file, text) in Table["files"]!.AsObject())
                    File.WriteAllText(Path.Combine(dir, file), $"{text}".Replace("{step}", type.FullName).Replace("{held}", typeof(WizHeld).FullName));
            var route = "/" + type.GetCustomAttributes(typeof(UIAttribute), false).Cast<UIAttribute>().Single().Route;
            var soFar = route.EndsWith("accumulative", StringComparison.Ordinal);
            var state = new JsonObject();
            JsonNode Ask(string action)
            {
                var answer = JsonSerializer.SerializeToNode(new SyncHandler(new MateuRegistry(type.Assembly), specsDir: dir, identity: () => new Identity(Roles: [role])).Handle(new RunActionRqDto
                {
                    Route = route, ConsumedRoute = route, InitiatorComponentId = "x", ServerSideType = type.FullName, ActionId = action,
                    ComponentState = state.Deserialize<Dictionary<string, object?>>()!, Parameters = [],
                }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
                if (Take(answer) is { } said) state = said.DeepClone().AsObject();
                return answer;
            }

            var answer = Ask("");
            Assert.True(state.ContainsKey("__step"), answer.ToJsonString());
            if (one["changes"] is { } changed) Say(state, "open", $"{changed}");
            foreach (var action in one["walk"]!.AsArray())
            {
                if (role == "staff") foreach (var hidden in Table["hidden"]!.AsArray()) Assert.DoesNotContain($"{hidden}", answer.ToJsonString());
                if (one["forged"] is not null) foreach (var at in (string[])["own", "fixed"]) Say(state, at, "forged");
                answer = Ask($"{action}" == "finish" ? "next" : $"{action}"); // here the last step's Next is what finishes it
                if (!soFar || $"{action}" != "next") continue;
                Assert.Contains("Named n7", answer.ToJsonString());
                if (role == "boss") Assert.Contains("mark-7", answer.ToJsonString());
                if (role == "boss") Assert.Contains("Own = own-7, Fixed = fixed-7", answer.ToJsonString());
            }
            Assert.Equal($"finished {one["finished"]}.", $"{Assert.Single(answer["messages"]!.AsArray())!["text"]}");
        }
        finally
        {
            Directory.Delete(dir, true);
        }
    }

    private static JsonObject? Take(JsonNode? node) => node switch
    {
        JsonObject o when (o["initialData"] ?? o["state"]) is JsonObject said && said.ContainsKey("__step") => said,
        JsonObject o => o.Select(e => Take(e.Value)).FirstOrDefault(s => s is not null),
        JsonArray a => a.Select(Take).FirstOrDefault(s => s is not null),
        _ => null,
    };

    private static void Say(JsonObject state, string name, string value)
    {
        foreach (var at in (string[])["held", "named"]) if (state[at] is JsonObject inner) inner[name] = value;
        state[$"held-{name}"] = value;
        if (name == "own") state["mark"] = value;
    }
}
