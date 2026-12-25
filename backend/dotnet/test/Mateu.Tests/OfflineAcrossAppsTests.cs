using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The lists of a dataset are those of the whole application, whichever app a device asks. (Java's
/// OfflineAcrossAppsSyncTest.)</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class OfflineAcrossAppsTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    [Theory]
    [InlineData("front", true)]
    [InlineData("back", true)]
    [InlineData("front back", false)]
    public void The_app_that_is_asked_decides_nothing(string closed, bool opens)
    {
        var specs = Directory.CreateTempSubdirectory("offline-apps-").FullName;
        File.WriteAllText(Path.Combine(specs, "routes.yaml"), "type: Routes\nroutes:\n" + string.Concat(
            closed.Split(' ').Select(app => $"  - {{route: 'offline-{app}/rooms/7', access: {{roles: [boss]}}}}\n")));

        foreach (var app in new[] { typeof(OfflineFront), typeof(OfflineBack), typeof(OfflineOther) })
        {
            WaySheet.Did.Clear();
            Assert.Equal(opens, Ask(specs, app, "_offline-pull", """{"dataset":"shared-rooms"}""").Contains("SEVEN"));
            var pushed = Ask(specs, app, "_offline-push",
                """{"dataset":"shared-rooms","change":{"op":"update","key":"7","record":{"name":"new"},"changedFields":{"name":"new"}}}""");
            Assert.Contains(opens ? "\"accepted\"" : "\"rejected\"", pushed);
            Assert.Equal(opens ? ["save 7"] : [], WaySheet.Did);
        }
    }

    private static string Ask(string specs, Type app, string action, string parameters)
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(OfflineFront).Assembly), specsDir: specs,
            identity: () => new Identity(["staff"]) { Name = "staff" });
        return JsonSerializer.Serialize(handler.Handle(new RunActionRqDto
        {
            ServerSideType = app.FullName, Route = "", ActionId = action, InitiatorComponentId = "app",
            Parameters = JsonSerializer.Deserialize<Dictionary<string, object?>>(parameters, Web)!,
        }), Web);
    }
}
