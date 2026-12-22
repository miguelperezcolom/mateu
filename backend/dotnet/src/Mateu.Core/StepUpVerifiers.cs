using System.Security.Cryptography;
using System.Text;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

// Mateu's own step-up verifiers (3.4) — the .NET port of Java's io.mateu.core.infra.security.stepup
// (StepUpSettings, StepUpSecretVault, TotpReplay, TotpOverrideStepUpProvider, PinStepUpProvider,
// StepUpLockout, StepUpAudit, StepUpProviders). The formats that leave the process — the encrypted
// values of the secret store, the PIN hashes — are Java's byte for byte, so either backend reads
// what the other wrote.

/// <summary>The settings of step-up verification (<c>mateu.step-up.*</c>). Java reads them through
/// MateuSettings (system property, the framework's configuration, the environment variable); here
/// through <see cref="Source"/>, which the ASP.NET Core adapter points at the app's
/// <c>IConfiguration</c> (the key as written, or with ':' for '.') and then the environment variable
/// (<c>MATEU_STEP_UP_SECRET_STORE_KEY</c>…). Without an adapter: the environment variable.</summary>
internal static class StepUpSettings
{
    /// <summary>The method a [StepUp] naming none uses; unset: the first registered verifier.</summary>
    public const string DefaultMethodKey = "mateu.step-up.default-method";

    /// <summary>The key the secrets kept in an <see cref="IStepUpSecretRepository"/> are encrypted with.</summary>
    public const string SecretStoreKey = "mateu.step-up.secret-store-key";

    /// <summary>The issuer authenticator apps show next to the account (default <c>Mateu</c>).</summary>
    public const string TotpIssuer = "mateu.step-up.totp.issuer";

    /// <summary>Steps of 30 s accepted either side of now (clock drift), 0–10, default 1.</summary>
    public const string TotpSkewSteps = "mateu.step-up.totp.skew-steps";

    /// <summary>Whether a caller with no authenticator yet enrols one at the prompt (default true).</summary>
    public const string TotpEnrolOnFirstUse = "mateu.step-up.totp.enrol-on-first-use";

    /// <summary>Failures against one approver user id before it is locked out (default 5).</summary>
    public const string LockoutMaxFailuresKey = "mateu.step-up.lockout.max-failures";

    /// <summary>How long a locked-out user id stays locked, in minutes (default 15).</summary>
    public const string LockoutMinutes = "mateu.step-up.lockout.minutes";

    /// <summary>Where the settings are read (the adapter sets it; tests replace it).</summary>
    internal static Func<string, string?> Source { get; set; } = SignInProviders.FromEnvironment;

    internal static string? Get(string key) => Source(key) is { } value && !string.IsNullOrWhiteSpace(value) ? value.Trim() : null;

    internal static string? DefaultMethod => Get(DefaultMethodKey);

    internal static string Issuer => Get(TotpIssuer) ?? "Mateu";

    internal static int SkewSteps => Math.Clamp(Integer(TotpSkewSteps, 1), 0, 10);

    internal static bool EnrolOnFirstUse => Get(TotpEnrolOnFirstUse) is not { } value || bool.TryParse(value, out var on) && on;

    internal static int LockoutMaxFailures => Math.Max(1, Integer(LockoutMaxFailuresKey, 5));

    internal static long LockoutSeconds => Math.Max(1, Integer(LockoutMinutes, 15)) * 60L;

    internal static int Integer(string key, int fallback) =>
        Get(key) is { } value && int.TryParse(value, System.Globalization.NumberStyles.AllowLeadingSign,
            System.Globalization.CultureInfo.InvariantCulture, out var n) ? n : fallback;
}

/// <summary>The per-user TOTP secrets, ENCRYPTED AT REST in the app's
/// <see cref="IStepUpSecretRepository"/>: AES-256-GCM, a random 96-bit nonce per value, the repository
/// key as associated data (a value copied under another user's key does not decrypt). The key is
/// SHA-256 of the setting <c>mateu.step-up.secret-store-key</c>; with the demo
/// <see cref="InMemoryStepUpSecretRepository"/> and no key set, a random key of the process.
///
/// <para>Stored as Java stores it — Base64 (padded) of <c>0x01 ‖ nonce(12) ‖ ciphertext ‖ tag(16)</c> —
/// so a store written by the Java backend is read here and back.</para>
///
/// <para>Keys: <c>totp:&lt;user&gt;</c> (confirmed) and <c>totp-pending:&lt;user&gt;</c> (an enrolment
/// waiting for its first code, with when it started: it expires after
/// <see cref="PendingTtlSeconds"/> seconds). User ids are lower-cased and trimmed.</para></summary>
internal sealed class StepUpSecretVault(IStepUpSecretRepository repository)
{
    public const long PendingTtlSeconds = 600;
    private const byte Version = 1;
    private const int NonceSize = 12;
    private const int TagSize = 16;
    private static readonly byte[] RandomKey = RandomNumberGenerator.GetBytes(32);

