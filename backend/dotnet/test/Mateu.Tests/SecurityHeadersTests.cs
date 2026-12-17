using System.Net.Http.Json;
using Mateu.AspNetCore;
using Mateu.Core;
using Mateu.Dtos;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Mateu.Tests;

/// <summary>The browser security headers (Java's SecurityHeaders, mateu.security-headers.*): the same
/// defaults, configurable, on every response of the host — the app's own header wins.</summary>
[Collection("DevMode")]
public class SecurityHeadersTests
{
    private const string JavaDefaultCsp =
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:;"
        + " font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none';"
        + " base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

    private static Dictionary<string, string> Headers(IReadOnlyDictionary<string, string> config) =>
        SecurityHeaders.Build(config).ToDictionary(kv => kv.Key, kv => kv.Value);

    [Fact]
    public void The_defaults_match_java()
    {
        var h = Headers(SecurityHeaders.Config(null, _ => null));
        Assert.Equal(JavaDefaultCsp, h["Content-Security-Policy"]);
        Assert.Equal("nosniff", h["X-Content-Type-Options"]);
        Assert.Equal("strict-origin-when-cross-origin", h["Referrer-Policy"]);
        Assert.Equal("same-origin", h["Cross-Origin-Opener-Policy"]);
        Assert.Equal("same-site", h["Cross-Origin-Resource-Policy"]);
        Assert.Equal("SAMEORIGIN", h["X-Frame-Options"]);
    }

    [Fact]
    public void Configurable_from_the_environment_and_the_options()
    {
        var env = new Dictionary<string, string> { ["MATEU_SECURITY_HEADERS_CONNECT_SRC"] = "https://api.example.com" };
        var config = SecurityHeaders.Config(new Dictionary<string, string> { ["frame-options"] = "" },
            name => env.TryGetValue(name, out var v) ? v : null);
        var h = Headers(config);
        Assert.Contains("connect-src 'self' https://api.example.com;", h["Content-Security-Policy"]);
        Assert.False(h.ContainsKey("X-Frame-Options"));
        Assert.Empty(SecurityHeaders.Build(new Dictionary<string, string> { ["enabled"] = "false" }));
    }

    [Fact]
    public async Task Every_response_carries_them()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Environment.EnvironmentName = "Production";
        builder.Services.AddMateu(o => o.SecurityHeaders = new() { ["script-src"] = "https://kc.example.com" },
            typeof(HttpSecurityProbeView).Assembly);
        await using var app = builder.Build();
        app.MapMateu();
        app.MapGet("/own", (HttpContext ctx) =>
        {
            ctx.Response.Headers["X-Frame-Options"] = "DENY";
            return "x";
        });
        await app.StartAsync();
        var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        using var http = new HttpClient { BaseAddress = new Uri(address) };
        var rq = new HttpRequestMessage(HttpMethod.Post, "/mateu/v3/sync/http-security-probe")
        {
            Content = JsonContent.Create(new RunActionRqDto { Route = "http-security-probe", ActionId = "" },
                options: MateuExtensions.Json),
        };
        var api = await http.SendAsync(rq);
        Assert.Contains("script-src 'self' https://kc.example.com;",
            Assert.Single(api.Headers.GetValues("Content-Security-Policy")));
        Assert.Equal("nosniff", Assert.Single(api.Headers.GetValues("X-Content-Type-Options")));
        var own = await http.GetAsync("/own");
        Assert.Equal("DENY", Assert.Single(own.Headers.GetValues("X-Frame-Options")));
        Assert.StartsWith("camera=()", Assert.Single(own.Headers.GetValues("Permissions-Policy")));
        await app.StopAsync();
        MateuLogging.UseLoggerFactory(null);
    }
}
