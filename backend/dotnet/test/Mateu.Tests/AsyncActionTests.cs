using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("async-form")]
public class AsyncForm
{
    public static readonly List<string> Calls = [];
    public string Name { get; set; } = "";

    [Button] public async Task<Message> Greet()
    {
        await Task.Delay(20);
        Calls.Add($"greet {Name}");
        return new Message($"Hello {Name}");
    }

    [Button] public async Task Touch()
    {
        await Task.Delay(20);
        Calls.Add("touch");
    }

    [Button] public async ValueTask<Message> Quick()
    {
        await Task.Yield();
        Calls.Add("quick");
        return new Message("Quick");
    }

    [Button] public async Task<Message> Refuse()
    {
        await Task.Delay(5);
        throw new UserFacingException("Not today");
    }
}

/// <summary>An <c>async</c> action runs before the answer is written, and its answer is the
/// action's answer. The task it returned fell into the "anything else" branch: the request
/// answered an empty 200 while the method was still running, its Message was dropped and its
/// exception never surfaced — the user saw nothing at all.</summary>
public class AsyncActionTests
{
    private static UIIncrementDto Run(string action)
    {
        AsyncForm.Calls.Clear();
        return new SyncHandler(new MateuRegistry(typeof(AsyncForm).Assembly)).Handle(new RunActionRqDto
        {
            Route = "/async-form", ConsumedRoute = "/async-form", ActionId = action,
            ServerSideType = typeof(AsyncForm).FullName!,
            ComponentState = new() { ["name"] = JsonDocument.Parse("\"Ada\"").RootElement },
        });
    }

    [Fact]
    public void An_async_action_has_run_when_the_answer_is_written_and_its_message_is_the_answer()
    {
        var answer = Run("greet");
        Assert.Equal(["greet Ada"], AsyncForm.Calls);
        Assert.Equal(["Hello Ada"], answer.Messages.Select(m => m.Text));
    }

    [Fact]
    public void A_Task_without_a_result_has_run_too()
    {
        var answer = Run("touch");
        Assert.Equal(["touch"], AsyncForm.Calls);
        Assert.Empty(answer.Messages);
    }

    [Fact]
    public void A_ValueTask_answers_as_well()
    {
        var answer = Run("quick");
        Assert.Equal(["Quick"], answer.Messages.Select(m => m.Text));
    }

    [Fact]
    public void An_async_actions_exception_is_the_actions_exception()
    {
        var refused = Assert.Throws<UserFacingException>(() => Run("refuse"));
        Assert.Equal("Not today", refused.Message);
    }
}