    /// <summary>Whether the vault can encrypt: a key is set, or the repository is the in-memory demo one.</summary>
    public bool Usable => Key() is not null;

    /// <summary>The user's confirmed secret (Base32), or null.</summary>
    public string? Confirmed(string userId) => Read("totp:" + Normal(userId));

    /// <summary>The secret of the user's enrolment in progress (not expired), or null.</summary>
    public string? Pending(string userId)
    {
        var key = "totp-pending:" + Normal(userId);
        var value = Read(key);
        if (value is null) return null;
        var bar = value.IndexOf('|');
        if (bar <= 0 || !long.TryParse(value[..bar], out var since)) return null;
        if (since + PendingTtlSeconds < StepUpTokens.Now())
        {
            repository.Delete(key);
            return null;
        }
        return value[(bar + 1)..];
    }

    /// <summary>Starts an enrolment: a fresh secret, kept as pending.</summary>
    public string StartEnrolment(string userId)
    {
        var secret = Totp.NewSecret();
        Write("totp-pending:" + Normal(userId), StepUpTokens.Now() + "|" + secret);
        return secret;
    }

    /// <summary>The first code matched: the pending secret becomes the user's.</summary>
    public void Confirm(string userId, string secret)
    {
        Write("totp:" + Normal(userId), secret);
        repository.Delete("totp-pending:" + Normal(userId));
    }

    internal static string Normal(string? userId) => userId?.Trim().ToLowerInvariant() ?? "";

    private string? Read(string key)
    {
        var stored = repository.Load(key);
        if (string.IsNullOrWhiteSpace(stored)) return null;
        if (Key() is not { } k) return null;
        try
        {
            var bytes = Convert.FromBase64String(stored);
            if (bytes.Length < 1 + NonceSize + TagSize || bytes[0] != Version) return null;
            var nonce = bytes.AsSpan(1, NonceSize);
            var sealedLength = bytes.Length - 1 - NonceSize - TagSize;
            var cipher = bytes.AsSpan(1 + NonceSize, sealedLength);
            var tag = bytes.AsSpan(1 + NonceSize + sealedLength, TagSize);
            var plain = new byte[sealedLength];
            using var aes = new AesGcm(k, TagSize);
            aes.Decrypt(nonce, cipher, tag, plain, Encoding.UTF8.GetBytes(key));
            return Encoding.UTF8.GetString(plain);
        }
        catch (Exception e) when (e is CryptographicException or FormatException)
        {
            // tampered, another key, or another user's value: as if none (never logs the value)
            MateuLogging.For("Mateu.StepUp").LogWarning(
                "A step-up secret could not be decrypted (wrong {Setting} or tampered value)", StepUpSettings.SecretStoreKey);
            return null;
        }
    }

    private void Write(string key, string plain)
    {
        var k = Key() ?? throw new InvalidOperationException(StepUpSettings.SecretStoreKey + " is not set");
        var nonce = RandomNumberGenerator.GetBytes(NonceSize);
        var data = Encoding.UTF8.GetBytes(plain);
        var output = new byte[1 + NonceSize + data.Length + TagSize];
        output[0] = Version;
        nonce.CopyTo(output, 1);
        using (var aes = new AesGcm(k, TagSize))
            aes.Encrypt(nonce, data, output.AsSpan(1 + NonceSize, data.Length),
                output.AsSpan(1 + NonceSize + data.Length, TagSize), Encoding.UTF8.GetBytes(key));
        repository.Save(key, Convert.ToBase64String(output));
    }

    private byte[]? Key()
    {
        if (StepUpSettings.Get(StepUpSettings.SecretStoreKey) is { } configured)
            return SHA256.HashData(Encoding.UTF8.GetBytes(configured));
        return repository is InMemoryStepUpSecretRepository ? RandomKey : null;
    }
}

/// <summary>Replay protection of TOTP codes: per user (hashed), the last step whose code was accepted —
/// that code, or an older one, is refused afterwards, so a code seen over the shoulder cannot be
/// reused within its window. In memory, bounded; per instance (behind a load balancer the window a
/// code could be replayed on ANOTHER instance is its 30–90 seconds, and the proof itself stays single
/// use).</summary>
internal static class TotpReplay
{
    private static readonly Dictionary<string, long> LastStep = new();

