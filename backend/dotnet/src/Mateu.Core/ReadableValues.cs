using System.Collections;
using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json.Serialization;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>A value as it may travel to THIS caller: every object inside it — a nested object of a
/// listing cell, a grid field's row, a list of them, a map of them, at any depth — leaves out the
/// properties whose [EyesOnly] the caller does not satisfy (Java's <c>FieldAccess</c> walk of a
/// state map; GA review 2, D3/D5). A value with no restricted member anywhere in its type goes out
/// exactly as before, so the wire of every other screen is unchanged.</summary>
internal static class ReadableValues
{
    private const int MaxDepth = 32;

    /// <summary><paramref name="value"/> without what the caller may not read.</summary>
    internal static object? Of(object? value) => SyncHandler.Hides(value) ? Of(value, 0, new HashSet<object>(ReferenceEqualityComparer.Instance)) : value;

    /// <summary>The same for each value of a map the application gives to be sent as it is.</summary>
    internal static IReadOnlyDictionary<string, T>? Within<T>(IReadOnlyDictionary<string, T>? map) =>
        SyncHandler.Hides(map) ? map!.ToDictionary(e => e.Key, e => (T)Of(e.Value)!) : map;

    /// <summary>What the application's own code answers to be sent as it is (the data of a command, of a fragment, of
    /// the app), without what is not for the caller to read.</summary>
    internal static UIIncrementDto Of(UIIncrementDto answer) => answer with
    {
        AppData = Of(answer.AppData),
        AppState = Of(answer.AppState),
        Commands = answer.Commands?.Select(c => c.Data is CustomEventDto { Detail: { } detail } said
            ? c with { Data = said with { Detail = Of(detail) } } : c with { Data = Of(c.Data) }).ToList()!,
        Fragments = answer.Fragments?.Select(f => f is null ? f! : f with { State = Of(f.State), Data = Of(f.Data) }).ToList()!,
    };

    /// <summary>The same for the state of a form: in a list that keeps something from the caller, or has something of a
    /// subclass, each row says the place it has, so that it is known again when it comes back.</summary>
    internal static object? OfForm(object? value, Type declared) =>
        SyncHandler.Keeps(value) || SyncHandler.OfOtherClass(declared, value) ? Of(value, 0, new HashSet<object>(ReferenceEqualityComparer.Instance), numbered: true) : value;

