using System.Security.Cryptography;
using System.Text;
using Mateu.Dtos;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

/// <summary>A [StepUp] action reached the server without a valid proof: it did not run. Answered
/// with a <c>StepUpRequired</c> command (<see cref="StepUpGate.Answer"/>), never an error.</summary>
internal sealed class StepUpRequiredException(StepUpChallengeDto challenge)
    : Exception("Step-up authentication required for " + challenge.ActionId)
{
    public StepUpChallengeDto Challenge { get; } = challenge;

    internal static StepUpRequiredException? Find(Exception? error)
    {
        for (var e = error; e is not null; e = e.InnerException)
        {
            if (e is StepUpRequiredException found) return found;
            if (e is AggregateException aggregate)
                foreach (var inner in aggregate.InnerExceptions)
                    if (Find(inner) is { } nested) return nested;
        }
        return null;
    }
}

/// <summary>RFC 6238 time-based one-time codes: HMAC-SHA1, 6 digits, 30-second steps (Java's Totp).</summary>
internal static class Totp
{
    public const int Digits = 6;
    public const long StepSeconds = 30;
    private const string Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    /// <summary>The code for <paramref name="base32Secret"/> at the step containing the second.</summary>
    public static string Code(string base32Secret, long epochSecond) =>
        CodeAt(Base32(base32Secret), FloorStep(epochSecond));

    /// <summary>The step whose code <paramref name="typed"/> is, among now and one step either side;
    /// -1 when none matches.</summary>
    public static long MatchingStep(string? base32Secret, string? typed, long epochSecond) =>
        MatchingStep(base32Secret, typed, epochSecond, 1);

    /// <summary>The step whose code <paramref name="typed"/> is, among now and
    /// <paramref name="window"/> steps either side (clock drift; 0–10); -1 when none matches. Every
    /// candidate is compared, in constant time, whatever matched first.</summary>
    public static long MatchingStep(string? base32Secret, string? typed, long epochSecond, int window)
    {
        if (base32Secret is null || typed is null) return -1;
        var code = new string(typed.Where(c => !char.IsWhiteSpace(c)).ToArray());
        if (code.Length != Digits || !code.All(char.IsAsciiDigit)) return -1;
        byte[] key;
        try { key = Base32(base32Secret); }
        catch (FormatException) { return -1; }
        if (key.Length == 0) return -1;
        var now = FloorStep(epochSecond);
        var drift = Math.Clamp(window, 0, 10);
        long found = -1;
        for (var step = now - drift; step <= now + drift; step++)
            if (CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(CodeAt(key, step)), Encoding.ASCII.GetBytes(code))
                && found < 0)
                found = step;
        return found;
    }

    /// <summary>A fresh secret: 160 random bits (RFC 4226's recommendation), in Base32 without padding.</summary>
    public static string NewSecret() => Base32Encode(RandomNumberGenerator.GetBytes(20));

    /// <summary>The <c>otpauth://</c> URI authenticator apps enrol from (Google / Microsoft
    /// Authenticator, 1Password, Authy…): SHA-1, 6 digits, 30 seconds — Java's, character for character.</summary>
    public static string OtpauthUri(string? issuer, string? account, string base32Secret) =>
        "otpauth://totp/" + UrlEncoding.Encode(issuer, spaceAsPlus: false) + ":" + UrlEncoding.Encode(account, spaceAsPlus: false)
        + "?secret=" + base32Secret + "&issuer=" + UrlEncoding.Encode(issuer, spaceAsPlus: false)
        + "&algorithm=SHA1&digits=" + Digits + "&period=" + StepSeconds;

    /// <summary>RFC 4648 Base32 without padding.</summary>
    internal static string Base32Encode(byte[] bytes)
    {
        var output = new StringBuilder();
        int buffer = 0, bits = 0;
        foreach (var b in bytes)
        {
            buffer = (buffer << 8) | b;
            bits += 8;
            while (bits >= 5)
            {
                output.Append(Alphabet[(buffer >> (bits - 5)) & 31]);
                bits -= 5;
            }
        }
        if (bits > 0) output.Append(Alphabet[(buffer << (5 - bits)) & 31]);
        return output.ToString();
    }

    private static long FloorStep(long epochSecond) => (long)Math.Floor(epochSecond / (double)StepSeconds);

    private static string CodeAt(byte[] key, long step)
    {
        var counter = BitConverter.GetBytes(step);
        if (BitConverter.IsLittleEndian) Array.Reverse(counter);
        var hash = HMACSHA1.HashData(key, counter);
        var offset = hash[^1] & 0x0f;
        var binary = ((hash[offset] & 0x7f) << 24) | ((hash[offset + 1] & 0xff) << 16)
                     | ((hash[offset + 2] & 0xff) << 8) | (hash[offset + 3] & 0xff);
        return (binary % 1_000_000).ToString("D6");
    }

    /// <summary>RFC 4648 Base32, case-insensitive, spaces, '-' and padding ignored.</summary>
    internal static byte[] Base32(string text)
    {
        var output = new List<byte>();
        int buffer = 0, bits = 0;
        foreach (var c in text.ToUpperInvariant())
        {
            if (char.IsWhiteSpace(c) || c is '=' or '-') continue;
            var value = Alphabet.IndexOf(c);
            if (value < 0) throw new FormatException("Not Base32");
            buffer = (buffer << 5) | value;
            bits += 5;
            if (bits >= 8)
            {
                output.Add((byte)((buffer >> (bits - 8)) & 0xff));
                bits -= 8;
            }
        }
        return output.ToArray();
    }
}

