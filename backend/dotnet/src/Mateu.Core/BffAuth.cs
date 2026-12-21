// The server half of a `bff` sign-in provider — the port of Java's BffAuthEndpoint (same contract,
// same answers): Mateu's server is the OpenID Connect client, the refresh token never reaches the
// browser, which holds an opaque HttpOnly SameSite=Strict handle that rotates on every refresh.
//
//   GET  <base>/mateu/auth/bff/<id>/login?returnTo=  → the provider (PKCE + state + nonce)
//   GET  <base>/mateu/auth/bff/callback              → redeem, set the handle, back to returnTo
//   POST <base>/mateu/auth/bff/refresh               → {accessToken, expiresIn, provider}, rotated
//   POST <base>/mateu/auth/bff/logout                → {endSessionUrl?}
//
// A handle presented after it was replaced (past the grace window), or any older one, is a reuse:
// the whole family is revoked. Refresh and logout need `X-Mateu-Bff: 1` and an Origin of this site.
using Microsoft.Extensions.Logging;
using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Mateu.Core;

/// <summary>A signed-in browser's server half (a bff sign-in provider): the tokens, never sent to the
/// browser, and the SHA-256 of the current and previous cookie handles. One family per sign-in.</summary>
/// <param name="FamilyId">The sign-in's id, the same across rotations.</param>
/// <param name="ProviderId">The bff provider it signed in with.</param>
/// <param name="CurrentHandle">The SHA-256 (base64url) of the handle the browser holds now.</param>
/// <param name="PreviousHandle">The one it replaced (answered within the grace window).</param>
/// <param name="RotatedAt">When the handle last rotated (epoch ms).</param>
/// <param name="AccessToken">The access token.</param>
/// <param name="AccessExpiresAt">When it expires (epoch ms).</param>
/// <param name="RefreshToken">The refresh token, if any.</param>
/// <param name="IdToken">The id token (the logout hint).</param>
/// <param name="CreatedAt">When the user signed in (epoch ms).</param>
/// <param name="ExpiresAt">When the sign-in ends whatever the refreshes (epoch ms).</param>
public sealed record BffSession(
    string FamilyId, string ProviderId, string CurrentHandle, string? PreviousHandle, long RotatedAt,
    string AccessToken, long AccessExpiresAt, string? RefreshToken, string? IdToken, long CreatedAt, long ExpiresAt)
{
    /// <summary>Never the tokens, never the handles.</summary>
    public override string ToString() => $"BffSession[{FamilyId}, {ProviderId}]";
}

/// <summary>A sign-in on its way to the identity provider, kept until the callback (10 minutes at most).</summary>
/// <param name="ProviderId">The bff provider.</param>
/// <param name="Nonce">The nonce the id token must carry.</param>
/// <param name="CodeVerifier">The PKCE verifier.</param>
/// <param name="RedirectUri">The callback URI sent to the provider.</param>
/// <param name="ReturnTo">Where the browser goes back to (this site only).</param>
/// <param name="CreatedAt">When it started (epoch ms).</param>
public sealed record BffPendingLogin(
    string ProviderId, string Nonce, string CodeVerifier, string RedirectUri, string ReturnTo, long CreatedAt);

/// <summary>Where the server half of a bff sign-in lives. Default: <see cref="InMemoryBffSessionStore"/>;
/// with several instances register one they share (<c>services.AddSingleton&lt;IBffSessionStore, …&gt;()</c>).</summary>
public interface IBffSessionStore
{
    /// <summary>Keeps a sign-in on its way, under its <paramref name="state"/>.</summary>
    void SavePending(string state, BffPendingLogin pending);
    /// <summary>Removes and returns the sign-in kept under <paramref name="state"/>, if any.</summary>
    BffPendingLogin? TakePending(string state);
    /// <summary>Afterwards <see cref="ByHandle"/> finds it by EVERY handle the family has had, until deleted.</summary>
    void Save(BffSession session);
    /// <summary>The session that has (or ever had) this handle hash, unless expired or deleted.</summary>
    BffSession? ByHandle(string handleHash);
    /// <summary>Forgets the family and every handle it had.</summary>
    void Delete(string familyId);
}

