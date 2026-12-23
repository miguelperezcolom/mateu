using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/client/enabled-when.json</c>: over an empty, a missing or a wrong value
/// the server says of a condition what the renderers' own evaluator says.</summary>
public sealed class EnabledWhenTests
{
    private static readonly JsonNode Spec = Read();
    private static JsonNode Read()
    {
        var dir = AppContext.BaseDirectory;
        while (!Directory.Exists(Path.Combine(dir, "conformance", "client"))) dir = Path.GetDirectoryName(dir)!;
        return JsonNode.Parse(File.ReadAllText(Path.Combine(dir, "conformance", "client", "enabled-when.json")))!;
    }
    public static IEnumerable<object[]> Cases() => Spec["cases"]!.AsArray().Select(c => new object[] { (string)c!["enabledWhen"]! });

    [Theory]
    [MemberData(nameof(Cases))]
    public void The_server_says_what_the_renderer_does(string enabledWhen)
    {
        var c = Spec["cases"]!.AsArray().Single(x => (string)x!["enabledWhen"]! == enabledWhen)!;
        var (field, differs) = ((string)c["field"]!, new List<string>());
        foreach (var (name, expected) in c["enabled"]!.AsObject())
        {
            var state = new Dictionary<string, object?> { ["limit"] = JsonSerializer.SerializeToElement(2) };
            if (name != "missing") state[field] = JsonSerializer.SerializeToElement(Spec["values"]![field]![name]);
            string said;
            try
            {
                said = ProxyExpression.Truthy(ProxyExpression.EvaluateWithRoots(enabledWhen, state, new Dictionary<string, object?>
                {
                    ["appState"] = new Dictionary<string, object?>(), ["selection"] = new List<object?>(), ["selectionCount"] = 0d,
                })) ? "true" : "false";
            }
            catch (ProxyExpression.UnsupportedException) { said = "unsupported"; }
            catch (Exception) { said = "error"; }
            if (said != expected!.ToString().ToLowerInvariant()) differs.Add($"{name}: {expected} here {said}");
        }
        Assert.Empty(differs);
    }
}
