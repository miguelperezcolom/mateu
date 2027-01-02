using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Tests;

/// <summary>A click on a row of a fluent Grid (a column with an ActionId): the action is advertised and the method
/// receives the whole row in the request's parameters.</summary>
public class GridRowClickTests
{
    [UI("grid-rows")]
    public class GridRows : IComponentTreeSupplier
    {
        public IComponent Component() => new Grid
        {
            Id = "files", Tree = true, Expanded = true,
            Content = [new GridColumn { Id = "name", Label = "Name", ActionId = "open" }],
            Rows = [new Dictionary<string, object?> { ["name"] = "a.cs" }],
        };

        public Message Open(RunActionRqDto request) => new($"opened {request.Parameters?["name"]}");
    }

    private static string Run(string actionId, Dictionary<string, object?>? parameters = null)
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(GridRows).Assembly));
        var answer = handler.Handle(new RunActionRqDto
        {
            Route = "grid-rows", ConsumedRoute = "grid-rows", ActionId = actionId, Parameters = parameters!,
        });
        return JsonSerializer.Serialize(answer, new JsonSerializerOptions(JsonSerializerDefaults.Web));
    }

    [Xunit.Fact]
    public void ARowClickRunsTheColumnsActionWithTheRow()
    {
        var drawn = Run("");
        Xunit.Assert.Contains("\"actionId\":\"open\"", drawn);
        Xunit.Assert.Contains("\"expanded\":true", drawn);
        Xunit.Assert.Contains("opened a.cs", Run("open", new() { ["name"] = "a.cs" }));
    }
}
