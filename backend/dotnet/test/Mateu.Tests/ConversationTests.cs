using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>A <see cref="MessageList"/> as a whole conversation, and an action that streams the view, then
/// only the state, then the view (the assistant of the manual).</summary>
public class ConversationTests
{
    public class Said
    {
        public bool Mine { get; set; }
        public string Text { get; set; } = "";
    }

    [UI("assistant")]
    public class Assistant : IComponentTreeSupplier
    {
        public List<Said> Said { get; set; } = [];
        public string Answer { get; set; } = "";
        public bool Busy { get; set; }

        public IComponent Component()
        {
            var items = Said.Select(s => new MessageListItem(s.Text, s.Mine ? "You" : "Assistant") { Mine = s.Mine })
                .ToList();
            if (Busy) items.Add(new MessageListItem("${state.answer}", "Assistant") { Writing = true });
            return new MessageList
            {
                Items = items,
                EmptyText = "Ask about a booking, a rate or a guest.",
                Input = new MessageInput("send") { Placeholder = "Ask the assistant", Busy = Busy },
            };
        }

        [Action]
        public async IAsyncEnumerable<object> Send(RunActionRqDto rq)
        {
            Said = [.. Said, new Said { Mine = true, Text = $"{rq.Parameters["message"]}" }];
            Answer = "";
            Busy = true;
            yield return this; // the question, and the answer's place
            foreach (var piece in new[] { "There are ", "three rooms ", "left." })
            {
                await Task.Delay(5);
                Answer += piece;
                yield return new State(this); // only the text: the page is not drawn again
            }
            Said.Add(new Said { Text = Answer });
            Busy = false;
            yield return this;
        }
    }

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(ConversationTests).Assembly));

    private static RunActionRqDto Rq(Dictionary<string, object?>? state = null, string action = "send") => new()
    {
        Route = "assistant", ConsumedRoute = "assistant", ActionId = action, ServerSideType = typeof(Assistant).FullName,
        ComponentState = state ?? new(), Parameters = new() { ["message"] = "Any room?" }, InitiatorComponentId = "page",
    };

    private static JsonArray Fragments(RunActionRqDto rq) =>
        JsonSerializer.SerializeToNode(Handler.Handle(rq), Json)!["fragments"]!.AsArray();

    [Xunit.Fact]
    public void The_view_then_only_the_state_then_the_view()
    {
        var fragments = Fragments(Rq()); // the sync endpoint runs it to the end
        Assert.Equal(["Replace", "ReplaceKeepData", "ReplaceKeepData", "ReplaceKeepData", "Replace"],
            fragments.Select(f => f!["action"]!.ToString()).ToArray());
        Assert.All(fragments.Skip(1).Take(3), f => Assert.Null(f!["component"]));
        Assert.Equal(["There are ", "There are three rooms ", "There are three rooms left."],
            fragments.Skip(1).Take(3).Select(f => f!["state"]!["answer"]!.ToString()).ToArray());
        Assert.True((bool)fragments[0]!["state"]!["busy"]!);
        Assert.Contains("${state.answer}", fragments[0]!["component"]!.ToJsonString());
        Assert.Equal("There are three rooms left.", fragments[4]!["state"]!["said"]![1]!["text"]!.ToString());
    }

    [Xunit.Fact]
    public void What_was_said_is_kept_for_the_next_message()
    {
        var first = Fragments(Rq())[4]!["state"]!.AsObject();
        var state = first.ToDictionary(p => p.Key, p => (object?)JsonSerializer.SerializeToElement(p.Value));
        var again = Fragments(Rq(state))[4]!["state"]!["said"]!.AsArray();
        Assert.Equal(["Any room?", "There are three rooms left.", "Any room?", "There are three rooms left."],
            again.Select(s => s!["text"]!.ToString()).ToArray());
    }

    [Xunit.Fact]
    public async Task The_stream_is_an_increment_at_a_time_and_the_view_advertises_it()
    {
        var slot = SyncHandler.BeginStream();
        var first = Handler.Handle(Rq());
        Assert.True(slot.HasStream);
        Assert.Empty(first.Fragments);
        var steps = new List<UIIncrementDto>();
        await foreach (var step in Handler.ContinueStream(slot, e => throw e, CancellationToken.None, hot: true))
            steps.Add(step);
        Assert.Equal(5, steps.Count);
        var view = JsonSerializer.SerializeToNode(Handler.Handle(Rq(action: "")), Json)!;
        var send = view["fragments"]![0]!["component"]!["actions"]!.AsArray().Single(a => a!["id"]!.ToString() == "send");
        Assert.True((bool)send!["sse"]!);
    }

    [Xunit.Fact]
    public void In_yaml_too()
    {
        var list = Assert.IsType<MessageList>(YamlComponentBuilder.Parse("""
            type: MessageList
            emptyText: Ask me
            items:
              - text: Hi
                userName: You
                mine: true
                content:
                  - type: Text
                    text: A chart
            input:
              actionId: send
              placeholder: Ask
              busy: true
            """));
        Assert.True(list.Items[0].Mine);
        Assert.IsType<Text>(list.Items[0].Content[0]);
        Assert.Equal("send", list.Input!.ActionId);
        Assert.True(list.Input.Busy);
        Assert.Equal("Ask me", list.EmptyText);
    }
}
