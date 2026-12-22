using System.Collections.Concurrent;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("stepup-verifiers"), Title("Verifiers")]
public class StepUpVerifiersDesk
{
    public static StepUpApproval? Received;
    public int Amount { get; set; } = 100;

    [Button, StepUp(Method = "totp")]
    public string Transfer(StepUpApproval? approval)
    {
        Received = approval;
        return "Transferred " + Amount;
    }

    [Button, StepUp(Method = "supervisor-totp", Roles = ["supervisor"])]
    public string Waive(StepUpApproval? approval)
    {
        Received = approval;
        return "Waived by " + approval?.UserId;
    }

    [Button, StepUp(Method = "supervisor-pin", Roles = ["supervisor"])]
    public string Refund(StepUpApproval? approval)
    {
        Received = approval;
        return "Refunded by " + approval?.UserId;
    }

    [Button, StepUp]
    public string ByDefault() => "Done";
}

/// <summary>Mateu's own step-up verifiers, end to end (mirrors Java's StepUpVerifiersSyncTest): TOTP
/// with enrolment by QR code, the supervisor override with an authenticator code or a PIN (with
/// lock-out), the app-wide default method, and the audit of every answer.</summary>
[Collection("ProcessWideState")]
public class StepUpVerifiersTests : IDisposable
{
    const long T0 = 1_800_000_000L;
    static readonly InMemoryStepUpSecretRepository Secrets = new();
    static readonly ConcurrentQueue<StepUpAuditEvent> Audit = new();

    static readonly Dictionary<string, string> Pins = new()
    {
        ["lucia"] = IStepUpPins.Hash("2468", 1_000),
        ["pau"] = IStepUpPins.Hash("1357", 1_000),
        ["clerk"] = IStepUpPins.Hash("0000", 1_000),
    };

    sealed class Directory : IStepUpDirectory
    {
        public Identity? Find(string userId) => userId switch
        {
            "lucia" or "pau" => new Identity(Roles: ["supervisor"]) { Name = userId },
            "clerk" => new Identity(Roles: ["clerk"]) { Name = "clerk" },
            _ => null,
        };
    }

    sealed class PinStore : IStepUpPins
    {
        public string? PinHashFor(string userId) => Pins.GetValueOrDefault(userId);
    }

    sealed class Listener : IStepUpAuditListener
    {
        public void OnStepUp(StepUpAuditEvent stepUpEvent) => Audit.Enqueue(stepUpEvent);
    }

    sealed class Throwing : IStepUpAuditListener
    {
        public void OnStepUp(StepUpAuditEvent stepUpEvent) => throw new InvalidOperationException("boom");
    }

    readonly StepUpSettingsScope _settings = new();

    public StepUpVerifiersTests()
    {
        StepUpGate.Reset();
        StepUpVerifiersDesk.Received = null;
        Audit.Clear();
        At(T0);
    }

    public void Dispose()
    {
        StepUpTokens.Clock = () => DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        _settings.Dispose();
    }

    static void At(long epochSecond) => StepUpTokens.Clock = () => epochSecond;

    static SyncHandler Handler(string user, string? proof = null) =>
        new(new MateuRegistry(typeof(StepUpVerifiersDesk).Assembly),
            identity: () => new Identity(Roles: ["clerk"]) { Name = user })
        {
            RequestHeader = name => name == StepUpGate.Header ? proof : null,
            StepUpProviders = StepUpProviders.Of([], Secrets, new Directory(), new PinStore()),
            // a listener that throws changes nothing: the others still hear, the answer stands
            StepUpAuditListeners = () => [new Throwing(), new Listener()],
        };

    static RunActionRqDto Rq(string actionId) => new()
    {
        Route = "stepup-verifiers", ConsumedRoute = "stepup-verifiers", ActionId = actionId,
        ServerSideType = typeof(StepUpVerifiersDesk).FullName, InitiatorComponentId = "cmp-1",
        ComponentState = new() { ["amount"] = 100 },
    };

    static StepUpChallengeDto ChallengeOf(UIIncrementDto answer) =>
        (StepUpChallengeDto)answer.Commands.Single(c => c.Type == "StepUpRequired").Data!;

    static Dictionary<string, object?> Verify(string caller, StepUpChallengeDto challenge, string? user, string response)
    {
        var parameters = new Dictionary<string, object?> { ["challenge"] = challenge.Challenge, ["response"] = response };
        if (user is not null) parameters["user"] = user;
        var answer = Handler(caller).Handle(new RunActionRqDto
        {
            Route = "stepup-verifiers", ActionId = StepUpGate.VerifyAction,
            ServerSideType = typeof(StepUpVerifiersDesk).FullName, Parameters = parameters,
        });
        var data = (Dictionary<string, object?>)answer.Fragments.Single().Data!;
        return (Dictionary<string, object?>)data["_stepUp"]!;
    }

    static string Run(string caller, string action, string proof) => Handler(caller, proof).Handle(Rq(action)).Messages.Single().Text!;

    static StepUpAuditEvent LastAudit => Audit.Last();

