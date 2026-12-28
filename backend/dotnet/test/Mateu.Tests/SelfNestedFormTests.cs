using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class SelfNote
{
    [Required] public string? Text { get; set; } = "t";
    public SelfNote? About { get; set; }
}

public class SelfLeft
{
    [Required] public string? Left { get; set; } = "l";
    public SelfRight? Right { get; set; }
}

public class SelfRight
{
    [Required] public string? Back { get; set; } = "r";
    public SelfLeft? Held { get; set; }
}

public class SelfInline
{
    [Required] public string? Text { get; set; } = "t";
    [Inline] public SelfInline? About { get; set; }
}

[UI("self-nested-test")]
public class SelfNestedPage
{
    public SelfNote Note { get; set; } = new();
    public SelfLeft One { get; set; } = new();
    [Inline] public SelfInline Part { get; set; } = new();
}

/// <summary>A form is not drawn, nor checked, inside one of its own class (Java's SelfNestedFormSyncTest).</summary>
public class SelfNestedFormTests
{
    private static JsonNode Load(JsonObject state)
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        var rq = JsonSerializer.Deserialize<RunActionRqDto>(new JsonObject
        {
            ["route"] = "/self-nested-test", ["serverSideType"] = typeof(SelfNestedPage).FullName, ["componentState"] = state,
        }.ToJsonString(), options)!;
        var increment = new SyncHandler(new MateuRegistry(typeof(SelfNestedFormTests).Assembly)).Handle(rq);
        return JsonSerializer.SerializeToNode(increment, options)!["fragments"]![0]!;
    }

    [Fact]
    public void A_form_that_holds_its_own_class_loads()
    {
        var component = Load([])["component"]!.ToJsonString();
        Assert.Contains("note-text", component);
        Assert.Contains("one-right-back", component);
        Assert.Contains("part-text", component);
        Assert.DoesNotContain("note-about-text", component);
        Assert.DoesNotContain("one-right-held-left", component);
        Assert.DoesNotContain("part-about-text", component); // nor among the validations
    }

    [Fact]
    public void What_it_holds_still_travels()
    {
        var fragment = Load(new JsonObject
        {
            ["note"] = new JsonObject { ["text"] = "t", ["about"] = new JsonObject { ["text"] = "the first one" } },
        });
        Assert.Contains("the first one", fragment["state"]!.ToJsonString());
    }
}
