using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Tests;

/// <summary>A component's action id may be written as the method's own name.</summary>
public class ActionNamesTests
{
    [UI("own-name-action")]
    public class OwnName : IComponentTreeSupplier
    {
        public IComponent Component() => new Code { CodeText = "x", LineActionId = nameof(PickLine) };

        public Message PickLine() => new("picked");
    }

    private static string Run(string actionId)
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(OwnName).Assembly));
        var answer = handler.Handle(new RunActionRqDto
        {
            Route = "own-name-action", ConsumedRoute = "own-name-action", ActionId = actionId,
        });
        return JsonSerializer.Serialize(answer, new JsonSerializerOptions(JsonSerializerDefaults.Web));
    }

    [Xunit.Fact]
    public void TheMethodsOwnNameReachesTheWireAsTheActionId()
    {
        var wire = Run("");
        Xunit.Assert.Contains("\"lineActionId\":\"pickLine\"", wire);
        Xunit.Assert.Contains("\"id\":\"pickLine\"", wire);
    }

    [Xunit.Fact]
    public void TheActionRuns() => Xunit.Assert.Contains("picked", Run("pickLine"));
}