    /// <summary>Whether <paramref name="step"/> is newer than the last accepted for
    /// <paramref name="who"/>; if so, remembers it.</summary>
    internal static bool Accept(string who, long step)
    {
        var key = StepUpTokens.Sha256(who);
        lock (LastStep)
        {
            if (LastStep.TryGetValue(key, out var last) && step <= last) return false;
            // bounded: Java evicts the least recently used; dropping all only re-opens the 30–90 s
            // window of the codes in flight, which the single-use proof still covers
            if (LastStep.Count > 10_000) LastStep.Clear();
            LastStep[key] = step;
            return true;
        }
    }

    internal static void Reset()
    {
        lock (LastStep) LastStep.Clear();
    }
}

/// <summary>Supervisor override with an AUTHENTICATOR APP (<c>supervisor-totp</c>): another user types
/// their id and the current code of their authenticator at the caller's screen; Mateu checks the code
/// against THEIR secret in the same encrypted store the <c>totp</c> verifier enrols into, and asks the
/// <see cref="IStepUpDirectory"/> who they are (Mateu then checks the [StepUp] Roles / Permissions).
/// Their password never travels; a code is accepted once. The IdP-friendly override: an OIDC
/// re-authentication would sign the SUPERVISOR into the clerk's browser.</summary>
internal sealed class TotpOverrideStepUpProvider(IStepUpSecretRepository repository, IStepUpDirectory directory)
    : IStepUpProvider
{
    public const string MethodName = "supervisor-totp";
    private readonly StepUpSecretVault _vault = new(repository);

    public string Method => MethodName;

    public StepUpInput Input => StepUpInput.Credentials;

    public int Digits => Totp.Digits;

    public Identity? Approve(string? userId, string secret, Identity? caller)
    {
        if (userId is null || !_vault.Usable) return null;
        var stored = _vault.Confirmed(userId);
        // unknown user and wrong code take the same path: compare against a throwaway secret
        var matched = TotpStepUpProvider.Accepts(stored ?? Totp.NewSecret(), userId, secret);
        return matched && stored is not null ? directory.Find(userId) : null;
    }
}

/// <summary>PIN verifiers over the app's <see cref="IStepUpPins"/> (hashed, PBKDF2): <c>pin</c> — the
/// caller's own PIN — and <c>supervisor-pin</c> — another user's id + PIN (a supervisor override; who
/// they are comes from the <see cref="IStepUpDirectory"/>). Compared in constant time; an unknown user
/// costs the same hash as a known one. Attempts are limited per caller, and an approver id is locked
/// out after repeated failures (by <see cref="StepUpGate.Verify"/>).</summary>
internal sealed class PinStepUpProvider(IStepUpPins pins, IStepUpDirectory? directory = null) : IStepUpProvider
{
    public const string MethodName = "pin";
    public const string OverrideMethodName = "supervisor-pin";

    public string Method => directory is null ? MethodName : OverrideMethodName;

    public StepUpInput Input => directory is null ? StepUpInput.Password : StepUpInput.Credentials;

    public Identity? Approve(string? userId, string secret, Identity? caller)
    {
        var who = directory is null ? caller?.Name : userId;
        if (string.IsNullOrWhiteSpace(who)) return null;
        var hash = pins.PinHashFor(who);
        var matched = IStepUpPins.Matches(hash ?? IStepUpPins.UnknownUserHash(), secret);
        if (!matched || hash is null) return null;
        return directory is null ? caller : directory.Find(who);
    }
}

/// <summary>Lock-out of an APPROVER's user id after repeated failed supervisor overrides — whoever the
/// callers were: <c>mateu.step-up.lockout.max-failures</c> (default 5) within the lock-out period lock
/// the id for <c>mateu.step-up.lockout.minutes</c> (default 15). On top of the per-caller attempt
/// limit: it stops a PIN being guessed from several sessions. Keyed by the typed id (hashed), existing
/// or not — locking reveals nothing about which ids exist. In memory, per instance.</summary>
internal static class StepUpLockout
{
    private static readonly Dictionary<string, List<long>> Failures = new();

    internal static bool Locked(string userId)
    {
        var now = StepUpTokens.Now();
        lock (Failures)
        {
            if (!Failures.TryGetValue(Key(userId), out var times)) return false;
            times.RemoveAll(t => t < now - StepUpSettings.LockoutSeconds);
            return times.Count >= StepUpSettings.LockoutMaxFailures;
        }
    }

    internal static void Failed(string userId)
    {
        var now = StepUpTokens.Now();
        var key = Key(userId);
        lock (Failures)
        {
            if (Failures.Count > 10_000 && !Failures.ContainsKey(key)) Failures.Clear();
            if (!Failures.TryGetValue(key, out var times)) Failures[key] = times = [];
            times.Add(now);
        }
    }