/// <summary>Java's <c>URLEncoder.encode(…, UTF-8)</c>, so the URIs this backend writes (the
/// <c>otpauth://</c> label, the OIDC authorization request) are the ones Java writes: letters, digits
/// and <c>.-*_</c> kept, a space as <c>+</c> (or <c>%20</c>), every other UTF-8 byte as <c>%XX</c>.
/// (<c>Uri.EscapeDataString</c> differs on <c>*</c> and <c>~</c>.)</summary>
internal static class UrlEncoding
{
    public static string Encode(string? value, bool spaceAsPlus = true)
    {
        var output = new StringBuilder();
        foreach (var b in Encoding.UTF8.GetBytes(value ?? ""))
        {
            var c = (char)b;
            if (char.IsAsciiLetterOrDigit(c) || c is '.' or '-' or '*' or '_') output.Append(c);
            else if (c == ' ') output.Append(spaceAsPlus ? "+" : "%20");
            else output.Append('%').Append(b.ToString("X2"));
        }
        return output.ToString();
    }

    /// <summary>Java's <c>URLDecoder.decode</c>: <c>+</c> is a space.</summary>
    public static string Decode(string value) => Uri.UnescapeDataString(value.Replace('+', ' '));

    /// <summary>A query string (<c>a=1&amp;b=2</c>, an optional leading <c>?</c>) as its pairs; a pair
    /// without a name is ignored.</summary>
    public static Dictionary<string, string> Query(string? text)
    {
        var output = new Dictionary<string, string>();
        if (text is null) return output;
        var q = text.StartsWith('?') ? text[1..] : text;
        foreach (var pair in q.Split('&'))
        {
            var eq = pair.IndexOf('=');
            if (eq > 0) output[Decode(pair[..eq])] = Decode(pair[(eq + 1)..]);
        }
        return output;
    }
}

/// <summary>Mateu's reference provider: a code from an authenticator app (RFC 6238), checked against
/// the caller's secret — the app's <see cref="ITotpSecrets"/>, or (3.4) Mateu's own store over the
/// app's <see cref="IStepUpSecretRepository"/>, encrypted at rest, where a caller with no
/// authenticator yet ENROLS one at the prompt: the challenge carries the <c>otpauth://</c> URI (the
/// renderer draws the QR code) and the first code confirms it. A code is accepted once per user (a
/// code seen over the shoulder cannot be reused within its window). (Java's TotpStepUpProvider.)
///
/// <para>Enrolment at the prompt is TRUST ON FIRST USE: whoever holds the session when the user has
/// no authenticator yet sets one up. Turn it off (<c>mateu.step-up.totp.enrol-on-first-use</c> =
/// false) when users enrol somewhere stronger.</para></summary>
internal sealed class TotpStepUpProvider : IStepUpProvider
{
    public const string MethodName = "totp";
    private readonly ITotpSecrets? _secrets;
    private readonly StepUpSecretVault? _vault;

    /// <summary>Over the app's own secrets (no enrolment).</summary>
    public TotpStepUpProvider(ITotpSecrets secrets) => _secrets = secrets;

    /// <summary>Over Mateu's encrypted store, with enrolment on first use. (3.4)</summary>
    public TotpStepUpProvider(IStepUpSecretRepository repository) => _vault = new StepUpSecretVault(repository);

    public string Method => MethodName;

    public StepUpInput Input => StepUpInput.Code;

