using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using YamlDotNet.Serialization;
using Xunit;

namespace Mateu.Tests;

/// <summary>Flows that wait (Mateu 3.4; mirrors Java's ActionDtoMapperFlowTest): a flow without
/// <c>when</c>, <c>onSuccess</c> or <c>onError</c> travels as plain commands, as before; one with any
/// of them travels as ONE <c>Flow</c> command carrying the authored steps.</summary>
public class FlowStepsTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static IReadOnlyList<FlowStep> Read(string yaml) =>
        ActionRegistry.StepsOf(new DeserializerBuilder().Build().Deserialize<object>(yaml));

    [Fact]
    public void A_flow_that_does_not_wait_stays_plain_commands()
    {
        var commands = ActionRegistry.Commands([new MarkClean(), new Navigate("orders"), new RunAction("refresh")]);
        Assert.Equal(["MarkAsClean", "NavigateTo", "RunAction"], commands!.Select(c => c.Type));
    }

    [Fact]
    public void A_run_action_with_branches_makes_the_whole_flow_one_Flow_command()
    {
        var commands = ActionRegistry.Commands(
        [
            new RunAction("save")
            {
                OnSuccess = [new MarkClean(), new Navigate("orders/${state.id}/lines") { When = "state.pendingLines > 0" }],
                OnError = [],
            },
            new Emit("after"),
        ]);
        var command = Assert.Single(commands!);
        Assert.Equal("Flow", command.Type);
        Assert.Equal(
            """{"v":1,"steps":[{"type":"RunAction","actionId":"save","onSuccess":[{"type":"MarkClean"},{"type":"Navigate","route":"orders/${state.id}/lines","when":"state.pendingLines \u003E 0"}],"onError":[]},{"type":"Emit","event":"after"}]}""",
            JsonSerializer.Serialize(command.Data, Json));
    }

    [Fact]
    public void The_yaml_reads_when_onSuccess_and_onError()
    {
        var steps = Read("""
            - type: RunAction
              actionId: save
              onSuccess:
                - type: MarkClean
                - type: Navigate
                  route: orders
                  when: "!((state.pendingLines ?? 0) > 0)"
              onError:
                - type: Emit
                  event: saveFailed
            - type: CloseOverlay
              when: state.inDialog === true
            """);
        var run = Assert.IsType<RunAction>(steps[0]);
        Assert.Equal("save", run.ActionId);
        Assert.Equal("!((state.pendingLines ?? 0) > 0)", run.OnSuccess![1].When);
        Assert.Equal("saveFailed", Assert.IsType<Emit>(Assert.Single(run.OnError!)).Event);
        Assert.Equal("state.inDialog === true", steps[1].When);
        Assert.True(ActionRegistry.Waits(steps));
        Assert.Equal("Flow", Assert.Single(ActionRegistry.Commands(steps)!).Type);
    }

    [Fact]
    public void A_flow_without_the_new_keys_reads_as_before()
    {
        var steps = Read("- type: MarkClean\n- type: Navigate\n  route: home\n");
        Assert.Equal([new MarkClean(), new Navigate("home")], steps);
        Assert.False(ActionRegistry.Waits(steps));
    }

    [Fact]
    public void A_branch_that_is_not_a_list_makes_the_browser_refuse_the_flow()
    {
        var steps = Read("- type: RunAction\n  actionId: save\n  onSuccess:\n    type: MarkClean\n");
        var data = JsonSerializer.Serialize(Assert.Single(ActionRegistry.Commands(steps)!).Data, Json);
        Assert.Contains("\"type\":\"Unreadable\"", data);
    }

    [Fact]
    public void A_returned_step_that_waits_is_refused()
    {
        var plain = new RunAction("x");
        Assert.Same(plain, SyncHandler.Returned(plain));
        Assert.Throws<InvalidOperationException>(() => SyncHandler.Returned(new Navigate("orders") { When = "state.x > 0" }));
        Assert.Throws<InvalidOperationException>(() => SyncHandler.Returned(new RunAction("save") { OnError = [] }));
    }

    [Fact]
    public void A_renderer_without_the_flows_token_predates_flows()
    {
        Assert.True(VersionSkew.PredatesFlows("vaadin/0.0.15 wire/3.0"));
        Assert.False(VersionSkew.PredatesFlows("vaadin/0.0.16 wire/3.0 flows/1"));
        Assert.False(VersionSkew.PredatesFlows(null));
        Assert.False(VersionSkew.PredatesFlows("curl/8.0"));
        Assert.Equal("3.4.0", VersionSkew.FlowsSince);
    }
}