    // ── TOTP with enrolment ──────────────────────────────────────────────────────────────────────

    [Fact]
    public void A_caller_with_no_authenticator_enrols_one_by_QR_code_and_the_first_code_confirms()
    {
        var challenge = ChallengeOf(Handler("nora").Handle(Rq("transfer")));
        Assert.Equal(("code", 6), (challenge.Input, challenge.Digits));
        var enrolment = challenge.Enrolment!;
        Assert.StartsWith("otpauth://totp/Mateu:nora?secret=" + enrolment.Secret, enrolment.Uri);
        Assert.StartsWith("data:image/svg+xml;base64,", enrolment.Qr);
        Assert.Null(challenge.Url);

        // asked again before confirming: the same secret (the QR the user is scanning stays valid)
        Assert.Equal(enrolment.Secret, ChallengeOf(Handler("nora").Handle(Rq("transfer"))).Enrolment!.Secret);

        var code = Totp.Code(enrolment.Secret, T0);
        var verified = Verify("nora", challenge, null, code);
        Assert.True(verified.ContainsKey("proof"));
        Assert.Equal("Transferred 100", Run("nora", "transfer", (string)verified["proof"]!));
        Assert.Equal([StepUpOutcome.Enrolled, StepUpOutcome.Confirmed], Audit.Select(e => e.Outcome));
        Assert.Equal("transfer", Audit.First().ActionId);

        // enrolled: the next challenge shows no QR, and the same code cannot be used again
        At(T0 + 10);
        var next = ChallengeOf(Handler("nora").Handle(Rq("transfer")));
        Assert.Null(next.Enrolment);
        Assert.Equal(StepUpGate.Wrong, Verify("nora", next, null, code)["error"]);
        At(T0 + 30);
        Assert.True(Verify("nora", next, null, Totp.Code(enrolment.Secret, T0 + 30)).ContainsKey("proof"));
    }

    [Fact]
    public void A_wrong_first_code_enrols_nothing()
    {
        var challenge = ChallengeOf(Handler("omar").Handle(Rq("transfer")));
        var wrong = Totp.Code(challenge.Enrolment!.Secret, T0 + 300);
        Assert.Equal(StepUpGate.Wrong, Verify("omar", challenge, null, wrong)["error"]);
        Assert.Null(new StepUpSecretVault(Secrets).Confirmed("omar"));
        Assert.Equal([StepUpOutcome.Refused], Audit.Select(e => e.Outcome));
    }

    [Fact]
    public void Enrolment_at_the_prompt_can_be_turned_off()
    {
        _settings.Values[StepUpSettings.TotpEnrolOnFirstUse] = "false";
        Assert.Null(ChallengeOf(Handler("pia").Handle(Rq("transfer"))).Enrolment);
    }

    // ── supervisor override with an authenticator code ───────────────────────────────────────────

    [Fact]
    public void A_supervisor_approves_with_their_authenticator_code()
    {
        var secret = Totp.NewSecret();
        new StepUpSecretVault(Secrets).Confirm("lucia", secret);
        var challenge = ChallengeOf(Handler("clerk").Handle(Rq("waive")));
        Assert.Equal(("credentials", 6), (challenge.Input, challenge.Digits));
        Assert.Null(challenge.Enrolment);
        var verified = Verify("clerk", challenge, "lucia", Totp.Code(secret, T0));
        Assert.True(verified.ContainsKey("proof"));
        Assert.Equal("Waived by lucia", Run("clerk", "waive", (string)verified["proof"]!));
        Assert.Equal((true, "supervisor-totp"), (StepUpVerifiersDesk.Received!.Override, StepUpVerifiersDesk.Received.Method));
        var confirmed = LastAudit;
        Assert.Equal((StepUpOutcome.Confirmed, "clerk", "lucia", "credentials"),
            (confirmed.Outcome, confirmed.Caller, confirmed.Approver, confirmed.Input));
        // the same code is not accepted twice
        var again = ChallengeOf(Handler("clerk").Handle(Rq("waive")));
        Assert.Equal(StepUpGate.WrongCredentials, Verify("clerk", again, "lucia", Totp.Code(secret, T0))["error"]);
    }

    [Fact]
    public void An_approver_with_no_authenticator_approves_nothing()
    {
        var challenge = ChallengeOf(Handler("clerk").Handle(Rq("waive")));
        Assert.Equal(StepUpGate.WrongCredentials, Verify("clerk", challenge, "pau", "123456")["error"]);
        Assert.Equal(StepUpGate.WrongCredentials, Verify("clerk", challenge, "nobody", "123456")["error"]);
    }

    // ── supervisor override with a PIN, lock-out ─────────────────────────────────────────────────

    [Fact]
    public void A_supervisor_approves_with_their_PIN()
    {
        var challenge = ChallengeOf(Handler("clerk").Handle(Rq("refund")));
        Assert.Null(challenge.Digits);
        var verified = Verify("clerk", challenge, "pau", "1357");
        Assert.True(verified.ContainsKey("proof"));
        Assert.Equal("Refunded by pau", Run("clerk", "refund", (string)verified["proof"]!));
    }

