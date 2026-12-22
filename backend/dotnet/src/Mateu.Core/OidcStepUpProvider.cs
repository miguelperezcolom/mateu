using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

/// <summary>Step-up delegated to the IDENTITY PROVIDER (<c>oidc</c>; Java's OidcStepUpProvider): the
/// user re-authenticates at the IdP — an OpenID Connect authorization request with <c>max_age</c>
/// (default 0: sign in again now) and <c>acr_values</c> (the IdP's level that demands a second
/// factor) — in a popup the renderer opens; the callback hands the authorization response back, and
/// Mateu redeems the code itself and checks the ID token before issuing the step-up proof.
///
/// <para>What is checked: the <c>state</c> was issued here for this caller (signed with the step-up
/// key, five minutes); the code is redeemed at the token endpoint with PKCE (S256) and the client's
/// credentials; the ID token's <c>iss</c>, <c>aud</c> / <c>azp</c>, <c>exp</c>, <c>nonce</c> (derived
/// from the state), <c>auth_time</c> (not before the request, with <c>max_age</c>), <c>acr</c> (one of
/// the configured values) and the user claim (the caller's name). NOTHING is stored: the nonce and the
/// PKCE verifier are derived from the state with the server's key. The ID token comes straight from
/// the token endpoint over TLS, which OIDC Core §3.1.3.7 accepts in place of checking its signature;
/// Mateu refuses a token endpoint that is not <c>https</c> (but on localhost).</para>
///
/// <para>Settings (<c>mateu.step-up.oidc.*</c>): <c>issuer</c>, <c>client-id</c>, <c>redirect-uri</c>
/// (any page of the app — the renderer, loaded in the popup, posts the answer back and closes it), and
/// optionally <c>client-secret</c>, <c>acr-values</c>, <c>max-age</c>, <c>username-claim</c> (default
/// <c>preferred_username</c>), <c>authorization-endpoint</c> / <c>token-endpoint</c> (default: the
/// issuer's discovery document). For the CURRENT user only: a supervisor override is
/// <c>supervisor-totp</c>.</para></summary>
internal sealed class OidcStepUpProvider : IStepUpProvider
{
    public const string MethodName = "oidc";
    internal const string Prefix = "mateu.step-up.oidc.";

    /// <summary>Every state this verifier issues starts with it: how a renderer spots its own callback.</summary>
    public const string StatePrefix = "msu.";

    private const long ClockSkewSeconds = 30;
    private readonly HttpClient _http;
    private volatile Dictionary<string, string?>? _discovered;
    private readonly object _discovering = new();

    /// <param name="handler">the HTTP handler (tests: a fake IdP); null = a handler that never follows
    /// redirects, like Java's client</param>
    internal OidcStepUpProvider(HttpMessageHandler? handler = null) =>
        _http = new HttpClient(handler ?? new SocketsHttpHandler { AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(10) })
        {
            Timeout = TimeSpan.FromSeconds(10),
        };

    /// <summary>Whether the settings name an issuer, a client and a redirect URI.</summary>
    internal static bool Configured() =>
        Setting("issuer") is not null && Setting("client-id") is not null && Setting("redirect-uri") is not null;

    public string Method => MethodName;

    public StepUpInput Input => StepUpInput.Redirect;

    public string? RedirectUrl(Identity? caller)
    {
        var endpoint = Endpoint("authorization-endpoint", "authorization_endpoint");
        if (endpoint is null || StepUpGate.CurrentCallerHash is not { } callerHash) return null;
        var stateId = B64Url(RandomNumberGenerator.GetBytes(16));
        var state = StatePrefix + StepUpTokens.Signed("o", stateId, callerHash, StepUpTokens.Now().ToString(System.Globalization.CultureInfo.InvariantCulture));
        var parameters = new List<(string, string)>
        {
            ("response_type", "code"),
            ("client_id", Setting("client-id")!),
            ("redirect_uri", Setting("redirect-uri")!),
            ("scope", "openid"),
            ("state", state),
            ("nonce", Nonce(stateId)),
            ("code_challenge", Challenge(Verifier(stateId))),
            ("code_challenge_method", "S256"),
            ("max_age", MaxAge().ToString(System.Globalization.CultureInfo.InvariantCulture)),
        };
        if (MaxAge() == 0) parameters.Add(("prompt", "login"));
        if (Setting("acr-values") is { } acr) parameters.Add(("acr_values", acr));
        if (caller?.Name is { } name) parameters.Add(("login_hint", name));
        return endpoint + (endpoint.Contains('?') ? "&" : "?") + Form(parameters);
    }