/// <summary>The default store: this process's memory (one instance only).</summary>
/// <param name="clock">Epoch milliseconds (tests).</param>
public sealed class InMemoryBffSessionStore(Func<long>? clock = null) : IBffSessionStore
{
    private readonly Func<long> _clock = clock ?? BffAuth.NowMs;
    private readonly object _lock = new();
    private readonly Dictionary<string, (BffPendingLogin Login, long Started)> _pending = [];
    private long _started;
    private readonly Dictionary<string, BffSession> _families = [];
    private readonly Dictionary<string, string> _handles = [];
    private readonly Dictionary<string, HashSet<string>> _issued = [];

    /// <summary>The most handles (the current one and the retired ones) one session may have had.</summary>
    public const int MaxHandlesPerSession = 10_000;

    /// <summary>The live sign-ins.</summary>
    public int Count { get { lock (_lock) return _families.Count; } }

    /// <inheritdoc/>
    public void SavePending(string state, BffPendingLogin pending)
    {
        lock (_lock)
        {
            var now = _clock();
            foreach (var k in _pending.Where(e => now - e.Value.Login.CreatedAt > BffAuth.PendingTtlMs).Select(e => e.Key).ToList()) _pending.Remove(k);
            // a flood of abandoned logins must not grow the heap without bound — and must not lock
            // everyone out either: the OLDEST make room. Refusing the new one let anyone who started
            // 10 000 sign-ins (a plain GET) answer "expired" to every real one for the next ten minutes.
            _pending.Remove(state);
            while (_pending.Count >= 10_000) _pending.Remove(_pending.MinBy(e => e.Value.Started).Key);
            _pending[state] = (pending, ++_started);
        }
    }

    /// <inheritdoc/>
    public BffPendingLogin? TakePending(string state)
    {
        lock (_lock)
        {
            if (!_pending.Remove(state, out var entry)) return null;
            return _clock() - entry.Login.CreatedAt > BffAuth.PendingTtlMs ? null : entry.Login;
        }
    }

    /// <inheritdoc/>
    public void Save(BffSession session)
    {
        lock (_lock)
        {
            _families[session.FamilyId] = session;
            if (!_issued.TryGetValue(session.FamilyId, out var mine)) _issued[session.FamilyId] = mine = [];
            foreach (var h in new[] { session.CurrentHandle, session.PreviousHandle })
            {
                if (h is null) continue;
                _handles[h] = session.FamilyId;
                mine.Add(h);
            }
            // Every refresh retires a handle, remembered for as long as the session lives so that
            // presenting it is told as a reuse: a signed-in client refreshing in a loop made the
            // store hold one more per request, without end. Past this many the session is revoked
            // WHOLE and the user signs in again — never trimmed: forgetting the oldest handles
            // would let a stolen one pass for an unknown one instead of revoking the session.
            if (mine.Count > MaxHandlesPerSession)
            {
                MateuLogging.For("Mateu.Bff").LogWarning(
                    "bff: a session was refreshed more than {Max} times: revoked, the user signs in again", MaxHandlesPerSession);
                Delete(session.FamilyId);
            }
            var now = _clock();
            foreach (var s in _families.Values.Where(s => s.ExpiresAt < now).ToList()) Delete(s.FamilyId);
        }
    }

    /// <inheritdoc/>
    public BffSession? ByHandle(string handleHash)
    {
        lock (_lock)
        {
            if (!_handles.TryGetValue(handleHash, out var family) || !_families.TryGetValue(family, out var session)) return null;
            if (session.ExpiresAt < _clock())
            {
                Delete(session.FamilyId);
                return null;
            }
            return session;
        }
    }

    /// <inheritdoc/>
    public void Delete(string familyId)
    {
        lock (_lock)
        {
            _families.Remove(familyId);
            if (_issued.Remove(familyId, out var mine))
                foreach (var h in mine)
                    if (_handles.TryGetValue(h, out var f) && f == familyId) _handles.Remove(h);
        }
    }
}

internal sealed record BffDiscovery(string? Issuer, string AuthorizationEndpoint, string TokenEndpoint, string? EndSessionEndpoint, string? RevocationEndpoint);

internal sealed record BffTokens(string AccessToken, string? RefreshToken, string? IdToken, long ExpiresIn)
{
    public override string ToString() => $"BffTokens[expiresIn={ExpiresIn}]";
}

internal sealed class BffFailure(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}