    public int Digits => Totp.Digits;

    public StepUpEnrolment? Enrolment(Identity? caller)
    {
        if (_vault is null || !_vault.Usable || !StepUpSettings.EnrolOnFirstUse) return null;
        var user = caller?.Name;
        if (string.IsNullOrWhiteSpace(user) || _vault.Confirmed(user) is not null) return null;
        // the same pending secret while the user is scanning it (a retried action redraws the same QR)
        var secret = _vault.Pending(user) ?? _vault.StartEnrolment(user);
        return new StepUpEnrolment(Totp.OtpauthUri(StepUpSettings.Issuer, user, secret), secret);
    }

    public bool Verify(string response, Identity? caller)
    {
        if (_vault is null)
        {
            var step = Totp.MatchingStep(_secrets!.SecretFor(caller), response, StepUpTokens.Now(), StepUpSettings.SkewSteps);
            return step >= 0 && TotpReplay.Accept(IdempotencyKeys.CallerOf(null, caller), step);
        }
        var user = caller?.Name;
        if (!_vault.Usable || string.IsNullOrWhiteSpace(user)) return false;
        if (_vault.Confirmed(user) is { } secret) return Accepts(secret, user, response);
        var pending = StepUpSettings.EnrolOnFirstUse ? _vault.Pending(user) : null;
        if (pending is null || !Accepts(pending, user, response)) return false;
        _vault.Confirm(user, pending);
        StepUpAudit.Publish(StepUpOutcome.Enrolled, user, user, StepUpGate.CurrentVerifyingAction, MethodName, "code");
        return true;
    }

    /// <summary>Whether <paramref name="response"/> is a fresh code of <paramref name="secret"/> for
    /// <paramref name="user"/>.</summary>
    internal static bool Accepts(string secret, string user, string? response)
    {
        var step = Totp.MatchingStep(secret, response, StepUpTokens.Now(), StepUpSettings.SkewSteps);
        return step >= 0 && TotpReplay.Accept("totp|" + StepUpSecretVault.Normal(user), step);
    }
}

/// <summary>The signed challenge and proof of step-up authentication (Java's StepUpTokens):
/// <c>base64url(payload) "." base64url(HMAC-SHA256(secret, base64url(payload)))</c>, bound to the
/// caller, the view, the action and the payload. The secret is <c>MATEU_STEP_UP_SECRET</c> /
/// <c>MateuOptions.StepUpSecret</c>, else random per process.</summary>
internal static class StepUpTokens
{
    public const long ChallengeTtlSeconds = 300;
    private static readonly byte[] RandomSecret = RandomNumberGenerator.GetBytes(32);
    private static bool _warned;

    /// <summary>The configured secret (the adapter sets it from MateuOptions).</summary>
    public static string? Secret { get; set; }

    /// <summary>The clock (tests move it).</summary>
    internal static Func<long> Clock { get; set; } = () => DateTimeOffset.UtcNow.ToUnixTimeSeconds();

    internal static long Now() => Clock();

    public sealed record Binding(string Caller, string View, string ActionId, string Payload);

    /// <summary>A challenge; <paramref name="Roles"/> / <paramref name="Permissions"/> are the
    /// authority an override's approver must hold (one of each declared).</summary>
    public sealed record Challenge(string Method, long MaxAgeSeconds, Binding Binding, long Expires,
        IReadOnlyList<string> Roles, IReadOnlyList<string> Permissions);

    /// <summary>Who confirmed: the user id, their provider's name for them, whether it was another
    /// user than the caller. Never the secret.</summary>
    public sealed record Approver(string UserId, string Name, bool Override);

    public sealed record Proof(string Method, Binding Binding, long ConfirmedAt, long Expires, Approver Approver);

    public static string IssueChallenge(string method, long maxAgeSeconds, Binding b,
        IReadOnlyList<string>? roles = null, IReadOnlyList<string>? permissions = null) =>
        Sign(string.Join("|", "v1", "c", Encode(method), maxAgeSeconds, b.Caller, b.View, Encode(b.ActionId),
            b.Payload, Now() + ChallengeTtlSeconds, Encode(string.Join("\n", roles ?? [])),
            Encode(string.Join("\n", permissions ?? []))));

    public static Challenge? ReadChallenge(string? token)
    {
        if (Open(token, "c", 11) is not { } p) return null;
        try
        {
            var c = new Challenge(Decode(p[2]), long.Parse(p[3]), new Binding(p[4], p[5], Decode(p[6]), p[7]), long.Parse(p[8]),
                Lines(Decode(p[9])), Lines(Decode(p[10])));
            return c.Expires < Now() ? null : c;
        }
        catch (FormatException) { return null; }
    }

