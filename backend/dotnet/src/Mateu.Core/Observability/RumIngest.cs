using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Mateu.Core.Observability;

/// <summary>Real User Monitoring: what a renderer's <c>POST …/mateu/v3/client-metrics</c> body becomes —
/// the measurements to record and the <c>mateu.rum</c> spans to write. PURE (no Activity, no Meter, no
/// I/O), pinned with the other backends by <c>conformance/rum/ingest.json</c>; see <c>design/rum.md</c>
/// (Java: io.mateu.core.infra.observability.RumIngest).
///
/// <para>The body is a closed schema: only known event types, known fields, numbers and validated
/// identifiers survive. No text the user typed can reach a metric: routes are templated (the same
/// rules as the request metric, <see cref="TelemetryNames.RouteTemplate(string?)"/>), action ids and
/// routes are checked against a charset and a length, every enum against an allow-list — anything else
/// is <c>_other</c>. A per-process <see cref="SeriesGuard"/> caps the (route, action) pairs RUM may
/// mint, since the endpoint is open to anonymous callers.</para></summary>
internal static class RumIngest
{
    public const string ActionDuration = "mateu.rum.action.duration";
    public const string WebVitalDuration = "mateu.rum.web_vital.duration";
    public const string Cls = "mateu.rum.cls";
    public const string LongTaskDuration = "mateu.rum.long_task.duration";

    public const string RouteTemplateKey = "mateu.route.template";
    public const string ActionKey = "mateu.action";
    public const string RendererKey = "mateu.renderer";
    public const string PhaseKey = "mateu.rum.phase";
    public const string OutcomeKey = "mateu.outcome";
    public const string VitalKey = "mateu.rum.vital";

    /// <summary>Events beyond this many in one body are ignored.</summary>
    public const int MaxEventsPerBody = 50;

    /// <summary>A duration above ten minutes is not a measurement, it is a bug or a forgery: dropped.</summary>
    internal const double MaxDurationMs = 600_000;

    internal const double MaxCls = 100;

    /// <summary>The series key part for page-level events (vitals, long tasks), which have no action.</summary>
    internal const string Page = "__page__";

    private static readonly HashSet<string> Renderers =
        ["vaadin", "vaadin-aura", "redwood", "primer", "ui5", "slds", "react-native", "intellij", "vscode"];
    private static readonly HashSet<string> Outcomes = ["ok", "error", "cancelled"];
    private static readonly HashSet<string> DurationVitals = ["lcp", "inp", "ttfb", "fcp"];

    // \z, not $: $ would accept a trailing newline
    private static readonly Regex RouteChars = new(@"^[A-Za-z0-9_\-./:~]{1,200}\z", RegexOptions.Compiled);
    private static readonly Regex ActionChars = new(@"^[A-Za-z0-9_\-.:/#@]{1,128}\z", RegexOptions.Compiled);
    private static readonly Regex Traceparent =
        new(@"^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})\z", RegexOptions.Compiled);

    /// <summary>One recording: instrument, value in its unit (seconds, or unitless for CLS), attributes
    /// in order, and the remote trace it is recorded in. <paramref name="SpanIndex"/> points at the
    /// span (in <see cref="Result.Spans"/>) written for the same action, -1 when none.</summary>
    internal sealed record Measurement(
        string Instrument,
        double Value,
        IReadOnlyList<KeyValuePair<string, string>> Attributes,
        string? TraceId,
        string? ParentSpanId,
        int SpanIndex = -1);

    /// <summary>A <c>mateu.rum</c> span standing for the browser's wait, child of the browser span.</summary>
    internal sealed record RumSpan(
        string Name,
        string TraceId,
        string ParentSpanId,
        long StartEpochMillis,
        long DurationMillis,
        IReadOnlyList<KeyValuePair<string, object>> Attributes);

    /// <summary>What a body comes to: the status to answer and what to record.</summary>
    internal sealed record Result(int Status, IReadOnlyList<Measurement> Measurements, IReadOnlyList<RumSpan> Spans)
    {
        internal static Result BadRequest() => new(400, [], []);
    }

