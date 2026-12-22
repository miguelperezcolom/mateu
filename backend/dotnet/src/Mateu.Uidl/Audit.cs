namespace Mateu.Uidl;

// The audit hook — C# analogues of the Java uidl types io.mateu.uidl.audit.*.
// EXPERIMENTAL: may change in a minor release.

/// <summary>How a Mateu request ended: the <c>mateu.outcome</c> of its activity and metrics, and the
/// outcome an <see cref="IActionAuditListener"/> hears. EXPERIMENTAL. (C# analogue of
/// io.mateu.uidl.audit.ActionOutcome.)</summary>
public enum ActionOutcome
{
    /// <summary>The request was answered as asked.</summary>
    Ok,
    /// <summary>Refused with a message meant for the user (a <see cref="UserFacingException"/> or a
    /// validation error).</summary>
    UserError,
    /// <summary>Refused (403): the caller may not see the route or run the action.</summary>
    Forbidden,
    /// <summary>The route, or the record it names, does not exist.</summary>
    NotFound,
    /// <summary>A bug: the user saw "Something went wrong" with a reference id.</summary>
    Error,
}

/// <summary>One Mateu request, as an audit trail needs it: who did what, on which records, when and
/// how it ended. It never carries field values, component state or action parameters.
/// EXPERIMENTAL. (C# analogue of io.mateu.uidl.audit.ActionAuditEvent.)</summary>
/// <param name="Principal">the caller's name, as the host authenticated them (null = anonymous)</param>
/// <param name="Identity">the caller's identity dimensions (the adapter's
/// mapping of <c>HttpContext.User</c>); null = anonymous</param>
/// <param name="Route">the route the request was sent to, as sent</param>
/// <param name="ActionId">the action that ran; empty for a load of the route</param>
/// <param name="View">the full name of the view type the request resolved to (else the server-side
/// type the client named); null when it resolved to nothing</param>
/// <param name="RecordIds">the ids of the records the action acted on, when the CRUD knows them
/// (save, create, delete, restore, update-row); empty otherwise</param>
/// <param name="At">when the request started</param>
/// <param name="DurationMillis">how long it took</param>
/// <param name="Outcome">how it ended</param>
/// <param name="CorrelationId">the request's correlation id (<c>X-Mateu-Correlation-Id</c>, else
/// the trace id)</param>
/// <param name="ErrorReference">the reference the user was shown, for <see cref="ActionOutcome.Error"/></param>
/// <param name="Approval">who confirmed the [StepUp] action (the caller, or the supervisor who
/// approved an override); null when no confirmation was asked (3.4)</param>
public sealed record ActionAuditEvent(
    string? Principal,
    Identity? Identity,
    string Route,
    string ActionId,
    string? View,
    IReadOnlyList<string> RecordIds,
    DateTimeOffset At,
    long DurationMillis,
    ActionOutcome Outcome,
    string? CorrelationId,
    string? ErrorReference,
    StepUpApproval? Approval = null)
{
    /// <summary>Whether the action is Mateu's own plumbing (its id starts with <c>_</c>:
    /// <c>__restfetch__</c>, <c>_keep-alive</c>…) rather than something the user did.</summary>
    public bool ReservedAction => ActionId.StartsWith('_');
}

/// <summary>Hears every Mateu request once it has ended — the hook for an audit trail. Register any
/// number of services of this type; each hears the same event. A listener that throws does not
/// fail the request: Mateu logs it once per listener type and goes on. Keep it quick (hand the
/// event to a queue when the trail is remote). EXPERIMENTAL. (C# analogue of
/// io.mateu.uidl.audit.ActionAuditListener.)</summary>
public interface IActionAuditListener
{
    void OnAction(ActionAuditEvent auditEvent);
}

/// <summary>What a step-up attempt ([StepUp]) came to. (3.4; C# analogue of
/// io.mateu.uidl.audit.StepUpAuditEvent.Outcome — a top-level enum here, since a nested type cannot
/// share the name of the record's <c>Outcome</c> property.)</summary>
public enum StepUpOutcome
{
    /// <summary>The answer confirmed it: a proof was issued.</summary>
    Confirmed,
    /// <summary>A first code confirmed a new authenticator: enrolled (and confirmed).</summary>
    Enrolled,
    /// <summary>The answer confirmed nothing (wrong code / PIN, unknown user, no authority).</summary>
    Refused,
    /// <summary>A supervisor override named the caller themselves.</summary>
    SelfApproval,
    /// <summary>The caller ran out of attempts in the window.</summary>
    RateLimited,
    /// <summary>The approver's user id is locked out after repeated failures.</summary>
    LockedOut,
}

/// <summary>One answer of step-up verification ([StepUp]) — confirmed, refused, locked out, enrolled —
/// as <see cref="IStepUpAuditListener"/>s hear it. Never carries what was typed. (3.4; C# analogue
/// of io.mateu.uidl.audit.StepUpAuditEvent.)</summary>
/// <param name="At">when</param>
/// <param name="Outcome">what happened</param>
/// <param name="Caller">who was asking (the signed-in user's name)</param>
/// <param name="Approver">who approved: the caller themselves, or — a supervisor override — the
/// approver's user id; null unless the outcome is <see cref="StepUpOutcome.Confirmed"/> or
/// <see cref="StepUpOutcome.Enrolled"/> (a refused override never records the user id typed: it may
/// be a password typed in the wrong field)</param>
/// <param name="ActionId">the action waiting for the confirmation</param>
/// <param name="Method">the verifier's method (<c>totp</c>, <c>supervisor-pin</c>, <c>oidc</c>…)</param>
/// <param name="Input">the verifier's kind of answer (<c>code</c>, <c>password</c>,
/// <c>credentials</c>, <c>redirect</c>…)</param>
public sealed record StepUpAuditEvent(
    DateTimeOffset At,
    StepUpOutcome Outcome,
    string? Caller,
    string? Approver,
    string? ActionId,
    string? Method,
    string? Input);

/// <summary>Hears every answer of step-up verification — approvals and failures: who asked, when, for
/// which action, with which verifier, and who approved. Register any number of services of this type.
/// A listener that throws does not change the answer (Mateu logs it and goes on). The action that runs
/// afterwards is heard by <see cref="IActionAuditListener"/> too, with its <c>Approval</c>. (3.4; C#
/// analogue of io.mateu.uidl.audit.StepUpAuditListener.)</summary>
public interface IStepUpAuditListener
{
    void OnStepUp(StepUpAuditEvent stepUpEvent);
}