    public static string IssueProof(Challenge c, Approver? approver = null)
    {
        var at = Now();
        var b = c.Binding;
        var who = approver ?? new Approver("", "", false);
        return Sign(string.Join("|", "v1", "p", Encode(c.Method), b.Caller, b.View, Encode(b.ActionId), b.Payload,
            at, at + Math.Max(1, c.MaxAgeSeconds), Encode(who.UserId), Encode(who.Name), who.Override ? "o" : "s"));
    }

    public static Proof? ReadProof(string? token)
    {
        if (Open(token, "p", 12) is not { } p) return null;
        try
        {
            var proof = new Proof(Decode(p[2]), new Binding(p[3], p[4], Decode(p[5]), p[6]), long.Parse(p[7]), long.Parse(p[8]),
                new Approver(Decode(p[9]), Decode(p[10]), p[11] == "o"));
            return proof.Expires < Now() ? null : proof;
        }
        catch (FormatException) { return null; }
    }

    internal static string IdOf(string token) => Sha256("used|" + token);

    /// <summary>A signed token of another kind (the OIDC verifier's state): <c>v1|kind|parts…</c>.</summary>
    internal static string Signed(string kind, params string[] parts) => Sign("v1|" + kind + "|" + string.Join("|", parts));

    /// <summary>The parts of a <see cref="Signed"/> token of <paramref name="kind"/> with
    /// <paramref name="size"/> parts in all; null when not signed here or not of that shape.</summary>
    internal static string[]? Opened(string? token, string kind, int size) => Open(token, kind, size);

    /// <summary>base64url(HMAC-SHA256(secret, purpose)): a value derived from the server's secret
    /// (the OIDC verifier's nonce and PKCE verifier — nothing stored).</summary>
    internal static string Derived(string purpose) => B64(HMACSHA256.HashData(Key(), Encoding.UTF8.GetBytes(purpose)));

    private static string Sign(string payload)
    {
        var body = B64(Encoding.UTF8.GetBytes(payload));
        return body + "." + B64(Hmac(body));
    }

    private static string[]? Open(string? token, string kind, int size)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 4096) return null;
        var dot = token.IndexOf('.');
        if (dot <= 0 || dot != token.LastIndexOf('.')) return null;
        var body = token[..dot];
        try
        {
            // compared as TEXT, against the one spelling this server writes: Base64 decodes several
            // texts to the same bytes (unread bits of the last character, "=" padding), and a proof
            // is remembered as used by its text — each other spelling of a used proof was accepted again
            if (!CryptographicOperations.FixedTimeEquals(
                    Encoding.UTF8.GetBytes(token[(dot + 1)..]), Encoding.UTF8.GetBytes(B64(Hmac(body))))) return null;
            var parts = Encoding.UTF8.GetString(UnB64(body)).Split('|');
            return parts.Length == size && parts[0] == "v1" && parts[1] == kind ? parts : null;
        }
        catch (FormatException) { return null; }
    }

    private static byte[] Hmac(string body) => HMACSHA256.HashData(Key(), Encoding.UTF8.GetBytes(body));

    private static byte[] Key()
    {
        var configured = Secret ?? Environment.GetEnvironmentVariable("MATEU_STEP_UP_SECRET");
        if (!string.IsNullOrWhiteSpace(configured)) return Encoding.UTF8.GetBytes(configured);
        if (!_warned)
        {
            _warned = true;
            MateuLogging.For("Mateu.StepUp").LogWarning(
                "MATEU_STEP_UP_SECRET is not set: step-up proofs are signed with a random key of this process (fine for one instance; every instance behind a load balancer must share one)");
        }
        return RandomSecret;
    }

    internal static string Sha256(string text) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text))).ToLowerInvariant();

    private static string B64(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] UnB64(string text)
    {
        var s = text.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(s + new string('=', (4 - s.Length % 4) % 4));
    }

    private static string Encode(string? value) => B64(Encoding.UTF8.GetBytes(value ?? ""));

    private static string Decode(string value) => Encoding.UTF8.GetString(UnB64(value));

    private static IReadOnlyList<string> Lines(string value) => value.Length == 0 ? [] : value.Split('\n');
}

