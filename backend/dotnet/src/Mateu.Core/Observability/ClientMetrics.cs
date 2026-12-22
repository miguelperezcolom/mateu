using System.Collections.Concurrent;
using System.Diagnostics;
using System.Diagnostics.Metrics;
using System.Globalization;
using System.Text;
using Microsoft.Extensions.Logging;

namespace Mateu.Core.Observability;

/// <summary>The resolved RUM settings of one host (design/rum.md §9): off unless enabled.</summary>
internal sealed record RumSettings(
    bool Enabled = false,
    double SampleRate = RumSettings.DefaultSampleRate,
    bool TracePropagation = true,
    bool Spans = true,
    int MaxMeasurementsPerMinute = RumSettings.DefaultMaxMeasurementsPerMinute,
    int MaxSeries = RumSettings.DefaultMaxSeries)
{
    public const double DefaultSampleRate = 0.1;
    public const int DefaultMaxMeasurementsPerMinute = 600;
    public const int DefaultMaxSeries = 500;

    /// <summary>The settings from what is configured: each value is the first that is set of the
    /// code's (the arguments), the app configuration's (<paramref name="configured"/>, the
    /// <c>Mateu:Rum:*</c> keys) and the <c>MATEU_RUM_*</c> environment variable; else the default.
    /// The sample rate is clamped to [0, 1]; an unreadable value is the default.</summary>
    public static RumSettings Resolve(
        bool? enabled, double? sampleRate, bool? tracePropagation, bool? spans,
        int? maxMeasurementsPerMinute, int? maxSeries, Func<string, string?>? configured = null)
    {
        string? Setting(string key, string env) =>
            NonBlank(configured?.Invoke("Mateu:Rum:" + key)) ?? NonBlank(Environment.GetEnvironmentVariable(env));
        var rate = sampleRate ?? Double(Setting("SampleRate", "MATEU_RUM_SAMPLE_RATE")) ?? DefaultSampleRate;
        if (!double.IsFinite(rate)) rate = DefaultSampleRate;
        return new RumSettings(
            Enabled: enabled ?? Bool(Setting("Enabled", "MATEU_RUM_ENABLED")) ?? false,
            SampleRate: Math.Clamp(rate, 0, 1),
            TracePropagation: tracePropagation ?? Bool(Setting("TracePropagation", "MATEU_RUM_TRACE_PROPAGATION")) ?? true,
            Spans: spans ?? Bool(Setting("Spans", "MATEU_RUM_SPANS")) ?? true,
            MaxMeasurementsPerMinute: Math.Max(0, maxMeasurementsPerMinute
                ?? Int(Setting("MaxMeasurementsPerMinute", "MATEU_RUM_MAX_MEASUREMENTS_PER_MINUTE"))
                ?? DefaultMaxMeasurementsPerMinute),
            MaxSeries: Math.Max(0, maxSeries ?? Int(Setting("MaxSeries", "MATEU_RUM_MAX_SERIES")) ?? DefaultMaxSeries));
    }

    private static string? NonBlank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static bool? Bool(string? value) => value?.ToLowerInvariant() switch
    {
        null => null,
        "true" or "1" or "yes" or "on" => true,
        "false" or "0" or "no" or "off" => false,
        _ => null,
    };

    private static double? Double(string? value) =>
        double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? d : null;

    private static int? Int(string? value) =>
        int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) ? n : null;
}

/// <summary>Real User Monitoring — the endpoint logic behind <c>POST &lt;baseUrl&gt;/mateu/v3/client-metrics</c>
/// and the <c>X-Mateu-Rum</c> header (design/rum.md; Java: io.mateu.core.infra.ClientMetrics). One per
/// host. When off: no header (the renderers install nothing) and the endpoint answers 404 (a renderer
/// reads it as "stop for this page"). When on, every Mateu answer carries
/// <c>X-Mateu-Rum: sample=&lt;rate&gt;;traces=&lt;0|1&gt;</c>; sampled tabs post batches of Web Vitals,
/// action timings and long tasks, which <see cref="RumIngest"/> normalises and this records on the
/// <c>Mateu</c> Meter (and as <c>mateu.rum</c> activities) — nothing is recorded unless the app listens.</summary>
internal sealed class ClientMetrics
{
    /// <summary>Every UI's base URL followed by this is the endpoint.</summary>
    public const string PathSuffix = "/mateu/v3/client-metrics";

    /// <summary>The response header that tells a renderer RUM is on, and how.</summary>
    public const string Header = "X-Mateu-Rum";

    public const int MaxBodyBytes = 16 * 1024;
    internal const int MaxTrackedClients = 10_000;

