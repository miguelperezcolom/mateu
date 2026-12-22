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

    /// <summary>Roles that make the confirmation unnecessary: a caller holding any of them runs the
    /// action without being asked. For a supervisor override the approver must hold one. (3.4)</summary>
    public string[] Roles { get; set; } = [];

    /// <summary>Permissions that make the confirmation unnecessary (as <see cref="Roles"/>; both
    /// declared → both must be satisfied, the [EyesOnly] rule). (3.4)</summary>
    public string[] Permissions { get; set; } = [];
}

/// <summary>What the user types to confirm who they are.</summary>
public enum StepUpInput
{
    Code,
    Password,
    Text,
    /// <summary>ANOTHER user's id and secret (a PIN, a password): a supervisor override. The
    /// provider implements <see cref="IStepUpProvider.Approve"/>. (3.4)</summary>
    Credentials,
    /// <summary>Nothing typed here: the user confirms at their IDENTITY PROVIDER — the renderer opens
    /// the challenge's <c>Url</c> (an OIDC re-authentication with <c>max_age</c> / <c>acr_values</c>)
    /// in a popup and sends back what the provider's callback hands it. (3.4)</summary>
    Redirect,
}

/// <summary>Who confirmed a [StepUp] action: the caller, or — a supervisor override — another user
/// who typed their own id and secret. An action method receives it as a parameter (null when the
/// caller held the authority and nobody was asked); <see cref="ActionAuditEvent.Approval"/> carries
/// it to the audit trail. Never the secret. (Mirrors Java's <c>StepUpApproval</c>.)</summary>
/// <param name="UserId">who approved: the user id typed for an override, else the caller's name</param>
/// <param name="Name">the approver's name as the provider knows it</param>
/// <param name="Method">the provider's method</param>
/// <param name="At">when it was approved</param>
/// <param name="Override">whether the approver is another user than the caller</param>
public sealed record StepUpApproval(string? UserId, string? Name, string Method, DateTimeOffset At, bool Override);

/// <summary>A way for the user to confirm who they are before a [StepUp] action runs — register it
/// as a service. Mateu issues and checks the challenge and the proof; the provider only checks what
/// the user typed.
///
/// <para>This is the VERIFIER strategy [StepUp] delegates to: <c>[StepUp(Method = …)]</c> picks one
/// per action; the setting <c>mateu.step-up.default-method</c> picks the app's default (else the
/// first registered). Mateu ships these, each active once the app supplies what it needs (3.4):
/// <c>totp</c> — an authenticator app code, with enrolment by QR code on first use (an
/// <see cref="IStepUpSecretRepository"/> service; without enrolment, an <see cref="ITotpSecrets"/>);
/// <c>supervisor-totp</c> — another user's id + their authenticator code (a repository and an
/// <see cref="IStepUpDirectory"/>); <c>pin</c> / <c>supervisor-pin</c> — the caller's own PIN /
/// another user's id + PIN (an <see cref="IStepUpPins"/>, plus a directory for the override);
/// <c>oidc</c> — a re-authentication at the identity provider (the <c>mateu.step-up.oidc.*</c>
/// settings). An app's own provider with the same method replaces Mateu's. (Mirrors Java's
/// <c>StepUpProvider</c>.)</para></summary>
public interface IStepUpProvider
{
    /// <summary>The id [StepUp(Method)] names, e.g. <c>totp</c>.</summary>
    string Method { get; }

    /// <summary>What the user types.</summary>
    StepUpInput Input => StepUpInput.Code;

    /// <summary>How many digits a <see cref="StepUpInput.Code"/> answer has (the secret field of a
    /// <see cref="StepUpInput.Credentials"/> answer, when it is a code): the renderer shows a numeric
    /// field of that length. 0: not a fixed-length code. (3.4)</summary>
    int Digits => 0;

    /// <summary>What <paramref name="caller"/> needs to set this verifier up, when they have not yet —
    /// the challenge then carries it (the renderer draws the QR code) and the first answer confirms
    /// it. Null (the default): nothing to set up. (3.4)</summary>
    StepUpEnrolment? Enrolment(Identity? caller) => null;

    /// <summary>For a <see cref="StepUpInput.Redirect"/> verifier: where the renderer sends the user to
    /// confirm (an authorization URL of the identity provider). Null otherwise. (3.4)</summary>
    string? RedirectUrl(Identity? caller) => null;