/// <summary>Where a [StepUp] action is held until the request carries a valid proof — right before
/// it runs, after every other check and before its Idempotency-Key is claimed (Java's StepUpGate).
/// The per-request context is set by the sync handler.</summary>
internal static class StepUpGate
{
    public const string Header = "X-Mateu-Step-Up";
    public const string VerifyAction = "_step-up-verify";
    public const string RequiredTitle = "Confirm it's you";
    public const string RequiredText = "This action needs you to confirm your identity first.";
    public const string UnavailableText = "This action needs you to confirm your identity, and the app offers no way to do it.";
    public const string Expired = "This confirmation has expired. Try the action again.";
    public const string Wrong = "That did not confirm it's you. Try again.";
    public const string TooMany = "Too many attempts. Wait a few minutes and try again.";
    public const string WrongCredentials = "Those credentials cannot approve this action. Try again.";
    public const string SelfApproval = "Someone else must approve this action.";
    public const string LockedOut = "Too many failed attempts for that approver. Wait a few minutes and try again.";
    public const int MaxFailures = 5;
    public const long WindowSeconds = 300;

    internal sealed record Context(
        RunActionRqDto Rq, Func<string, string?>? Header, Identity? Identity, string? Name,
        IReadOnlyList<IStepUpProvider> Providers, Func<IEnumerable<IStepUpAuditListener>>? AuditListeners = null)
    {
        /// <summary>Who approved the [StepUp] action this request runs; null when nobody was asked.</summary>
        public StepUpApproval? Approval { get; set; }

        /// <summary>The action a <c>_step-up-verify</c> confirms (an enrolment's audit names it; Java
        /// keeps it as a request attribute).</summary>
        public string? VerifyingAction { get; set; }
    }

    private static readonly AsyncLocal<Context?> Current = new();
    private static readonly Dictionary<string, long> Used = new();
    private static readonly Dictionary<string, List<long>> Failures = new();

    internal static void Begin(Context context) => Current.Value = context;

    /// <summary>Who approved the [StepUp] action this request runs (an action method's
    /// <see cref="StepUpApproval"/> parameter); null when nobody was asked.</summary>
    internal static StepUpApproval? CurrentApproval => Current.Value?.Approval;

    /// <summary>The action the current <c>_step-up-verify</c> confirms; null outside one.</summary>
    internal static string? CurrentVerifyingAction => Current.Value?.VerifyingAction;

    /// <summary>The app's <see cref="IStepUpAuditListener"/>s for the current request.</summary>
    internal static IEnumerable<IStepUpAuditListener> CurrentAuditListeners =>
        Current.Value?.AuditListeners?.Invoke() ?? [];

    /// <summary>The hash of the current caller a challenge is bound to (the OIDC verifier binds its
    /// state to it); null outside a request.</summary>
    internal static string? CurrentCallerHash => Current.Value is { } ctx ? CallerHashOf(ctx) : null;

    private static string CallerHashOf(Context ctx) => StepUpTokens.Sha256(IdempotencyKeys.CallerOf(ctx.Name, ctx.Identity));

    /// <summary>The caller as providers see them: the identity with its Name filled from the
    /// principal when the identity mapping left it empty (enrolment and the OIDC user check key on it).</summary>
    internal static Identity NamedCaller(Context ctx) =>
        ctx.Identity is { Name.Length: > 0 } named ? named : (ctx.Identity ?? new Identity()) with { Name = ctx.Name };

    /// <summary>An input as the wire spells it (<c>code</c>, <c>credentials</c>, <c>redirect</c>…).</summary>
    internal static string InputName(StepUpInput input) => input.ToString().ToLowerInvariant();
    /// <summary>The member's own [StepUp], else one on the class naming the action.</summary>
    internal static void Check(System.Reflection.MemberInfo? member, Type? type, string? actionId)
    {
        if (member?.GetCustomAttributes(typeof(StepUpAttribute), true).FirstOrDefault() is StepUpAttribute declared)
        {
            Require(declared.MaxAge, declared.Method, declared.Roles, declared.Permissions);
            return;
        }
        CheckClass(type, actionId);
    }

    /// <summary>A class-level [StepUp] naming the action (crud writes, editable views, capabilities).</summary>
    internal static void CheckClass(Type? type, string? actionId)
    {
        if (type?.GetCustomAttributes(typeof(StepUpAttribute), true).FirstOrDefault() is StepUpAttribute declared
            && actionId is not null && declared.Actions.Contains(actionId))
            Require(declared.MaxAge, declared.Method, declared.Roles, declared.Permissions);
    }

