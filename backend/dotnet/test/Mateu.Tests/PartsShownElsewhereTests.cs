using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>What a button of a list's record says it opens goes with the list (PartsOfAListTests); where something open
/// shows it too, it stays open. Each class is shown by one place only.</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class PartsShownElsewhereTests
{
    [Theory]
    [InlineData("Shown", null)]
    [InlineData("Shown", "shown")]
    [InlineData("Shown", "shown/:id")]
    [InlineData("ShownForARole", null)]
    public async Task It_stays_open(string of, string? closed)
    {
        var specs = Directory.CreateTempSubdirectory("shown-").FullName;
        File.WriteAllText(Path.Combine(specs, "routes.yaml"), $"type: Routes\nroutes:\n  - {{route: '{closed ?? "shown-other"}', access: {{roles: [boss]}}}}\n");
        var caller = "boss";
        var handler = new SyncHandler(new MateuRegistry(typeof(PartsPiece).Assembly), specsDir: specs,
            identity: () => new Identity([caller]) { Name = caller });
        foreach (var part in new[] { "OfAMenu", "OfAPage", "OfAnotherList", "ChildOfAPage", "Nowhere" })
            foreach (var who in new[] { "boss", "staff" })
            {
                caller = who;
                WaySheet.Did.Clear();
                try
                {
                    await handler.HandleAsync(new RunActionRqDto
                    {
                        ServerSideType = $"Mateu.Tests.{of}.Shown{part}", Route = "/ways-anyone", ConsumedRoute = "_empty", ActionId = "ring", InitiatorComponentId = "x",
                        ComponentState = new Dictionary<string, object?> { ["id"] = "7" }, Parameters = [],
                    });
                }
                catch (MateuForbiddenException)
                {
                    // nothing rang
                }
                // nothing open shows the last one
                var open = part != "Nowhere" || who == "boss" || (of == "Shown" && closed is null);
                Assert.True(open == WaySheet.Did.Count > 0, $"{part} for {who}");
            }
    }
}
