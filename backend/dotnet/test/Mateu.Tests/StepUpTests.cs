using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("stepup-transfer"), Title("Transfer")]
public class StepUpTransfer
{
    public static int Runs;
    public string To { get; set; } = "ES12";
    public int Amount { get; set; } = 100;

    [Button, StepUp(Method = "totp")]
    public string Transfer() => $"Sent {Amount} to {To} ({Interlocked.Increment(ref Runs)})";

    [Button, StepUp(Method = "sms")]
    public string ViaSms() => "sms " + Interlocked.Increment(ref Runs);

    [Button]
    public string Other() => "Other";
}

[UI("stepup-parts"), Title("Parts"), StepUp(Actions = ["save"])]
public class StepUpParts : Nm11PartsBase;

/// <summary>Step-up authentication (mirrors Java's StepUpSyncTest): a [StepUp] action never runs
/// without a proof the server issued for exactly that caller, view, action and payload.</summary>
[Collection("ProcessWideState")]
public class StepUpTests
{
    const string Secret = "JBSWY3DPEHPK3PXP";

    sealed class Secrets : ITotpSecrets
    {
        public string? SecretFor(Identity? caller) => Secret;
    }

    static SyncHandler Handler(string? user, string? proof = null) =>
        new(new MateuRegistry(typeof(StepUpTransfer).Assembly),
            identity: () => user is null ? null : new Identity(Roles: [user]) { Name = user })
        {
            RequestHeader = name => name == StepUpGate.Header ? proof : null,
            StepUpProviders = [new TotpStepUpProvider(new Secrets())],
        };

    static RunActionRqDto Transfer(int amount, string actionId = "transfer") => new()
    {
        Route = "stepup-transfer", ConsumedRoute = "stepup-transfer", ActionId = actionId,
        ServerSideType = typeof(StepUpTransfer).FullName, InitiatorComponentId = "cmp-1",
        ComponentState = new() { ["to"] = "ES12", ["amount"] = amount },
    };

    static StepUpChallengeDto ChallengeOf(UIIncrementDto answer) =>
        (StepUpChallengeDto)answer.Commands.Single(c => c.Type == "StepUpRequired").Data!;

    static Dictionary<string, object?> Verify(string user, StepUpChallengeDto challenge, string code)
    {
        var answer = Handler(user).Handle(new RunActionRqDto
        {
            Route = "stepup-transfer", ActionId = StepUpGate.VerifyAction,
            ServerSideType = typeof(StepUpTransfer).FullName,
            Parameters = new() { ["challenge"] = challenge.Challenge, ["response"] = code },
        });
        var data = (Dictionary<string, object?>)answer.Fragments.Single().Data!;
        return (Dictionary<string, object?>)data["_stepUp"]!;
    }

    static string Now() => Totp.Code(Secret, DateTimeOffset.UtcNow.ToUnixTimeSeconds());

    static string Confirm(string user, StepUpChallengeDto challenge) => (string)Verify(user, challenge, Now())["proof"]!;

    [Fact]
    public void Without_a_proof_the_action_does_not_run_and_a_challenge_is_answered()
    {
        StepUpGate.Reset();
        StepUpTransfer.Runs = 0;
        var answer = Handler("u-none").Handle(Transfer(100));
        Assert.Equal(0, StepUpTransfer.Runs);
        var challenge = ChallengeOf(answer);
        Assert.Equal(("totp", "code", "transfer"), (challenge.Method, challenge.Input, challenge.ActionId));
        Assert.Equal(StepUpGate.RequiredText, answer.Messages.Single().Text);
    }

    [Fact]
    public void A_valid_proof_runs_the_action_once()
    {
        StepUpGate.Reset();
        StepUpTransfer.Runs = 0;
        var proof = Confirm("u-valid", ChallengeOf(Handler("u-valid").Handle(Transfer(100))));
        var answer = Handler("u-valid", proof).Handle(Transfer(100));
        Assert.Equal(1, StepUpTransfer.Runs);
        Assert.Equal("Sent 100 to ES12 (1)", answer.Messages.Single().Text);
        // single use
        ChallengeOf(Handler("u-valid", proof).Handle(Transfer(100)));
        Assert.Equal(1, StepUpTransfer.Runs);
    }

