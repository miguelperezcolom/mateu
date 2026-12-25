using System.Net;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.AspNetCore;
using Mateu.Core;
using Mateu.OfflineFixtures;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Mateu.Tests;

/// <summary>Replays conformance/offline/sync.json — the scripted offline protocol scenario whose
/// expectations the Java reference wrote (OfflineProtocolCorpusTest) — over the real sync
/// endpoint, against the fixture app the corpus describes (Mateu.OfflineFixtures).</summary>
[Collection(ProcessWideStateCollection.Name)]
public class OfflineSyncCorpusTests
{
    internal static string Corpus => Path.Combine(AppContext.BaseDirectory,
        "..", "..", "..", "..", "..", "..", "..", "conformance", "offline", "sync.json");

    /// <summary>A host serving the fixture app; <c>X-Test-Role</c> is the caller's role.</summary>
    internal static async Task<(WebApplication App, HttpClient Http)> Host()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddMateu(typeof(FieldShell).Assembly);
        builder.Services.AddSingleton<Mateu.Uidl.IFileStorage, PhotoStorage>();
        var app = builder.Build();
        app.Use(async (ctx, next) =>
        {
            if (ctx.Request.Headers.TryGetValue("X-Test-Role", out var role))
                ctx.User = new ClaimsPrincipal(new ClaimsIdentity(
                    [new Claim(ClaimTypes.Name, "tester"), new Claim(ClaimTypes.Role, role.ToString())], "test"));
            await next();
        });
        app.MapMateu();
        await app.StartAsync();
        var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        return (app, new HttpClient { BaseAddress = new Uri(address), Timeout = TimeSpan.FromSeconds(30) });
    }

    /// <summary>One offline action, answered as the corpus normalises it.</summary>
    internal static async Task<JsonNode?> Answer(HttpClient http, Type app, string action, JsonNode? parameters,
        string? role = null, string? idempotencyKey = null, bool keysOnly = false, string? member = null)
    {
        var mount = app.GetCustomAttributes(typeof(Mateu.Uidl.UIAttribute), false)
            .Cast<Mateu.Uidl.UIAttribute>().Single().Route;
        var body = new JsonObject
        {
            ["serverSideType"] = app.FullName, ["route"] = mount, ["consumedRoute"] = "",
            ["actionId"] = action, ["initiatorComponentId"] = "app", ["componentState"] = new JsonObject(),
            ["parameters"] = parameters?.DeepClone() ?? new JsonObject(),
        };
        var request = new HttpRequestMessage(HttpMethod.Post, "/mateu/v3/sync/" + mount)
        {
            Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json"),
        };
        if (role is not null) request.Headers.Add("X-Test-Role", role);
        if (idempotencyKey is not null) request.Headers.Add(IdempotencyKeys.Header, idempotencyKey);
        using var response = await http.SendAsync(request);
        if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized) return new JsonObject { ["status"] = (int)response.StatusCode };
        var json = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;
        if (json["fragments"] is not JsonArray { Count: > 0 } fragments)
            return new JsonObject
            {
                ["error"] = json["messages"] is JsonArray { Count: > 0 } messages ? (string?)messages[0]!["text"] ?? "" : "",
            };
        var value = ((JsonObject)fragments[0]!["data"]!).First().Value;
        if (member is not null) return Normalised(value?[member]);
        if (keysOnly) return new JsonObject { ["keys"] = new JsonArray(((JsonObject)value!).Select(e => (JsonNode?)e.Key).ToArray()) };
        return Normalised(value);
    }

    /// <summary>Opaque values every backend computes its own way: a content hash, the schema hash, the build.</summary>
    internal static JsonNode? Normalised(JsonNode? node) => node switch
    {
        JsonObject o => new JsonObject(o.Select(e => KeyValuePair.Create(e.Key,
            e.Key is "nextCursor" or "schema" or "build" or "ticket" && e.Value is JsonValue v && v.GetValueKind() == JsonValueKind.String
                ? JsonValue.Create("<" + e.Key + ">")
                : Normalised(e.Value)))),
        JsonArray a => new JsonArray(a.Select(Normalised).ToArray()),
        _ => node?.DeepClone(),
    };

    /// <summary>JSON equality with numbers compared by value (Java writes <c>4.0</c>, .NET <c>4</c>)
    /// and objects regardless of member order.</summary>
    internal static bool Same(JsonNode? a, JsonNode? b)
    {
        if (a is null || b is null) return a is null && b is null;
        if (a is JsonObject oa && b is JsonObject ob)
            return oa.Count == ob.Count && oa.All(e => ob.TryGetPropertyValue(e.Key, out var other) && Same(e.Value, other));
        if (a is JsonArray la && b is JsonArray lb)
            return la.Count == lb.Count && la.Zip(lb).All(p => Same(p.First, p.Second));
        if (a is JsonValue va && b is JsonValue vb)
        {
            if (va.GetValueKind() == JsonValueKind.Number && vb.GetValueKind() == JsonValueKind.Number)
                return double.Parse(va.ToJsonString(), System.Globalization.CultureInfo.InvariantCulture)
                       == double.Parse(vb.ToJsonString(), System.Globalization.CultureInfo.InvariantCulture);
            return JsonNode.DeepEquals(va, vb);
        }
        return false;
    }

    [Fact]
    public async Task The_scenario_answers_what_the_Java_reference_answers()
    {
        FieldStore.Reset();
        IdempotencyKeys.Clear();
        var root = JsonNode.Parse(await File.ReadAllTextAsync(Corpus))!;
        var (app, http) = await Host();
        await using var _ = app;
        using var __ = http;
        var failures = new List<string>();
        var steps = (JsonArray)root["scenario"]!;
        foreach (var step in steps)
        {
            var actual = await Answer(http, typeof(FieldShell), (string)step!["action"]!, step["parameters"],
                (string?)step["as"], (string?)step["idempotencyKey"], step["keysOnly"]?.GetValue<bool>() == true,
                (string?)step["member"]);
            if (!Same(actual, step["expect"]))
                failures.Add($"{step["name"]}: .NET answers {actual?.ToJsonString()}");
        }
        IdempotencyKeys.Clear();
        Assert.True(failures.Count == 0, string.Join("\n", failures));
        Assert.True(steps.Count >= 20);
    }
}