    private readonly ConcurrentDictionary<string, int[]> _window = new();
    private long _windowStartedAt;
    private readonly object _windowLock = new();
    private readonly RumIngest.SeriesGuard _series;

    /// <summary>The clock, in epoch ms (a test moves it).</summary>
    internal Func<long> Clock { get; set; } = () => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    public RumSettings Settings { get; }

    public ClientMetrics(RumSettings settings)
    {
        Settings = settings;
        _series = new RumIngest.SeriesGuard(settings.MaxSeries);
    }

    public bool Enabled => Settings.Enabled;

    /// <summary>The value of <c>X-Mateu-Rum</c> for the answers of a Mateu path, or null when RUM is off.</summary>
    public string? HeaderValue() => Enabled
        ? "sample=" + Format(Settings.SampleRate) + ";traces=" + (Settings.TracePropagation ? 1 : 0)
        : null;

    /// <summary>The rate as Java writes it: at most four decimals, no trailing zeros (0.1, 1, 0.0005).</summary>
    internal static string Format(double rate) => rate.ToString("0.####", CultureInfo.InvariantCulture);

    /// <summary>Records the measurements in <paramref name="body"/> and answers the status to send back:
    /// 404 when RUM is off, 413 above <see cref="MaxBodyBytes"/>, 400 for a body that is not a report,
    /// 429 when the client's minute is spent (the measurements past it are dropped), else 204.
    /// <paramref name="user"/> (the principal's name) and <paramref name="client"/> (the remote address)
    /// are only the rate-limit key: neither reaches a metric or an activity.</summary>
    public int Handle(byte[]? body, string? user, string? client)
    {
        if (!Enabled) return 404;
        if (body is null || body.Length == 0) return 400;
        if (body.Length > MaxBodyBytes) return 413;
        string text;
        try
        {
            text = new UTF8Encoding(false, true).GetString(body);
        }
        catch (DecoderFallbackException)
        {
            return 400;
        }
        var result = RumIngest.Normalize(text, _series, Clock());
        if (result.Status != 204) return result.Status;
        // one action event is at most three measurements; the budget counts measurements
        var wanted = result.Measurements.Count;
        var allowed = Admit(ClientKey(user, client), wanted);
        var measurements = result.Measurements.Take(allowed).ToList();
        IReadOnlyList<RumIngest.RumSpan> spans = allowed < wanted ? [] : result.Spans;
        try
        {
            RumRecorder.Record(measurements, spans, Settings.Spans);
        }
        catch (Exception e)
        {
            MateuLogging.For("Mateu.Rum").LogDebug("Could not record RUM measurements: {Error}", e.GetType().Name);
        }
        return allowed < wanted ? 429 : 204;
    }

    private static string ClientKey(string? user, string? client)
    {
        if (!string.IsNullOrWhiteSpace(user)) return "user:" + user;
        return !string.IsNullOrWhiteSpace(client) ? "addr:" + client : "anonymous";
    }

    internal int Admit(string key, int wanted)
    {
        var now = Clock();
        if (now - Interlocked.Read(ref _windowStartedAt) >= 60_000 || _window.Count > MaxTrackedClients)
            lock (_windowLock)
                if (now - _windowStartedAt >= 60_000 || _window.Count > MaxTrackedClients)
                {
                    _window.Clear();
                    Interlocked.Exchange(ref _windowStartedAt, now);
                }
        var used = _window.GetOrAdd(key, _ => new int[1]);
        lock (used)
        {
            var granted = Math.Max(0, Math.Min(wanted, Settings.MaxMeasurementsPerMinute - used[0]));
            used[0] += granted;
            return granted;
        }
    }
}

/// <summary>Records what <see cref="RumIngest"/> produced on the <c>Mateu</c> Meter and ActivitySource
/// (Java: OtelTelemetry.recordRum). The histograms of a linked action are recorded while an activity of
/// the browser's trace is current — the <c>mateu.rum</c> activity when one is written, else a
/// throwaway child of the browser span — so OpenTelemetry's exemplars link the bucket to the trace.</summary>
internal static class RumRecorder
{
    /// <summary>Seconds buckets for what a user waits: 25 ms … 30 s.</summary>
    internal static readonly double[] SecondsBuckets =
        [0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1, 1.5, 2, 2.5, 4, 6, 10, 30];

    /// <summary>CLS buckets around Google's 0.1 (good) and 0.25 (poor) thresholds.</summary>
    internal static readonly double[] ClsBuckets = [0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1];

    internal static readonly Histogram<double> ActionDuration = Seconds(RumIngest.ActionDuration,
        "What a user waited for an action or a route load, measured in the browser: total (input to paint), network and render");