/// <summary>What the endpoints ask the identity provider, as its confidential client.</summary>
internal interface IBffIdentityProvider
{
    Task<BffDiscovery> Discover(string issuer);
    Task<BffTokens> Redeem(BffProvider p, BffDiscovery d, string code, string verifier, string redirectUri);
    Task<BffTokens> Refresh(BffProvider p, BffDiscovery d, string refreshToken);
    Task Revoke(BffProvider p, BffDiscovery d, string? refreshToken);
}

/// <summary>Discovery (cached for an hour), the token endpoint with client_secret_basic, RFC 7009.</summary>
internal sealed class HttpBffIdentityProvider : IBffIdentityProvider
{
    private static readonly HttpClient Http = new(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(10) };
    private readonly ConcurrentDictionary<string, (BffDiscovery Discovery, DateTime At)> _cache = new();

    public async Task<BffDiscovery> Discover(string issuer)
    {
        if (_cache.TryGetValue(issuer, out var cached) && DateTime.UtcNow - cached.At < TimeSpan.FromHours(1)) return cached.Discovery;
        var trimmed = issuer.TrimEnd('/');
        var json = await Send(new HttpRequestMessage(HttpMethod.Get, trimmed + "/.well-known/openid-configuration"), "discovery");
        string? Text(string k) => json[k] is JsonValue v && v.TryGetValue<string>(out var s) && !string.IsNullOrWhiteSpace(s) ? s : null;
        var d = new BffDiscovery(Text("issuer"), Text("authorization_endpoint") ?? "", Text("token_endpoint") ?? "",
            Text("end_session_endpoint"), Text("revocation_endpoint"));
        if (d.AuthorizationEndpoint.Length == 0 || d.TokenEndpoint.Length == 0)
            throw new BffFailure("discovery", $"the discovery document of {issuer} lacks endpoints");
        if (d.Issuer is not null && d.Issuer.TrimEnd('/') != trimmed)
            throw new BffFailure("discovery", "the discovery document names another issuer");
        _cache[issuer] = (d, DateTime.UtcNow);
        return d;
    }

    public Task<BffTokens> Redeem(BffProvider p, BffDiscovery d, string code, string verifier, string redirectUri) =>
        Token(p, d.TokenEndpoint, new() { ["grant_type"] = "authorization_code", ["code"] = code, ["code_verifier"] = verifier, ["redirect_uri"] = redirectUri });

    public Task<BffTokens> Refresh(BffProvider p, BffDiscovery d, string refreshToken) =>
        Token(p, d.TokenEndpoint, new() { ["grant_type"] = "refresh_token", ["refresh_token"] = refreshToken });

    public async Task Revoke(BffProvider p, BffDiscovery d, string? refreshToken)
    {
        if (d.RevocationEndpoint is null || refreshToken is null) return;
        try
        {
            await Post(p, d.RevocationEndpoint, new() { ["token"] = refreshToken, ["token_type_hint"] = "refresh_token" });
        }
        catch (BffFailure)
        {
            // best effort
        }
    }

    private async Task<BffTokens> Token(BffProvider p, string url, Dictionary<string, string> form)
    {
        var json = await Post(p, url, form);
        string? S(string k) => json[k] is JsonValue v && v.TryGetValue<string>(out var s) && s.Length > 0 ? s : null;
        var access = S("access_token") ?? throw new BffFailure("token_error", "the token endpoint returned no access token");
        long expiresIn = json["expires_in"] is JsonValue e && e.TryGetValue<long>(out var n) && n > 0 ? n : 300;
        return new BffTokens(access, S("refresh_token"), S("id_token"), expiresIn);
    }

    private static Task<JsonObject> Post(BffProvider p, string url, Dictionary<string, string> form)
    {
        static string F(string v) => Uri.EscapeDataString(v).Replace("%20", "+");
        var basic = Convert.ToBase64String(Encoding.UTF8.GetBytes(F(p.ClientId) + ":" + F(p.ClientSecret)));
        var rq = new HttpRequestMessage(HttpMethod.Post, url) { Content = new FormUrlEncodedContent(form) };
        rq.Headers.Authorization = new AuthenticationHeaderValue("Basic", basic);
        return Send(rq, "token_error");
    }

