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

/// <summary>RFC 6238 time-based one-time codes: HMAC-SHA1, 6 digits, 30-second steps.</summary>
internal static class Totp
{
    public const int Digits = 6;
    public const long StepSeconds = 30;

    /// <summary>The code for <paramref name="base32Secret"/> at the step containing the second.</summary>
    public static string Code(string base32Secret, long epochSecond) =>
        CodeAt(Base32(base32Secret), (long)Math.Floor(epochSecond / (double)StepSeconds));

    /// <summary>The step whose code <paramref name="typed"/> is, among now and one step either side;
    /// -1 when none matches.</summary>
    public static long MatchingStep(string? base32Secret, string? typed, long epochSecond)
    {
        if (base32Secret is null || typed is null) return -1;
        var code = new string(typed.Where(c => !char.IsWhiteSpace(c)).ToArray());
        if (code.Length != Digits || !code.All(char.IsAsciiDigit)) return -1;
        byte[] key;
        try { key = Base32(base32Secret); }
        catch (FormatException) { return -1; }
        if (key.Length == 0) return -1;
        var now = (long)Math.Floor(epochSecond / (double)StepSeconds);
        for (var step = now - 1; step <= now + 1; step++)
            if (CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(CodeAt(key, step)), Encoding.ASCII.GetBytes(code)))
                return step;
        return -1;
    }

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

    internal static byte[] Base32(string text)
    {
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        var output = new List<byte>();
        int buffer = 0, bits = 0;
        foreach (var c in text.ToUpperInvariant())
        {
            if (char.IsWhiteSpace(c) || c is '=' or '-') continue;
            var value = alphabet.IndexOf(c);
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

/// <summary>Mateu's reference provider: a code from an authenticator app, checked against the
/// secret the app's <see cref="ITotpSecrets"/> holds for the caller; a code is accepted once per
/// caller.</summary>
internal sealed class TotpStepUpProvider(ITotpSecrets secrets) : IStepUpProvider
{
    public const string MethodName = "totp";
    private static readonly Dictionary<string, long> LastStep = new();

    public string Method => MethodName;

    public StepUpInput Input => StepUpInput.Code;

    public bool Verify(string response, Identity? caller)
    {
        var step = Totp.MatchingStep(secrets.SecretFor(caller), response, StepUpTokens.Now());
        if (step < 0) return false;
        var who = StepUpTokens.Sha256(IdempotencyKeys.CallerOf(null, caller));
        lock (LastStep)
        {
            if (LastStep.TryGetValue(who, out var last) && step <= last) return false;
            if (LastStep.Count > 10_000) LastStep.Clear();
            LastStep[who] = step;
        }
        return true;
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
    public const int MaxFailures = 5;
    public const long WindowSeconds = 300;

    internal sealed record Context(
        RunActionRqDto Rq, Func<string, string?>? Header, Identity? Identity, string? Name,
        IReadOnlyList<IStepUpProvider> Providers)
    {
        /// <summary>Who approved the [StepUp] action this request runs; null when nobody was asked.</summary>
        public StepUpApproval? Approval { get; set; }
    }

    private static readonly AsyncLocal<Context?> Current = new();
    private static readonly Dictionary<string, long> Used = new();
    private static readonly Dictionary<string, List<long>> Failures = new();

    internal static void Begin(Context context) => Current.Value = context;

    /// <summary>Who approved the [StepUp] action this request runs (an action method's
    /// <see cref="StepUpApproval"/> parameter); null when nobody was asked.</summary>
    internal static StepUpApproval? CurrentApproval => Current.Value?.Approval;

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
        throw new StepUpRequiredException(new StepUpChallengeDto(
            StepUpTokens.IssueChallenge(provider.Method, MaxAgeSeconds(maxAgeText), binding, roles, permissions),
            provider.Method, provider.Input.ToString().ToLowerInvariant(), provider.Prompt(ctx.Identity), binding.ActionId));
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

    internal static IStepUpProvider? Find(IReadOnlyList<IStepUpProvider> providers, string? method) =>
        string.IsNullOrWhiteSpace(method) ? providers.FirstOrDefault() : providers.FirstOrDefault(p => p.Method == method);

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
    /// provider confirms the caller, <c>{error}</c> otherwise. Failures are limited per caller.</summary>
    internal static UIIncrementDto Verify(RunActionRqDto rq)
    {
        var ctx = Current.Value;
        if (ctx is null || string.IsNullOrWhiteSpace(ctx.Name))
            throw new MateuForbiddenException(VerifyAction + ": the caller is not signed in");
        var challenge = StepUpTokens.ReadChallenge(Text(rq.Parameters, "challenge"));
        var caller = BindingOf(ctx).Caller;
        if (challenge is null || challenge.Binding.Caller != caller) return VerifyAnswer(rq, "error", Expired);
        var provider = Find(ctx.Providers, challenge.Method);
        var credentials = provider?.Input == StepUpInput.Credentials;
        string? user = null;
        if (credentials)
        {
            user = Text(rq.Parameters, "user") is { Length: <= 256 } typed ? typed.Trim() : null;
            // an override is someone ELSE's: refused before any provider is asked (no guess was made)
            if (user is not null && SameUser(user, ctx.Name)) return VerifyAnswer(rq, "error", SelfApproval);
        }
        // the attempt is counted BEFORE the provider is asked, and given back only when it confirms:
        // counted afterwards, every guess sent while another was being checked passed the limit
        if (Attempt(caller) is not { } attempt) return VerifyAnswer(rq, "error", TooMany);
        var wrong = credentials ? WrongCredentials : Wrong;
        var response = Text(rq.Parameters, "response");
        if (provider is null || response is null || response.Length > 1024 || (credentials && user is null))
            return VerifyAnswer(rq, "error", wrong);
        var approver = provider.Approve(user, response, ctx.Identity);
        if (approver is null)
        {
            // never the user id typed (it may be a password typed in the wrong field), never the PIN
            if (credentials)
                MateuLogging.For("Mateu.StepUp").LogInformation(
                    "Supervisor override refused for action {ActionId}: the credentials approve nothing", challenge.Binding.ActionId);
            return VerifyAnswer(rq, "error", wrong);
        }
        if (credentials)
        {
            if (SameUser(approver.Name, ctx.Name)) return VerifyAnswer(rq, "error", SelfApproval);
            // the same answer as wrong credentials: whether the user exists stays unsaid
            if (!ActionGuard.Satisfies(challenge.Roles, [], [], challenge.Permissions, approver))
            {
                MateuLogging.For("Mateu.StepUp").LogInformation(
                    "Supervisor override refused for action {ActionId}: the approver lacks the authority", challenge.Binding.ActionId);
                return VerifyAnswer(rq, "error", WrongCredentials);
            }
        }
        Confirmed(caller, attempt);
        MateuLogging.For("Mateu.StepUp").LogInformation("Step-up confirmed for action {ActionId}", challenge.Binding.ActionId);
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
    }
}