    /// <summary>The (route template, action) pairs RUM has minted, capped.</summary>
    internal sealed class SeriesGuard(int cap)
    {
        private readonly int _cap = Math.Max(0, cap);
        private readonly ConcurrentDictionary<string, byte> _keys = new();

        /// <summary>(route, action) as measured: both <c>_other</c> past the cap.</summary>
        internal (string Route, string Action) Admit(string route, string action)
        {
            var key = route + " " + action;
            if (!_keys.ContainsKey(key))
            {
                if (_keys.Count >= _cap) return (TelemetryNames.Other, TelemetryNames.Other);
                _keys.TryAdd(key, 0);
            }
            return (route, action);
        }

        public void Reset() => _keys.Clear();
    }

    /// <summary>The body, normalised. <paramref name="now"/> is the server's clock (epoch ms), for the
    /// spans' start.</summary>
    public static Result Normalize(string body, SeriesGuard guard, long now)
    {
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(body);
        }
        catch (JsonException)
        {
            return Result.BadRequest();
        }
        using (document)
        {
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return Result.BadRequest();
            if (!root.TryGetProperty("events", out var events) || events.ValueKind != JsonValueKind.Array)
                return Result.BadRequest();
            var renderer = RendererOf(Field(root, "renderer"));
            var measurements = new List<Measurement>();
            var spans = new List<RumSpan>();
            var seen = 0;
            foreach (var e in events.EnumerateArray())
            {
                if (seen++ >= MaxEventsPerBody) break;
                if (e.ValueKind != JsonValueKind.Object) continue;
                switch (Text(Field(e, "t")))
                {
                    case "vital":
                        Vital(e, renderer, guard, measurements);
                        break;
                    case "action":
                        Action(e, renderer, guard, now, measurements, spans);
                        break;
                    case "longtask":
                        LongTask(e, renderer, guard, measurements);
                        break;
                }
            }
            return new Result(204, measurements, spans);
        }
    }

    private static void Vital(JsonElement e, string renderer, SeriesGuard guard, List<Measurement> output)
    {
        var name = Text(Field(e, "name"));
        if (name is null) return;
        name = name.ToLowerInvariant();
        if (Number(Field(e, "value")) is not { } value) return;
        var cls = name == "cls";
        if (cls ? value > MaxCls : !DurationVitals.Contains(name) || value > MaxDurationMs) return;
        var route = guard.Admit(RouteOf(Field(e, "route")), Page).Route;
        output.Add(cls
            ? new Measurement(Cls, value, PageAttributes(route, renderer, null), null, null)
            : new Measurement(WebVitalDuration, value / 1000d, PageAttributes(route, renderer, name), null, null));
    }

    private static void LongTask(JsonElement e, string renderer, SeriesGuard guard, List<Measurement> output)
    {
        if (Number(Field(e, "value")) is not { } value || value > MaxDurationMs) return;
        var route = guard.Admit(RouteOf(Field(e, "route")), Page).Route;
        output.Add(new Measurement(LongTaskDuration, value / 1000d, PageAttributes(route, renderer, null), null, null));
    }

    private static void Action(JsonElement e, string renderer, SeriesGuard guard, long now,
        List<Measurement> output, List<RumSpan> spans)
    {
        if (Number(Field(e, "total")) is not { } total || total > MaxDurationMs) return;
        var (route, action) = guard.Admit(RouteOf(Field(e, "route")), ActionOf(Field(e, "action")));
        var outcome = OutcomeOf(Field(e, "outcome"));
        var trace = TraceOf(Text(Field(e, "traceparent")));
        var phases = new List<(string Phase, double Value)> { ("total", total) };
        foreach (var phase in new[] { "network", "render" })
            if (Number(Field(e, phase)) is { } v && v <= MaxDurationMs) phases.Add((phase, v));
        var spanIndex = trace is null ? -1 : spans.Count;
        foreach (var (phase, value) in phases)
            output.Add(new Measurement(ActionDuration, value / 1000d,
            [
                new(RouteTemplateKey, route), new(ActionKey, action), new(RendererKey, renderer),
                new(PhaseKey, phase), new(OutcomeKey, outcome),
            ], trace?.TraceId, trace?.SpanId, spanIndex));
        if (trace is not { } t) return;
        var duration = JavaRound(total);
        var start = Number(Field(e, "start"));
        var startAt = start is { } s && Math.Abs(s - now) <= MaxDurationMs ? JavaRound(s) : now - duration;
        var attributes = new List<KeyValuePair<string, object>>
        {
            new(RouteTemplateKey, route), new(ActionKey, action), new(RendererKey, renderer), new(OutcomeKey, outcome),
        };
        foreach (var (phase, value) in phases)
            if (phase != "total") attributes.Add(new("mateu.rum." + phase + "_ms", JavaRound(value)));
        spans.Add(new RumSpan(SpanName(action, route), t.TraceId, t.SpanId, startAt, duration, attributes));
    }

    /// <summary>(trace id, span id) of a valid, SAMPLED W3C traceparent (version 00), else null — an
    /// unsampled trace is not one the backend keeps, so nothing links to it.</summary>
    public static (string TraceId, string SpanId)? TraceOf(string? traceparent)
    {
        if (traceparent is null) return null;
        var m = Traceparent.Match(traceparent);
        if (!m.Success || m.Groups[1].Value.All(c => c == '0') || m.Groups[2].Value.All(c => c == '0')
            || (Convert.ToInt32(m.Groups[3].Value, 16) & 1) != 1)
            return null;
        return (m.Groups[1].Value, m.Groups[2].Value);
    }

    internal static string SpanName(string action, string route) => "mateu.rum " + action + " " + route;

    private static List<KeyValuePair<string, string>> PageAttributes(string route, string renderer, string? vital)
    {
        var attributes = new List<KeyValuePair<string, string>> { new(RouteTemplateKey, route), new(RendererKey, renderer) };
        if (vital is not null) attributes.Add(new(VitalKey, vital));
        return attributes;
    }

    internal static string RouteOf(JsonElement? node)
    {
        var template = TelemetryNames.RouteTemplate(Text(node) ?? "");
        return RouteChars.IsMatch(template) ? template : TelemetryNames.Other;
    }

    internal static string ActionOf(JsonElement? node)
    {
        var raw = Text(node);
        if (string.IsNullOrEmpty(raw)) return TelemetryNames.Load;
        return ActionChars.IsMatch(raw) ? raw : TelemetryNames.Other;
    }

    internal static string RendererOf(JsonElement? node)
    {
        var raw = Text(node);
        if (raw is null) return TelemetryNames.Other;
        var name = raw.ToLowerInvariant();
        return Renderers.Contains(name) ? name : TelemetryNames.Other;
    }

    internal static string OutcomeOf(JsonElement? node)
    {
        var raw = Text(node);
        if (raw is null) return "ok";
        return Outcomes.Contains(raw) ? raw : TelemetryNames.Other;
    }

    /// <summary>Java's Math.round (half up), not .NET's banker's rounding.</summary>
    private static long JavaRound(double value) => (long)Math.Floor(value + 0.5);

    private static JsonElement? Field(JsonElement e, string name) =>
        e.TryGetProperty(name, out var value) ? value : null;

    private static string? Text(JsonElement? node) =>
        node is { ValueKind: JsonValueKind.String } n ? n.GetString() : null;

    /// <summary>A finite, non-negative JSON number, else null (a string "1200" is not a number).</summary>
    private static double? Number(JsonElement? node)
    {
        if (node is not { ValueKind: JsonValueKind.Number } n || !n.TryGetDouble(out var value)) return null;
        return double.IsFinite(value) && value >= 0 ? value : null;
    }
}