    private static async Task<JsonObject> Send(HttpRequestMessage rq, string code)
    {
        rq.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        HttpResponseMessage response;
        try
        {
            response = await Http.SendAsync(rq);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            throw new BffFailure("unreachable", $"{rq.RequestUri}: {e.Message}");
        }
        var text = await response.Content.ReadAsStringAsync();
        JsonObject json;
        try
        {
            json = string.IsNullOrWhiteSpace(text) ? [] : JsonNode.Parse(text) as JsonObject ?? [];
        }
        catch (JsonException)
        {
            json = [];
        }
        if (!response.IsSuccessStatusCode)
        {
            var error = json["error"] is JsonValue v && v.TryGetValue<string>(out var s) && BffAuth.ErrorCode.IsMatch(s) ? s : code;
            throw new BffFailure(error, $"{rq.RequestUri} answered {(int)response.StatusCode}");
        }
        return json;
    }
}

/// <summary>What the endpoint needs from a request.</summary>
internal sealed record BffRequest(
    string Method, Func<string, string?> Query, Func<string, string?> Header, string Scheme = "http", string Base = "", bool TrustForwarded = false);

internal sealed record BffAnswer(int Status, Dictionary<string, string> Headers, List<string> Cookies, string Body);

internal sealed record BffSite(string Origin, string Base, bool Secure);

internal sealed class BffAuth
{
    public const string Path = SignInProviders.BffPath;
    public const string Cookie = "mateu_bff";
    public const string StateCookie = "mateu_bff_state";
    public const string Header = "X-Mateu-Bff";
    public const string ErrorParam = "mateu_auth_error";
    public const string RedirectUriKey = "mateu.auth.bff.redirect-uri";
    public const string SecureCookiesKey = "mateu.auth.bff.secure-cookies";
    public const string AllowedOriginsKey = "mateu.auth.bff.allowed-origins";
    public const string SessionMaxAgeKey = "mateu.auth.bff.session-max-age";
    public const string GraceSecondsKey = "mateu.auth.bff.grace-seconds";
    internal const long PendingTtlMs = 10 * 60 * 1000;
    private const long DefaultSessionMaxAge = 12 * 60 * 60;
    private const long DefaultGraceSeconds = 10;
    private const long RefreshAheadMs = 60_000;
    private static readonly Regex Id = new("^[A-Za-z0-9_-]+$");
    internal static readonly Regex ErrorCode = new("^[a-z_]{1,40}$");
    private static readonly Regex Host = new(@"^[A-Za-z0-9.\-\[\]:]+$");

    private static readonly InMemoryBffSessionStore SharedStore = new();
    private static readonly HttpBffIdentityProvider SharedIdp = new();

    internal static long NowMs() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    private readonly Func<string, BffProvider?> _providers;
    private readonly IBffSessionStore _store;
    private readonly IBffIdentityProvider _idp;
    private readonly Func<string, string?> _settings;
    private readonly Func<long> _clock;
    private readonly SemaphoreSlim[] _locks = Enumerable.Range(0, 64).Select(_ => new SemaphoreSlim(1, 1)).ToArray();

    public BffAuth(Func<string, BffProvider?>? providers = null, IBffSessionStore? store = null, IBffIdentityProvider? idp = null,
        Func<string, string?>? settings = null, Func<long>? clock = null)
    {
        _settings = settings ?? SignInProviders.FromEnvironment;
        _providers = providers ?? (id => SignInProviders.FindBffProvider(id, _settings));
        _store = store ?? SharedStore;
        _idp = idp ?? SharedIdp;
        _clock = clock ?? NowMs;
    }