    [Fact]
    public void A_proof_for_another_payload_another_action_or_another_caller_is_refused()
    {
        StepUpGate.Reset();
        StepUpTransfer.Runs = 0;
        var proof = Confirm("u-bound", ChallengeOf(Handler("u-bound").Handle(Transfer(100))));
        ChallengeOf(Handler("u-bound", proof).Handle(Transfer(9_999)));
        ChallengeOf(Handler("u-thief", proof).Handle(Transfer(100)));
        Assert.Equal(0, StepUpTransfer.Runs);
        // a method no provider serves never runs (the adapter's error boundary shows the message)
        var refused = Assert.Throws<UserFacingException>(() => Handler("u-bound", proof).Handle(Transfer(100, "viaSms")));
        Assert.Equal(StepUpGate.UnavailableText, refused.Message);
        Assert.Equal(0, StepUpTransfer.Runs);
    }

    [Fact]
    public void An_expired_or_forged_proof_is_refused()
    {
        StepUpGate.Reset();
        StepUpTransfer.Runs = 0;
        var challenge = ChallengeOf(Handler("u-expired").Handle(Transfer(100)));
        var proof = Confirm("u-expired", challenge);
        try
        {
            var later = DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 301;
            StepUpTokens.Clock = () => later;
            ChallengeOf(Handler("u-expired", proof).Handle(Transfer(100)));
        }
        finally
        {
            StepUpTokens.Clock = () => DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        }
        ChallengeOf(Handler("u-expired", "eyJ2MSJ9.AAAA").Handle(Transfer(100)));
        Assert.Equal(0, StepUpTransfer.Runs);
    }

    [Fact]
    public void Wrong_codes_give_no_proof_and_too_many_are_refused()
    {
        StepUpGate.Reset();
        var challenge = ChallengeOf(Handler("u-wrong").Handle(Transfer(100)));
        for (var i = 0; i < StepUpGate.MaxFailures; i++)
            Assert.Equal(StepUpGate.Wrong, Verify("u-wrong", challenge, "000000")["error"]);
        Assert.Equal(StepUpGate.TooMany, Verify("u-wrong", challenge, Now())["error"]);
        Assert.Equal(StepUpGate.Expired, Verify("u-other", challenge, Now())["error"]);
    }

    [Fact]
    public void An_anonymous_caller_is_refused_and_an_unprotected_action_runs_as_before()
    {
        StepUpGate.Reset();
        Assert.ThrowsAny<MateuForbiddenException>(() => Handler(null).Handle(Transfer(100)));
        Assert.Equal("Other", Handler("u-plain").Handle(Transfer(100, "other")).Messages.Single().Text);
    }

    [Fact]
    public void A_class_level_step_up_holds_the_crud_actions_it_names()
    {
        StepUpGate.Reset();
        Nm11PartsBase.Store.Clear();
        Nm11PartsBase.Store["p1"] = new Nm11Part { Id = "p1", Name = "Bolt", Code = "B-01", Units = 10 };
        RunActionRqDto Save() => new()
        {
            Route = "stepup-parts/p1/edit", ConsumedRoute = "stepup-parts", ActionId = "save",
            ServerSideType = typeof(StepUpParts).FullName, InitiatorComponentId = "cmp-1",
            ComponentState = new() { ["id"] = "p1", ["name"] = "Nut", ["code"] = "B-01", ["units"] = 10 },
        };
        var proof = Confirm("u-crud", ChallengeOf(Handler("u-crud").Handle(Save())));
        Assert.Equal("Bolt", Nm11PartsBase.Store["p1"].Name);
        Handler("u-crud", proof).Handle(Save());
        Assert.Equal("Nut", Nm11PartsBase.Store["p1"].Name);
    }

    [Fact]
    public void Totp_matches_the_rfc_6238_vector()
    {
        const string secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
        Assert.Equal("287082", Totp.Code(secret, 59));
        Assert.Equal(1, Totp.MatchingStep(secret, "287082", 89));
        Assert.Equal(-1, Totp.MatchingStep(secret, "287082", 119));
        Assert.Equal(-1, Totp.MatchingStep("not base32 !", "287082", 59));
    }
}
