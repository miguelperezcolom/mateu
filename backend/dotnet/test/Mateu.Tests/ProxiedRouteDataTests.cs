using System.Net;
using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Xunit;

namespace Mateu.Tests;

/// <summary>Java <c>ProxiedRouteDataSyncTest</c>: a definition-only page whose route <c>data:</c>
/// names a PROXIED source — the browser asks the server (<c>__restfetch__</c> kind <c>data</c>) and
/// the server answers with the record. Nothing declared that source on the server, so the fetch
/// answered <c>{}</c> and the record page stayed empty (found on the pages mateu-openapi generates,
/// whose sources are proxied by default).</summary>
public class ProxiedRouteDataTests
{
    private sealed class FakeHttp : HttpMessageHandler
    {
        public readonly List<string> Urls = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            lock (Urls) Urls.Add(request.RequestUri!.ToString());
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("{\"id\":7,\"name\":\"Wedge Antilles\"}"),
            });
        }
    }

    [Fact]
    public async Task A_proxied_route_data_source_is_fetched_by_the_server()
    {
        var dir = Directory.CreateTempSubdirectory("mateu-proxied-route-data").FullName;
        File.WriteAllText(Path.Combine(dir, "routes.yaml"),
            "routes:\n  - route: person/:id\n    layout: person.yaml\n    data: person-get\n");
        File.WriteAllText(Path.Combine(dir, "sources.yaml"),
            "type: Sources\nsources:\n  - name: person-get\n    source:\n"
            + "      url: 'https://api.example.com/people/${state.id}'\n      proxy: true\n");
        File.WriteAllText(Path.Combine(dir, "person.yaml"),
            "type: Form\ntitle: '${state.name}'\ncontent:\n"
            + "  - {type: FormField, id: name, label: Name, dataType: string}\n");
        var fake = new FakeHttp();
        var handler = new SyncHandler(new MateuRegistry(typeof(ProxiedRouteDataTests).Assembly),
            http: new HttpClient(fake), specsDir: dir);

        var load = await handler.HandleAsync(new RunActionRqDto { Route = "/person/7", ConsumedRoute = "" });
        Assert.Contains("__restdata__", JsonSerializer.Serialize(load));

        var fetched = await handler.HandleAsync(new RunActionRqDto
        {
            Route = "/person/7", ConsumedRoute = "", ActionId = "__restfetch__",
            ComponentState = new() { ["id"] = JsonSerializer.SerializeToElement("7") },
            Parameters = new() { ["_sourceKind"] = "data", ["_sourceId"] = "__restdata__" },
        });

        Assert.Equal(["https://api.example.com/people/7"], fake.Urls);
        Assert.Contains("Wedge Antilles", JsonSerializer.Serialize(fetched.AppData));
    }
}
