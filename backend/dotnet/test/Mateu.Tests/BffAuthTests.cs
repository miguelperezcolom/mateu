// The server half of a bff sign-in provider (BffAuth): the same cases as Java's BffAuthEndpointTest,
// the TypeScript bffAuth.test.ts and Python's test_bff_auth.py.
using System.Text;
using System.Text.Json.Nodes;
using System.Web;
using Mateu.AspNetCore;
using Mateu.Core;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Mateu.Tests;

public class BffAuthTests
{
    private const string Issuer = "https://idp.example/realms/acme";
    private static readonly BffProvider Sso = new("sso", Issuer, "mateu-web", "s3cret", ["openid", "profile"], null);
    private static readonly BffDiscovery Discovery = new(Issuer, Issuer + "/auth", Issuer + "/token", Issuer + "/logout", Issuer + "/revoke");

    private static string IdToken(string iss, string aud, string? nonce)
    {
        var claims = new JsonObject { ["iss"] = iss, ["aud"] = aud, ["nonce"] = nonce }.ToJsonString();
        return "h." + Convert.ToBase64String(Encoding.UTF8.GetBytes(claims)).TrimEnd('=').Replace('+', '-').Replace('/', '_') + ".sig";
    }

    private sealed class FakeIdp : IBffIdentityProvider
    {
        public readonly List<string> Calls = [];
        public readonly List<string?> Revoked = [];
        public string? Nonce;
        public int Issued;
        public bool RefuseRefresh;

        public Task<BffDiscovery> Discover(string issuer) => Task.FromResult(Discovery);

        public Task<BffTokens> Redeem(BffProvider p, BffDiscovery d, string code, string verifier, string redirectUri)
        {
            Calls.Add($"redeem {code} {redirectUri}");
            Issued++;
            return Task.FromResult(new BffTokens($"access-{Issued}", "refresh-1", IdToken(Issuer, "mateu-web", Nonce), 300));
        }

        public Task<BffTokens> Refresh(BffProvider p, BffDiscovery d, string refreshToken)
        {
            Calls.Add($"refresh {refreshToken}");
            if (RefuseRefresh) throw new BffFailure("invalid_grant", "refused");
            Issued++;
            return Task.FromResult(new BffTokens($"access-{Issued}", null, null, 300));
        }

        public Task Revoke(BffProvider p, BffDiscovery d, string? refreshToken)
        {
            Revoked.Add(refreshToken);
            return Task.CompletedTask;
        }
    }

    private sealed class Env
    {
        public long Now = 1_000_000_000;
        public readonly Dictionary<string, string> Settings = [];
        public readonly FakeIdp Idp = new();
        public readonly InMemoryBffSessionStore Store;
        public readonly BffAuth Endpoint;

        public Env()
        {
            Store = new InMemoryBffSessionStore(() => Now);
            Endpoint = new BffAuth(id => id == "sso" ? Sso : null, Store, Idp, k => Settings.GetValueOrDefault(k), () => Now);
        }
    }

