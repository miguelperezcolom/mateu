using System.Collections.Concurrent;
using System.Diagnostics;
using System.Diagnostics.Metrics;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using Mateu.AspNetCore;
using Mateu.Core;
using Mateu.Core.Observability;
using Mateu.Dtos;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Mateu.Tests;

/// <summary>Real User Monitoring on .NET (design/rum.md): the settings, the <c>X-Mateu-Rum</c> header on
/// every Mateu answer only while RUM is on (and its CORS exposure), <c>POST …/mateu/v3/client-metrics</c>
/// (404 off, 204, 400, 413, 429) and what is recorded on the <c>Mateu</c> Meter / ActivitySource — the
/// histograms in the browser's trace and the <c>mateu.rum</c> Client activity, child of the browser
/// span. Process-wide: the listeners hear every test's Mateu instruments.</summary>
[Collection(ProcessWideStateCollection.Name)]
public class RumTests
{
    private const string Traceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

    private const string Report =
        "{\"v\":1,\"renderer\":\"vaadin\",\"events\":["
        + "{\"t\":\"vital\",\"name\":\"CLS\",\"value\":0.04,\"route\":\"/orders/42\"},"
        + "{\"t\":\"action\",\"route\":\"/orders/:id\",\"action\":\"save\",\"total\":412,\"network\":288,\"render\":124,"
        + "\"outcome\":\"ok\",\"start\":START,\"traceparent\":\"" + Traceparent + "\"}]}";

    private static string ReportNow() =>
        Report.Replace("START", (DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - 2000).ToString());

    private sealed class Running(WebApplication app, HttpClient http) : IAsyncDisposable
    {
        public HttpClient Http { get; } = http;

        public async ValueTask DisposeAsync()
        {
            Http.Dispose();
            await app.StopAsync();
            await app.DisposeAsync();
            MateuLogging.UseLoggerFactory(null);
        }
    }