    /// <summary>The text shown above the field; null = the renderer's own.</summary>
    string? Prompt(Identity? caller) => null;

    /// <summary>Whether <paramref name="response"/> confirms <paramref name="caller"/>. A provider
    /// implementing <see cref="Approve"/> instead need not implement it (false by default).</summary>
    bool Verify(string response, Identity? caller) => false;

    /// <summary>Who approves — the approver's identity — or null when the answer approves nothing.
    /// By default <see cref="Verify"/>: the caller. A <see cref="StepUpInput.Credentials"/> provider
    /// looks <paramref name="userId"/> up, checks <paramref name="secret"/> (constant time, never
    /// logged) and answers THAT user's identity (Name, Roles, Permissions); null whether the user
    /// does not exist or the secret is wrong. Mateu refuses the caller themselves and an approver
    /// holding none of the [StepUp] Roles/Permissions. (3.4)</summary>
    Identity? Approve(string? userId, string secret, Identity? caller) =>
        Verify(secret, caller) ? caller ?? new Identity() : null;
}

/// <summary>What a user needs to set a verifier up the first time they are asked — today, an
/// authenticator app: the <c>otpauth://</c> URI (the QR code the renderer draws encodes it; tapping it
/// on a phone opens the authenticator) and the same secret in Base32 for typing it by hand. The only
/// answer of Mateu that ever carries a secret: shown once, to the signed-in user, before anything was
/// stored as theirs. (3.4; mirrors Java's <c>StepUpEnrolment</c>.)</summary>
/// <param name="Uri"><c>otpauth://totp/&lt;issuer&gt;:&lt;user&gt;?secret=…&amp;issuer=…&amp;digits=6&amp;period=30</c></param>
/// <param name="Secret">the Base32 secret, for typing it into the app</param>
public sealed record StepUpEnrolment(string Uri, string Secret)
{
    // never the secret in a log line that prints the record
    public override string ToString() => "StepUpEnrolment[…]";
}

/// <summary>Where Mateu keeps the per-user secrets of its step-up verifiers (the TOTP secrets of
/// authenticator apps, an enrolment waiting for its confirmation code): a plain key–value store the
/// app registers as a service — a table, a column of its users, a vault.
///
/// <para>The values Mateu hands over are ALREADY ENCRYPTED (AES-256-GCM, bound to the key they are
/// stored under) with the setting <c>mateu.step-up.secret-store-key</c>: the repository stores opaque
/// text and never sees a secret. Keys look like <c>totp:&lt;user id&gt;</c>; values fit in 512
/// characters. The format is Java's: a store written by one backend is read by the other.</para>
///
/// <para>Registering one activates the <c>totp</c> verifier (with enrolment) and — with an
/// <see cref="IStepUpDirectory"/> — <c>supervisor-totp</c>. <see cref="InMemoryStepUpSecretRepository"/>
/// is the demo one (forgets everything on restart). (3.4)</para></summary>
public interface IStepUpSecretRepository
{
    /// <summary>The value stored under <paramref name="key"/>, or null.</summary>
    string? Load(string key);

    /// <summary>Stores <paramref name="value"/> under <paramref name="key"/>, replacing what was there.</summary>
    void Save(string key, string value);

    /// <summary>Forgets <paramref name="key"/> (nothing happens when it is not there).</summary>
    void Delete(string key);
}

/// <summary>An <see cref="IStepUpSecretRepository"/> in memory — FOR DEMOS AND TESTS: everything
/// enrolled is forgotten when the process stops, and each instance of the app has its own. With this
/// one (and only this one) Mateu may encrypt with a random key of the process when
/// <c>mateu.step-up.secret-store-key</c> is not set. (3.4)</summary>
public sealed class InMemoryStepUpSecretRepository : IStepUpSecretRepository
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> _values = new();

    public string? Load(string key) => key is not null && _values.TryGetValue(key, out var value) ? value : null;

    public void Save(string key, string value) => _values[key] = value;

    public void Delete(string key)
    {
        if (key is not null) _values.TryRemove(key, out _);
    }
}