    /// <summary><paramref name="response"/>: the callback's query string (<c>code=…&amp;state=…</c>) as
    /// the renderer got it in the popup.</summary>
    public bool Verify(string response, Identity? caller)
    {
        var answer = UrlEncoding.Query(response);
        if (!answer.TryGetValue("state", out var state) || !answer.TryGetValue("code", out var code)
            || !state.StartsWith(StatePrefix, StringComparison.Ordinal)) return false;
        var parts = StepUpTokens.Opened(state[StatePrefix.Length..], "o", 5);
        if (parts is null || !long.TryParse(parts[4], out var issuedAt)) return false;
        if (issuedAt + StepUpTokens.ChallengeTtlSeconds < StepUpTokens.Now()
            || StepUpGate.CurrentCallerHash is not { } callerHash
            || !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(parts[3]), Encoding.UTF8.GetBytes(callerHash)))
            return false;
        using var claims = Redeem(code, parts[2]);
        return claims is not null && Accepts(claims.RootElement, parts[2], issuedAt, caller);
    }

    /// <summary>The ID token's claims, from the token endpoint; null when the code is not redeemed.</summary>
    private JsonDocument? Redeem(string code, string stateId)
    {
        var endpoint = Endpoint("token-endpoint", "token_endpoint");
        if (endpoint is null || !SecureEnough(endpoint))
        {
            MateuLogging.For("Mateu.StepUp").LogError("The OIDC step-up token endpoint is missing or not https: {Endpoint}", endpoint);
            return null;
        }
        var form = Form([
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", Setting("redirect-uri")!),
            ("client_id", Setting("client-id")!),
            ("code_verifier", Verifier(stateId)),
        ]);
        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint)
        {
            Content = new StringContent(form, Encoding.UTF8, "application/x-www-form-urlencoded"),
        };
        request.Headers.Accept.ParseAdd("application/json");
        if (Setting("client-secret") is { } secret)
            request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Basic",
                Convert.ToBase64String(Encoding.UTF8.GetBytes(
                    UrlEncoding.Encode(Setting("client-id")) + ":" + UrlEncoding.Encode(secret))));
        try
        {
            using var answer = _http.SendAsync(request).GetAwaiter().GetResult();
            if (answer.StatusCode != System.Net.HttpStatusCode.OK)
            {
                // never the body: it may echo the code
                MateuLogging.For("Mateu.StepUp").LogInformation(
                    "OIDC step-up: the token endpoint refused the code (HTTP {Status})", (int)answer.StatusCode);
                return null;
            }
            using var body = JsonDocument.Parse(answer.Content.ReadAsStringAsync().GetAwaiter().GetResult());
            var idToken = body.RootElement.ValueKind == JsonValueKind.Object
                          && body.RootElement.TryGetProperty("id_token", out var t) && t.ValueKind == JsonValueKind.String
                ? t.GetString()
                : null;
            var segments = idToken?.Split('.');
            if (segments is null || segments.Length < 2) return null;
            return JsonDocument.Parse(UnB64Url(segments[1]));
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or FormatException
                                      or InvalidOperationException)
        {
            MateuLogging.For("Mateu.StepUp").LogInformation("OIDC step-up: the code could not be redeemed: {Error}", e.GetType().Name);
            return null;
        }
    }

    /// <summary>The claims prove a fresh re-authentication, at the required level, by the caller.</summary>
    internal bool Accepts(JsonElement claims, string stateId, long issuedAt, Identity? caller)
    {
        if (claims.ValueKind != JsonValueKind.Object) return Refused("claims");
        var now = StepUpTokens.Now();
        var clientId = Setting("client-id");
        if (Setting("issuer") != Text(claims, "iss")) return Refused("iss");
        var audiences = new List<string?>();
        if (claims.TryGetProperty("aud", out var aud))
        {
            if (aud.ValueKind == JsonValueKind.Array) audiences.AddRange(aud.EnumerateArray().Select(each => each.ToString()));
            else if (aud.ValueKind == JsonValueKind.String) audiences.Add(aud.GetString());
        }
        var azp = claims.TryGetProperty("azp", out var party) && party.ValueKind != JsonValueKind.Null ? party.ToString() : null;
        if (!audiences.Contains(clientId) || (azp is not null && azp != clientId)) return Refused("aud");
        if (Number(claims, "exp", 0) + ClockSkewSeconds < now) return Refused("exp");
        if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(Nonce(stateId)),
                Encoding.UTF8.GetBytes(Text(claims, "nonce") ?? ""))) return Refused("nonce");
        var authTime = Number(claims, "auth_time", -1);
        if (authTime < 0 || authTime + ClockSkewSeconds < issuedAt - MaxAge()) return Refused("auth_time");
        if (Setting("acr-values") is { } acr
            && !acr.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Contains(Text(claims, "acr") ?? ""))
            return Refused("acr");
        var user = Text(claims, Setting("username-claim") ?? "preferred_username");
        if (user is null || caller?.Name is null
            || user.Trim().ToLowerInvariant() != caller.Name.Trim().ToLowerInvariant()) return Refused("user");
        return true;
    }

    private static bool Refused(string claim)
    {
        MateuLogging.For("Mateu.StepUp").LogInformation("OIDC step-up refused: the ID token's {Claim} does not match", claim);
        return false;
    }

    private string? Endpoint(string key, string discoveryName)
    {
        if (Setting(key) is { } explicitEndpoint) return explicitEndpoint;
        var known = _discovered ?? Discover();
        return known.GetValueOrDefault(discoveryName);
    }

    private Dictionary<string, string?> Discover()
    {
        lock (_discovering)
        {
            if (_discovered is { } done) return done;
            var issuer = Setting("issuer")!;
            var url = issuer.TrimEnd('/') + "/.well-known/openid-configuration";
            var log = MateuLogging.For("Mateu.StepUp");
            if (!SecureEnough(url))
            {
                log.LogError("OIDC step-up: the issuer {Issuer} is not https", issuer);
                return [];
            }
            try
            {
                using var answer = _http.GetAsync(url).GetAwaiter().GetResult();
                using var doc = JsonDocument.Parse(answer.Content.ReadAsStringAsync().GetAwaiter().GetResult());
                if (issuer != Text(doc.RootElement, "issuer"))
                {
                    log.LogError("OIDC step-up: the discovery document of {Issuer} names another issuer", issuer);
                    return [];
                }
                // cached only when good: an IdP down at the first request is asked again at the next
                return _discovered = new Dictionary<string, string?>
                {
                    ["authorization_endpoint"] = Text(doc.RootElement, "authorization_endpoint"),
                    ["token_endpoint"] = Text(doc.RootElement, "token_endpoint"),
                };
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException)
            {
                log.LogError("OIDC step-up: no discovery document at {Url}: {Error}", url, e.GetType().Name);
                return [];
            }
        }
    }

    /// <summary>https, or a loopback host (a local IdP in development).</summary>
    internal static bool SecureEnough(string? url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
        return uri.Scheme.Equals("https", StringComparison.OrdinalIgnoreCase)
               || uri.Host is "localhost" or "127.0.0.1" or "[::1]" or "::1";
    }

    internal static long MaxAge() => Math.Max(0, StepUpSettings.Integer(Prefix + "max-age", 0));

    internal static string Nonce(string stateId) => StepUpTokens.Derived("oidc-nonce|" + stateId);

    // 43 base64url characters: the shortest PKCE code verifier allowed, derived — nothing stored
    internal static string Verifier(string stateId) => StepUpTokens.Derived("oidc-pkce|" + stateId);

    internal static string Challenge(string verifier) => B64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));

    internal static string? Setting(string key) => StepUpSettings.Get(Prefix + key);

    private static string Form(IEnumerable<(string Key, string Value)> pairs) =>
        string.Join("&", pairs.Select(p => p.Key + "=" + UrlEncoding.Encode(p.Value)));

    private static string? Text(JsonElement node, string name) =>
        node.ValueKind == JsonValueKind.Object && node.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String
            ? v.GetString()
            : null;

    // Jackson's asLong: a number, or a numeric string; otherwise the fallback
    private static long Number(JsonElement node, string name, long fallback)
    {
        if (!node.TryGetProperty(name, out var v)) return fallback;
        if (v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var n)) return n;
        if (v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var d)) return (long)d;
        return v.ValueKind == JsonValueKind.String && long.TryParse(v.GetString(), out var s) ? s : fallback;
    }

    private static string B64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] UnB64Url(string text)
    {
        var s = text.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(s + new string('=', (4 - s.Length % 4) % 4));
    }
}
