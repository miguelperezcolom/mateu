using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace Mateu.AspNetCore;

/// <summary><c>POST {mount}/mateu/v3/client-log</c>: the errors the browser reports, one WARN line each,
/// <c>client-error {…}</c>. Only known fields are kept, cut short; bodies above 16 KB are refused and a client
/// writes at most 60 reports a minute. (Java's ClientErrorLog.)</summary>
internal static class ClientErrorLog
{
    private const int MaxBody = 16 * 1024;
    private const int PerMinute = 60;

    private static readonly (string Name, int Length)[] Strings =
    [
        ("level", 10), ("kind", 40), ("renderer", 20), ("message", 1000), ("detail", 1000), ("url", 1000),
        ("route", 500), ("actionId", 200), ("pageUrl", 1000), ("source", 500), ("traceparent", 100),
        ("firstAt", 40), ("lastAt", 40), ("userAgent", 300), ("stack", 4000),
    ];

    private static readonly ConcurrentDictionary<string, int> Window = new();
    private static long minute;

    public static async Task<int> Handle(HttpContext ctx, ILogger log)
    {
        var buffer = new byte[MaxBody + 1];
        var read = await ctx.Request.Body.ReadAtLeastAsync(buffer, buffer.Length, false, ctx.RequestAborted);
        if (read > MaxBody) return StatusCodes.Status413PayloadTooLarge;
        var user = ctx.User.Identity?.Name;
        List<string> lines;
        try
        {
            using var body = JsonDocument.Parse(buffer.AsMemory(0, read));
            var reports = body.RootElement.ValueKind == JsonValueKind.Array
                ? body.RootElement.EnumerateArray().Take(25).ToList()
                : [body.RootElement];
            if (reports.Any(r => r.ValueKind != JsonValueKind.Object)) return StatusCodes.Status400BadRequest;
            lines = reports.Select(r => Line(r, user)).ToList();
        }
        catch (JsonException)
        {
            return StatusCodes.Status400BadRequest;
        }

        var now = Environment.TickCount64 / 60_000;
        if (Interlocked.Exchange(ref minute, now) != now || Window.Count > 10_000) Window.Clear();
        var key = user ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "anonymous";
        var written = Window.AddOrUpdate(key, lines.Count, (_, n) => Math.Min(n, PerMinute) + lines.Count);
        var allowed = Math.Clamp(PerMinute - (written - lines.Count), 0, lines.Count);
        foreach (var line in lines.Take(allowed)) log.LogWarning("client-error {Report}", line);
        return allowed < lines.Count ? StatusCodes.Status429TooManyRequests : StatusCodes.Status204NoContent;
    }

    private static string Line(JsonElement report, string? user)
    {
        var kept = new Dictionary<string, object?>();
        foreach (var (name, length) in Strings)
            if (report.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String)
                kept[name] = value.GetString() is { } text && text.Length > length ? text[..length] : value.GetString();
        foreach (var name in new[] { "status", "count", "dropped" })
            if (report.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var number))
                kept[name] = number;
        if (user is not null) kept["user"] = user;
        return JsonSerializer.Serialize(kept);
    }
}
