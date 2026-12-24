using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json.Nodes;
using Mateu.AspNetCore;
using Mateu.Core;
using Mateu.Uidl;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Mateu.Tests;

/// <summary>Two users with the same roles are two users, also when the application says who they are only with
/// <c>MateuOptions.Identity</c> and nobody is signed in to ASP.NET: a long task and an upload ticket are of one of them.</summary>
[Collection("DevMode")]
public class CallerNamesTests
{
    // "app:ann" = only Mateu's identity; "net:ann" = signed in to ASP.NET; "" = nobody
    private static async Task With(Func<HttpClient, Task> work)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddSingleton<IFileStorage>(new InMemoryFileStorage());
        builder.Services.AddMateu(o =>
        {
            o.UploadsSecret = "test-secret";
            o.Identity = ctx => ctx.Request.Headers["X-Who"].ToString() is var who && who.StartsWith("app:")
                ? new Identity(Roles: ["clerk"]) { Name = who[4..] }
                : ClaimsIdentityMapper.FromUser(ctx);
        }, typeof(CallerNamesTests).Assembly);
        await using var app = builder.Build();
        app.Use((ctx, next) =>
        {
            if (ctx.Request.Headers["X-Who"].ToString() is var who && who.StartsWith("net:"))
                ctx.User = new ClaimsPrincipal(new ClaimsIdentity([new(ClaimTypes.Name, who[4..]), new(ClaimTypes.Role, "clerk")], "test"));
            return next();
        });
        app.MapMateu();
        await app.StartAsync();
        var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        using var http = new HttpClient { BaseAddress = new Uri(address), Timeout = TimeSpan.FromSeconds(20) };
        try { await work(http); }
        finally { await app.StopAsync(); MateuLogging.UseLoggerFactory(null); }
    }

    private static HttpRequestMessage Ask(string who, string leg, Type view, string route, string action, object parameters)
    {
        var rq = new HttpRequestMessage(HttpMethod.Post, $"/mateu/v3/{leg}/{route}")
        {
            Content = JsonContent.Create(new { serverSideType = view.FullName, route, consumedRoute = route, actionId = action, parameters }),
        };
        rq.Headers.Add("X-Who", who);
        return rq;
    }

    // the first piece of data of a stream, or "" when it ends without any
    private static async Task<string> First(HttpClient http, string who, string action, object parameters)
    {
        using var answer = await http.SendAsync(Ask(who, "sse", typeof(ReattachJobs), "reattach-jobs", action, parameters), HttpCompletionOption.ResponseHeadersRead);
        using var reader = new StreamReader(await answer.Content.ReadAsStreamAsync());
        while (await reader.ReadLineAsync() is { } line)
            if (line.StartsWith("data:") && line.Contains("taskId")) return line["data:".Length..];
        return "";
    }

    [Theory]
    [InlineData("app:ann", "app:bob")]
    [InlineData("app:ann", "")]
    [InlineData("net:ann", "net:bob")]
    [InlineData("net:ann", "")]
    [InlineData("", "app:ann")]
    public Task A_long_task_is_only_of_who_started_it(string owner, string other) => With(async http =>
    {
        var id = JsonNode.Parse(await First(http, owner, "endless", new { }))!["commands"]![0]!["data"]!["taskId"]!.GetValue<string>();
        async Task<string> Sync(string who, string action, object parameters) =>
            await (await http.SendAsync(Ask(who, "sync", typeof(ReattachJobs), "reattach-jobs", action, parameters))).Content.ReadAsStringAsync();
        try
        {
            Assert.DoesNotContain(id, await Sync(other, ProgressTasks.TasksAction, new { taskIds = new[] { id } }));
            Assert.Equal("", await First(http, other, ProgressTasks.ResumeAction, new { taskId = id }));
            Assert.DoesNotContain("cancelled", await Sync(other, ProgressTasks.CancelAction, new { taskId = id }));
            Assert.True(ProgressTasks.IsRunning(id));

            Assert.Contains(id, await Sync(owner, ProgressTasks.TasksAction, new { taskIds = new[] { id } }));
            Assert.Contains("\"running\"", await First(http, owner, ProgressTasks.ResumeAction, new { taskId = id }));
        }
        finally
        {
            Assert.Contains("\"cancelled\"", await Sync(owner, ProgressTasks.CancelAction, new { taskId = id }));
        }
    });

    [Theory]
    [InlineData("app:ann", "app:bob")]
    [InlineData("app:ann", "")]
    [InlineData("net:ann", "net:bob")]
    [InlineData("net:ann", "")]
    [InlineData("", "app:ann")]
    public Task An_upload_ticket_is_only_of_who_got_it(string owner, string other) => With(async http =>
    {
        using var page = await http.SendAsync(Ask(owner, "sync", typeof(UploadsProbeView), "uploads-probe", "", new { }));
        var ticket = Ticket(JsonNode.Parse(await page.Content.ReadAsStringAsync()))!;
        async Task<HttpStatusCode> Upload(string who)
        {
            using var rq = new HttpRequestMessage(HttpMethod.Post, "/mateu/v3/upload") { Content = new ByteArrayContent([1, 2]) };
            rq.Content.Headers.ContentType = new("application/pdf");
            rq.Headers.Add("X-Mateu-Upload-Ticket", ticket);
            rq.Headers.Add("X-Mateu-File-Name", "a.pdf");
            rq.Headers.Add("X-Who", who);
            using var answer = await http.SendAsync(rq);
            return answer.StatusCode;
        }
        Assert.Equal(HttpStatusCode.Forbidden, await Upload(other));
        Assert.True((int)await Upload(owner) is >= 200 and < 300);
    });

    private static string? Ticket(JsonNode? node) => node switch
    {
        JsonObject o when o["key"] is JsonValue key && key.ToString() == "uploadTicket" => o["value"]!.GetValue<string>(),
        JsonObject o => o.Select(x => Ticket(x.Value)).FirstOrDefault(x => x is not null),
        JsonArray a => a.Select(Ticket).FirstOrDefault(x => x is not null),
        _ => null,
    };

    [Fact]
    public void With_two_names_the_one_signed_in_to_the_server_counts_and_without_any_all_is_as_it_was()
    {
        Identity Named(string? name) => new(Roles: ["clerk"]) { Name = name };
        foreach (var hash in new Func<string?, Identity?, string>[] { ProgressTasks.OwnerOf, FileUploads.CallerHash })
        {
            Assert.Equal(hash("ann", Named(null)), hash("ann", Named("bob")));
            Assert.Equal(hash("ann", Named(null)), hash(null, Named("ann")));
            Assert.NotEqual(hash(null, Named("ann")), hash(null, Named("bob")));
            Assert.Equal(hash(null, null), hash(null, new Identity()));
        }
    }
}