    /// <summary>A proxied call of a source whose catalogue entry declares stepUp.</summary>
    internal static void Require(StepUpPolicy? policy)
    {
        if (policy is not null) Require(policy.MaxAge, policy.Method);
    }

    internal static void Require(string? maxAgeText, string? method,
        IReadOnlyList<string>? roles = null, IReadOnlyList<string>? permissions = null)
    {
        roles ??= [];
        permissions ??= [];
        var ctx = Current.Value ?? throw new MateuForbiddenException("[StepUp]: no request context");
        if (string.IsNullOrWhiteSpace(ctx.Name))
            throw new MateuForbiddenException("[StepUp] needs a signed-in caller");
        // conditional step-up: a caller holding the authority the action names is not asked
        if (roles.Count + permissions.Count > 0 && ActionGuard.Satisfies(roles, [], [], permissions, ctx.Identity)) return;
        var provider = Find(ctx.Providers, method);
        if (provider is null)
        {
            MateuLogging.For("Mateu.StepUp").LogError(
                "A [StepUp] action was refused: no IStepUpProvider{Method} is registered",
                string.IsNullOrWhiteSpace(method) ? "" : " for method " + method);
            throw new UserFacingException(RequiredTitle, UnavailableText);
        }
        var binding = BindingOf(ctx);
        var token = ctx.Header?.Invoke(Header)?.Trim();
        if (!string.IsNullOrEmpty(token) && Consume(token, provider.Method, binding) is { } proof)
        {
            Approved(ctx, proof);
            return;
        }
        var caller = NamedCaller(ctx);
        throw new StepUpRequiredException(new StepUpChallengeDto(
            StepUpTokens.IssueChallenge(provider.Method, MaxAgeSeconds(maxAgeText), binding, roles, permissions),
            provider.Method, InputName(provider.Input), provider.Prompt(caller), binding.ActionId,
            provider.Digits > 0 ? provider.Digits : null,
            EnrolmentOf(provider, caller),
            provider.Input == StepUpInput.Redirect ? provider.RedirectUrl(caller) : null));
    }

    /// <summary>The caller's enrolment, with its QR code, when the verifier has one for them.</summary>
    internal static StepUpEnrolmentDto? EnrolmentOf(IStepUpProvider provider, Identity caller)
    {
        if (provider.Input != StepUpInput.Code) return null;
        StepUpEnrolment? enrolment;
        try
        {
            enrolment = provider.Enrolment(caller);
        }
        catch (Exception e)
        {
            // never the message: it may carry what the store held
            MateuLogging.For("Mateu.StepUp").LogError("A step-up enrolment could not be started: {Error}", e.GetType().Name);
            return null;
        }
        if (enrolment?.Uri is null) return null;
        string? qr;
        try { qr = QrCode.Encode(enrolment.Uri, QrCode.Ecc.M).ToSvgDataUrl(4); }
        catch (ArgumentException) { qr = null; }
        return new StepUpEnrolmentDto(enrolment.Uri, enrolment.Secret, qr);
    }

    internal static StepUpTokens.Binding BindingOf(Context ctx) => new(
        StepUpTokens.Sha256(IdempotencyKeys.CallerOf(ctx.Name, ctx.Identity)),
        StepUpTokens.Sha256(IdempotencyKeys.ViewOf(ctx.Rq.ServerSideType, ctx.Rq.Route)),
        ctx.Rq.ActionId ?? "",
        IdempotencyKeys.FingerprintOf(ctx.Rq.ComponentState, ctx.Rq.Parameters));

    /// <summary>The proof when <paramref name="token"/> is a fresh one for this binding (marked
    /// used); else null.</summary>
    internal static StepUpTokens.Proof? Consume(string token, string method, StepUpTokens.Binding binding)
    {
        var proof = StepUpTokens.ReadProof(token);
        if (proof is null || proof.Method != method || proof.Binding != binding) return null;
        var id = StepUpTokens.IdOf(token);
        var now = StepUpTokens.Now();
        lock (Used)
        {
            foreach (var expired in Used.Where(e => e.Value < now).Select(e => e.Key).ToList()) Used.Remove(expired);
            if (!Used.TryAdd(id, proof.Expires)) return null;
        }
        return proof;
    }