    internal static void Succeeded(string userId)
    {
        lock (Failures) Failures.Remove(Key(userId));
    }

    private static string Key(string userId) => StepUpTokens.Sha256("approver|" + StepUpSecretVault.Normal(userId));

    internal static void Reset()
    {
        lock (Failures) Failures.Clear();
    }
}

/// <summary>Hands every step-up answer to the app's <see cref="IStepUpAuditListener"/>s (and logs it,
/// at Information for approvals, Warning for lock-outs and rate limits). Never anything typed: a
/// refused override records no user id.</summary>
internal static class StepUpAudit
{
    private static readonly HashSet<Type> FailedListeners = [];

    internal static void Publish(StepUpOutcome outcome, string? caller, string? approver, string? actionId,
        string? method, string? input)
    {
        var stepUpEvent = new StepUpAuditEvent(DateTimeOffset.FromUnixTimeSeconds(StepUpTokens.Now()), outcome, caller,
            approver, actionId, method, input);
        var log = MateuLogging.For("Mateu.StepUp");
        switch (outcome)
        {
            case StepUpOutcome.Confirmed or StepUpOutcome.Enrolled:
                log.LogInformation("Step-up {Outcome} for action {ActionId} (method {Method}), approver {Approver}",
                    outcome, actionId, method, approver);
                break;
            case StepUpOutcome.RateLimited or StepUpOutcome.LockedOut:
                log.LogWarning("Step-up {Outcome} for action {ActionId} (method {Method})", outcome, actionId, method);
                break;
            default:
                log.LogInformation("Step-up {Outcome} for action {ActionId} (method {Method})", outcome, actionId, method);
                break;
        }
        foreach (var listener in StepUpGate.CurrentAuditListeners)
        {
            try
            {
                listener.OnStepUp(stepUpEvent);
            }
            catch (Exception e)
            {
                bool first;
                lock (FailedListeners) first = FailedListeners.Add(listener.GetType());
                if (first)
                    log.LogWarning(e, "IStepUpAuditListener {Listener} failed (logged once; later failures at Debug)",
                        listener.GetType().FullName);
                else
                    log.LogDebug(e, "IStepUpAuditListener {Listener} failed", listener.GetType().FullName);
            }
        }
    }
}

/// <summary>The step-up verifiers of the app (Java's StepUpProviders): its own
/// <see cref="IStepUpProvider"/> services first, then Mateu's, each active once the app supplies what
/// it needs and has no provider of its own with that method: <c>totp</c> — an
/// <see cref="IStepUpSecretRepository"/> (enrolment on first use) or an <see cref="ITotpSecrets"/>;
/// <c>supervisor-totp</c> — a repository and an <see cref="IStepUpDirectory"/>; <c>pin</c> — an
/// <see cref="IStepUpPins"/>, <c>supervisor-pin</c> — with a directory; <c>oidc</c> — the
/// <c>mateu.step-up.oidc.*</c> settings. Unlike Java (looked up when a [StepUp] action is reached),
/// the list is built once, when the handler is (the services are singletons of the app).</summary>
internal static class StepUpProviders
{
    internal static IReadOnlyList<IStepUpProvider> Of(IEnumerable<IStepUpProvider> app,
        IStepUpSecretRepository? repository = null, IStepUpDirectory? directory = null, IStepUpPins? pins = null,
        ITotpSecrets? totpSecrets = null, HttpMessageHandler? oidcHttp = null)
    {
        var providers = app.ToList();
        void Add(string method, Func<IStepUpProvider> provider)
        {
            if (providers.All(p => p.Method != method)) providers.Add(provider());
        }
        if (repository is not null)
        {
            Add(TotpStepUpProvider.MethodName, () => new TotpStepUpProvider(repository));
            if (directory is not null)
                Add(TotpOverrideStepUpProvider.MethodName, () => new TotpOverrideStepUpProvider(repository, directory));
        }
        else if (totpSecrets is not null)
            Add(TotpStepUpProvider.MethodName, () => new TotpStepUpProvider(totpSecrets));
        if (pins is not null)
        {
            Add(PinStepUpProvider.MethodName, () => new PinStepUpProvider(pins));
            if (directory is not null)
                Add(PinStepUpProvider.OverrideMethodName, () => new PinStepUpProvider(pins, directory));
        }
        if (OidcStepUpProvider.Configured())
            Add(OidcStepUpProvider.MethodName, () => new OidcStepUpProvider(oidcHttp));
        return providers;
    }
}