    /// <summary>The wire names of <paramref name="type"/>'s own properties this caller may not read: what a page
    /// gives the list it embeds travels in its seal, which only the server opens, and these not in its state.</summary>
    internal static List<string> Unreadable(Type type) =>
        type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => !MayRead(p)).Select(p => Naming.CamelCase(p.Name)).ToList();

    /// <summary>The same, and the names hidden for this request that are of something inside one of them (a layout's
    /// <c>address-street</c>).</summary>
    internal static IEnumerable<string> HiddenNames(Type type) =>
        Unreadable(type).Concat(HiddenOf.Value?.GetValueOrDefault(type) ?? []);

    /// <summary>Whether this caller may read the property ([EyesOnly]).</summary>
    internal static bool MayRead(PropertyInfo p) =>
        Shown(p) && !(p.ReflectedType is { } type && HiddenIn(type) is { } names && names.Contains(Naming.CamelCase(p.Name)));

    /// <summary>Whether this caller may read <paramref name="p"/> of an object that is really a <paramref name="real"/>:
    /// its own class counts too, not only the one the list or the property declares.</summary>
    internal static bool MayReadIn(Type real, PropertyInfo p) => MayRead(p) && (p.ReflectedType == real || MayRead(In(real, p)));

    /// <summary><paramref name="p"/> as the property of <paramref name="real"/>.</summary>
    private static PropertyInfo In(Type real, PropertyInfo p) =>
        real.GetProperties(BindingFlags.Public | BindingFlags.Instance).FirstOrDefault(x => x.Name == p.Name) ?? p;

    /// <summary>What the class itself says of reading the property.</summary>
    internal static bool Shown(PropertyInfo p) => ActionGuard.Authorized(p.Find<EyesOnlyAttribute>());

    /// <summary>Whether a definition file of its class hides the property from the caller.</summary>
    internal static bool HiddenByAFile(PropertyInfo p) => Says(p, ShutOf, hides: true);

    /// <summary>Whether a definition file of its class lets the caller see the property and not change it.</summary>
    internal static bool Locked(PropertyInfo p) => Says(p, ShutOf, hides: false);

    private static bool Says(PropertyInfo p, AsyncLocal<Dictionary<Type, Dictionary<string, bool>>?> of, bool hides)
    {
        if (p.ReflectedType is not { } type) return false;
        Elsewhere.Value?.Invoke(type);
        return of.Value?.GetValueOrDefault(type)?.TryGetValue(Naming.CamelCase(p.Name), out var hidden) == true && hidden == hides;
    }

    /// <summary>What the files of <paramref name="type"/> hide or lock of something inside one of its objects
    /// (<c>address-street</c>), by its path.</summary>
    internal static List<string> ShutWithin(Type type)
    {
        Elsewhere.Value?.Invoke(type);
        return ShutOf.Value?.GetValueOrDefault(type)?.Keys.Where(k => k.Contains('-')).ToList() ?? [];
    }

    /// <summary>Per class, what its definition files keep the caller from changing, and whether they hide it too.
    /// Not what a page hides because of where it took it from: that is the server's to say, not the caller's.</summary>
    private static readonly AsyncLocal<Dictionary<Type, Dictionary<string, bool>>?> ShutOf = new();

    /// <summary>The names of <paramref name="type"/> a definition file hides from the caller, or locks for them, for
    /// the rest of the request.</summary>
    internal static void Shut(Type type, IEnumerable<string> hidden, IEnumerable<string> locked)
    {
        List<string> names = [.. hidden];
        if (names.Count > 0) Hide(type, names);
        var shut = ShutOf.Value ??= [];
        if (!shut.TryGetValue(type, out var already)) shut[type] = already = [];
        foreach (var name in locked) already.TryAdd(name, false);
        foreach (var name in names) already[name] = true;
    }

    /// <summary>What the files of <paramref name="inherited"/> keep from the caller, they keep of the
    /// <paramref name="type"/> that is one too.</summary>
    internal static void Inherit(Type type, Type inherited)
    {
        Elsewhere.Value?.Invoke(inherited);
        if (ShutOf.Value?.GetValueOrDefault(inherited) is { Count: > 0 } kept)
            Shut(type, kept.Where(e => e.Value).Select(e => e.Key).ToList(), kept.Where(e => !e.Value).Select(e => e.Key).ToList());
    }

    /// <summary>Per class, the names hidden from the caller for this request although the class says nothing:
    /// the page that holds it took their value from something they may not read (<see cref="ScopeSeals"/>), or the
    /// YAML layout it is drawn with hides them.</summary>
    private static readonly AsyncLocal<Dictionary<Type, HashSet<string>>?> HiddenOf = new();

    /// <summary>A request begins: nothing is hidden yet but by the classes.</summary>
    internal static void Begin()
    {
        HiddenOf.Value = [];
        ShutOf.Value = [];
        Elsewhere.Value = null;
    }

    /// <summary>What the YAML of a class keeps from the caller where another page shows it: asked for once per class
    /// and request, the first time one of its properties is.</summary>
    internal static readonly AsyncLocal<Action<Type>?> Elsewhere = new();

    /// <summary>The names of <paramref name="type"/> hidden from the caller for this request.</summary>
    private static HashSet<string>? HiddenIn(Type type)
    {
        Elsewhere.Value?.Invoke(type);
        return HiddenOf.Value?.GetValueOrDefault(type);
    }

    /// <summary>Hides <paramref name="names"/> of <paramref name="type"/> for the rest of the request.</summary>
    internal static void Hide(Type type, IEnumerable<string> names)
    {
        var hidden = HiddenOf.Value ??= [];
        if (!hidden.TryGetValue(type, out var already)) hidden[type] = already = [];
        already.UnionWith(names);
    }

    /// <summary>Takes out of <paramref name="state"/>, the one of a <paramref name="type"/>, what is hidden in it for
    /// this request by a name of its own (a layout's <c>address-street</c>).</summary>
    internal static void WithoutHidden(Type type, Dictionary<string, object?> state)
    {
        if (HiddenIn(type) is not { } names) return;
        foreach (var name in names)
        {
            state.Remove(name);
            // and inside the object it is of, when that travels whole
            var at = name.IndexOf('-');
            if (at > 0 && state.GetValueOrDefault(name[..at]) is { } inner && Of(inner) is Dictionary<string, object?> fields)
            {
                Without(fields, name[(at + 1)..]);
                state[name[..at]] = fields;
            }
        }

        static void Without(Dictionary<string, object?> fields, string path)
        {
            fields.Remove(path);
            var at = path.IndexOf('-');
            if (at > 0 && fields.GetValueOrDefault(path[..at]) is Dictionary<string, object?> inner) Without(inner, path[(at + 1)..]);
        }
    }

    private static object? Of(object? value, int depth, HashSet<object> path, bool numbered = false)
    {
        if (value is null) return value;
        var type = value.GetType();
        if (IsScalar(type)) return value;
        if (depth > MaxDepth) return null; // a structure no screen draws
        if (!path.Add(value)) return null; // a cycle: the object is already on the way down
        try
        {
            switch (value)
            {
                case IDictionary map:
                {
                    var copy = new Dictionary<string, object?>();
                    foreach (DictionaryEntry e in map)
                        if (SyncHandler.Said(e.Key) is { } key) // one that hides something names no entry
                            copy[key] = Of(e.Value, depth + 1, path, numbered);
                    return copy;
                }
                case IEnumerable items:
                {
                    var rows = items.Cast<object?>().Select(i => Of(i, depth + 1, path, numbered)).ToList();
                    if (numbered)
                        for (var i = 0; i < rows.Count; i++)
                            if (rows[i] is Dictionary<string, object?> row) row["_rowNumber"] = i;
                    return rows;
                }
                default:
                {
                    var copy = new Dictionary<string, object?>();
                    foreach (var p in Readable(type))
                        copy[NameOf(p)] = Of(p.GetValue(value), depth + 1, path, numbered);
                    return copy;
                }
            }
        }
        finally { path.Remove(value); }
    }

    /// <summary>The public instance properties the serializer would write, minus the hidden ones.</summary>
    private static IEnumerable<PropertyInfo> Readable(Type type) =>
        type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.CanRead && p.GetIndexParameters().Length == 0
                        && p.GetCustomAttribute<JsonIgnoreAttribute>() is not { Condition: JsonIgnoreCondition.Always }
                        && MayRead(p));

    /// <summary>The wire name of a property: its [JsonPropertyName], else camelCase (the web wire).</summary>
    private static string NameOf(PropertyInfo p) =>
        p.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name ?? Naming.CamelCase(p.Name);

    private static bool IsScalar(Type t) =>
        t.IsPrimitive || t.IsEnum || t == typeof(string) || t == typeof(decimal) || t == typeof(DateTime)
        || t == typeof(DateTimeOffset) || t == typeof(DateOnly) || t == typeof(TimeOnly) || t == typeof(TimeSpan)
        || t == typeof(Guid) || t == typeof(System.Text.Json.JsonElement) || t == typeof(System.Numerics.BigInteger);

    /// <summary>The element (and, for a map, value) types of a generic collection type.</summary>
    internal static IEnumerable<Type> ElementTypes(Type t)
    {
        if (t.IsArray) return [t.GetElementType()!];
        var dictionary = t.GetInterfaces().Append(t)
            .FirstOrDefault(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IDictionary<,>));
        if (dictionary is not null) return [dictionary.GetGenericArguments()[1]];
        var enumerable = t.GetInterfaces().Append(t)
            .FirstOrDefault(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IEnumerable<>));
        return enumerable is not null ? [enumerable.GetGenericArguments()[0]] : [];
    }
}