    /// <summary>The action runs on <paramref name="proof"/>: who approved it is kept for the
    /// action's <see cref="StepUpApproval"/> parameter and its audit event.</summary>
    private static void Approved(Context ctx, StepUpTokens.Proof proof)
    {
        var who = proof.Approver;
        var userId = string.IsNullOrWhiteSpace(who.UserId) ? ctx.Name : who.UserId;
        var name = string.IsNullOrWhiteSpace(who.Name) ? (who.Override ? null : ctx.Name) : who.Name;
        var approval = new StepUpApproval(userId, name, proof.Method,
            DateTimeOffset.FromUnixTimeSeconds(proof.ConfirmedAt), who.Override);
        ctx.Approval = approval;
        if (Observability.RequestObservation.Current is { } observed) observed.Approval = approval;
        if (approval.Override)
            MateuLogging.For("Mateu.StepUp").LogInformation(
                "Supervisor override: action {ActionId} approved by {Approver}", proof.Binding.ActionId, userId);
    }

    /// <summary>Whether two user names are the same user (case-insensitive, trimmed).</summary>
    internal static bool SameUser(string? a, string? b) =>
        !string.IsNullOrWhiteSpace(a) && b is not null
        && string.Equals(a.Trim(), b.Trim(), StringComparison.OrdinalIgnoreCase);

    /// <summary>The provider for <paramref name="method"/>; a blank method is the setting
    /// <c>mateu.step-up.default-method</c>'s, else the first one. Null when none.</summary>
    internal static IStepUpProvider? Find(IReadOnlyList<IStepUpProvider> providers, string? method)
    {
        var wanted = string.IsNullOrWhiteSpace(method) ? StepUpSettings.DefaultMethod : method;
        return string.IsNullOrWhiteSpace(wanted) ? providers.FirstOrDefault() : providers.FirstOrDefault(p => p.Method == wanted);
    }

    internal static long MaxAgeSeconds(string? maxAge)
    {
        try
        {
            var seconds = (long)System.Xml.XmlConvert.ToTimeSpan(maxAge ?? "").TotalSeconds;
            if (seconds > 0) return seconds;
        }
        catch (FormatException) { }
        MateuLogging.For("Mateu.StepUp").LogWarning("[StepUp(MaxAge = \"{MaxAge}\")] is not a positive ISO-8601 duration: PT5M used", maxAge);
        return 300;
    }

    /// <summary>The answer to a held action: the challenge, and a message for renderers that cannot ask.</summary>
    internal static UIIncrementDto Answer(StepUpRequiredException required, RunActionRqDto rq) =>
        UIIncrementDto.Of(
            commands: [new UICommandDto(rq.InitiatorComponentId ?? "", "StepUpRequired", required.Challenge)],
            messages: [new MessageDto("warning", "middle", RequiredTitle, RequiredText, 0)]);