/// <summary>Who a user is, by the id typed in a SUPERVISOR OVERRIDE prompt: the identity Mateu checks
/// the [StepUp] Roles / Permissions against once the approver's secret (their PIN, their
/// authenticator code) matched — an LDAP lookup, your users table, Keycloak's admin API. With
/// <see cref="IStepUpPins"/> it activates <c>supervisor-pin</c>; with an
/// <see cref="IStepUpSecretRepository"/>, <c>supervisor-totp</c>. (3.4)</summary>
public interface IStepUpDirectory
{
    /// <summary>The user's identity (their Name as the app knows them, their roles and permissions),
    /// or null when there is no such user (or they may approve nothing: disabled, locked…).</summary>
    Identity? Find(string userId);
}

/// <summary>The app's store of step-up PINs, HASHED: register it as a service and Mateu's <c>pin</c>
/// verifier (the caller's own PIN) is active; with an <see cref="IStepUpDirectory"/> also
/// <c>supervisor-pin</c> (another user's id + PIN). Mateu compares in constant time, limits attempts
/// per caller and locks a user id out after repeated failures.
///
/// <para>Store what <see cref="Hash(string)"/> answers
/// (<c>pbkdf2-sha256$&lt;iterations&gt;$&lt;salt&gt;$&lt;hash&gt;</c>), never the PIN — the same format
/// as Java's <c>StepUpPins.hash</c>, so a hash written by either backend matches in the other. (3.4)</para></summary>
public interface IStepUpPins
{
    /// <summary>PBKDF2 iterations <see cref="Hash(string)"/> uses (OWASP 2023 guidance for
    /// PBKDF2-HMAC-SHA256).</summary>
    const int Iterations = 600_000;

    /// <summary>The stored hash of <paramref name="userId"/>'s PIN (<see cref="Hash(string)"/>'s
    /// format), or null.</summary>
    string? PinHashFor(string userId);

    /// <summary>The value to store for <paramref name="pin"/>: PBKDF2-HMAC-SHA256, random 16-byte salt.</summary>
    static string Hash(string pin) => Hash(pin, Iterations);

    /// <summary><see cref="Hash(string)"/> with a number of iterations of your own (tests: fewer).</summary>
    static string Hash(string pin, int iterations)
    {
        if (string.IsNullOrEmpty(pin)) throw new ArgumentException("A PIN cannot be empty", nameof(pin));
        var salt = System.Security.Cryptography.RandomNumberGenerator.GetBytes(16);
        return "pbkdf2-sha256$" + iterations + "$" + B64(salt) + "$" + B64(Derive(pin, salt, iterations));
    }

    /// <summary>PBKDF2-HMAC-SHA256 of <paramref name="pin"/> (UTF-8, like Java's PBEKeySpec), 32 bytes.</summary>
    static byte[] Derive(string pin, byte[] salt, int iterations) =>
        System.Security.Cryptography.Rfc2898DeriveBytes.Pbkdf2(pin, salt, iterations,
            System.Security.Cryptography.HashAlgorithmName.SHA256, 32);

    /// <summary>Whether <paramref name="pin"/> matches <paramref name="storedHash"/>
    /// (<see cref="Hash(string)"/>'s format), in constant time. False for a null / malformed hash.</summary>
    static bool Matches(string? storedHash, string? pin)
    {
        if (storedHash is null || string.IsNullOrEmpty(pin)) return false;
        var parts = storedHash.Split('$');
        if (parts.Length != 4 || parts[0] != "pbkdf2-sha256") return false;
        if (!int.TryParse(parts[1], System.Globalization.NumberStyles.None,
                System.Globalization.CultureInfo.InvariantCulture, out var iterations)
            || iterations < 1 || iterations > 10_000_000) return false;
        try
        {
            var salt = UnB64(parts[2]);
            var expected = UnB64(parts[3]);
            return System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
                Derive(pin, salt, iterations), expected);
        }
        catch (FormatException) { return false; }
    }

    /// <summary>A hash no PIN matches: compare against it when the user is unknown (same time spent).</summary>
    static string UnknownUserHash() =>
        "pbkdf2-sha256$" + Iterations + "$AAAAAAAAAAAAAAAAAAAAAA$"
        + B64(System.Text.Encoding.UTF8.GetBytes("no-such-user-no-such-pin-0123456"));

    // Java writes Base64 WITHOUT padding and its decoder takes it with or without: both here too
    private static string B64(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=');

    private static byte[] UnB64(string text) =>
        Convert.FromBase64String(text.TrimEnd('=') + new string('=', (4 - text.TrimEnd('=').Length % 4) % 4));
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
