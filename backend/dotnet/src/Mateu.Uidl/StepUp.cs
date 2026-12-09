namespace Mateu.Uidl;

/// <summary>The action asks the user to confirm who they are right before it runs (step-up
/// authentication) — a one-time code, a password… through an <see cref="IStepUpProvider"/>.
/// (Mirrors Java's <c>@StepUp</c>.)
///
/// <para>The server refuses to run it until the request carries a PROOF it issued itself:
/// short-lived, single-use and bound to the caller, the view, the action and the payload. Without
/// one it answers a <c>StepUpRequired</c> command with a signed challenge; the renderer asks, sends
/// the answer to <c>_step-up-verify</c> and repeats the request with the proof in the
/// <c>X-Mateu-Step-Up</c> header.</para>
///
/// <para>On a method: that action. On a class (a crud, an editable view): the actions named in
/// <see cref="Actions"/> (save, create, delete, update-row…).</para></summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class, Inherited = true)]
public sealed class StepUpAttribute : Attribute
{
    /// <summary>How long the proof stays valid after the user confirmed (ISO-8601 duration).</summary>
    public string MaxAge { get; set; } = "PT5M";

    /// <summary>The provider's method (totp, password…); empty = the app's only provider.</summary>
    public string Method { get; set; } = "";

    /// <summary>On a class: the action ids that need it. Ignored on a method.</summary>
    public string[] Actions { get; set; } = [];
}

/// <summary>What the user types to confirm who they are.</summary>
public enum StepUpInput
{
    Code,
    Password,
    Text,
}

/// <summary>A way for the user to confirm who they are before a [StepUp] action runs — register it
/// as a service. Mateu issues and checks the challenge and the proof; the provider only checks what
/// the user typed. Mateu ships TOTP (active when an <see cref="ITotpSecrets"/> service exists); a
/// password re-check or an OIDC re-authentication is a provider the app writes.</summary>
public interface IStepUpProvider
{
    /// <summary>The id [StepUp(Method)] names, e.g. <c>totp</c>.</summary>
    string Method { get; }

    /// <summary>What the user types.</summary>
    StepUpInput Input => StepUpInput.Code;

    /// <summary>The text shown above the field; null = the renderer's own.</summary>
    string? Prompt(Identity? caller) => null;

    /// <summary>Whether <paramref name="response"/> confirms <paramref name="caller"/>.</summary>
    bool Verify(string response, Identity? caller);
}

/// <summary>The app's store of TOTP secrets (Base32): register one as a service and Mateu's
/// built-in <c>totp</c> step-up provider (RFC 6238: SHA-1, 6 digits, 30 s, one step of drift) is
/// active.</summary>
public interface ITotpSecrets
{
    /// <summary>The caller's secret in Base32, or null when they have none.</summary>
    string? SecretFor(Identity? caller);
}

/// <summary>Step-up declared as DATA — the <c>stepUp:</c> of a <c>sources.yaml</c> entry: every
/// call the server makes for that source waits for a proof. Such a source is always proxied.</summary>
public sealed record StepUpPolicy(string? MaxAge = null, string? Method = null);
