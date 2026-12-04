using System.Text.Json;
using System.Text.RegularExpressions;

namespace Mateu.Core;

/// <summary>What a failed REST call's body said: the text a toast shows and the fields it names.</summary>
internal sealed record ServiceError(string? Message, IReadOnlyDictionary<string, string>? Fields);

/// <summary>
/// The field errors a failed REST call's body names (field → its first message) — Java's
/// <c>ServiceFieldErrors</c>, same rule, pinned by <c>conformance/client/service-errors.json</c>:
/// <c>errors</c>, <c>invalid-params</c>, <c>invalidParams</c>, <c>fieldErrors</c>, <c>violations</c>
/// and a <c>detail</c> LIST, the first that yields any.
/// </summary>
internal static class ServiceFieldErrors
{
    private const int MaxFields = 50;
    private static readonly string[] Containers = ["errors", "invalid-params", "invalidParams", "fieldErrors", "violations", "detail"];
    private static readonly string[] FieldKeys = ["field", "name", "property", "propertyPath", "param", "pointer", "path", "loc"];
    private static readonly string[] MessageKeys = ["message", "reason", "detail", "msg", "defaultMessage", "title"];
    private static readonly HashSet<string> LocRoots = ["body", "query", "path", "header", "cookie"];

    internal static IReadOnlyDictionary<string, string>? Of(string? body)
    {
        if (body is null) return null;
        var text = body.Trim();
        if (!text.StartsWith('{')) return null;
        try
        {
            using var doc = JsonDocument.Parse(text);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return null;
            foreach (var key in Containers)
            {
                if (!doc.RootElement.TryGetProperty(key, out var value)) continue;
                if (key == "detail" && value.ValueKind != JsonValueKind.Array) continue;
                var found = Read(value);
                if (found.Count > 0) return found;
            }
        }
        catch (JsonException)
        {
            return null;
        }
        return null;
    }

    private static Dictionary<string, string> Read(JsonElement value)
    {
        var output = new Dictionary<string, string>();
        void Put(string? field, string? message)
        {
            if (field is not null && message is not null) output.TryAdd(field, message);
        }
        if (value.ValueKind == JsonValueKind.Array)
        {
            foreach (var entry in value.EnumerateArray())
            {
                if (output.Count >= MaxFields) break;
                if (entry.ValueKind != JsonValueKind.Object) continue;
                string? field = null;
                foreach (var k in FieldKeys)
                {
                    if (entry.TryGetProperty(k, out var f)) field = FieldName(f, k == "loc");
                    if (field is not null) break;
                }
                string? message = null;
                foreach (var k in MessageKeys)
                {
                    if (entry.TryGetProperty(k, out var m) && m.ValueKind == JsonValueKind.String) message = Clipped(m.GetString()!);
                    if (message is not null) break;
                }
                Put(field, message);
            }
        }
        else if (value.ValueKind == JsonValueKind.Object)
        {
            foreach (var property in value.EnumerateObject())
            {
                if (output.Count >= MaxFields) break;
                string? message = null;
                if (property.Value.ValueKind == JsonValueKind.String) message = Clipped(property.Value.GetString()!);
                else if (property.Value.ValueKind == JsonValueKind.Array)
                {
                    foreach (var m in property.Value.EnumerateArray())
                    {
                        if (m.ValueKind == JsonValueKind.String) message = Clipped(m.GetString()!);
                        if (message is not null) break;
                    }
                }
                Put(Normalized(property.Name), message);
            }
        }
        return output;
    }

    private static string? FieldName(JsonElement node, bool loc)
    {
        if (loc && node.ValueKind == JsonValueKind.Array)
        {
            var parts = node.EnumerateArray()
                .Select(p => p.ValueKind == JsonValueKind.String ? p.GetString()! : p.GetRawText()).ToList();
            if (parts.Count > 0 && LocRoots.Contains(parts[0])) parts.RemoveAt(0);
            return parts.Count == 0 ? null : string.Join('.', parts);
        }
        return node.ValueKind == JsonValueKind.String ? Normalized(node.GetString()!) : null;
    }

    /// <summary><c>#/a/b</c>, <c>/a/b</c> → <c>a.b</c>; <c>$.a</c> → <c>a</c>; blank → null.</summary>
    private static string? Normalized(string raw)
    {
        var s = raw.Trim();
        if (s.StartsWith('#')) s = s[1..];
        if (s.StartsWith('/')) s = string.Join('.', s[1..].Split('/'));
        else if (s.StartsWith("$.", StringComparison.Ordinal)) s = s[2..];
        else if (s == "$") s = "";
        return string.IsNullOrWhiteSpace(s) ? null : s;
    }

    private static string? Clipped(string text)
    {
        var clean = Regex.Replace(Regex.Replace(text, "[\\u0000-\\u0009\\u000b-\\u001f\\u007f]", ""), "\\s+", " ").Trim();
        if (clean.Length == 0) return null;
        return clean.Length > 300 ? clean[..299] + "…" : clean;
    }
}
