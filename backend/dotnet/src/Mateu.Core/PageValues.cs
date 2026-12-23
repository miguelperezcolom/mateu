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
/// opened before this version, or a made-up request) is refused: the user reloads it.
///
/// Which properties those are is what the page is drawn with (<see cref="EditableNow"/>). When its code decides,
/// the server's page (its address, the caller, what is signed) says what can be edited; that is taken from the
/// request, and it is asked again with it, until nothing changes. A value stays only if its property can be edited
/// in the end; what does not settle, or fails, is locked.</summary>
internal sealed class PageValues(
    RunActionRqDto rq, Type? page, IReadOnlyDictionary<string, object?> address,
    IReadOnlyDictionary<string, string>? query, Func<string?, Type?> typeNamed, Action<object, IDictionary<string, object?>> bind,
    FileUploads signer, IReadOnlySet<string> lockedElsewhere)
{
    /// <summary>The state key a page's signature travels under.</summary>
    public const string PageSeal = "_pageSeal";
    /// <summary>How many times a page is asked what can be edited of it before what still changes counts as
    /// locked.</summary>
    private const int Rounds = 5;
    private const string Digest = "#sha256:";
    private const string Reload = "This page is out of date. Reload it and try again.";
    private static readonly AsyncLocal<PageValues?> Current = new();
    private static readonly JsonSerializerOptions Wire = new(JsonSerializerDefaults.Web)
    {
        Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() },
        ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles,
    };

    private Dictionary<string, object?>? _says;

    private RunActionRqDto _rq = rq;

    /// <summary>What can be edited of the page, once asked: its code is not run again for it.</summary>
    private Dictionary<string, bool>? _now;

    /// <summary>While the server lays over a page what it said itself: that is not the caller's to be
    /// refused.</summary>
    public static bool ServerSays => Trusted.Value;
    private static readonly AsyncLocal<bool> Trusted = new();

    /// <summary>The request in flight, with what the server signed in the properties the page's code has locked
    /// since: what was typed in one while it could be edited is not of the page any more.</summary>
    public static RunActionRqDto Begin(PageValues values)
    {
        Current.Value = values;
        return values.Settled();
    }

    private RunActionRqDto Settled()
    {
        if (page is null || IsHost(page) || !EditableNow.ByCode(page) || Open(page) is not { } opened) return _rq;
        var declared = Declared(page);
        var state = new Dictionary<string, object?>(_rq.ComponentState ?? []);
        foreach (var (key, locked) in _now = Asked(page, opened.Values, declared))
            if (locked && !declared[key] && !address.ContainsKey(key) && Canonical(StateAt(state, key)).Length > 0) Lay(state, key, Own(opened.Values, key));
        return _rq = _rq with { ComponentState = state };
    }

    /// <summary><paramref name="state"/> without what this request's caller may not see: for a text they are
    /// shown.</summary>
    public static IReadOnlyDictionary<string, object?> Seen(IReadOnlyDictionary<string, object?> state)
    {
        if (Current.Value is not { } values) return state;
        var seen = new Dictionary<string, object?>(state);
        foreach (var type in new[] { values.PageType, Record?.Stored?.GetType() })
            if (type is not null) foreach (var key in EditableNow.Unseen(type)) Lay(seen, key, null);
        return seen;
    }

    private Type? PageType => page;

    /// <summary>For the tests: what is declared of every property of <paramref name="type"/> for this request's
    /// caller, and whether the address names one.</summary>
    internal static (Dictionary<string, bool> Locks, Func<string, bool> Named)? Of(Type type) =>
        Current.Value is { } values ? (values.Declared(type), values.IsNamed) : null;
    private bool IsNamed(string key) => address.ContainsKey(key);

    /// <summary>Every property of <paramref name="type"/>, and whether the caller cannot edit it, as it is
    /// declared: in it, in the page's YAML layout or in a business component its own tree may draw.</summary>
    private Dictionary<string, bool> Declared(Type type)
    {
        var locks = EditableNow.Locks(type);
        var elsewhere = typeof(IComponentTreeSupplier).IsAssignableFrom(type)
            ? lockedElsewhere.Concat(MateuCatalogs.AppWideLockedBy().Keys).ToHashSet() : lockedElsewhere;
        foreach (var key in locks.Keys.Where(k => elsewhere.Contains(k.Split('-')[0])).ToList()) locks[key] = true;
        return locks;
    }

    /// <summary>What the server signed of <paramref name="key"/>: a long value, as the request says it while it is
    /// that one.</summary>
    private object? Own(Dictionary<string, object?> values, string key)
    {
        var value = values.GetValueOrDefault(key);
        if (!Canonical(value).StartsWith(Digest, StringComparison.Ordinal)) return Canonical(value).Length == 0 ? null : value;
        var raw = StateAt(_rq.ComponentState, key);
        return Canonical(Short(raw)) == Canonical(value) ? raw : null;
    }

    /// <summary>What can be edited NOW, of a page whose code decides it: see the class.</summary>
    private Dictionary<string, bool> Asked(Type type, Dictionary<string, object?> values, Dictionary<string, bool> declared)
    {
        var says = new Dictionary<string, object?>();
        foreach (var key in declared.Keys)
            if ((address.TryGetValue(key, out var named) ? named : Own(values, key)) is { } value) says[key] = value;
        var claims = declared.Where(l => !l.Value && !address.ContainsKey(l.Key))
            .Select(l => (l.Key, Value: StateAt(_rq.ComponentState, l.Key)))
            .Where(c => c.Value is not null and not JsonElement { ValueKind: JsonValueKind.Null } && Canonical(c.Value) != Canonical(says.GetValueOrDefault(c.Key)))
            .ToDictionary(c => c.Key, c => c.Value);
        HashSet<string> Can(IEnumerable<string> accepted)
        {
            var with = new Dictionary<string, object?>(says);
            foreach (var key in accepted) with[key] = claims[key];
            if (ServersPage(type, with) is not { } made) return [];
            var asked = EditableNow.Locks(type, made);
            return declared.Where(l => !l.Value && !asked.GetValueOrDefault(l.Key, true)).Select(l => l.Key).ToHashSet();
        }
        var (before, taken, barred) = (new HashSet<string>(), new HashSet<string>(), new HashSet<string>());
        var editable = Can(taken);
        var settled = false;
        for (var round = 0; round < Rounds; round++)
        {
            var now = editable.Where(claims.ContainsKey).ToHashSet();
            if (settled = now.SetEquals(taken)) break;
            (before, taken) = (taken, now);
            editable = Can(taken);
        }
        if (!settled)
        {
            barred.UnionWith(before);
            barred.SymmetricExceptWith(taken);
            for (var round = 0; round < Rounds && !settled; round++)
            {
                taken.ExceptWith(barred);
                editable = Can(taken);
                var shut = taken.Where(key => !editable.Contains(key)).ToList();
                barred.UnionWith(shut);
                settled = shut.Count == 0;
            }
            if (!settled) editable = [];
        }
        return declared.ToDictionary(l => l.Key, l => l.Value || !editable.Contains(l.Key) || barred.Contains(l.Key));
    }

    /// <summary>The page as the server builds it when it says <paramref name="says"/> itself; null when it
    /// cannot.</summary>
    private object? ServersPage(Type type, Dictionary<string, object?> says)
    {
        var before = Trusted.Value;
        Trusted.Value = true;
        try
        {
            var made = Activator.CreateInstance(type)!;
            var state = new Dictionary<string, object?>();
            foreach (var (key, value) in says) Lay(state, key, value is null or JsonElement ? value : JsonSerializer.SerializeToElement(value, value.GetType(), Wire));
            bind(made, state);
            return made;
        }
        catch (Exception e)
        {
            EditableNow.Warn($"{type.FullName} could not be built to ask what can be edited of it: {e.Message}");
            return null; // whoever cannot say does not unlock
        }
        finally { Trusted.Value = before; }
    }

    internal static bool IsList(PropertyInfo p) =>
        p.GetCustomAttribute<SubresourceAttribute>(true) is not null || ReflectionMapper.IsOrchestratorType(p.PropertyType);

    internal static object? ValueOf(PropertyInfo p, object of)
    {
        try { return p.CanRead && p.GetIndexParameters().Length == 0 ? p.GetValue(of) : null; }
        catch (TargetInvocationException) { return null; }
    }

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
            foreach (var (key, locked) in ReflectionMapper.InCrudForm("edit", () => EditableNow.Locks(stored.GetType(), stored)))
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
        var locks = Declared(page);
        if (EditableNow.ByCode(page))
        {
            if (opened is not null) locks = _now ??= Asked(page, opened.Value.Values, locks);
            else if (locks.Any(l => !l.Value && !address.ContainsKey(l.Key) && StateAt(_rq.ComponentState, l.Key) is not null and not JsonElement { ValueKind: JsonValueKind.Null }))
                throw new UserFacingException(Reload);
            else locks = locks.ToDictionary(l => l.Key, _ => true);
        }
        foreach (var (key, locked) in locks)
        {
            var raw = StateAt(_rq.ComponentState, key);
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
        try { doubtful = Says().Any(e => StateAt(_rq.ComponentState, e.Key) is { } sent && Canonical(sent).Length > 0 && Canonical(sent) != Canonical(e.Value)); }
        catch (UserFacingException) { doubtful = true; }
        var before = Open(type)?.Values;
        // one whose code decides what can be edited says all it was drawn with: any of it may be locked next, and
        // a request of a page nobody signed says nothing new
        var code = EditableNow.ByCode(type);
        if (code && doubtful && before is null && type == page) return component;
        // what the caller may not see is not in the state, and is not to be read in its signature either
        var unseen = EditableNow.Unseen(type).ToList();
        var values = new Dictionary<string, object?>();
        foreach (var (key, locked) in Declared(type))
        {
            if (unseen.Any(u => key == u || key.StartsWith(u + "-", StringComparison.Ordinal))) continue;
            var value = Short(StateAt(initial, key));
            if ((locked || code) && (!doubtful || (before is not null && before.TryGetValue(key, out var own) && Canonical(own) == Canonical(value)))) values[key] = value;
        }
        if (values.Count == 0 && !code) return component;
        var payload = JsonSerializer.Serialize(new object?[] { type.FullName, Path, signer.Caller(), DateTimeOffset.UtcNow.AddHours(8).ToUnixTimeSeconds(), values }, Wire);
        return component with
        {
            InitialData = new Dictionary<string, object?>(initial) { [PageSeal] = Convert.ToHexString(Encoding.UTF8.GetBytes(payload)) + "." + signer.SignatureOf("page-values|" + payload) },
        };
    }

    private (Dictionary<string, object?> Values, bool Here)? Open(Type type)
    {
        if (_rq.ComponentState?.GetValueOrDefault(PageSeal) is not { } sent || Canonical(sent).Split('.') is not [var body, var signature]) return null;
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

    private string Path => MateuRegistry.Normalize((_rq.Route ?? "").Split('?')[0]);

    /// <summary>Whether <paramref name="type"/> hosts something else's fields (a list, an editable view). A
    /// master-detail is a page of its own, though it is built as those are.</summary>
    private static bool IsHost(Type type) =>
        ReflectionMapper.IsOrchestratorType(type) && !typeof(IMasterDetailView).IsAssignableFrom(type);

    /// <summary>Whether the server does anything for this page that reads its state.</summary>
    private static bool IsAskedFor(Type type, ServerSideComponentDto component) =>
        EditableNow.ByCode(type) || component.Actions.Any(a => a.Id == "__restfetch__")
        || typeof(IComponentTreeSupplier).IsAssignableFrom(type) || typeof(IAppActionsSupplier).IsAssignableFrom(type)
        || type.GetMethods(BindingFlags.Public | BindingFlags.Instance).Any(m => ActionEnablement.DeclaresIt(m));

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