    private static BffRequest Rq(string method = "GET", Dictionary<string, string>? query = null, Dictionary<string, string>? headers = null,
        string scheme = "https", string @base = "")
    {
        var h = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) { ["Host"] = "app.example" };
        foreach (var (k, v) in headers ?? []) h[k] = v;
        return new BffRequest(method, n => query?.GetValueOrDefault(n), n => h.GetValueOrDefault(n), scheme, @base);
    }

    private static BffRequest Post(string? handle, Dictionary<string, string>? extra = null)
    {
        var headers = new Dictionary<string, string> { ["X-Mateu-Bff"] = "1", ["Origin"] = "https://app.example" };
        if (handle is not null) headers["Cookie"] = "mateu_bff=" + handle;
        foreach (var (k, v) in extra ?? []) headers[k] = v;
        return Rq("POST", headers: headers);
    }

    private static string? ValueOf(List<string> cookies, string name)
    {
        var c = cookies.FirstOrDefault(c => c.StartsWith(name + "=", StringComparison.Ordinal));
        return c?[(name.Length + 1)..c.IndexOf(';')];
    }

    private static Dictionary<string, string> QueryOf(string url)
    {
        var q = HttpUtility.ParseQueryString(new Uri(url).Query);
        return q.AllKeys.ToDictionary(k => k!, k => q[k]!);
    }

    private static async Task<string> SignIn(Env env)
    {
        var toIdp = await env.Endpoint.Handle("sso/login", Rq(query: new() { ["returnTo"] = "https://app.example/orders?page=2" }));
        var q = QueryOf(toIdp.Headers["Location"]);
        env.Idp.Nonce = q["nonce"];
        var back = await env.Endpoint.Handle("callback", Rq(query: new() { ["state"] = q["state"], ["code"] = "the-code" },
            headers: new() { ["Cookie"] = "mateu_bff_state=" + ValueOf(toIdp.Cookies, "mateu_bff_state") }));
        Assert.Equal(302, back.Status);
        Assert.Equal("https://app.example/orders?page=2", back.Headers["Location"]);
        return ValueOf(back.Cookies, "mateu_bff")!;
    }

    [Fact]
    public async Task Login_sends_the_browser_to_the_provider_with_pkce()
    {
        var env = new Env();
        var answer = await env.Endpoint.Handle("sso/login", Rq(query: new() { ["returnTo"] = "https://app.example/orders" }));
        Assert.Equal(302, answer.Status);
        Assert.StartsWith(Issuer + "/auth?", answer.Headers["Location"]);
        var q = QueryOf(answer.Headers["Location"]);
        Assert.Equal("code", q["response_type"]);
        Assert.Equal("mateu-web", q["client_id"]);
        Assert.Equal("https://app.example/mateu/auth/bff/callback", q["redirect_uri"]);
        Assert.Equal("openid profile", q["scope"]);
        Assert.Equal("S256", q["code_challenge_method"]);
        Assert.Equal(43, q["code_challenge"].Length);
        Assert.DoesNotContain("s3cret", answer.Headers["Location"]);
        Assert.Equal($"mateu_bff_state={q["state"]}; Path=/mateu/auth/bff; HttpOnly; SameSite=Lax; Secure; Max-Age=600", answer.Cookies[0]);
        Assert.Equal(404, (await env.Endpoint.Handle("nope/login", Rq())).Status);
        Assert.Equal(404, (await env.Endpoint.Handle(null, Rq())).Status);
    }

    [Fact]
    public async Task The_callback_sets_an_httponly_strict_handle_the_store_only_knows_hashed()
    {
        var env = new Env();
        var toIdp = await env.Endpoint.Handle("sso/login", Rq(@base: "/crm"));
        var q = QueryOf(toIdp.Headers["Location"]);
        Assert.Equal("https://app.example/crm/mateu/auth/bff/callback", q["redirect_uri"]);
        env.Idp.Nonce = q["nonce"];
        var back = await env.Endpoint.Handle("callback", Rq(@base: "/crm", query: new() { ["state"] = q["state"], ["code"] = "c1" },
            headers: new() { ["Cookie"] = "mateu_bff_state=" + q["state"] }));
        Assert.Equal("https://app.example/crm/", back.Headers["Location"]);
        var handle = ValueOf(back.Cookies, "mateu_bff")!;
        Assert.Contains($"mateu_bff={handle}; Path=/crm/mateu/auth/bff; HttpOnly; SameSite=Strict; Secure; Max-Age=43200", back.Cookies);
        Assert.Contains("Max-Age=0", back.Cookies[0]);
        Assert.Null(env.Store.ByHandle(handle));
        Assert.NotNull(env.Store.ByHandle(BffAuth.HashHandle(handle)));
    }

    [Fact]
    public async Task A_forged_callback_and_a_provider_error()
    {
        var env = new Env();
        var toIdp = await env.Endpoint.Handle("sso/login", Rq(query: new() { ["returnTo"] = "/orders#top" }));
        var state = QueryOf(toIdp.Headers["Location"])["state"];
        var forged = await env.Endpoint.Handle("callback", Rq(query: new() { ["state"] = state, ["code"] = "c" },
            headers: new() { ["Cookie"] = "mateu_bff_state=another" }));
        Assert.Equal("https://app.example/orders?mateu_auth_error=state_mismatch#top", forged.Headers["Location"]);
        toIdp = await env.Endpoint.Handle("sso/login", Rq(query: new() { ["returnTo"] = "/orders" }));
        state = QueryOf(toIdp.Headers["Location"])["state"];
        var cookie = new Dictionary<string, string> { ["Cookie"] = "mateu_bff_state=" + state };
        var denied = await env.Endpoint.Handle("callback", Rq(query: new() { ["state"] = state, ["error"] = "access_denied" }, headers: cookie));
        Assert.Equal("https://app.example/orders?mateu_auth_error=access_denied", denied.Headers["Location"]);
        var replay = await env.Endpoint.Handle("callback", Rq(query: new() { ["state"] = state, ["error"] = "access_denied" }, headers: cookie));
        Assert.Equal("https://app.example/?mateu_auth_error=expired", replay.Headers["Location"]);
    }

    [Fact]
    public void Id_token_and_return_to_checks()
    {
        Assert.Null(BffAuth.IdTokenProblem(IdToken(Issuer, "mateu-web", "n"), Sso, Discovery, "n"));
        Assert.Equal("another issuer", BffAuth.IdTokenProblem(IdToken("https://evil.example", "mateu-web", "n"), Sso, Discovery, "n"));
        Assert.Equal("another audience", BffAuth.IdTokenProblem(IdToken(Issuer, "other", "n"), Sso, Discovery, "n"));
        Assert.Equal("another nonce", BffAuth.IdTokenProblem(IdToken(Issuer, "mateu-web", "x"), Sso, Discovery, "n"));
        var site = new BffSite("https://app.example", "", true);
        Assert.Equal("https://app.example/", BffAuth.SameSite("https://evil.example/x", site));
        Assert.Equal("https://app.example/", BffAuth.SameSite("//evil.example/x", site));
        Assert.Equal("https://app.example/", BffAuth.SameSite("/\\evil.example", site));
        Assert.Equal("https://app.example/", BffAuth.SameSite("javascript:alert(1)", site));
        Assert.Equal("https://app.example/a?b=1", BffAuth.SameSite("/a?b=1", site));
        Assert.Equal("sso/login", BffAuth.OpOf("/crm/mateu/auth/bff/sso/login"));
        Assert.Null(BffAuth.OpOf("/other"));
    }

    [Fact]
    public async Task Refresh_rotates_the_handle()
    {
        var env = new Env();
        var h1 = await SignIn(env);
        var first = await env.Endpoint.Handle("refresh", Post(h1));
        Assert.Equal(200, first.Status);
        Assert.Equal("{\"accessToken\":\"access-1\",\"expiresIn\":300,\"provider\":\"sso\"}", first.Body);
        var h2 = ValueOf(first.Cookies, "mateu_bff");
        Assert.NotNull(h2);
        Assert.NotEqual(h1, h2);
        Assert.Equal(200, (await env.Endpoint.Handle("refresh", Post(h2))).Status);
        Assert.Single(env.Idp.Calls);
    }

    [Fact]
    public async Task An_expiring_token_is_refreshed_and_a_refusal_ends_the_session()
    {
        var env = new Env();
        var h1 = await SignIn(env);
        env.Now += 250_000;
        var answer = await env.Endpoint.Handle("refresh", Post(h1));
        Assert.Contains("\"accessToken\":\"access-2\"", answer.Body);
        env.Idp.RefuseRefresh = true;
        env.Now += 290_000;
        var refused = await env.Endpoint.Handle("refresh", Post(ValueOf(answer.Cookies, "mateu_bff")));
        Assert.Equal(401, refused.Status);
        Assert.Equal("{\"error\":\"expired\"}", refused.Body);
        Assert.Equal(0, env.Store.Count);
    }

    [Fact]
    public async Task Grace_window_and_reuse_detection()
    {
        var env = new Env();
        var h1 = await SignIn(env);
        var h2 = ValueOf((await env.Endpoint.Handle("refresh", Post(h1))).Cookies, "mateu_bff");
        env.Now += 3_000;
        var late = await env.Endpoint.Handle("refresh", Post(h1));
        Assert.Equal(200, late.Status);
        Assert.Empty(late.Cookies);
        env.Now += 11_000;
        var replay = await env.Endpoint.Handle("refresh", Post(h1));
        Assert.Equal(401, replay.Status);
        Assert.Equal("{\"error\":\"reuse_detected\"}", replay.Body);
        Assert.Equal(["refresh-1"], env.Idp.Revoked);
        Assert.Equal(401, (await env.Endpoint.Handle("refresh", Post(h2))).Status);
        var g1 = await SignIn(env);
        var g2 = ValueOf((await env.Endpoint.Handle("refresh", Post(g1))).Cookies, "mateu_bff");
        var g3 = ValueOf((await env.Endpoint.Handle("refresh", Post(g2))).Cookies, "mateu_bff");
        Assert.Contains("reuse_detected", (await env.Endpoint.Handle("refresh", Post(g1))).Body);
        Assert.Equal(401, (await env.Endpoint.Handle("refresh", Post(g3))).Status);
    }

    [Fact]
    public async Task Csrf_no_session_max_age_and_logout()
    {
        var env = new Env();
        var h1 = await SignIn(env);
        Assert.Equal(403, (await env.Endpoint.Handle("refresh", Post(h1, new() { ["X-Mateu-Bff"] = "" }))).Status);
        Assert.Equal(403, (await env.Endpoint.Handle("refresh", Post(h1, new() { ["Origin"] = "https://evil.example" }))).Status);
        Assert.Equal(403, (await env.Endpoint.Handle("logout", Post(h1, new() { ["Origin"] = "https://evil.example" }))).Status);
        Assert.Equal(403, (await env.Endpoint.Handle("refresh", Post(h1, new() { ["Origin"] = "null" }))).Status);
        Assert.Equal(403, (await env.Endpoint.Handle("refresh", Post(h1, new() { ["Sec-Fetch-Site"] = "cross-site" }))).Status);
        Assert.Equal(405, (await env.Endpoint.Handle("refresh", Rq(headers: new() { ["X-Mateu-Bff"] = "1" }))).Status);
        env.Settings["mateu.auth.bff.allowed-origins"] = "https://evil.example";
        var answer = await env.Endpoint.Handle("refresh", Post(h1, new() { ["Origin"] = "https://evil.example" }));
        Assert.Equal(200, answer.Status);
        var h2 = ValueOf(answer.Cookies, "mateu_bff");
        Assert.Equal(401, (await env.Endpoint.Handle("refresh", Post(null))).Status);
        Assert.Equal(401, (await env.Endpoint.Handle("refresh", Post("made-up"))).Status);
        var @out = await env.Endpoint.Handle("logout", Post(h2));
        var url = (string)JsonNode.Parse(@out.Body)!["endSessionUrl"]!;
        Assert.StartsWith(Issuer + "/logout?id_token_hint=", url);
        Assert.Contains("post_logout_redirect_uri=https%3A%2F%2Fapp.example%2F", url);
        Assert.Contains("client_id=mateu-web", url);
        Assert.Contains("Max-Age=0", @out.Cookies[0]);
        Assert.Equal(401, (await env.Endpoint.Handle("refresh", Post(h2))).Status);
        env.Settings["mateu.auth.bff.session-max-age"] = "60";
        var g1 = await SignIn(env);
        env.Now += 61_000;
        Assert.Equal(401, (await env.Endpoint.Handle("refresh", Post(g1))).Status);
    }

    [Fact]
    public async Task Cookies_are_secure_unless_plain_http_on_a_loopback_host_or_the_setting_says_so()
    {
        var env = new Env();
        // plain http on a public name: still Secure (the browser then refuses it — use https)
        Assert.Contains("; Secure", (await env.Endpoint.Handle("sso/login", Rq(scheme: "http"))).Cookies[0]);
        foreach (var local in new[] { "localhost:8080", "127.0.0.1:8594", "[::1]:80", "app.localhost" })
            Assert.DoesNotContain("Secure", (await env.Endpoint.Handle("sso/login", Rq(scheme: "http", headers: new() { ["Host"] = local }))).Cookies[0]);
        Assert.False(BffAuth.IsLoopback("127.evil.example"));
        Assert.False(BffAuth.IsLoopback("localhost.evil.example"));
        env.Settings["mateu.auth.bff.secure-cookies"] = "false";
        Assert.DoesNotContain("Secure", (await env.Endpoint.Handle("sso/login", Rq(scheme: "http"))).Cookies[0]);
        env.Settings["mateu.auth.bff.secure-cookies"] = "true";
        Assert.Contains("; Secure", (await env.Endpoint.Handle("sso/login", Rq(scheme: "http", headers: new() { ["Host"] = "localhost" }))).Cookies[0]);
    }

    [Fact]
    public void The_bff_provider_reads_the_secret_from_the_settings_only()
    {
        var settings = new Dictionary<string, string>
        {
            ["mateu.auth.providers"] = "sso",
            ["mateu.auth.providers.sso.type"] = "bff",
            ["mateu.auth.providers.sso.issuer"] = Issuer,
            ["mateu.auth.providers.sso.client-id"] = "mateu-web",
            ["mateu.auth.providers.sso.client-secret"] = "s3cret",
        };
        var p = SignInProviders.FindBffProvider("sso", k => settings.GetValueOrDefault(k), SignInDeclared.None);
        Assert.NotNull(p);
        Assert.Equal("s3cret", p.ClientSecret);
        Assert.Equal(["openid", "profile"], p.Scopes);
        Assert.DoesNotContain("s3cret", p.ToString());
        Assert.Null(SignInProviders.FindBffProvider("other", k => settings.GetValueOrDefault(k), SignInDeclared.None));
    }

    [Fact]
    public async Task The_endpoints_are_mapped_and_every_set_cookie_written()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Environment.EnvironmentName = "Production";
        builder.Services.AddMateu(typeof(MobilePlainApp).Assembly);
        await using var web = builder.Build();
        web.MapMateu("one");
        web.MapMateu("two");
        await web.StartAsync();
        var address = web.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        using var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { BaseAddress = new Uri(address) };
        using var rq = new HttpRequestMessage(HttpMethod.Post, "/mateu/auth/bff/refresh");
        rq.Headers.Add("X-Mateu-Bff", "1");
        var res = await http.SendAsync(rq);
        Assert.Equal(401, (int)res.StatusCode);
        Assert.Equal(["mateu_bff=; Path=/mateu/auth/bff; HttpOnly; SameSite=Strict; Max-Age=0"], res.Headers.GetValues("Set-Cookie"));
        Assert.Equal("no-store", res.Headers.CacheControl?.ToString());
        Assert.Equal(404, (int)(await http.GetAsync("/mateu/auth/bff/nope/login")).StatusCode);
        await web.StopAsync();
    }

    [Fact]
    public async Task The_http_client_discovers_redeems_refreshes_and_revokes()
    {
        var seen = new List<(string Path, string Auth, string Body)>();
        var tokenStatus = 200;
        string? tokenBody = null;
        string? issuerOverride = null;
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        await using var idpApp = builder.Build();
        string Base() => idpApp.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        idpApp.MapGet("/bare/.well-known/openid-configuration", () => Microsoft.AspNetCore.Http.Results.Json(new { issuer = Base() + "/bare" }));
        idpApp.MapGet("/text/.well-known/openid-configuration", () => "not json");
        idpApp.MapGet("/.well-known/openid-configuration", () => Microsoft.AspNetCore.Http.Results.Json(new Dictionary<string, string>
        {
            ["issuer"] = issuerOverride ?? Base(), ["authorization_endpoint"] = Base() + "/auth",
            ["token_endpoint"] = Base() + "/token", ["revocation_endpoint"] = Base() + "/revoke",
        }));
        idpApp.MapPost("/{name}", async (Microsoft.AspNetCore.Http.HttpContext ctx, string name) =>
        {
            var body = await new StreamReader(ctx.Request.Body).ReadToEndAsync();
            lock (seen) seen.Add(("/" + name, ctx.Request.Headers.Authorization.ToString(), body));
            if (name == "revoke") return Microsoft.AspNetCore.Http.Results.StatusCode(500);
            return Microsoft.AspNetCore.Http.Results.Text(tokenBody ?? "{\"access_token\":\"a1\",\"refresh_token\":\"r1\",\"id_token\":\"i1\",\"expires_in\":120}",
                "application/json", statusCode: tokenStatus);
        });
        await idpApp.StartAsync();
        var @base = Base();
        var idp = new HttpBffIdentityProvider();
        var p = new BffProvider("sso", @base, "mateu web", "s3:cret", ["openid"], null);
        var d = await idp.Discover(@base);
        Assert.Equal(@base + "/token", d.TokenEndpoint);
        Assert.Same(d, await idp.Discover(@base));
        var tokens = await idp.Redeem(p, d, "the-code", "verifier", "https://app.example/cb");
        Assert.Equal(("a1", "r1", "i1", 120L), (tokens.AccessToken, tokens.RefreshToken, tokens.IdToken, tokens.ExpiresIn));
        Assert.Equal("/token", seen[0].Path);
        Assert.Equal("Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes("mateu+web:s3%3Acret")), seen[0].Auth);
        Assert.Contains("grant_type=authorization_code", seen[0].Body);
        Assert.Equal("a1", (await idp.Refresh(p, d, "r1")).AccessToken);
        Assert.Contains("grant_type=refresh_token", seen[1].Body);
        await idp.Revoke(p, d, "r1");
        await idp.Revoke(p, d, null);
        Assert.Equal(3, seen.Count);
        (tokenStatus, tokenBody) = (400, "{\"error\":\"invalid_grant\"}");
        Assert.Equal("invalid_grant", (await Assert.ThrowsAsync<BffFailure>(() => idp.Refresh(p, d, "r1"))).Code);
        (tokenStatus, tokenBody) = (200, "{\"token_type\":\"Bearer\"}");
        Assert.Equal("token_error", (await Assert.ThrowsAsync<BffFailure>(() => idp.Refresh(p, d, "r1"))).Code);
        Assert.Equal("discovery", (await Assert.ThrowsAsync<BffFailure>(() => idp.Discover(@base + "/bare/"))).Code);
        await Assert.ThrowsAsync<BffFailure>(() => idp.Discover(@base + "/text/"));
        issuerOverride = "https://another.example";
        await Assert.ThrowsAsync<BffFailure>(() => new HttpBffIdentityProvider().Discover(@base));
        Assert.Equal("unreachable", (await Assert.ThrowsAsync<BffFailure>(() => new HttpBffIdentityProvider().Discover("http://127.0.0.1:1"))).Code);
        await idpApp.StopAsync();
    }

    [Fact]
    public async Task Forwarded_headers_and_odd_requests()
    {
        var env = new Env();
        Func<string, string?> H(Dictionary<string, string> d) => n => d.GetValueOrDefault(n.ToLowerInvariant());
        var trusted = new BffRequest("GET", _ => null, H(new() { ["host"] = "internal:8080", ["x-forwarded-proto"] = "https", ["x-forwarded-host"] = "app.example" }), "http", "", true);
        Assert.Equal("https://app.example", env.Endpoint.Site(trusted).Origin);
        var ignored = new BffRequest("GET", _ => null, H(new() { ["host"] = "internal:8080", ["x-forwarded-proto"] = "https" }), "http");
        Assert.Equal("http://internal:8080", env.Endpoint.Site(ignored).Origin);
        Assert.Equal("http://localhost", env.Endpoint.Site(new BffRequest("GET", _ => null, H(new() { ["host"] = "bad host/" }))).Origin);
        Assert.Equal(404, (await env.Endpoint.Handle("unknown", Rq())).Status);
        env.Settings["mateu.auth.bff.redirect-uri"] = "https://app.example/custom/cb";
        env.Settings["mateu.auth.bff.grace-seconds"] = "oops";
        env.Settings["mateu.auth.bff.session-max-age"] = "-3";
        Assert.Equal("https://app.example/custom/cb", QueryOf((await env.Endpoint.Handle("sso/login", Rq())).Headers["Location"])["redirect_uri"]);
        var h1 = await SignIn(env);
        Assert.NotNull(ValueOf((await env.Endpoint.Handle("refresh", Post(h1))).Cookies, "mateu_bff"));
        Assert.Equal(200, (await env.Endpoint.Handle("refresh", Post(h1))).Status);
    }

    private sealed class Down : IBffIdentityProvider
    {
        public Task<BffDiscovery> Discover(string issuer) => throw new BffFailure("unreachable", "down");
        public Task<BffTokens> Redeem(BffProvider p, BffDiscovery d, string code, string verifier, string redirectUri) => throw new NotSupportedException();
        public Task<BffTokens> Refresh(BffProvider p, BffDiscovery d, string refreshToken) => throw new NotSupportedException();
        public Task Revoke(BffProvider p, BffDiscovery d, string? refreshToken) => throw new NotSupportedException();
    }

    private sealed class Refusing : IBffIdentityProvider
    {
        public Task<BffDiscovery> Discover(string issuer) => Task.FromResult(Discovery);
        public Task<BffTokens> Redeem(BffProvider p, BffDiscovery d, string code, string verifier, string redirectUri) => throw new BffFailure("invalid_grant", "no");
        public Task<BffTokens> Refresh(BffProvider p, BffDiscovery d, string refreshToken) => throw new NotSupportedException();
        public Task Revoke(BffProvider p, BffDiscovery d, string? refreshToken) => throw new NotSupportedException();
    }

    [Fact]
    public async Task A_failing_provider_answers_502_and_bad_callbacks_return_with_an_error()
    {
        var env = new Env();
        var down = new BffAuth(_ => Sso, env.Store, new Down(), _ => null, () => env.Now);
        var answer = await down.Handle("sso/login", Rq());
        Assert.Equal(502, answer.Status);
        Assert.Equal("{\"error\":\"unreachable\"}", answer.Body);
        var refusing = new BffAuth(_ => Sso, env.Store, new Refusing(), _ => null, () => env.Now);
        async Task<string> Back(BffAuth endpoint, Dictionary<string, string> extra)
        {
            var state = QueryOf((await endpoint.Handle("sso/login", Rq())).Headers["Location"])["state"];
            var query = new Dictionary<string, string>(extra) { ["state"] = state };
            return (await endpoint.Handle("callback", Rq(query: query, headers: new() { ["Cookie"] = "mateu_bff_state=" + state }))).Headers["Location"];
        }
        Assert.Equal("https://app.example/?mateu_auth_error=token_error", await Back(refusing, new() { ["code"] = "c" }));
        env.Idp.Nonce = "another";
        Assert.Equal("https://app.example/?mateu_auth_error=invalid_id_token", await Back(env.Endpoint, new() { ["code"] = "c" }));
        Assert.Equal("https://app.example/?mateu_auth_error=invalid_callback", await Back(env.Endpoint, new()));
        Assert.Equal("https://app.example/?mateu_auth_error=denied", await Back(env.Endpoint, new() { ["error"] = "Bad Thing!" }));
        Assert.StartsWith("no id token", BffAuth.IdTokenProblem(null, Sso, Discovery, "n"));
        Assert.Equal("not a JWT", BffAuth.IdTokenProblem("nodots", Sso, Discovery, "n"));
        Assert.Equal("unreadable claims", BffAuth.IdTokenProblem("a.!!!.c", Sso, Discovery, "n"));
    }

    [Fact]
    public async Task Logout_without_a_session_and_a_session_whose_provider_went_away()
    {
        var env = new Env();
        var @out = await env.Endpoint.Handle("logout", Post(null));
        Assert.Equal(200, @out.Status);
        Assert.Equal("{}", @out.Body);
        var h1 = await SignIn(env);
        var gone = new BffAuth(_ => null, env.Store, env.Idp, _ => null, () => env.Now);
        Assert.Equal(401, (await gone.Handle("refresh", Post(h1))).Status);
        Assert.Equal(0, env.Store.Count);
    }

    [Fact]
    public void Sessions_and_tokens_never_print_their_secrets()
    {
        var session = new BffSession("fam", "sso", "h1", null, 0, "access-secret", 0, "refresh-secret", "id-secret", 0, 0);
        Assert.Equal("BffSession[fam, sso]", session.ToString());
        Assert.Equal("BffTokens[expiresIn=300]", new BffTokens("access-secret", "refresh-secret", null, 300).ToString());
    }
}
