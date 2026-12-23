using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>What a page says of the properties its user cannot edit, for what the server does on its behalf.
///
/// A proxied REST source (<c>${state.bookingId}</c> in its url, headers or body) and the re-check of an
/// action's <c>EnabledWhen</c> read the state of the request. For a property the user cannot edit, or the
/// page's address names, that state is not the request's to say: <see cref="Checked"/> answers it as the page
/// does — its address, else what this server signed when it drew the page (<see cref="Signed{T}"/>), else the
/// page built anew with nothing from the request. A page that says something else with no signature (one
/// opened before this version, or a made-up request) is refused: the user reloads it.</summary>
internal sealed class PageValues(
    RunActionRqDto rq, Type? page, IReadOnlyDictionary<string, object?> address,
    IReadOnlyDictionary<string, string>? query, Func<string?, Type?> typeNamed, Action<object, IDictionary<string, object?>> bind,
    FileUploads signer)
{
    /// <summary>The state key a page's signature travels under.</summary>
    public const string PageSeal = "_pageSeal";
    private const string Digest = "#sha256:";
    private const string Reload = "This page is out of date. Reload it and try again.";
    private static readonly AsyncLocal<PageValues?> Current = new();
    private static readonly JsonSerializerOptions Wire = new(JsonSerializerDefaults.Web)
    {
        Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() },
        ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles,
    };

    private Dictionary<string, object?>? _says;

    /// <summary>The request in flight.</summary>
    public static void Begin(PageValues values) => Current.Value = values;

    private (object? Stored, bool Whole)? _record;

    /// <summary>The stored record this request is of (null in it: the store has it no more), and whether nothing
    /// of it can be edited there.</summary>
    public static (object? Stored, bool Whole)? Record => Current.Value?._record;

    /// <summary>This request is of the record <paramref name="stored"/>, as the store has it now: what the user
    /// cannot edit of it (<paramref name="whole"/>: anything, on a page that edits nothing) is that one's to
    /// say.</summary>
    public static void OfRecord(object? stored, bool whole = false)
    {
        if (Current.Value is { } values) values._record = (stored, whole);
    }

    /// <summary><paramref name="state"/> — a request's, with whatever its parameters or its rows laid over it —
    /// with every property the request may not decide as the page says it. <paramref name="but"/>: left as it
    /// is.</summary>
    public static Dictionary<string, object?> Checked(IReadOnlyDictionary<string, object?> state, string? but = null)
    {
        var known = new Dictionary<string, object?>(state);
        foreach (var (key, value) in Current.Value?.Says() ?? [])
            if (key != but) Lay(known, key, value);
        if (Record is { Stored: { } stored } record)
            foreach (var (key, locked) in Said(stored.GetType(), "", []))
                if ((locked || record.Whole) && key != but) Lay(known, key, OnTheWire(At(stored, key)));
        return known;
    }

    /// <summary><paramref name="component"/>, a page, carrying the signature of what it says of the properties
    /// its user cannot edit.</summary>
    public static T Signed<T>(T component) where T : ComponentDto =>
        component is ServerSideComponentDto drawn && Current.Value is { } values ? (T)(ComponentDto)values.Sign(drawn) : component;

    private Dictionary<string, object?> Says() => _says ??= PageSays();

    private Dictionary<string, object?> PageSays()
    {
        if (page is null || IsHost(page)) return new(address);
        var opened = Open(page);
        var says = new Dictionary<string, object?>();
        object? silent = null;
        foreach (var (key, locked) in Said(page, "", []))
        {
            var raw = StateAt(rq.ComponentState, key);
            if (opened is not null && opened.Value.Values.TryGetValue(key, out var own) && (opened.Value.Here || !address.ContainsKey(key))
                && Canonical(Short(raw)) == Canonical(own)) says[key] = raw;
            else if (address.TryGetValue(key, out var named)) says[key] = named;
            else if (!locked) continue;
            else if (opened is not null && opened.Value.Values.TryGetValue(key, out own))
                says[key] = Canonical(own).StartsWith(Digest, StringComparison.Ordinal) ? null : own;
            else
            {
                var said = At(silent ??= Silent(page), key);
                says[key] = Canonical(said).Length == 0 ? query?.GetValueOrDefault(key) : OnTheWire(said);
                if (opened is null && Canonical(raw).Length > 0 && Canonical(raw) != Canonical(says[key])) throw new UserFacingException(Reload);
            }
        }
        return says;
    }

    /// <summary>The page as its own code leaves it when the request says nothing (as far as its code gets).</summary>
    private object Silent(Type type)
    {
        var made = Activator.CreateInstance(type)!;
        try
        {
            bind(made, address.ToDictionary(e => e.Key, e => e.Value is null ? null : (object?)JsonSerializer.SerializeToElement(e.Value, e.Value.GetType(), Wire)));
        }
        catch (Exception)
        {
            // what it says until then is what it says
        }
        return made;
    }

    private ServerSideComponentDto Sign(ServerSideComponentDto component)
    {
        if (component.InitialData is not IReadOnlyDictionary<string, object?> initial || typeNamed(component.ServerSideType) is not { } type
            || IsHost(type) || !IsAskedFor(type, component)) return component;
        // what the request said and the page does not: nothing the page answers with is new then, for its code
        // may have made it of that
        bool doubtful;
        try { doubtful = Says().Any(e => StateAt(rq.ComponentState, e.Key) is { } sent && Canonical(sent).Length > 0 && Canonical(sent) != Canonical(e.Value)); }
        catch (UserFacingException) { doubtful = true; }
        var before = Open(type)?.Values;
        var values = new Dictionary<string, object?>();
        foreach (var (key, locked) in Said(type, "", []))
        {
            var value = Short(StateAt(initial, key));
            if (locked && (!doubtful || (before is not null && before.TryGetValue(key, out var own) && Canonical(own) == Canonical(value)))) values[key] = value;
        }
        if (values.Count == 0) return component;
        var payload = JsonSerializer.Serialize(new object?[] { type.FullName, Path, signer.Caller(), DateTimeOffset.UtcNow.AddHours(8).ToUnixTimeSeconds(), values }, Wire);
        return component with
        {
            InitialData = new Dictionary<string, object?>(initial) { [PageSeal] = Convert.ToHexString(Encoding.UTF8.GetBytes(payload)) + "." + signer.SignatureOf("page-values|" + payload) },
        };
    }

    private (Dictionary<string, object?> Values, bool Here)? Open(Type type)
    {
        if (rq.ComponentState?.GetValueOrDefault(PageSeal) is not { } sent || Canonical(sent).Split('.') is not [var body, var signature]) return null;
        try
        {
            var payload = Encoding.UTF8.GetString(Convert.FromHexString(body));
            if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(signer.SignatureOf("page-values|" + payload)), Encoding.ASCII.GetBytes(signature))) return null;
            var said = JsonSerializer.Deserialize<JsonElement[]>(payload)!;
            if (said[0].GetString() != type.FullName || said[2].GetString() != signer.Caller() || said[3].GetInt64() < DateTimeOffset.UtcNow.ToUnixTimeSeconds()) return null;
            return (said[4].EnumerateObject().ToDictionary(e => e.Name, e => (object?)e.Value), said[1].GetString() == Path);
        }
        catch (FormatException) { return null; }
    }

    private string Path => MateuRegistry.Normalize((rq.Route ?? "").Split('?')[0]);

    /// <summary>Whether <paramref name="type"/> hosts something else's fields (a list, an editable view). A
    /// master-detail is a page of its own, though it is built as those are.</summary>
    private static bool IsHost(Type type) =>
        ReflectionMapper.IsOrchestratorType(type) && !typeof(IMasterDetailView).IsAssignableFrom(type);

    /// <summary>Whether the server does anything for this page that reads its state.</summary>
    private static bool IsAskedFor(Type type, ServerSideComponentDto component) =>
        component.Actions.Any(a => a.Id == "__restfetch__")
        || typeof(IComponentTreeSupplier).IsAssignableFrom(type) || typeof(IAppActionsSupplier).IsAssignableFrom(type)
        || type.GetMethods(BindingFlags.Public | BindingFlags.Instance).Any(m => ActionEnablement.DeclaresIt(m));

    /// <summary>Every property of <paramref name="type"/> and of the sections it nests: its key, and whether the
    /// user cannot edit it.</summary>
    private static IEnumerable<(string Key, bool Locked)> Said(Type type, string prefix, Type[] within)
    {
        var whole = type.GetCustomAttribute<ReadOnlyAttribute>() is not null;
        foreach (var p in ReflectionMapper.EditableProperties(type))
        {
            var key = prefix + Naming.CamelCase(p.Name);
            if (ReflectionMapper.IsOrchestratorType(p.PropertyType) || p.GetCustomAttribute<SubresourceAttribute>(true) is not null) continue;
            if (!ReflectionMapper.IsNestedFormPropertyType(p))
                yield return (key, whole || p.Find<ReadOnlyAttribute>() is not null || p.Find<PlainTextAttribute>() is not null || p.Find<HiddenAttribute>() is { Value: "" });
            else if (p.PropertyType != type && !within.Contains(p.PropertyType))
                foreach (var inner in Said(p.PropertyType, key + "-", [.. within, type])) yield return inner;
        }
    }

    private static object? StateAt(IReadOnlyDictionary<string, object?>? state, string key)
    {
        var path = key.Split('-');
        foreach (var step in path[..^1]) state = NestedState(state ?? new Dictionary<string, object?>(), step);
        return state?.GetValueOrDefault(path[^1]);
    }

    private static Dictionary<string, object?> NestedState(IReadOnlyDictionary<string, object?> state, string key)
    {
        var nested = SyncHandler.AsStateMap(state.GetValueOrDefault(key)) ?? [];
        foreach (var (k, v) in state)
            if (k.StartsWith(key + "-", StringComparison.Ordinal)) nested[k[(key.Length + 1)..]] = v;
        return nested;
    }

    private static void Lay(Dictionary<string, object?> state, string key, object? value)
    {
        foreach (var other in state.Keys.Where(k => k != key && k.Replace('.', '-') == key).ToList()) state.Remove(other);
        var at = key.IndexOf('-');
        if (at < 0)
        {
            state[key] = value;
            return;
        }
        var inner = NestedState(state, key[..at]);
        Lay(inner, key[(at + 1)..], value);
        state[key[..at]] = inner;
    }

    private static object? At(object? of, string key)
    {
        foreach (var step in key.Split('-'))
            of = of?.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance).FirstOrDefault(p => Naming.CamelCase(p.Name) == step && p.CanRead)?.GetValue(of);
        return of;
    }

    private static object? OnTheWire(object? value) =>
        value is null or string or bool or JsonElement ? value : JsonSerializer.SerializeToElement(value, value.GetType(), Wire);

    private static string Canonical(object? value) => OnTheWire(value) switch
    {
        null or JsonElement { ValueKind: JsonValueKind.Null or JsonValueKind.Undefined } => "",
        string text => text,
        bool flag => flag ? "true" : "false",
        JsonElement { ValueKind: JsonValueKind.String } text => text.GetString()!,
        JsonElement { ValueKind: JsonValueKind.Number } number when number.TryGetDecimal(out var exact) =>
            exact.ToString("0.############################", System.Globalization.CultureInfo.InvariantCulture),
        JsonElement other => other.GetRawText(),
        var other => $"{other}",
    };

    private static object? Short(object? value)
    {
        var wire = OnTheWire(value);
        var text = Canonical(wire);
        return text.Length <= 100 && wire is not JsonElement { ValueKind: JsonValueKind.Array or JsonValueKind.Object }
            ? wire
            : Digest + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
    }
}
