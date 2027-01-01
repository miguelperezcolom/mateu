using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("ports6-orders")]
public class Ports6Orders
{
    public IComponent Text { get; set; } = new Text("The orders");
}

/// <summary>A side panel and a planning board by hours written in a definition, and a [UI] without its slash.</summary>
public class Ports6Tests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static JsonNode Metadata(string yaml) =>
        JsonSerializer.SerializeToNode(ComponentMapper.Map(YamlComponentBuilder.Parse(yaml)!), Json)!["metadata"]!;

    [Fact]
    public void A_ui_without_its_slash_answers_its_page_and_its_deep_links()
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(Ports6Tests).Assembly));
        foreach (var route in new[] { "ports6-orders", "/ports6-orders", "/ports6-orders/" })
        {
            var answer = handler.Handle(new RunActionRqDto
            {
                Route = route, ConsumedRoute = "", ComponentState = new(), Parameters = new(), InitiatorComponentId = "page",
            });
            Assert.Contains("The orders", JsonSerializer.Serialize(answer, Json));
        }
    }

    [Fact]
    public void A_side_panel_and_a_box_are_written_in_a_definition()
    {
        var split = Metadata("type: SplitLayout\nmasterWidth: 18rem\nmasterLabel: Conversations\n");
        Assert.Equal("18rem", split["masterWidth"]!.ToString());
        Assert.Equal("Conversations", split["masterLabel"]!.ToString());
        Assert.Equal("Where is it?", Metadata("type: MessageInput\nactionId: ask\ntext: Where is it?\n")["text"]!.ToString());
    }

    [Fact]
    public void A_planning_board_by_hours_is_written_in_a_definition()
    {
        var board = Metadata("""
            type: PlanningBoard
            from: 2027-01-04
            slotMinutes: 30
            dayStart: 06:00
            dayEnd: 22:00
            blocks:
              - {id: t1, resourceId: v1, start: 2027-01-04, startTime: 08:10, endTime: '18:55:00'}
              - {id: t2, resourceId: v1, start: 2027-01-05, end: 2027-01-06}
            """);
        Assert.Equal(30, board["slotMinutes"]!.GetValue<int>());
        Assert.Equal("06:00", board["dayStart"]!.ToString());
        Assert.Equal("22:00", board["dayEnd"]!.ToString());
        Assert.Equal("2027-01-04T08:10", board["blocks"]![0]!["start"]!.ToString());
        Assert.Equal("2027-01-04T18:55", board["blocks"]![0]!["end"]!.ToString());
        Assert.Equal("2027-01-06", board["blocks"]![1]!["end"]!.ToString());
    }
}
