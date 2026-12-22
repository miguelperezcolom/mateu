using System.Net;
using System.Text;
using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("stepup-oidc"), Title("Re-authenticate")]
public class StepUpOidcDesk
{
    public int Amount { get; set; } = 5;

    [Button, StepUp(Method = "oidc")]
    public string Wire() => "Wired " + Amount;
}

/// <summary>The IdP-delegated verifier against a fake identity provider (a stub HttpMessageHandler;
/// mirrors Java's OidcStepUpProviderTest): the authorization URL asks for a fresh re-authentication at
/// the configured level, and the answer is accepted only for a fresh, matching ID token of the caller,
/// redeemed with this request's PKCE verifier.</summary>
[Collection("ProcessWideState")]
public class OidcStepUpProviderTests : IDisposable
{
    const string Client = "mateu-app";
    const string Issuer = "https://idp.example.com/realms/demo";

    /// <summary>The fake IdP: the discovery document, and a token endpoint answering
    /// <see cref="Claims"/> as the ID token's payload (null: HTTP 400).</summary>
    sealed class FakeIdp : HttpMessageHandler
    {
        public Dictionary<string, object?>? Claims;
        public Dictionary<string, string>? Redeemed;
        public string? Authorization;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var path = request.RequestUri!.AbsoluteUri;
            if (path == Issuer + "/.well-known/openid-configuration")
                return Json(new Dictionary<string, object?>
                {
                    ["issuer"] = Issuer,
                    ["authorization_endpoint"] = Issuer + "/protocol/openid-connect/auth",
                    ["token_endpoint"] = Issuer + "/protocol/openid-connect/token",
                });
            if (path == Issuer + "/protocol/openid-connect/token" && request.Method == HttpMethod.Post)
            {
                Redeemed = UrlEncoding.Query(await request.Content!.ReadAsStringAsync(cancellationToken));
                Authorization = request.Headers.Authorization?.ToString();
                if (Claims is null) return new HttpResponseMessage(HttpStatusCode.BadRequest);
                var payload = Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(Claims))
                    .TrimEnd('=').Replace('+', '-').Replace('/', '_');
                return Json(new Dictionary<string, object?> { ["id_token"] = "eyJhbGciOiJSUzI1NiJ9." + payload + ".sig" });
            }
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        }

        static HttpResponseMessage Json(object body) =>
            new(HttpStatusCode.OK) { Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json") };
    }

    readonly StepUpSettingsScope _settings = new();
    readonly FakeIdp _idp = new();

    public OidcStepUpProviderTests()
    {
        StepUpGate.Reset();
        _settings.Values[OidcStepUpProvider.Prefix + "issuer"] = Issuer;
        _settings.Values[OidcStepUpProvider.Prefix + "client-id"] = Client;
        _settings.Values[OidcStepUpProvider.Prefix + "client-secret"] = "s3cret";
        _settings.Values[OidcStepUpProvider.Prefix + "redirect-uri"] = "https://app.example.com/";
        _settings.Values[OidcStepUpProvider.Prefix + "acr-values"] = "gold";
    }

    public void Dispose() => _settings.Dispose();

    /// <summary>The request context of <paramref name="name"/> (the state is bound to the caller), and
    /// their identity.</summary>
    static Identity As(string name)
    {
        var identity = new Identity(Roles: ["clerk"]) { Name = name };
        StepUpGate.Begin(new StepUpGate.Context(new RunActionRqDto { Route = "x", ActionId = "go" }, null, identity, name, []));
        return identity;
    }

    static Dictionary<string, string> QueryOf(string url) => UrlEncoding.Query(new Uri(url).Query);

    static string Callback(string state) => "state=" + UrlEncoding.Encode(state) + "&code=the-code";

    static Dictionary<string, object?> GoodClaims(string nonce)
    {
        var now = StepUpTokens.Now();
        return new()
        {
            ["iss"] = Issuer, ["aud"] = new[] { Client }, ["azp"] = Client, ["exp"] = now + 300, ["iat"] = now,
            ["auth_time"] = now, ["nonce"] = nonce, ["acr"] = "gold", ["preferred_username"] = "ana",
        };
    }

    static Dictionary<string, object?> With(Dictionary<string, object?> claims, string key, object? value) =>
        new(claims) { [key] = value };

    [Fact]
    public void The_authorization_URL_asks_for_a_fresh_re_authentication_at_the_level()
    {
        var provider = new OidcStepUpProvider(_idp);
        Assert.True(OidcStepUpProvider.Configured());
        var url = provider.RedirectUrl(As("ana"))!;
        Assert.StartsWith(Issuer + "/protocol/openid-connect/auth?", url);
        var q = QueryOf(url);
        Assert.Equal("code", q["response_type"]);
        Assert.Equal(Client, q["client_id"]);
        Assert.Equal("https://app.example.com/", q["redirect_uri"]);
        Assert.Equal("openid", q["scope"]);
        Assert.Equal("0", q["max_age"]);
        Assert.Equal("login", q["prompt"]);
        Assert.Equal("gold", q["acr_values"]);
        Assert.Equal("S256", q["code_challenge_method"]);
        Assert.Equal("ana", q["login_hint"]);
        Assert.StartsWith(OidcStepUpProvider.StatePrefix, q["state"]);
        Assert.False(string.IsNullOrWhiteSpace(q["nonce"]));
    }

    [Fact]
    public void A_fresh_re_authentication_of_the_caller_at_the_level_confirms()
    {
        var provider = new OidcStepUpProvider(_idp);
        var ana = As("ana");
        var q = QueryOf(provider.RedirectUrl(ana)!);
        _idp.Claims = GoodClaims(q["nonce"]);
        Assert.True(provider.Verify(Callback(q["state"]), ana));
        // the code was redeemed with the PKCE verifier matching the challenge, and the client's secret
        Assert.Equal(q["code_challenge"], OidcStepUpProvider.Challenge(_idp.Redeemed!["code_verifier"]));
        Assert.Equal(("the-code", "authorization_code"), (_idp.Redeemed["code"], _idp.Redeemed["grant_type"]));
        Assert.StartsWith("Basic ", _idp.Authorization);
    }

    [Fact]
    public void Every_mismatch_refuses()
    {
        var provider = new OidcStepUpProvider(_idp);
        var ana = As("ana");
        var q = QueryOf(provider.RedirectUrl(ana)!);
        var (state, nonce) = (q["state"], q["nonce"]);
        var cases = new Dictionary<string, Dictionary<string, object?>>
        {
            ["another nonce"] = With(GoodClaims(nonce), "nonce", "x"),
            ["another level"] = With(GoodClaims(nonce), "acr", "silver"),
            ["another user"] = With(GoodClaims(nonce), "preferred_username", "mallory"),
            ["another audience"] = With(GoodClaims(nonce), "aud", "other-app"),
            ["another party"] = With(GoodClaims(nonce), "azp", "other-app"),
            ["another issuer"] = With(GoodClaims(nonce), "iss", "https://evil.example.com"),
            ["an old sign-in"] = With(GoodClaims(nonce), "auth_time", StepUpTokens.Now() - 3600),
            ["expired"] = With(GoodClaims(nonce), "exp", StepUpTokens.Now() - 3600),
        };
        foreach (var (name, claims) in cases)
        {
            _idp.Claims = claims;
            Assert.False(provider.Verify(Callback(state), ana), name);
        }
        // the code refused by the IdP
        _idp.Claims = null;
        Assert.False(provider.Verify(Callback(state), ana));
    }

    [Fact]
    public void A_state_issued_to_another_caller_or_tampered_refuses()
    {
        var provider = new OidcStepUpProvider(_idp);
        var q = QueryOf(provider.RedirectUrl(As("ana"))!);
        _idp.Claims = GoodClaims(q["nonce"]);
        Assert.False(provider.Verify(Callback(q["state"]), As("bob")));
        var ana = As("ana");
        Assert.False(provider.Verify(Callback(q["state"] + "x"), ana));
        Assert.False(provider.Verify("code=the-code", ana));
        Assert.False(provider.Verify("error=access_denied&state=" + UrlEncoding.Encode(q["state"]), ana));
        // an expired state (five minutes)
        var issued = StepUpTokens.Now();
        StepUpTokens.Clock = () => issued + StepUpTokens.ChallengeTtlSeconds + 1;
        try { Assert.False(provider.Verify(Callback(q["state"]), ana)); }
        finally { StepUpTokens.Clock = () => DateTimeOffset.UtcNow.ToUnixTimeSeconds(); }
    }

    [Fact]
    public void A_plain_http_token_endpoint_is_refused_but_on_localhost()
    {
        Assert.True(OidcStepUpProvider.SecureEnough("https://idp.example.com/token"));
        Assert.False(OidcStepUpProvider.SecureEnough("http://idp.example.com/token"));
        Assert.True(OidcStepUpProvider.SecureEnough("http://localhost:8080/token"));
        Assert.True(OidcStepUpProvider.SecureEnough("http://127.0.0.1:8080/token"));
        Assert.False(OidcStepUpProvider.SecureEnough("not a url"));
    }

    [Fact]
    public void Through_the_handler_the_challenge_carries_the_URL_and_the_callback_answer_proves()
    {
        SyncHandler Handler(string? proof = null) =>
            new(new MateuRegistry(typeof(StepUpOidcDesk).Assembly), identity: () => new Identity(Roles: ["clerk"]) { Name = "ana" })
            {
                RequestHeader = name => name == StepUpGate.Header ? proof : null,
                StepUpProviders = StepUpProviders.Of([], oidcHttp: _idp),
            };
        var rq = new RunActionRqDto
        {
            Route = "stepup-oidc", ConsumedRoute = "stepup-oidc", ActionId = "wire",
            ServerSideType = typeof(StepUpOidcDesk).FullName, InitiatorComponentId = "cmp-1",
            ComponentState = new() { ["amount"] = 5 },
        };
        var challenge = (StepUpChallengeDto)Handler().Handle(rq).Commands.Single(c => c.Type == "StepUpRequired").Data!;
        Assert.Equal(("oidc", "redirect"), (challenge.Method, challenge.Input));
        Assert.Null(challenge.Digits);
        var q = QueryOf(challenge.Url!);
        _idp.Claims = GoodClaims(q["nonce"]);
        var verify = Handler().Handle(new RunActionRqDto
        {
            Route = "stepup-oidc", ActionId = StepUpGate.VerifyAction, ServerSideType = typeof(StepUpOidcDesk).FullName,
            // what the popup posts back: the callback's query string, longer than any typed code
            Parameters = new() { ["challenge"] = challenge.Challenge, ["response"] = Callback(q["state"]) + "&session_state=" + new string('s', 1100) },
        });
        var answer = (Dictionary<string, object?>)((Dictionary<string, object?>)verify.Fragments.Single().Data!)["_stepUp"]!;
        Assert.True(answer.ContainsKey("proof"), string.Join(",", answer.Keys));
        Assert.Equal("Wired 5", Handler((string)answer["proof"]!).Handle(rq).Messages.Single().Text);
    }
}
