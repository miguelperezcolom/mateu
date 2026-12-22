using System.Security.Cryptography;
using System.Text;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("override-price"), Title("Price override")]
public class OverridePrice
{
    public static StepUpApproval? Received;
    public string Order { get; set; } = "O-1";
    public int Price { get; set; } = 80;

    [Button, StepUp(Method = "supervisor", Permissions = ["prices.override"])]
    public string OverridePriceAction(StepUpApproval? approval)
    {
        Received = approval;
        return "Price " + Price + (approval is null ? "" : " approved by " + approval.UserId);
    }
}

/// <summary>Supervisor override (mirrors Java's SupervisorOverrideSyncTest): another user approves a
/// [StepUp] action with their own id and PIN; the action receives who approved; a caller holding the
/// authority is not asked.</summary>
[Collection("ProcessWideState")]
public class SupervisorOverrideTests
{
    sealed class Supervisors : IStepUpProvider
    {
        static readonly Dictionary<string, (string Pin, Identity Who)> Users = new()
        {
            ["ana"] = ("4321", new Identity(Roles: ["supervisor"], Permissions: ["prices.override"]) { Name = "ana" }),
            ["bob"] = ("1111", new Identity(Roles: ["clerk"]) { Name = "bob" }),
            ["clerk"] = ("0000", new Identity(Roles: ["clerk"]) { Name = "clerk" }),
        };

        public string Method => "supervisor";

        public StepUpInput Input => StepUpInput.Credentials;

        public Identity? Approve(string? userId, string secret, Identity? caller) =>
            userId is not null && Users.TryGetValue(userId, out var u)
            && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(u.Pin), Encoding.UTF8.GetBytes(secret))
                ? u.Who
                : null;
    }

    static SyncHandler Handler(string user, string? proof = null, Identity? identity = null) =>
        new(new MateuRegistry(typeof(OverridePrice).Assembly),
            identity: () => identity ?? new Identity(Roles: ["clerk"]) { Name = user })
        {
            RequestHeader = name => name == StepUpGate.Header ? proof : null,
            StepUpProviders = [new Supervisors()],
        };

    static RunActionRqDto Override() => new()
    {
        Route = "override-price", ConsumedRoute = "override-price", ActionId = "overridePriceAction",
        ServerSideType = typeof(OverridePrice).FullName, InitiatorComponentId = "cmp-1",
        ComponentState = new() { ["order"] = "O-1", ["price"] = 80 },
    };

    static StepUpChallengeDto ChallengeOf(UIIncrementDto answer) =>
        (StepUpChallengeDto)answer.Commands.Single(c => c.Type == "StepUpRequired").Data!;

    static Dictionary<string, object?> Verify(string caller, StepUpChallengeDto challenge, string? user, string pin)
    {
        var parameters = new Dictionary<string, object?> { ["challenge"] = challenge.Challenge, ["response"] = pin };
        if (user is not null) parameters["user"] = user;
        var answer = Handler(caller).Handle(new RunActionRqDto
        {
            Route = "override-price", ActionId = StepUpGate.VerifyAction,
            ServerSideType = typeof(OverridePrice).FullName, Parameters = parameters,
        });
        var data = (Dictionary<string, object?>)answer.Fragments.Single().Data!;
        return (Dictionary<string, object?>)data["_stepUp"]!;
    }

    [Fact]
    public void A_supervisor_approves_and_the_action_receives_and_audits_the_approval()
    {
        StepUpGate.Reset();
        OverridePrice.Received = null;
        var challenge = ChallengeOf(Handler("c-ok").Handle(Override()));
        Assert.Equal(("supervisor", "credentials"), (challenge.Method, challenge.Input));
        var verified = Verify("c-ok", challenge, "ana", "4321");
        var proof = (string)verified["proof"]!;
        Assert.DoesNotContain("4321", proof);
        using var observed = Mateu.Core.Observability.RequestObservation.Begin()!;
        var answer = Handler("c-ok", proof).Handle(Override());
        Assert.Equal("Price 80 approved by ana", answer.Messages.Single().Text);
        var approval = OverridePrice.Received!;
        Assert.Equal(("ana", "ana", "supervisor", true), (approval.UserId, approval.Name, approval.Method, approval.Override));
        Assert.Equal("ana", observed.Approval?.UserId);
    }

    [Fact]
    public void A_caller_holding_the_permission_runs_without_being_asked()
    {
        StepUpGate.Reset();
        OverridePrice.Received = null;
        var boss = new Identity(Roles: ["clerk"], Permissions: ["prices.override"]) { Name = "boss" };
        var answer = Handler("boss", identity: boss).Handle(Override());
        Assert.DoesNotContain(answer.Commands, c => c.Type == "StepUpRequired");
        Assert.Equal("Price 80", answer.Messages.Single().Text);
        Assert.Null(OverridePrice.Received);
    }

    [Fact]
    public void Wrong_pin_unknown_user_and_an_approver_without_the_permission_are_told_the_same()
    {
        StepUpGate.Reset();
        var challenge = ChallengeOf(Handler("c-wrong").Handle(Override()));
        Assert.Equal(StepUpGate.WrongCredentials, Verify("c-wrong", challenge, "ana", "9999")["error"]);
        Assert.Equal(StepUpGate.WrongCredentials, Verify("c-wrong", challenge, "nobody", "9999")["error"]);
        Assert.Equal(StepUpGate.WrongCredentials, Verify("c-wrong", challenge, "bob", "1111")["error"]);
        Assert.Equal(StepUpGate.WrongCredentials, Verify("c-wrong", challenge, null, "4321")["error"]);
    }

    [Fact]
    public void The_caller_cannot_approve_themselves()
    {
        StepUpGate.Reset();
        var challenge = ChallengeOf(Handler("clerk").Handle(Override()));
        Assert.Equal(StepUpGate.SelfApproval, Verify("clerk", challenge, " CLERK ", "0000")["error"]);
    }

    [Fact]
    public void Failed_overrides_are_rate_limited()
    {
        StepUpGate.Reset();
        var challenge = ChallengeOf(Handler("c-limit").Handle(Override()));
        for (var i = 0; i < StepUpGate.MaxFailures; i++)
            Assert.Equal(StepUpGate.WrongCredentials, Verify("c-limit", challenge, "ana", "0000")["error"]);
        Assert.Equal(StepUpGate.TooMany, Verify("c-limit", challenge, "ana", "4321")["error"]);
    }
}
