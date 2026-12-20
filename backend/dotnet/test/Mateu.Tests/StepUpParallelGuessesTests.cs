using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("stepup-slow")]
public class StepUpSlow
{
    [Button, StepUp(Method = "slow")]
    public string Pay() => "paid";
}

/// <summary>Parallel step-up guesses share the caller's attempts. <c>_step-up-verify</c> limits a
/// caller to MaxFailures failed confirmations per window, but it looked at the count before asking
/// the provider and added to it afterwards: every guess sent while another one was being checked
/// passed the limit, so a burst of N parallel requests got N answers from the provider. The attempt
/// is counted before the provider is asked and given back only when it confirms (Java's
/// StepUpVerifyActionRunner).</summary>
[Collection("ProcessWideState")]
public class StepUpParallelGuessesTests
{
    /// <summary>A provider that takes its time (an HTTP call to an IdP, a password hash).</summary>
    sealed class SlowProvider : IStepUpProvider
    {
        public int Asked;
        public string Method => "slow";

        public bool Verify(string response, Identity? caller)
        {
            Interlocked.Increment(ref Asked);
            Thread.Sleep(200);
            return response == "right";
        }
    }

    static SyncHandler Handler(SlowProvider provider, string user) =>
        new(new MateuRegistry(typeof(StepUpSlow).Assembly), identity: () => new Identity(Roles: [user]) { Name = user })
        {
            RequestHeader = _ => null,
            StepUpProviders = [provider],
        };

    static string ChallengeOf(SlowProvider provider, string user) =>
        ((StepUpChallengeDto)Handler(provider, user).Handle(new RunActionRqDto
        {
            Route = "stepup-slow", ConsumedRoute = "stepup-slow", ActionId = "pay",
            ServerSideType = typeof(StepUpSlow).FullName, InitiatorComponentId = "cmp-1",
        }).Commands.Single(c => c.Type == "StepUpRequired").Data!).Challenge;

    static Dictionary<string, object?> Verify(SlowProvider provider, string user, string challenge, string response)
    {
        var answer = Handler(provider, user).Handle(new RunActionRqDto
        {
            Route = "stepup-slow", ActionId = StepUpGate.VerifyAction, ServerSideType = typeof(StepUpSlow).FullName,
            Parameters = new() { ["challenge"] = challenge, ["response"] = response },
        });
        var data = (Dictionary<string, object?>)answer.Fragments.Single().Data!;
        return (Dictionary<string, object?>)data["_stepUp"]!;
    }

    [Fact]
    public void A_burst_of_parallel_guesses_gets_no_more_answers_than_the_limit()
    {
        StepUpGate.Reset();
        var provider = new SlowProvider();
        var challenge = ChallengeOf(provider, "u-burst");
        var threads = new List<Thread>();
        var answers = new System.Collections.Concurrent.ConcurrentBag<string?>();
        for (var i = 0; i < 20; i++)
        {
            var guess = $"guess-{i}";
            var thread = new Thread(() => answers.Add((string?)Verify(provider, "u-burst", challenge, guess).GetValueOrDefault("error")));
            threads.Add(thread);
            thread.Start();
        }
        threads.ForEach(t => t.Join());
        Assert.Equal(StepUpGate.MaxFailures, provider.Asked);
        Assert.Equal(StepUpGate.MaxFailures, answers.Count(a => a == StepUpGate.Wrong));
        Assert.Equal(20 - StepUpGate.MaxFailures, answers.Count(a => a == StepUpGate.TooMany));
        StepUpGate.Reset();
    }

    [Fact]
    public void A_confirmed_attempt_is_given_back()
    {
        StepUpGate.Reset();
        var provider = new SlowProvider();
        var challenge = ChallengeOf(provider, "u-right");
        for (var i = 0; i < StepUpGate.MaxFailures + 2; i++)
            Assert.True(Verify(provider, "u-right", challenge, "right").ContainsKey("proof"));
        for (var i = 0; i < StepUpGate.MaxFailures; i++)
            Assert.Equal(StepUpGate.Wrong, Verify(provider, "u-right", challenge, "wrong")["error"]);
        Assert.Equal(StepUpGate.TooMany, Verify(provider, "u-right", challenge, "right")["error"]);
        StepUpGate.Reset();
    }
}