    [Fact]
    public void An_approver_whose_id_fails_repeatedly_is_locked_out_whoever_asks()
    {
        // five failures from five different clerks: each within its own attempt limit
        for (var i = 0; i < 5; i++)
        {
            var clerk = "clerk-" + i;
            var c = ChallengeOf(Handler(clerk).Handle(Rq("refund")));
            Assert.Equal(StepUpGate.WrongCredentials, Verify(clerk, c, "lucia", "9999")["error"]);
        }
        var challenge = ChallengeOf(Handler("clerk-x").Handle(Rq("refund")));
        // even the right PIN: locked
        Assert.Equal(StepUpGate.LockedOut, Verify("clerk-x", challenge, "lucia", "2468")["error"]);
        Assert.Equal(StepUpOutcome.LockedOut, LastAudit.Outcome);
        // another approver is not affected
        Assert.True(Verify("clerk-x", challenge, "pau", "1357").ContainsKey("proof"));
        // the lock lifts after the lock-out period
        At(T0 + 16 * 60);
        var later = ChallengeOf(Handler("clerk-x").Handle(Rq("refund")));
        Assert.True(Verify("clerk-x", later, "lucia", "2468").ContainsKey("proof"));
    }

    [Fact]
    public void The_audit_of_a_refusal_never_carries_what_was_typed()
    {
        var challenge = ChallengeOf(Handler("clerk").Handle(Rq("refund")));
        Verify("clerk", challenge, "lucia-typo", "2468");
        var refused = LastAudit;
        Assert.Equal(StepUpOutcome.Refused, refused.Outcome);
        Assert.Null(refused.Approver);
        Assert.DoesNotContain("lucia-typo", refused.ToString());
        Assert.DoesNotContain("2468", refused.ToString());
        Assert.Equal(("supervisor-pin", "refund"), (refused.Method, refused.ActionId));
    }

    [Fact]
    public void A_self_approval_and_a_rate_limit_are_audited()
    {
        var challenge = ChallengeOf(Handler("clerk").Handle(Rq("refund")));
        Assert.Equal(StepUpGate.SelfApproval, Verify("clerk", challenge, "CLERK", "0000")["error"]);
        Assert.Equal(StepUpOutcome.SelfApproval, LastAudit.Outcome);
        for (var i = 0; i < StepUpGate.MaxFailures; i++) Verify("clerk", challenge, "pau", "0000");
        Assert.Equal(StepUpGate.TooMany, Verify("clerk", challenge, "pau", "1357")["error"]);
        Assert.Equal(StepUpOutcome.RateLimited, LastAudit.Outcome);
    }

    // ── picking the verifier ─────────────────────────────────────────────────────────────────────

    [Fact]
    public void The_app_picks_the_default_verifier()
    {
        _settings.Values[StepUpSettings.DefaultMethodKey] = "supervisor-pin";
        var challenge = ChallengeOf(Handler("clerk").Handle(Rq("byDefault")));
        Assert.Equal(("supervisor-pin", "credentials"), (challenge.Method, challenge.Input));
    }

    [Fact]
    public void The_verifiers_register_from_what_the_app_supplies_and_an_apps_own_wins()
    {
        Assert.Equal(["totp", "supervisor-totp", "pin", "supervisor-pin"],
            StepUpProviders.Of([], Secrets, new Directory(), new PinStore()).Select(p => p.Method));
        Assert.Equal(["totp", "pin"], StepUpProviders.Of([], Secrets, null, new PinStore()).Select(p => p.Method));
        Assert.Empty(StepUpProviders.Of([]));
        var own = new OwnTotp();
        var providers = StepUpProviders.Of([own], Secrets);
        Assert.Same(own, Assert.Single(providers));
    }

    [Fact]
    public void A_verifier_that_throws_confirms_nothing()
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(StepUpVerifiersDesk).Assembly),
            identity: () => new Identity(Roles: ["clerk"]) { Name = "zoe" })
        {
            StepUpProviders = [new Exploding()],
        };
        var challenge = ChallengeOf(handler.Handle(Rq("transfer")));
        var answer = handler.Handle(new RunActionRqDto
        {
            Route = "stepup-verifiers", ActionId = StepUpGate.VerifyAction, ServerSideType = typeof(StepUpVerifiersDesk).FullName,
            Parameters = new() { ["challenge"] = challenge.Challenge, ["response"] = "123456" },
        });
        var data = (Dictionary<string, object?>)((Dictionary<string, object?>)answer.Fragments.Single().Data!)["_stepUp"]!;
        Assert.Equal(StepUpGate.Wrong, data["error"]);
    }

    sealed class OwnTotp : IStepUpProvider
    {
        public string Method => "totp";
    }

    sealed class Exploding : IStepUpProvider
    {
        public string Method => "totp";

        public bool Verify(string response, Identity? caller) => throw new InvalidOperationException("secret store down");
    }
}