    /// <summary>The reserved action <c>_step-up-verify</c>: <c>Data{_stepUp: {proof}}</c> when the
    /// provider confirms the caller, <c>{error}</c> otherwise. Failures are limited per caller, an
    /// override's approver id is locked out after repeated failures (whoever asks), and every answer
    /// is heard by the app's <see cref="IStepUpAuditListener"/>s — never what was typed.</summary>
    internal static UIIncrementDto Verify(RunActionRqDto rq)
    {
        var ctx = Current.Value;
        if (ctx is null || string.IsNullOrWhiteSpace(ctx.Name))
            throw new MateuForbiddenException(VerifyAction + ": the caller is not signed in");
        var challenge = StepUpTokens.ReadChallenge(Text(rq.Parameters, "challenge"));
        var caller = CallerHashOf(ctx);
        if (challenge is null || challenge.Binding.Caller != caller) return VerifyAnswer(rq, "error", Expired);
        var provider = Find(ctx.Providers, challenge.Method);
        var actionId = challenge.Binding.ActionId;
        var method = challenge.Method;
        var input = provider is null ? "" : InputName(provider.Input);
        var credentials = provider?.Input == StepUpInput.Credentials;
        ctx.VerifyingAction = actionId;
        void Audit(StepUpOutcome outcome, string? approver = null) =>
            StepUpAudit.Publish(outcome, ctx.Name, approver, actionId, method, input);
        string? user = null;
        if (credentials)
        {
            user = Text(rq.Parameters, "user") is { Length: <= 256 } typed ? typed.Trim() : null;
            // an override is someone ELSE's: refused before any provider is asked (no guess was made)
            if (user is not null && SameUser(user, ctx.Name))
            {
                Audit(StepUpOutcome.SelfApproval);
                return VerifyAnswer(rq, "error", SelfApproval);
            }
        }
        // the attempt is counted BEFORE the provider is asked, and given back only when it confirms:
        // counted afterwards, every guess sent while another was being checked passed the limit
        if (Attempt(caller) is not { } attempt)
        {
            Audit(StepUpOutcome.RateLimited);
            return VerifyAnswer(rq, "error", TooMany);
        }
        if (user is not null && StepUpLockout.Locked(user))
        {
            // the approver's id is locked, whoever is asking (keyed by the typed id: exists or not)
            Audit(StepUpOutcome.LockedOut);
            return VerifyAnswer(rq, "error", LockedOut);
        }
        var wrong = credentials ? WrongCredentials : Wrong;
        var response = Text(rq.Parameters, "response");
        // a redirect's answer is the IdP callback's query string (state + code): longer than a code
        var maxLength = provider?.Input == StepUpInput.Redirect ? 8192 : 1024;
        if (provider is null || response is null || response.Length > maxLength || (credentials && user is null))
        {
            Audit(StepUpOutcome.Refused);
            return VerifyAnswer(rq, "error", wrong);
        }
        Identity? approver;
        try
        {
            approver = provider.Approve(user, response, NamedCaller(ctx));
        }
        catch (Exception e)
        {
            // a verifier that fails confirms nothing (never logs what was typed, nor the message)
            MateuLogging.For("Mateu.StepUp").LogError(
                "Step-up verifier {Provider} failed: {Error}", provider.GetType().FullName, e.GetType().FullName);
            approver = null;
        }
        if (approver is null)
        {
            if (credentials) StepUpLockout.Failed(user!);
            // never the user id typed (it may be a password typed in the wrong field), never the PIN
            Audit(StepUpOutcome.Refused);
            return VerifyAnswer(rq, "error", wrong);
        }
        if (credentials)
        {
            if (SameUser(approver.Name, ctx.Name))
            {
                Audit(StepUpOutcome.SelfApproval);
                return VerifyAnswer(rq, "error", SelfApproval);
            }
            // the same answer as wrong credentials: whether the user exists stays unsaid
            if (!ActionGuard.Satisfies(challenge.Roles, [], [], challenge.Permissions, approver))
            {
                StepUpLockout.Failed(user!);
                Audit(StepUpOutcome.Refused);
                return VerifyAnswer(rq, "error", WrongCredentials);
            }
            StepUpLockout.Succeeded(user!);
        }
        Confirmed(caller, attempt);
        // never logs the response or the proof
        Audit(StepUpOutcome.Confirmed, credentials ? user : ctx.Name);
        return VerifyAnswer(rq, "proof", credentials
            ? StepUpTokens.IssueProof(challenge, new StepUpTokens.Approver(user!, approver.Name ?? "", true))
            : StepUpTokens.IssueProof(challenge));
    }

    private static UIIncrementDto VerifyAnswer(RunActionRqDto rq, string key, string value) =>
        UIIncrementDto.Of(fragments:
        [
            new UIFragmentDto(rq.InitiatorComponentId ?? "", null, null,
                new Dictionary<string, object?> { ["_stepUp"] = new Dictionary<string, object?> { [key] = value } },
                "Replace", null),
        ]);

    private static string? Text(IReadOnlyDictionary<string, object?>? parameters, string key) =>
        parameters is not null && parameters.TryGetValue(key, out var v) && v?.ToString() is { Length: > 0 } s ? s : null;

    /// <summary>Counts one attempt of <paramref name="caller"/> — failed until
    /// <see cref="Confirmed"/> says otherwise — and answers it; null when the caller has no attempt
    /// left in the window.</summary>
    private static long? Attempt(string caller)
    {
        var now = StepUpTokens.Now();
        lock (Failures)
        {
            if (Failures.Count > 10_000 && !Failures.ContainsKey(caller)) Failures.Clear();
            if (!Failures.TryGetValue(caller, out var times)) Failures[caller] = times = [];
            times.RemoveAll(t => t < now - WindowSeconds);
            if (times.Count >= MaxFailures) return null;
            times.Add(now);
            return now;
        }
    }

    /// <summary>The attempt was the right answer: it does not count as a failure.</summary>
    private static void Confirmed(string caller, long attempt)
    {
        lock (Failures)
        {
            if (!Failures.TryGetValue(caller, out var times)) return;
            times.Remove(attempt);
            if (times.Count == 0) Failures.Remove(caller);
        }
    }

    /// <summary>Forgets used proofs and failures (tests).</summary>
    internal static void Reset()
    {
        lock (Used) Used.Clear();
        lock (Failures) Failures.Clear();
        StepUpLockout.Reset();
        TotpReplay.Reset();
    }
}
