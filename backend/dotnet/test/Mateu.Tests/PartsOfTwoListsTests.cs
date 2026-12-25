using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>conformance/who-sees-what/two-lists.json: a class that two lists declare stays open only if the caller can
/// open one of the places that declare it. Java, Python and TypeScript run the same table.</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class PartsOfTwoListsTests
{
    [Fact]
    public async Task A_part_stays_open_only_where_one_of_its_lists_opens_it()
    {
        var at = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(at!.FullName, "conformance", "who-sees-what", "two-lists.json"))) at = at.Parent;
        var table = JsonDocument.Parse(File.ReadAllText(Path.Combine(at.FullName, "conformance", "who-sees-what", "two-lists.json"))).RootElement;
        var ways = table.GetProperty("ways").EnumerateArray().Select(way => way.GetString()!).ToList();
        Assert.Equal(["nothing", "role", "address", "record address"], ways);
        var wrong = new List<string>();
        foreach (var first in ways)
        foreach (var second in ways)
        {
            var of = "TwoLists" + (first == "role", second == "role") switch
            {
                (true, true) => "ForARole", (true, false) => "FirstForARole", (false, true) => "SecondForARole", _ => "",
            };
            var closed = new[] { (first, "first"), (second, "second") }.Where(one => one.Item1.EndsWith("address"))
                .Select(one => $"  - {{route: '{of.ToLowerInvariant()}-{one.Item2}{(one.Item1 == "address" ? "" : "/:id")}', access: {{roles: [boss]}}}}\n");
            var specs = Directory.CreateTempSubdirectory("two-").FullName;
            File.WriteAllText(Path.Combine(specs, "routes.yaml"), "type: Routes\nroutes:\n  - {route: 'two-other', access: {roles: [boss]}}\n" + string.Concat(closed));
            var caller = "boss";
            var handler = new SyncHandler(new MateuRegistry(typeof(PartsPiece).Assembly), specsDir: specs,
                identity: () => new Identity([caller]) { Name = caller });
            var open = table.GetProperty(first == "nothing" || second == "nothing" ? "one of them closed by nothing" : "both closed").GetString() == "the same";
            foreach (var part in new[] { "Inner", "Innerrow", "Nested", "Opened" })
            {
                caller = "boss";
                if (!await Answers(handler, of, part)) wrong.Add($"{first} | {second} | {part} | boss: nothing");
                caller = "staff";
                if (await Answers(handler, of, part) != open) wrong.Add($"{first} | {second} | {part} | staff: {(open ? "nothing" : "answered")}");
            }
        }
        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
    }

    private static async Task<bool> Answers(SyncHandler handler, string of, string part)
    {
        var inner = part == "Inner";
        WaySheet.Did.Clear();
        try
        {
            var answer = await handler.HandleAsync(new RunActionRqDto
            {
                ServerSideType = $"Mateu.Tests.{of}.Two{part}", Route = inner ? "/_subresource/TwoFirst/inner" : "/ways-anyone", ConsumedRoute = "_empty",
                ActionId = inner ? "search" : "ring", InitiatorComponentId = "x",
                ComponentState = new Dictionary<string, object?> { ["id"] = "7" }, Parameters = [],
            });
            return inner ? JsonSerializer.Serialize(answer).Contains("SEVEN") : WaySheet.Did.Count > 0;
        }
        catch (MateuForbiddenException)
        {
            return false;
        }
    }
}
