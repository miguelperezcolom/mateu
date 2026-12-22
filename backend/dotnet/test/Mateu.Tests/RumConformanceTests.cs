using System.Globalization;
using System.Text.Json.Nodes;
using Mateu.Core.Observability;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET leg of <c>conformance/rum/ingest.json</c> (design/rum.md §10): a client-metrics body
/// in → the status, the exact ordered measurements (instrument, value in the recorded unit, attributes,
/// trace id) and the <c>mateu.rum</c> spans out — what Java's ClientMetricsConformanceTest, Python's
/// test_rum_conformance.py and TypeScript's rum.conformance.test.ts pin too. A fresh series guard per
/// case.</summary>
public class RumConformanceTests
{
    private const long Now = 1766400000500;

    private static JsonObject Corpus()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "rum"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "rum", "ingest.json")))!;
    }

    public static IEnumerable<object[]> Cases() =>
        Corpus()["cases"]!.AsArray().Select(c => new object[] { c!["name"]!.GetValue<string>() });

    [Fact]
    public void The_corpus_pins_the_events_cap_this_port_applies()
    {
        Assert.Equal(RumIngest.MaxEventsPerBody, Corpus()["maxEventsPerBody"]!.GetValue<int>());
        Assert.True(Corpus()["cases"]!.AsArray().Count >= 10);
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void A_body_becomes_the_pinned_measurements_and_spans(string name)
    {
        var c = Corpus()["cases"]!.AsArray().First(x => x!["name"]!.GetValue<string>() == name)!;
        var body = c["bodyText"]?.GetValue<string>() ?? c["body"]!.ToJsonString();
        var cap = c["config"]?["maxSeries"]?.GetValue<int>() ?? RumSettings.DefaultMaxSeries;
        var result = RumIngest.Normalize(body, new RumIngest.SeriesGuard(cap), Now);
        var expect = c["expect"]!;

        Assert.Equal(expect["status"]!.GetValue<int>(), result.Status);

        var measurements = expect["measurements"]!.AsArray();
        Assert.Equal(measurements.Count, result.Measurements.Count);
        for (var i = 0; i < measurements.Count; i++)
        {
            var want = measurements[i]!;
            var got = result.Measurements[i];
            var at = $"{name} measurement {i}";
            Assert.True(want["instrument"]!.GetValue<string>() == got.Instrument, at + ": " + got.Instrument);
            var value = want["value"]!.GetValue<double>();
            Assert.True(Math.Abs(value - got.Value) < 1e-9,
                at + $": {got.Value.ToString(CultureInfo.InvariantCulture)} != {value.ToString(CultureInfo.InvariantCulture)}");
            var attributes = want["attributes"]!.AsObject().Select(kv => $"{kv.Key}={kv.Value!.GetValue<string>()}").ToList();
            Assert.Equal(attributes, got.Attributes.Select(kv => $"{kv.Key}={kv.Value}").ToList());
            Assert.True(want["traceId"]?.GetValue<string>() == got.TraceId, at + ": trace " + got.TraceId);
        }

        var spans = expect["spans"]!.AsArray();
        Assert.Equal(spans.Count, result.Spans.Count);
        for (var i = 0; i < spans.Count; i++)
        {
            var want = spans[i]!;
            var got = result.Spans[i];
            Assert.Equal(want["name"]!.GetValue<string>(), got.Name);
            Assert.Equal(want["traceId"]!.GetValue<string>(), got.TraceId);
            Assert.Equal(want["parentSpanId"]!.GetValue<string>(), got.ParentSpanId);
            Assert.Equal(want["durationMs"]!.GetValue<long>(), got.DurationMillis);
        }
    }

    [Fact]
    public void Events_past_fifty_are_ignored()
    {
        var events = string.Join(",", Enumerable.Range(0, 60).Select(_ => "{\"t\":\"longtask\",\"route\":\"/\",\"value\":60}"));
        var result = RumIngest.Normalize("{\"renderer\":\"vaadin\",\"events\":[" + events + "]}",
            new RumIngest.SeriesGuard(500), Now);
        Assert.Equal(50, result.Measurements.Count);
    }

    [Fact]
    public void A_linked_action_span_starts_at_the_user_input_when_it_is_plausible_and_carries_the_phases()
    {
        const string tp = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
        var near = RumIngest.Normalize(
            "{\"renderer\":\"vaadin\",\"events\":[{\"t\":\"action\",\"route\":\"/o\",\"action\":\"save\",\"total\":412.4,"
            + "\"network\":288.5,\"render\":124,\"outcome\":\"error\",\"start\":" + (Now - 1000) + ",\"traceparent\":\"" + tp + "\"}]}",
            new RumIngest.SeriesGuard(500), Now);
        var span = Assert.Single(near.Spans);
        Assert.Equal(Now - 1000, span.StartEpochMillis);
        Assert.Equal(412, span.DurationMillis);
        Assert.Contains(span.Attributes, a => a.Key == "mateu.rum.network_ms" && Equals(a.Value, 289L));
        Assert.Contains(span.Attributes, a => a.Key == "mateu.rum.render_ms" && Equals(a.Value, 124L));
        Assert.Contains(span.Attributes, a => a.Key == "mateu.outcome" && Equals(a.Value, "error"));
        Assert.All(near.Measurements, m => Assert.Equal(0, m.SpanIndex));

        // a start ten minutes away from the server's clock is not believed: the span ends now
        var far = RumIngest.Normalize(
            "{\"renderer\":\"vaadin\",\"events\":[{\"t\":\"action\",\"route\":\"/o\",\"action\":\"save\",\"total\":400,"
            + "\"start\":1,\"traceparent\":\"" + tp + "\"}]}",
            new RumIngest.SeriesGuard(500), Now);
        Assert.Equal(Now - 400, Assert.Single(far.Spans).StartEpochMillis);
    }

    [Theory]
    [InlineData("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01", true)]
    [InlineData("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-03", true)]
    [InlineData("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-00", false)]
    [InlineData("00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01", false)]
    [InlineData("01-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01", false)]
    [InlineData("00-4BF92F3577B34DA6A3CE929D0E0E4736-00f067aa0ba902b7-01", false)]
    [InlineData("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01\n", false)]
    public void Only_valid_sampled_traceparents_link(string traceparent, bool links) =>
        Assert.Equal(links, RumIngest.TraceOf(traceparent) is not null);
}