    internal static readonly Histogram<double> WebVitalDuration = Seconds(RumIngest.WebVitalDuration,
        "Core Web Vitals in seconds: LCP, INP, TTFB, FCP");

    internal static readonly Histogram<double> LongTaskDuration = Seconds(RumIngest.LongTaskDuration,
        "Main-thread long tasks (50 ms or more)");

    internal static readonly Histogram<double> Cls = MateuTelemetry.Meter.CreateHistogram(RumIngest.Cls, "1",
        "Cumulative Layout Shift per page view, measured in the browser", tags: null,
        advice: new InstrumentAdvice<double> { HistogramBucketBoundaries = ClsBuckets });

    private static Histogram<double> Seconds(string name, string description) =>
        MateuTelemetry.Meter.CreateHistogram(name, "s", description, tags: null,
            advice: new InstrumentAdvice<double> { HistogramBucketBoundaries = SecondsBuckets });

    private static Histogram<double>? InstrumentOf(string name) => name switch
    {
        RumIngest.ActionDuration => ActionDuration,
        RumIngest.WebVitalDuration => WebVitalDuration,
        RumIngest.LongTaskDuration => LongTaskDuration,
        RumIngest.Cls => Cls,
        _ => null,
    };

    public static void Record(IReadOnlyList<RumIngest.Measurement> measurements,
        IReadOnlyList<RumIngest.RumSpan> spans, bool withSpans)
    {
        var previous = Activity.Current;
        var written = new Activity?[spans.Count];
        try
        {
            if (withSpans && MateuTelemetry.Source.HasListeners())
                for (var i = 0; i < spans.Count; i++)
                {
                    var s = spans[i];
                    var parent = Remote(s.TraceId, s.ParentSpanId);
                    if (parent is null) continue;
                    written[i] = MateuTelemetry.Source.StartActivity(s.Name, ActivityKind.Client, parent.Value,
                        s.Attributes.Select(a => new KeyValuePair<string, object?>(a.Key, a.Value)),
                        startTime: DateTimeOffset.FromUnixTimeMilliseconds(s.StartEpochMillis));
                    Activity.Current = previous;
                }
            foreach (var m in measurements)
            {
                var histogram = InstrumentOf(m.Instrument);
                if (histogram is null || !histogram.Enabled) continue;
                var tags = new TagList();
                foreach (var (key, value) in m.Attributes) tags.Add(key, value);
                var context = m.SpanIndex >= 0 && m.SpanIndex < written.Length ? written[m.SpanIndex] : null;
                if (context is not null)
                {
                    Activity.Current = context;
                    histogram.Record(m.Value, tags);
                    Activity.Current = previous;
                }
                else if (m.TraceId is not null && m.ParentSpanId is not null)
                {
                    InRemoteTrace(m.TraceId, m.ParentSpanId, () => histogram.Record(m.Value, tags));
                }
                else
                {
                    Activity.Current = null;
                    histogram.Record(m.Value, tags);
                    Activity.Current = previous;
                }
            }
        }
        finally
        {
            for (var i = 0; i < written.Length; i++)
            {
                var activity = written[i];
                if (activity is null) continue;
                var s = spans[i];
                if (s.Attributes.Any(a => a.Key == RumIngest.OutcomeKey && Equals(a.Value, "error")))
                    activity.SetStatus(ActivityStatusCode.Error);
                activity.SetEndTime(DateTimeOffset.FromUnixTimeMilliseconds(s.StartEpochMillis + s.DurationMillis).UtcDateTime);
                activity.Stop();
                activity.Dispose();
            }
            Activity.Current = previous;
        }
    }

    /// <summary>Runs <paramref name="work"/> with an activity of the remote trace current (a child of
    /// the browser span, never exported: it has no ActivitySource listeners care about).</summary>
    internal static void InRemoteTrace(string traceId, string spanId, Action work)
    {
        var previous = Activity.Current;
        var parent = Remote(traceId, spanId);
        if (parent is null)
        {
            work();
            return;
        }
        Activity.Current = null;
        using var context = new Activity("mateu.rum.context");
        context.SetParentId(parent.Value.TraceId, parent.Value.SpanId, ActivityTraceFlags.Recorded);
        context.SetIdFormat(ActivityIdFormat.W3C);
        try
        {
            context.Start();
            work();
        }
        finally
        {
            context.Stop();
            Activity.Current = previous;
        }
    }

    private static ActivityContext? Remote(string traceId, string spanId)
    {
        try
        {
            return new ActivityContext(ActivityTraceId.CreateFromString(traceId),
                ActivitySpanId.CreateFromString(spanId), ActivityTraceFlags.Recorded, isRemote: true);
        }
        catch (ArgumentException)
        {
            return null;
        }
    }
}
