// The recipe of the sign-in guide (doc/src/content/docs/deploy/sign-in.mdx) for ASP.NET Core, on a
// real server: the same cases as Java's SignInRuleContract and Python's test_sign_in_rule.py.
using System.Net.Sockets;
using System.Security.Claims;
using System.Text;
using System.Text.RegularExpressions;
using Mateu.AspNetCore;
using Mateu.Uidl;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Mateu.Tests;

public class SignInRuleTests
{
    private const string Call = """{"route":"","consumedRoute":"_empty","actionId":"","componentState":{},"parameters":{},"appState":{},"initiatorComponentId":"x"}""";

    // As the guide prints it: The_rule_is_the_guides holds this file to the page.
    private static void SignedInOnly(WebApplication app)
    {
        app.Use(async (ctx, next) =>
        {
            var method = ctx.Request.Method;
            var open = HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method)
                || ctx.Request.Path.StartsWithSegments("/mateu/auth/bff");
            if (!open && ctx.User.Identity?.IsAuthenticated != true)
            {
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return;
            }
            await next(ctx);
        });
    }

    [Fact]
    public void The_rule_is_the_guides()
    {
        var here = File.ReadAllText(ThisFile());
        var guide = File.ReadAllText(Path.Combine(Path.GetDirectoryName(ThisFile())!,
            "../../../../doc/src/content/docs/deploy/sign-in.mdx"));
        var recipe = guide[guide.IndexOf("title=\"Program.cs (ASP.NET Core)\"", StringComparison.Ordinal)..];
        var from = recipe.IndexOf("app.Use(async", StringComparison.Ordinal);
        var rule = recipe[from..(recipe.IndexOf("\n});", from, StringComparison.Ordinal) + 4)];
        Assert.Contains(Squeezed(rule), Squeezed(here));
    }

    [Theory]
    [InlineData("")]
    [InlineData("/area/admin")]
    public async Task Only_signed_in_callers_open_or_run_anything(string mount)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddMateu(typeof(SignInRuleTests).Assembly);
        await using var app = builder.Build();
        // stands in for JwtBearer: one token is good
        app.Use((ctx, next) =>
        {
            if (ctx.Request.Headers.Authorization == "Bearer good")
                ctx.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, "alice")], "Bearer"));
            return next(ctx);
        });
        SignedInOnly(app);
        app.MapMateu(mount);
        app.MapMethods("/own/thing", ["PUT", "PATCH", "DELETE"], () => "ran");
        await app.StartAsync();
        try
        {
            var port = new Uri(app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First()).Port;
            foreach (var call in new[] { "/mateu/v3/sync/_no_route", "/mateu/v3/sse/_no_route" })
            {
                Assert.Equal(401, Status(await Send(port, "POST", mount + call)));
                Assert.Equal(401, Status(await Send(port, "POST", mount + call, "bad")));
                var page = await Send(port, "POST", mount + call, "good");
                Assert.Equal(200, Status(page));
                Assert.Contains("fragments", page);
            }
            foreach (var address in Spellings(mount))
            {
                var answer = await Send(port, "POST", address);
                Assert.True(Status(answer) >= 400 && !answer.Contains("fragments"), address + ": " + answer);
            }
            foreach (var method in new[] { "PUT", "PATCH", "DELETE" })
            {
                Assert.Equal(401, Status(await Send(port, method, "/own/thing")));
                Assert.Equal(200, Status(await Send(port, method, "/own/thing", "good")));
            }
            foreach (var load in new[] { "/mateu/v3/manifest", "/mateu/v3/pwa/register.js" })
                Assert.Equal(200, Status(await Send(port, "GET", mount + load)));
            Assert.NotEqual(401, Status(await Send(port, "POST", "/mateu/auth/bff/refresh")));
        }
        finally
        {
            await app.StopAsync();
        }
    }

    private static IEnumerable<string> Spellings(string mount) =>
        new[]
        {
            "/mateu/v3/sync", "/mateu/v3/sync/_no_route/", "/mateu/v3/sync/mateu/v3/manifest",
            "/mateu/v3/sync/mateu/v3/pwa/register.js", "/mateu/v3/sync/mateu/auth/bff/refresh",
            "/mateu/%763/sync/_no_route", "/m%61teu/v3/sync/_no_route", "/mateu//v3/sync/_no_route",
            "/mateu;x=1/v3/sync/_no_route", "/x/../mateu/v3/sync/_no_route",
            "/mateu/v3/pwa/../sync/_no_route", "/MATEU/v3/sync/_no_route",
        }.Select(path => mount + path)
        .Append("/" + mount + "/mateu/v3/sync/_no_route")
        .Concat(new[] { "../../..", "%2e%2e/%2e%2e/%2e%2e", "..%2f..%2f.." }
            .Select(up => $"/mateu/auth/bff/{up}{mount}/mateu/v3/sync/_no_route"));

    // As it is written: HttpClient would tidy the address up before sending it.
    private static async Task<string> Send(int port, string method, string address, string? token = null)
    {
        var body = method == "POST" ? Call : "";
        var head = $"{method} {address} HTTP/1.1\r\nHost: localhost:{port}\r\nConnection: close\r\nAccept: */*\r\n"
            + (token is null ? "" : $"Authorization: Bearer {token}\r\n")
            + (method == "POST" ? $"Content-Type: application/json\r\nContent-Length: {body.Length}\r\n" : "") + "\r\n";
        using var client = new TcpClient();
        await client.ConnectAsync("127.0.0.1", port);
        await using var stream = client.GetStream();
        await stream.WriteAsync(Encoding.ASCII.GetBytes(head + body));
        using var reader = new StreamReader(stream);
        return await reader.ReadToEndAsync();
    }

    private static int Status(string answer) => int.Parse(answer.AsSpan(9, 3));

    private static string Squeezed(string text) => Regex.Replace(text, @"\s+", "");

    // not [CallerFilePath]: CI builds deterministically, so source paths come out as "/_/..."
    private static string ThisFile() => Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../SignInRuleTests.cs"));
}