    private static async Task<Running> Boot(Action<RumOptions>? rum = null, bool cors = false, string baseUrl = "")
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Environment.EnvironmentName = "Production";
        builder.Services.AddMateu(o => rum?.Invoke(o.Rum), typeof(HttpSecurityProbeView).Assembly);
        if (cors)
            builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
                p.WithOrigins("http://other.example").AllowAnyHeader().AllowAnyMethod().WithExposedHeaders("X-Other")));
        var app = builder.Build();
        if (cors) app.UseCors();
        app.MapMateu(baseUrl);
        await app.StartAsync();
        var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        return new Running(app, new HttpClient { BaseAddress = new Uri(address) });
    }

    private static Task<HttpResponseMessage> Sync(Running host, string? origin = null)
    {
        var rq = new HttpRequestMessage(HttpMethod.Post, "/mateu/v3/sync/http-security-probe")
        {
            Content = JsonContent.Create(new RunActionRqDto { Route = "http-security-probe", ActionId = "" },
                options: MateuExtensions.Json),
        };
        if (origin is not null) rq.Headers.Add("Origin", origin);
        return host.Http.SendAsync(rq);
    }

    private static Task<HttpResponseMessage> PostMetrics(Running host, string body, string path = "/mateu/v3/client-metrics",
        string contentType = "application/json") =>
        host.Http.PostAsync(path, new StringContent(body, Encoding.UTF8, contentType));

    // ---- settings ----

    [Fact]
    public void Rum_is_off_by_default_with_the_documented_defaults()
    {
        var s = RumSettings.Resolve(null, null, null, null, null, null, _ => null);
        Assert.Equal(new RumSettings(false, 0.1, true, true, 600, 500), s);
    }

    [Fact]
    public void The_app_configuration_is_read_under_Mateu_Rum_and_the_code_wins()
    {
        var config = new Dictionary<string, string>
        {
            ["Mateu:Rum:Enabled"] = "true", ["Mateu:Rum:SampleRate"] = "0.25", ["Mateu:Rum:TracePropagation"] = "false",
            ["Mateu:Rum:Spans"] = "false", ["Mateu:Rum:MaxMeasurementsPerMinute"] = "42", ["Mateu:Rum:MaxSeries"] = "7",
        };
        var s = RumSettings.Resolve(null, null, null, null, null, null, k => config.GetValueOrDefault(k));
        Assert.Equal(new RumSettings(true, 0.25, false, false, 42, 7), s);
        var code = RumSettings.Resolve(false, 0.5, true, true, 1, 2, k => config.GetValueOrDefault(k));
        Assert.Equal(new RumSettings(false, 0.5, true, true, 1, 2), code);
    }

    [Theory]
    [InlineData("7", 1)]
    [InlineData("-3", 0)]
    [InlineData("nope", 0.1)]
    [InlineData("0.05", 0.05)]
    public void The_sample_rate_is_clamped_and_an_unreadable_one_is_the_default(string configured, double expected) =>
        Assert.Equal(expected, RumSettings.Resolve(null, null, null, null, null, null,
            k => k == "Mateu:Rum:SampleRate" ? configured : null).SampleRate);

    [Theory]
    [InlineData(0.1, true, "sample=0.1;traces=1")]
    [InlineData(1, false, "sample=1;traces=0")]
    [InlineData(0.0005, true, "sample=0.0005;traces=1")]
    [InlineData(0, true, "sample=0;traces=1")]
    public void The_header_value_is_written_like_Java(double rate, bool traces, string expected) =>
        Assert.Equal(expected, new ClientMetrics(new RumSettings(true, rate, traces)).HeaderValue());

    [Fact]
    public void Off_there_is_no_header_and_the_endpoint_answers_404() =>
        Assert.Null(new ClientMetrics(new RumSettings()).HeaderValue());

    // ---- endpoint, over real HTTP ----

    [Fact]
    public async Task Off_by_default_no_header_and_404()
    {
        await using var host = await Boot();
        var sync = await Sync(host);
        Assert.Equal(HttpStatusCode.OK, sync.StatusCode);
        Assert.False(sync.Headers.Contains(ClientMetrics.Header));
        var metrics = await PostMetrics(host, ReportNow());
        Assert.Equal(HttpStatusCode.NotFound, metrics.StatusCode);
        Assert.False(metrics.Headers.Contains(ClientMetrics.Header));
    }

    [Fact]
    public async Task On_every_mateu_answer_carries_the_header_and_a_report_is_204()
    {
        await using var host = await Boot(r => { r.Enabled = true; r.SampleRate = 0.25; });
        var sync = await Sync(host);
        Assert.Equal(HttpStatusCode.OK, sync.StatusCode);
        Assert.Equal("sample=0.25;traces=1", Assert.Single(sync.Headers.GetValues(ClientMetrics.Header)));

        var metrics = await PostMetrics(host, ReportNow());
        Assert.Equal(HttpStatusCode.NoContent, metrics.StatusCode);
        Assert.Equal("sample=0.25;traces=1", Assert.Single(metrics.Headers.GetValues(ClientMetrics.Header)));

        // a last-chance sendBeacon posts text/plain: accepted too
        Assert.Equal(HttpStatusCode.NoContent, (await PostMetrics(host, ReportNow(), contentType: "text/plain")).StatusCode);
        // a 404 under /mateu carries it as well; a path outside Mateu does not
        var missing = await host.Http.PostAsync("/mateu/v3/nothing-here", new StringContent("{}", Encoding.UTF8, "application/json"));
        Assert.True(missing.Headers.Contains(ClientMetrics.Header));
        Assert.False((await host.Http.GetAsync("/somewhere-else")).Headers.Contains(ClientMetrics.Header));
    }

    [Fact]
    public async Task The_endpoint_lives_under_every_mount()
    {
        await using var host = await Boot(r => r.Enabled = true, baseUrl: "crm");
        Assert.Equal(HttpStatusCode.NoContent, (await PostMetrics(host, ReportNow(), "/crm/mateu/v3/client-metrics")).StatusCode);
    }

    [Fact]
    public async Task A_body_that_is_not_a_report_is_400_and_a_too_large_one_413()
    {
        await using var host = await Boot(r => r.Enabled = true);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostMetrics(host, "{\"events\": [")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostMetrics(host, "[]")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostMetrics(host, "")).StatusCode);
        var big = "{\"renderer\":\"vaadin\",\"pad\":\"" + new string('x', 17 * 1024) + "\",\"events\":[]}";
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await PostMetrics(host, big)).StatusCode);
        // chunked, no Content-Length: still refused once past the limit
        var chunked = new HttpRequestMessage(HttpMethod.Post, "/mateu/v3/client-metrics")
        {
            Content = new StreamContent(new MemoryStream(Encoding.UTF8.GetBytes(big))),
        };
        chunked.Headers.TransferEncodingChunked = true;
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await host.Http.SendAsync(chunked)).StatusCode);
    }

    [Fact]
    public async Task A_client_past_its_minute_gets_429()
    {
        // the report is four measurements (CLS + three action phases); five per minute admits one
        await using var host = await Boot(r => { r.Enabled = true; r.MaxMeasurementsPerMinute = 5; });
        Assert.Equal(HttpStatusCode.NoContent, (await PostMetrics(host, ReportNow())).StatusCode);
        Assert.Equal((HttpStatusCode)429, (await PostMetrics(host, ReportNow())).StatusCode);
        Assert.Equal((HttpStatusCode)429, (await PostMetrics(host, ReportNow())).StatusCode);
    }

    [Fact]
    public void The_minute_window_rolls_over()
    {
        var now = 1_000_000L;
        var metrics = new ClientMetrics(new RumSettings(true, MaxMeasurementsPerMinute: 4)) { Clock = () => now };
        var body = Encoding.UTF8.GetBytes(Report.Replace("START", now.ToString()));
        Assert.Equal(204, metrics.Handle(body, "ana", "10.0.0.1"));
        Assert.Equal(429, metrics.Handle(body, "ana", "10.0.0.1"));
        // the principal is the key, not the address: another user on the same address has a minute of its own
        Assert.Equal(204, metrics.Handle(body, "bob", "10.0.0.1"));
        Assert.Equal(204, metrics.Handle(body, null, "10.0.0.1"));
        Assert.Equal(429, metrics.Handle(body, null, "10.0.0.1"));
        now += 60_000;
        Assert.Equal(204, metrics.Handle(body, "ana", "10.0.0.1"));
    }

    [Fact]
    public async Task Cors_exposes_the_rum_header_next_to_the_build_header_and_the_hosts_own()
    {
        await using var host = await Boot(r => r.Enabled = true, cors: true);
        var r = await Sync(host, "http://other.example");
        var exposed = string.Join(",", r.Headers.GetValues("Access-Control-Expose-Headers"))
            .Split(',', StringSplitOptions.TrimEntries);
        Assert.Contains("X-Other", exposed);
        Assert.Contains(VersionSkew.BuildHeader, exposed);
        Assert.Contains(ClientMetrics.Header, exposed);
    }

    [Fact]
    public async Task Cors_does_not_expose_it_while_rum_is_off()
    {
        await using var host = await Boot(cors: true);
        var r = await Sync(host, "http://other.example");
        var exposed = string.Join(",", r.Headers.GetValues("Access-Control-Expose-Headers"));
        Assert.DoesNotContain(ClientMetrics.Header, exposed);
    }

    // ---- recording ----

    private sealed class Recorder : IDisposable
    {
        public readonly ConcurrentQueue<Activity> Activities = new();
        public readonly ConcurrentQueue<(string Name, double Value, Dictionary<string, object?> Tags, string? TraceId)> Measurements = new();
        public readonly ConcurrentDictionary<string, Instrument> Instruments = new();
        private readonly ActivityListener _activities;
        private readonly MeterListener _meters = new();

        public Recorder()
        {
            _activities = new ActivityListener
            {
                ShouldListenTo = source => source.Name == MateuTelemetry.Name,
                Sample = (ref ActivityCreationOptions<ActivityContext> _) => ActivitySamplingResult.AllDataAndRecorded,
                ActivityStopped = a => { if (a.OperationName.StartsWith("mateu.rum")) Activities.Enqueue(a); },
            };
            ActivitySource.AddActivityListener(_activities);
            _meters.InstrumentPublished = (instrument, listener) =>
            {
                if (instrument.Meter.Name != MateuTelemetry.Name || !instrument.Name.StartsWith("mateu.rum.")) return;
                Instruments[instrument.Name] = instrument;
                listener.EnableMeasurementEvents(instrument);
            };
            _meters.SetMeasurementEventCallback<double>((i, v, tags, _) =>
            {
                var map = new Dictionary<string, object?>();
                foreach (var t in tags) map[t.Key] = t.Value;
                // what an exemplar reservoir reads: the activity current while recording
                Measurements.Enqueue((i.Name, v, map, Activity.Current?.TraceId.ToHexString()));
            });
            _meters.Start();
        }

        public void Dispose()
        {
            _activities.Dispose();
            _meters.Dispose();
        }
    }

    [Fact]
    public void A_linked_action_is_recorded_in_the_browsers_trace_with_a_client_span_child_of_the_browser_span()
    {
        using var recorder = new Recorder();
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var metrics = new ClientMetrics(new RumSettings(true)) { Clock = () => now };
        var outer = Activity.Current;
        Assert.Equal(204, metrics.Handle(Encoding.UTF8.GetBytes(Report.Replace("START", (now - 2000).ToString())),
            null, "127.0.0.1"));
        Assert.Same(outer, Activity.Current);

        var ours = recorder.Measurements.Where(m => (string?)m.Tags.GetValueOrDefault("mateu.route.template") == "/orders/:id").ToList();
        var cls = Assert.Single(ours, m => m.Name == "mateu.rum.cls");
        Assert.Equal(0.04, cls.Value, 9);
        Assert.Equal("vaadin", cls.Tags["mateu.renderer"]);
        Assert.Null(cls.TraceId);

        var actions = ours.Where(m => m.Name == "mateu.rum.action.duration" && (string?)m.Tags["mateu.action"] == "save").ToList();
        Assert.Equal(["total", "network", "render"], actions.Select(m => (string?)m.Tags["mateu.rum.phase"]));
        Assert.Equal(0.412, actions[0].Value, 9);
        Assert.All(actions, m => Assert.Equal("4bf92f3577b34da6a3ce929d0e0e4736", m.TraceId));

        var span = Assert.Single(recorder.Activities, a => a.TraceId.ToHexString() == "4bf92f3577b34da6a3ce929d0e0e4736");
        Assert.Equal("mateu.rum save /orders/:id", span.OperationName);
        Assert.Equal(ActivityKind.Client, span.Kind);
        Assert.Equal("00f067aa0ba902b7", span.ParentSpanId.ToHexString());
        Assert.Equal(DateTimeOffset.FromUnixTimeMilliseconds(now - 2000).UtcDateTime, span.StartTimeUtc);
        Assert.Equal(TimeSpan.FromMilliseconds(412), span.Duration);
        Assert.Equal("vaadin", span.GetTagItem("mateu.renderer"));
        Assert.Equal(288L, span.GetTagItem("mateu.rum.network_ms"));
        Assert.Equal(124L, span.GetTagItem("mateu.rum.render_ms"));
        Assert.Equal("ok", span.GetTagItem("mateu.outcome"));
        Assert.Equal(ActivityStatusCode.Unset, span.Status);
    }

    [Fact]
    public void With_spans_off_the_histograms_still_link_to_the_trace()
    {
        using var recorder = new Recorder();
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var body = Report.Replace("START", (now - 2000).ToString()).Replace("\"save\"", "\"save-nospans\"");
        Assert.Equal(204, new ClientMetrics(new RumSettings(true, Spans: false)) { Clock = () => now }
            .Handle(Encoding.UTF8.GetBytes(body), null, "127.0.0.1"));
        var actions = recorder.Measurements.Where(m => (string?)m.Tags.GetValueOrDefault("mateu.action") == "save-nospans").ToList();
        Assert.Equal(3, actions.Count);
        Assert.All(actions, m => Assert.Equal("4bf92f3577b34da6a3ce929d0e0e4736", m.TraceId));
        Assert.DoesNotContain(recorder.Activities, a => a.OperationName == "mateu.rum save-nospans /orders/:id");
    }

    [Fact]
    public void The_histograms_carry_the_bucket_advice_and_units()
    {
        using var recorder = new Recorder();
        _ = RumRecorder.ActionDuration;
        var action = (Histogram<double>)recorder.Instruments["mateu.rum.action.duration"];
        Assert.Equal("s", action.Unit);
        Assert.Equal(RumRecorder.SecondsBuckets, action.Advice!.HistogramBucketBoundaries);
        var cls = (Histogram<double>)recorder.Instruments["mateu.rum.cls"];
        Assert.Equal("1", cls.Unit);
        Assert.Equal([0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1], cls.Advice!.HistogramBucketBoundaries);
        Assert.Equal("s", recorder.Instruments["mateu.rum.web_vital.duration"].Unit);
        Assert.Equal("s", recorder.Instruments["mateu.rum.long_task.duration"].Unit);
    }
}