    public static string Random(int bytes) => Base64Url(RandomNumberGenerator.GetBytes(bytes));
    public static string HashHandle(string handle) => Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(handle)));
    public static string Challenge(string verifier) => HashHandle(verifier);
    private static string Base64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    /// <summary><c>localhost</c>, <c>*.localhost</c>, <c>127.x.x.x</c> or <c>[::1]</c>, any port.</summary>
    public static bool IsLoopback(string hostAndPort)
    {
        var h = hostAndPort.ToLowerInvariant();
        if (h.StartsWith('[')) return h.StartsWith("[::1]", StringComparison.Ordinal);
        var name = h.Split(':')[0];
        return name == "localhost" || name.EndsWith(".localhost", StringComparison.Ordinal) || Regex.IsMatch(name, @"^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$");
    }

    public static string? CookieOf(string? header, string name)
    {
        if (string.IsNullOrEmpty(header)) return null;
        foreach (var part in header.Split(';'))
        {
            var pair = part.Trim();
            var eq = pair.IndexOf('=');
            if (eq > 0 && pair[..eq] == name)
            {
                var value = pair[(eq + 1)..].Trim();
                return value.Length == 0 ? null : value;
            }
        }
        return null;
    }

    public static string? OpOf(string? path)
    {
        if (string.IsNullOrEmpty(path)) return null;
        var at = path.LastIndexOf(Path + "/", StringComparison.Ordinal);
        if (at < 0) return null;
        return path[(at + Path.Length + 1)..].Split('?', 2)[0];
    }

    public static string CookieString(string name, string value, BffSite site, string sameSite, long maxAge) =>
        $"{name}={value}; Path={site.Base}{Path}; HttpOnly; SameSite={sameSite}{(site.Secure ? "; Secure" : "")}; Max-Age={maxAge}";

    public static string SameSite(string? returnTo, BffSite site)
    {
        var home = site.Origin + site.Base + "/";
        if (string.IsNullOrWhiteSpace(returnTo)) return home;
        if (returnTo.StartsWith('/') && !returnTo.StartsWith("//", StringComparison.Ordinal) && !returnTo.StartsWith("/\\", StringComparison.Ordinal))
            return site.Origin + returnTo;
        var m = Regex.Match(returnTo, "^([A-Za-z][A-Za-z0-9+.-]*)://([^/?#]+)");
        return m.Success && $"{m.Groups[1].Value.ToLowerInvariant()}://{m.Groups[2].Value.ToLowerInvariant()}" == site.Origin ? returnTo : home;
    }

    public static string WithQuery(string url, IEnumerable<KeyValuePair<string, string>> query)
    {
        var sb = new StringBuilder(url);
        var sep = url.Contains('?') ? '&' : '?';
        foreach (var (k, v) in query)
        {
            sb.Append(sep).Append(Uri.EscapeDataString(k)).Append('=').Append(Uri.EscapeDataString(v));
            sep = '&';
        }
        return sb.ToString();
    }

    public static string WithError(string url, string code)
    {
        var hash = url.IndexOf('#');
        var head = hash >= 0 ? url[..hash] : url;
        var tail = hash >= 0 ? url[hash..] : "";
        return WithQuery(head, [new(ErrorParam, code)]) + tail;
    }

    public static string? IdTokenProblem(string? idToken, BffProvider p, BffDiscovery d, string? nonce)
    {
        if (string.IsNullOrEmpty(idToken)) return "no id token (is 'openid' among the scopes?)";
        var parts = idToken.Split('.');
        if (parts.Length < 2) return "not a JWT";
        JsonObject? claims;
        try
        {
            var b64 = parts[1].Replace('-', '+').Replace('_', '/');
            b64 = b64.PadRight(b64.Length + (4 - b64.Length % 4) % 4, '=');
            claims = JsonNode.Parse(Convert.FromBase64String(b64)) as JsonObject;
        }
        catch (Exception e) when (e is FormatException or JsonException)
        {
            return "unreadable claims";
        }
        if (claims is null) return "unreadable claims";
        var expected = (d.Issuer ?? p.Issuer).TrimEnd('/');
        if (expected != (claims["iss"]?.ToString() ?? "").TrimEnd('/')) return "another issuer";
        var aud = claims["aud"];
        var audiences = aud is JsonArray a ? a.Select(x => x?.ToString() ?? "").ToList() : aud is null ? [] : [aud.ToString()];
        if (!audiences.Contains(p.ClientId)) return "another audience";
        if (string.IsNullOrEmpty(nonce) || claims["nonce"]?.ToString() != nonce) return "another nonce";
        return null;
    }

    private static BffAnswer Json(int status, object body, List<string>? cookies = null) =>
        new(status, new() { ["Cache-Control"] = "no-store", ["Content-Type"] = "application/json" }, cookies ?? [],
            JsonSerializer.Serialize(body));

    private static BffAnswer Redirect(string location, List<string> cookies) =>
        new(302, new() { ["Cache-Control"] = "no-store", ["Location"] = location }, cookies, "");

    private static Dictionary<string, string> Error(string code) => new() { ["error"] = code };

    private enum Route { NotFound, Start, Callback, Refresh, Logout, WrongMethod }

    /// <summary>Which endpoint a request names (every one is open to anonymous callers: the
    /// protections live in each endpoint — state/PKCE/nonce, the Origin check, the handle).</summary>
    private static (Route Route, string? ProviderId) RouteOf(string method, string op) => (method, op) switch
    {
        ("GET", "callback") => (Route.Callback, null),
        ("GET", _) when op.EndsWith("/login", StringComparison.Ordinal) => (Route.Start, op[..^"/login".Length]),
        ("POST", "refresh") => (Route.Refresh, null),
        ("POST", "logout") => (Route.Logout, null),
        (_, "refresh" or "logout") => (Route.WrongMethod, null),
        _ => (Route.NotFound, null),
    };

    public async Task<BffAnswer> Handle(string? op, BffRequest rq)
    {
        if (op is null) return Json(404, Error("not_found"));
        try
        {
            var (route, providerId) = RouteOf((rq.Method ?? "").ToUpperInvariant(), op);
            if (route is Route.Refresh or Route.Logout && CsrfRefusal(rq) is { } refused) return refused;
            return route switch
            {
                Route.Start => await StartAuthorization(providerId!, rq),
                Route.Callback => await Callback(rq),
                Route.Refresh => await RefreshOp(rq),
                Route.Logout => await Logout(rq),
                Route.WrongMethod => Json(405, Error("method_not_allowed")),
                _ => Json(404, Error("not_found")),
            };
        }
        catch (BffFailure e)
        {
            return Json(502, Error(e.Code));
        }
    }

    private async Task<BffAnswer> StartAuthorization(string id, BffRequest rq)
    {
        var provider = Id.IsMatch(id) ? _providers(id) : null;
        if (provider is null) return Json(404, Error("unknown_provider"));
        var site = Site(rq);
        var d = await _idp.Discover(provider.Issuer);
        var state = Random(32);
        var nonce = Random(32);
        var verifier = Random(48);
        var redirectUri = RedirectUri(site);
        _store.SavePending(state, new BffPendingLogin(id, nonce, verifier, redirectUri, SameSite(rq.Query("returnTo"), site), _clock()));
        var query = new List<KeyValuePair<string, string>>
        {
            new("response_type", "code"), new("client_id", provider.ClientId), new("redirect_uri", redirectUri),
            new("scope", string.Join(' ', provider.Scopes)), new("state", state), new("nonce", nonce),
            new("code_challenge", Challenge(verifier)), new("code_challenge_method", "S256"),
        };
        if (provider.Audience is not null) query.Add(new("audience", provider.Audience));
        return Redirect(WithQuery(d.AuthorizationEndpoint, query), [CookieString(StateCookie, state, site, "Lax", 600)]);
    }

    private async Task<BffAnswer> Callback(BffRequest rq)
    {
        var site = Site(rq);
        var cookies = new List<string> { CookieString(StateCookie, "", site, "Lax", 0) };
        var state = rq.Query("state");
        var bound = CookieOf(rq.Header("Cookie"), StateCookie);
        var pending = string.IsNullOrEmpty(state) ? null : _store.TakePending(state);
        var home = site.Origin + site.Base + "/";
        if (pending is null || _clock() - pending.CreatedAt > PendingTtlMs) return Redirect(WithError(home, "expired"), cookies);
        if (bound is null || state is null || !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(bound), Encoding.UTF8.GetBytes(state)))
            return Redirect(WithError(pending.ReturnTo, "state_mismatch"), cookies);
        var error = rq.Query("error");
        if (!string.IsNullOrEmpty(error)) return Redirect(WithError(pending.ReturnTo, ErrorCode.IsMatch(error) ? error : "denied"), cookies);
        var code = rq.Query("code");
        var provider = _providers(pending.ProviderId);
        if (string.IsNullOrEmpty(code) || provider is null) return Redirect(WithError(pending.ReturnTo, "invalid_callback"), cookies);
        BffDiscovery d;
        BffTokens tokens;
        try
        {
            d = await _idp.Discover(provider.Issuer);
            tokens = await _idp.Redeem(provider, d, code, pending.CodeVerifier, pending.RedirectUri);
        }
        catch (BffFailure)
        {
            return Redirect(WithError(pending.ReturnTo, "token_error"), cookies);
        }
        if (IdTokenProblem(tokens.IdToken, provider, d, pending.Nonce) is not null)
            return Redirect(WithError(pending.ReturnTo, "invalid_id_token"), cookies);
        var now = _clock();
        var handle = Random(32);
        var maxAge = Positive(SessionMaxAgeKey, DefaultSessionMaxAge);
        _store.Save(new BffSession(Random(16), provider.Id, HashHandle(handle), null, now, tokens.AccessToken,
            now + tokens.ExpiresIn * 1000, tokens.RefreshToken, tokens.IdToken, now, now + maxAge * 1000));
        cookies.Add(CookieString(Cookie, handle, site, "Strict", maxAge));
        return Redirect(pending.ReturnTo, cookies);
    }

    private async Task<BffAnswer> RefreshOp(BffRequest rq)
    {
        var site = Site(rq);
        var presented = CookieOf(rq.Header("Cookie"), Cookie);
        if (presented is null) return NoSession(site, "no_session");
        var hashed = HashHandle(presented);
        var found = _store.ByHandle(hashed);
        if (found is null) return NoSession(site, "no_session");
        var gate = _locks[(found.FamilyId.GetHashCode() & 0x7fffffff) % _locks.Length];
        await gate.WaitAsync();
        try
        {
            return await RefreshLocked(hashed, site);
        }
        finally
        {
            gate.Release();
        }
    }

    private async Task<BffAnswer> RefreshLocked(string hashed, BffSite site)
    {
        var session = _store.ByHandle(hashed);
        var now = _clock();
        if (session is null || session.ExpiresAt < now)
        {
            if (session is not null) _store.Delete(session.FamilyId);
            return NoSession(site, "no_session");
        }
        var provider = _providers(session.ProviderId);
        if (provider is null)
        {
            _store.Delete(session.FamilyId);
            return NoSession(site, "no_session");
        }
        if (hashed != session.CurrentHandle)
        {
            if (hashed == session.PreviousHandle && now - session.RotatedAt <= Grace() * 1000) return TokenAnswer(session, null, site, now);
            await RevokeQuietly(provider, session);
            _store.Delete(session.FamilyId);
            return NoSession(site, "reuse_detected");
        }
        if (session.AccessExpiresAt - now < RefreshAheadMs)
        {
            if (session.RefreshToken is null)
            {
                _store.Delete(session.FamilyId);
                return NoSession(site, "expired");
            }
            try
            {
                var t = await _idp.Refresh(provider, await _idp.Discover(provider.Issuer), session.RefreshToken);
                session = session with
                {
                    AccessToken = t.AccessToken, AccessExpiresAt = now + t.ExpiresIn * 1000,
                    RefreshToken = t.RefreshToken ?? session.RefreshToken, IdToken = t.IdToken ?? session.IdToken,
                };
            }
            catch (BffFailure)
            {
                _store.Delete(session.FamilyId);
                return NoSession(site, "expired");
            }
        }
        var handle = Random(32);
        session = session with { PreviousHandle = session.CurrentHandle, CurrentHandle = HashHandle(handle), RotatedAt = now };
        _store.Save(session);
        return TokenAnswer(session, handle, site, now);
    }

    private static BffAnswer TokenAnswer(BffSession session, string? newHandle, BffSite site, long now)
    {
        var cookies = newHandle is null ? new List<string>() : [CookieString(Cookie, newHandle, site, "Strict", Math.Max(1, (session.ExpiresAt - now) / 1000))];
        var body = new JsonObject
        {
            ["accessToken"] = session.AccessToken,
            ["expiresIn"] = Math.Max(0, (session.AccessExpiresAt - now) / 1000),
            ["provider"] = session.ProviderId,
        };
        return new(200, new() { ["Cache-Control"] = "no-store", ["Content-Type"] = "application/json" }, cookies, body.ToJsonString());
    }

    private async Task<BffAnswer> Logout(BffRequest rq)
    {
        var site = Site(rq);
        var cookies = new List<string> { CookieString(Cookie, "", site, "Strict", 0) };
        var presented = CookieOf(rq.Header("Cookie"), Cookie);
        var body = new JsonObject();
        var session = presented is null ? null : _store.ByHandle(HashHandle(presented));
        if (session is not null)
        {
            _store.Delete(session.FamilyId);
            if (_providers(session.ProviderId) is { } provider)
            {
                await RevokeQuietly(provider, session);
                try
                {
                    var d = await _idp.Discover(provider.Issuer);
                    if (d.EndSessionEndpoint is not null)
                    {
                        var query = new List<KeyValuePair<string, string>>();
                        if (session.IdToken is not null) query.Add(new("id_token_hint", session.IdToken));
                        query.Add(new("post_logout_redirect_uri", site.Origin + site.Base + "/"));
                        query.Add(new("client_id", provider.ClientId));
                        body["endSessionUrl"] = WithQuery(d.EndSessionEndpoint, query);
                    }
                }
                catch (BffFailure)
                {
                    // signed out here anyway
                }
            }
        }
        return new(200, new() { ["Cache-Control"] = "no-store", ["Content-Type"] = "application/json" }, cookies, body.ToJsonString());
    }

    private async Task RevokeQuietly(BffProvider provider, BffSession session)
    {
        try
        {
            await _idp.Revoke(provider, await _idp.Discover(provider.Issuer), session.RefreshToken);
        }
        catch (Exception)
        {
            // best effort
        }
    }

    private BffAnswer? CsrfRefusal(BffRequest rq)
    {
        if (rq.Header(Header) != "1") return Json(403, Error("missing_header"));
        var origin = rq.Header("Origin");
        if (origin == "null") return Json(403, Error("foreign_origin"));
        if (!string.IsNullOrEmpty(origin) && origin.ToLowerInvariant() != Site(rq).Origin && !AllowedOrigins().Contains(origin))
            return Json(403, Error("foreign_origin"));
        if (string.Equals(rq.Header("Sec-Fetch-Site"), "cross-site", StringComparison.OrdinalIgnoreCase)) return Json(403, Error("foreign_origin"));
        return null;
    }

    private List<string> AllowedOrigins() =>
        Regex.Split(_settings(AllowedOriginsKey) ?? "", @"[,\s]+").Where(s => s.Length > 0).ToList();

    internal BffSite Site(BffRequest rq)
    {
        var scheme = (string.IsNullOrEmpty(rq.Scheme) ? "http" : rq.Scheme).ToLowerInvariant();
        var host = rq.Header("Host");
        if (rq.TrustForwarded)
        {
            var proto = (rq.Header("X-Forwarded-Proto") ?? "").Split(',')[0].Trim();
            if (Regex.IsMatch(proto, "^(?i)https?$")) scheme = proto.ToLowerInvariant();
            var fh = (rq.Header("X-Forwarded-Host") ?? "").Split(',')[0].Trim();
            if (fh.Length > 0) host = fh;
        }
        if (string.IsNullOrEmpty(host) || !Host.IsMatch(host)) host = "localhost";
        var secureSetting = (_settings(SecureCookiesKey) ?? "").Trim();
        // Secure by default; only plain http on a loopback host (local development) goes without it,
        // unless mateu.auth.bff.secure-cookies says otherwise (false: the explicit development switch)
        var secure = secureSetting.Length > 0 ? secureSetting.Equals("true", StringComparison.OrdinalIgnoreCase) : scheme == "https" || !IsLoopback(host);
        return new BffSite($"{scheme}://{host.ToLowerInvariant()}", rq.Base ?? "", secure);
    }

    private string RedirectUri(BffSite site)
    {
        var configured = (_settings(RedirectUriKey) ?? "").Trim();
        return configured.Length > 0 ? configured : site.Origin + site.Base + Path + "/callback";
    }

    private long Grace()
    {
        var raw = (_settings(GraceSecondsKey) ?? "").Trim();
        return raw.Length == 0 ? DefaultGraceSeconds : long.TryParse(raw, out var n) ? Math.Max(0, n) : DefaultGraceSeconds;
    }

    private long Positive(string key, long fallback) =>
        long.TryParse((_settings(key) ?? "").Trim(), out var n) && n > 0 ? n : fallback;

    private static BffAnswer NoSession(BffSite site, string error) =>
        Json(401, Error(error), [CookieString(Cookie, "", site, "Strict", 0)]);
}
