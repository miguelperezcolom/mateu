using Microsoft.Extensions.Logging;
using System.ComponentModel.DataAnnotations;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// Wire state: binding componentState onto a view and coercing values (Java: Hydrater, FieldValueConverter, TypeCoercionHelper).
internal sealed partial class SyncHandler
{
    private static object? GetState(Dictionary<string, object?>? state, string key)
        => state is not null && state.TryGetValue(key, out var v) ? v : null;

    /// <summary>The id inside the calendar's <c>_clickedEvent</c> action parameter — a map
    /// {id, title, date, color} the frontend sends with every "openCalendarEvent" dispatch
    /// (mirrors Java reading httpRequest.runActionRq().parameters().get("_clickedEvent") as a Map).</summary>
    private static string? ClickedEventId(RunActionRqDto rq) => GetState(rq.Parameters, "_clickedEvent") switch
    {
        JsonElement { ValueKind: JsonValueKind.Object } el =>
            el.TryGetProperty("id", out var id) ? StateString(id) : null,
        IDictionary<string, object?> map => StateString(map.TryGetValue("id", out var id) ? id : null),
        _ => null,
    };

    private static int ToInt(object? v, int fallback)
    {
        if (v is null) return fallback;
        if (v is System.Text.Json.JsonElement je)
            return je.ValueKind == System.Text.Json.JsonValueKind.Number && je.TryGetInt32(out var n) ? n : fallback;
        return int.TryParse(v.ToString(), out var m) ? m : fallback;
    }

    private static string? StateString(object? raw) => raw switch
    {
        null => null,
        JsonElement { ValueKind: JsonValueKind.String } el => el.GetString(),
        JsonElement { ValueKind: JsonValueKind.Number } el => el.GetRawText(),
        JsonElement { ValueKind: JsonValueKind.True } => "true",
        JsonElement { ValueKind: JsonValueKind.False } => "false",
        JsonElement { ValueKind: JsonValueKind.Null or JsonValueKind.Undefined } => null,
        _ => raw.ToString(),
    };

    private static string? SearchText(RunActionRqDto rq) =>
        rq.ComponentState.TryGetValue("searchText", out var v) && v is JsonElement { ValueKind: JsonValueKind.String } el
            ? el.GetString()
            : null;

    private static object? CellValue(object? value) => value switch
    {
        null => null,
        DateOnly d => d.ToString("yyyy-MM-dd"),
        // a date-time cell travels whole, as Java's Jackson writes a LocalDateTime
        DateTime dt => dt.ToString("yyyy-MM-ddTHH:mm:ss", System.Globalization.CultureInfo.InvariantCulture),
        Enum e => e.ToString(),
        _ => value,
    };

    /// <summary>Binds the request's state to <paramref name="instance"/>: through <see cref="PageScope.Bind"/>,
    /// where what a page says its lists are about is decided. <paramref name="record"/>,
    /// <paramref name="fixedScope"/>: see there. <paramref name="creating"/>: it is what a save stores, a new record or
    /// one there is.</summary>
    private static void BindState(object instance, IDictionary<string, object?> state, bool record = false,
        IReadOnlyDictionary<string, object?>? fixedScope = null, bool? creating = null)
    {
        var (before, saved, chosen) = (BindsPage.Value, Creating.Value, Chosen.Value);
        (BindsPage.Value, Creating.Value, Chosen.Value) = (!record, creating, false);
        try { PageScope.Bind(StateWriter, instance, state, record, fixedScope); }
        finally { (BindsPage.Value, Creating.Value, Chosen.Value) = (before, saved, chosen); }
    }

    private static readonly PageScope.Writer StateWriter = new(BindStateValues, Hydrated);

    /// <summary>The values and the hooks of an object NESTED in the one <see cref="BindState"/> binds.</summary>
    private static void BindInner(object instance, IDictionary<string, object?> state, IReadOnlySet<string>? shut = null)
    {
        BindValues(instance, state, shut);
        Hydrated(instance);
    }

    private static void Hydrated(object instance)
    {
        // the view's own hooks, once its state is bound: Hydrate() first (derive/load more data),
        // then OnHydrated() (Java's Hydratable.hydrate, then PostHydrationHandler.onHydrated)
        if (instance is IHydratable hydratable) hydratable.Hydrate();
        if (instance is IPostHydrationHandler postHydration) postHydration.OnHydrated();
    }

    private static void BindStateValues(object instance, IDictionary<string, object?> state) => BindValues(instance, state, null);

    /// <summary><paramref name="shut"/>: what whoever holds the object keeps from the caller in it, by its keys.</summary>
    private static void BindValues(object instance, IDictionary<string, object?> state, IReadOnlySet<string>? shut)
    {
        // A view drawing its own tree may reference business components (components.yaml): the
        // fields they hide or lock for the caller are not writable either. STRICT: every restricted
        // composition of the app counts, whatever the view drew before (it may draw one only in some
        // state) — the same rule a YAML layout follows in GuardYamlAccess.
        if (instance is IComponentTreeSupplier)
            state = MateuCatalogs.WithoutLocked(instance.GetType().FullName ?? instance.GetType().Name, state, MateuCatalogs.AppWideLockedBy());
        state = RowEditing.WithoutBlankRows(instance.GetType(), state);
        // what the server itself put in the state (the address, a seal) is written whatever a file says of it
        var put = PageScope.PutIn(instance);
        List<string> within = PageScope.Current is { ServerSays: true } ? [] : [.. ReadableValues.ShutWithin(instance.GetType()), .. shut ?? new HashSet<string>()];
        var chosen = Chosen.Value;
        foreach (var p in ReflectionMapper.EditableProperties(instance.GetType()))
        {
            if (RowButtons.Is(p)) continue; // the server's, never the request's
            Chosen.Value = chosen || p.Find<LookupAttribute>() is not null;
            // A list (or a routed view) the page embeds is an island: the page says what it is about, and
            // the island posts its own requests — nothing of it comes from the page's.
            if (ReflectionMapper.IsOrchestratorType(p.PropertyType) || ReflectionMapper.IsEmbeddedView(p.PropertyType)
                || p.GetCustomAttribute<SubresourceAttribute>(true) is not null) continue;
            // Mass-assignment guard: a field hidden ([EyesOnly]) or locked ([ReadOnlyUnless]) for
            // this caller is never written from the wire — it keeps its server-side value.
            var key = Naming.CamelCase(p.Name);
            if (!ActionGuard.MayWrite(p) && !(put.Contains(key) && ActionGuard.Opened(p))) continue;
            if (shut?.Contains(key) == true) continue;
            var inner = within.Where(k => k.StartsWith(key + "-", StringComparison.Ordinal)).Select(k => k[(key.Length + 1)..]).ToHashSet();
            // A nested data object: rebuilt from its nested map overlaid with the flattened
            // <field>-<key> entries (the flattened ones win), recursively, on the instance the
            // property already holds (Java's Hydrater over FormViewSerializer's state).
            if (ReflectionMapper.IsNestedFormPropertyType(p))
            {
                Chosen.Value = chosen;
                BindNested(instance, p, key, state, inner);
                continue;
            }
            if (!state.TryGetValue(key, out var raw)) continue;
            // a cleared number commits null, which arrives as no object at all
            raw ??= JsonNull;
            if ((Keeps(p, instance) || p.CanRead && OfOtherClass(p.PropertyType, p.GetValue(instance)) || RowsOfNoClass(p.PropertyType, raw))
                && raw is JsonElement { ValueKind: JsonValueKind.Array or JsonValueKind.Object } whole)
            {
                if (Laid(whole, p.PropertyType, p.GetValue(instance), p, inner) is { } laid) p.SetValue(instance, laid);
                continue;
            }
            if (ReflectionMapper.GridRowType(p) is { } rowType
                // one by one as well when the cells are the form's own inputs: a single one cleared or
                // half typed would otherwise keep the whole list from being read
                && RowEditing.InPlace(p) && rowType.GetConstructor(Type.EmptyTypes) is not null
                && raw is JsonElement { ValueKind: JsonValueKind.Array } rows
                && Laid(rows, p.PropertyType, p.GetValue(instance), p, inner) is { } bound)
            {
                p.SetValue(instance, bound);
                continue;
            }
            // a multilingual field read back from a listing row arrives as the text its cell showed
            if (MultilingualSupport.Current.FromCell(p, raw) is { } texts)
            {
                p.SetValue(instance, texts);
                continue;
            }
            if (IsCleared(raw, p.PropertyType))
            {
                // an object with something this user may not change is not theirs to take away
                if (p.GetValue(instance) is { } kept and not System.Collections.IEnumerable && Keeps(p, instance)) continue;
                // A cleared input clears the property (Java's FieldValueConverter): keeping the
                // initializer made the screen (empty) and the server disagree. A non-nullable
                // value type cannot hold an absence, so it gets its default.
                p.SetValue(instance, p.PropertyType.IsValueType && Nullable.GetUnderlyingType(p.PropertyType) is null
                    ? Activator.CreateInstance(p.PropertyType)
                    : null);
                continue;
            }
            var value = ConvertValue(ReflectionMapper.GridRowType(p) is { } of ? WithEnumsAsStored(raw, of) : raw, p.PropertyType);
            if (value is not null) p.SetValue(instance, value);
        }
    }

    private static readonly MethodInfo MemberwiseCloneMethod =
        typeof(object).GetMethod("MemberwiseClone", BindingFlags.Instance | BindingFlags.NonPublic)!;

    /// <summary>A shallow copy the binding writes into, never the object itself (it may be shared). Of one a
    /// persistence library made to load it later, a plain one of its class.</summary>
    private static object Copy(object value) =>
        ClassOf(value) is var type && type != value.GetType() && type.GetConstructor(Type.EmptyTypes) is not null
            ? CopyOf(value, type) : MemberwiseCloneMethod.Invoke(value, null)!;

    private static void BindNested(object instance, PropertyInfo p, string key, IDictionary<string, object?> state,
        IReadOnlySet<string> shut)
    {
        var prefix = key + "-";
        var flattened = state.Where(kv => kv.Key.StartsWith(prefix, StringComparison.Ordinal) && kv.Key.Length > prefix.Length)
            .ToDictionary(kv => kv.Key[prefix.Length..], kv => kv.Value);
        var nested = state.TryGetValue(key, out var raw) ? AsStateMap(raw) : null;
        if (Creating.Value is not null && state.ContainsKey(key) && PageScope.Canonical(raw) == "" && p.GetValue(instance) is { } gone)
        {
            // Taken away: the fields of its form, beside it, still say what there was.
            if (flattened.All(kv => PageScope.Canonical(kv.Value) is var text && (text == "" || text == Drawn(gone, kv.Key))))
            {
                p.SetValue(instance, null);
                return;
            }
        }
        if (nested is null && flattened.Count == 0) return;
        var taken = nested is null && state.ContainsKey(key) && PageScope.Canonical(raw) == "";
        if (Creating.Value is not null && (nested is not null || taken))
        {
            // in a save, what there is says what the form was drawn with: of the two ways, the one that was changed counts
            var drawn = p.GetValue(instance) ?? Made(p.PropertyType);
            flattened = flattened.Where(kv => PageScope.Canonical(kv.Value) != Drawn(drawn, kv.Key)).ToDictionary();
        }
        if (Another(p, p.GetValue(instance), nested, flattened, taken) && Made(p.PropertyType) is { } another)
        {
            if (Creating.Value is not null && p.GetValue(instance) is { } one && KeepsFromThem(p.PropertyType, one))
                throw Half(p);
            if (InPart(p, p.GetValue(instance), (nested?.Keys ?? Enumerable.Empty<string>()).Concat(flattened.Keys).ToList()))
                throw new UserFacingException($"{ReflectionMapper.NameFor(p)} can't be changed with only part of its fields: send the whole object.");
            if (Creating.Value is null && EntityIds.PropertyOf(another.GetType()) is { } other && Naming.CamelCase(other.Name) is var itsId
                && IdText(other, nested?.GetValueOrDefault(itsId)) is var inside && !Blank(inside) && p.GetValue(instance) is { } before
                && IdText(other, flattened.GetValueOrDefault(itsId)) is var typed && (Blank(typed) || typed == IdText(other, other.GetValue(before))))
                // the object that came is what was changed: beside it, only what no longer says what there was
                flattened = flattened.Where(kv => PageScope.Canonical(kv.Value) is var text && text != "" && text != Drawn(before, kv.Key) && kv.Key != itsId).ToDictionary();
            if (EntityIds.PropertyOf(another.GetType()) is { } its && flattened.TryGetValue(Naming.CamelCase(its.Name), out var blank) && Blank(PageScope.Canonical(blank)))
                flattened.Remove(Naming.CamelCase(its.Name)); // the object says which one it is: a blank beside it takes no id away
            var chosen = Chosen.Value;
            Chosen.Value = true;
            try
            {
                if (nested is not null) BindInner(another, nested, shut);
                if (flattened.Count > 0) BindInner(another, flattened, shut);
            }
            finally { Chosen.Value = chosen; }
            p.SetValue(instance, another);
            return;
        }
        // bound into a copy the instance then owns: the object it holds may be shared (a static
        // default, the stored row a grid row was laid over) — binding into it wrote one caller's
        // values for every other (GA review 2, D8 / Python Y6). Each level copies its own.
        var held = p.GetValue(instance);
        if (Creating.Value is not true && held is not null && EntityIds.PropertyOf(held.GetType()) is { } own && IdText(own, own.GetValue(held)) is var now && !Blank(now))
        {
            // the one there is, with the id it has: neither another way of writing it nor a blank takes it away. Where nothing says
            // it is a record of its own, and nothing of it is kept from the caller, its id can be cleared as any other field
            var name = Naming.CamelCase(own.Name);
            var beside = flattened.TryGetValue(name, out var sent);
            if ((beside || nested?.TryGetValue(name, out sent) == true) && IdText(own, sent) is var text && (text == now || (Blank(text)
                && (KeepsFromThem(p.PropertyType, held) || (Creating.Value is false && (!beside || IsARecord(p, own)))))))
            {
                nested?.Remove(name);
                flattened.Remove(name);
            }
        }
        var target = held is not null ? Copy(held) : Activator.CreateInstance(p.PropertyType)!;
        shut = shut.Concat(FixedIn(target.GetType(), held is null, inForm: true)).ToHashSet();
        if (nested is not null) BindInner(target, nested, shut);
        if (flattened.Count > 0) BindInner(target, flattened, shut);
        p.SetValue(instance, target);
    }

    /// <summary>What the form of the object was drawn with for one of its fields, or of the objects inside it, to compare it with what comes.</summary>
    private static string Drawn(object? held, string key)
    {
        foreach (var name in key.Split('-'))
            held = held is null ? null : ReflectionMapper.EditableProperties(held.GetType()).FirstOrDefault(x => Naming.CamelCase(x.Name) == name)?.GetValue(held);
        return PageScope.Canonical(held);
    }

    /// <summary>Whether something says that the object of a property is a record of its own, that others may have too.</summary>
    private static bool IsARecord(PropertyInfo p, PropertyInfo id) =>
        p.Find<LookupAttribute>() is not null || id.Find<IdAttribute>() is not null || id.Find<GeneratedValueAttribute>() is not null;

    private static bool Blank(string id) => id is "" or "0";

    /// <summary>An id as one text, once it is of its property's type: <c>" 1"</c> is 1 for a number, and <c>1.0</c> is not
    /// <c>"1"</c> for a text.</summary>
    private static string IdText(PropertyInfo id, object? value)
    {
        var text = PageScope.Canonical(value);
        var type = Nullable.GetUnderlyingType(id.PropertyType) ?? id.PropertyType;
        if (type == typeof(string)) return value is JsonElement { ValueKind: JsonValueKind.Number } number ? number.GetRawText() : text;
        if (type == typeof(Guid)) return Guid.TryParse(text, out var guid) ? guid.ToString() : text;
        return type.IsPrimitive && type != typeof(bool) || type == typeof(decimal)
            ? decimal.TryParse(text, System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var plain) ? PageScope.Canonical(plain) : text
            : text;
    }

    /// <summary>Whether the record that is being edited has an object there: one that says which it is, or anything of its own.</summary>
    private static bool IsThere(object? held, PropertyInfo id)
    {
        if (held is null || Creating.Value is not false) return false;
        var fresh = Made(held.GetType());
        return ReflectionMapper.EditableProperties(held.GetType()).Any(x => (x.Name == id.Name || Theirs(x)) && PageScope.Canonical(x.GetValue(held)) is var text
            && text != "" && !(x.Name == id.Name && text == "0") && (x.Name == id.Name || text != PageScope.Canonical(fresh is null ? null : x.GetValue(fresh))));
    }

    /// <summary>Whether what came in the place of an object that is no record of its own leaves out something that one has and
    /// the caller can see and edit: to save it would empty it, and nobody asked for that. A record may say only its id.</summary>
    private static bool InPart(PropertyInfo p, object? held, IReadOnlyCollection<string> sent)
    {
        if (held is null || EntityIds.PropertyOf(held.GetType()) is not { } id || IsARecord(p, id) || !IsThere(held, id)) return false;
        return ReflectionMapper.EditableProperties(held.GetType()).Any(x => x.Name != id.Name && Own(x) && PageScope.Canonical(x.GetValue(held)) != ""
            && Naming.CamelCase(x.Name) is var name && !sent.Any(key => key == name || key.StartsWith(name + "-", StringComparison.Ordinal)));
    }

    private static UserFacingException Half(PropertyInfo p) =>
        new($"{ReflectionMapper.NameFor(p)} can't be changed here, because it has data that you can't see.");

    /// <summary>Whether what a request says of the ONE object a property holds is another one, chosen by its id: it is
    /// another object, and comes whole, with nothing of the one before.</summary>
    private static bool Another(PropertyInfo p, object? held, IDictionary<string, object?>? nested, IDictionary<string, object?> flattened,
        bool taken)
    {
        if (EntityIds.PropertyOf(held?.GetType() ?? p.PropertyType) is not { } id) return false;
        var name = Naming.CamelCase(id.Name);
        var now = held is null ? "" : IdText(id, id.GetValue(held));
        var typed = IdText(id, flattened.TryGetValue(name, out var own) ? own : null);
        // an object that does not say which it is, is the one there was
        var had = nested?.TryGetValue(name, out var sent) == true && !Blank(IdText(id, sent)) ? IdText(id, sent) : now;
        // the form of the one there was says another id, and all the rest it shows is still of the one before
        if (Creating.Value is not null && !Blank(typed) && typed != now && typed != had && (!Blank(had) || IsThere(held, id)))
        {
            // nothing says it is a record of its own: its id is one more field of the record that has it (a passport's number)
            if (!IsARecord(p, id))
            {
                if (held is not null && KeepsFromThem(p.PropertyType, held)) throw Half(p);
                // taken away, and another in its place: nothing of the one before is part of it
                return taken;
            }
            throw new UserFacingException($"{ReflectionMapper.NameFor(p)} can't be changed by its id alone: what the form shows of it is of another one.");
        }
        // of the two ways, the one that says another; where both do, the one beside
        var (beside, inside) = (typed, IdText(id, nested?.TryGetValue(name, out var its) == true ? its : null));
        var said = Blank(beside) || (beside == now && !Blank(inside)) ? inside : beside;
        // a page is made anew on each request: what it has before it is bound may have no id yet
        return !Blank(said) && said != now && (Creating.Value is not null || !Blank(now));
    }

    /// <summary>A wire value that is a JSON object (or an already-built map) as a state map; else null.</summary>
    internal static Dictionary<string, object?>? AsStateMap(object? raw) => raw switch
    {
        JsonElement { ValueKind: JsonValueKind.Object } el =>
            el.EnumerateObject().ToDictionary(x => x.Name, x => (object?)x.Value),
        IDictionary<string, object?> map => new Dictionary<string, object?>(map),
        _ => null,
    };

    /// <summary>A null, or a blank string aimed at a non-text property: the user cleared it.</summary>
    private static readonly JsonElement JsonNull = JsonSerializer.SerializeToElement<object?>(null);

    private static bool IsCleared(object raw, Type target) =>
        raw is JsonElement { ValueKind: JsonValueKind.Null }
        || (raw is JsonElement { ValueKind: JsonValueKind.String } el && target != typeof(string)
            && string.IsNullOrWhiteSpace(el.GetString()));

    /// <summary>A text-typed number or boolean. A number reads as JSON writes one — a sign, digits,
    /// a decimal POINT, an exponent — and nothing else: Convert.ChangeType also took group
    /// separators, so "1,5" (one and a half, typed with a decimal comma) was saved as 15. Java's
    /// <c>new BigDecimal("1,5")</c> refuses it, and so do Python and TypeScript.</summary>
    private static object ParseText(string text, Type target)
    {
        var invariant = System.Globalization.CultureInfo.InvariantCulture;
        const System.Globalization.NumberStyles real = System.Globalization.NumberStyles.Float;
        const System.Globalization.NumberStyles whole = System.Globalization.NumberStyles.AllowLeadingSign;
        if (target == typeof(decimal)) return decimal.Parse(text, real, invariant);
        if (target == typeof(double)) return double.Parse(text, real, invariant);
        if (target == typeof(float)) return float.Parse(text, real, invariant);
        if (target == typeof(int)) return int.Parse(text, whole, invariant);
        if (target == typeof(long)) return long.Parse(text, whole, invariant);
        return bool.Parse(text);
    }

    private static readonly JsonSerializerOptions EnumsByName = new(JsonSerializerDefaults.Web)
    {
        Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() },
    };

    /// <summary>An enum by the NAME of one of its members, as the wire writes it. Enum.Parse also
    /// reads a number — any number, "99" for an enum of three members — and a comma-separated
    /// list, OR-ed together: a value the enum does not have, bound into the view. Java's
    /// <c>Enum.valueOf</c> and Python refuse both.</summary>
    private static object ParseEnum(string text, Type target)
    {
        var name = text.Trim();
        if (name.Length == 0 || !(char.IsLetter(name[0]) || name[0] == '_') || name.Contains(',')
            || !Enum.TryParse(target, name, ignoreCase: true, out var value) || !Enum.IsDefined(target, value!))
            throw new FormatException($"'{text}' is not a member of {target.Name}");
        return value!;
    }

    internal static object? ConvertValue(object raw, Type target)
    {
        target = Nullable.GetUnderlyingType(target) ?? target;
        // a path parameter is text, whatever the property it fills
        if (raw is string text && target != typeof(string)) raw = JsonSerializer.SerializeToElement(text);
        if (raw is not JsonElement el) return raw;
        // A cleared non-text field (null / "") is not a conversion failure: nothing to bind.
        if (target != typeof(string)
            && (el.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined
                || (el.ValueKind == JsonValueKind.String && string.IsNullOrEmpty(el.GetString()))))
            return null;
        try
        {
            if (el.ValueKind is JsonValueKind.Null) return null;
            if (target == typeof(string)) return el.ValueKind == JsonValueKind.String ? el.GetString() : el.ToString();
            // The web number field's value is a STRING ("77"): a text-typed number is still a
            // number (Java's FieldValueConverter parses it). Read with GetDouble, it threw and the
            // edited value silently never saved.
            if (el.ValueKind == JsonValueKind.String && (target == typeof(bool) || target == typeof(int)
                    || target == typeof(long) || target == typeof(double) || target == typeof(decimal)
                    || target == typeof(float)))
                return ParseText(el.GetString()!.Trim(), target);
            if (target == typeof(bool)) return el.GetBoolean();
            if (target == typeof(int)) return el.GetInt32();
            if (target == typeof(long)) return el.GetInt64();
            if (target == typeof(double)) return el.GetDouble();
            if (target == typeof(decimal)) return el.GetDecimal();
            if (target == typeof(DateOnly)) return DateOnly.Parse(el.GetString() ?? "");
            if (target == typeof(DateTime) || target == typeof(DateTimeOffset) || target == typeof(TimeOnly)
                || target == typeof(System.Numerics.BigInteger))
                return TemporalWire.Parse(el.ValueKind == JsonValueKind.String ? el.GetString()! : el.GetRawText(), target);
            if (target.IsEnum) return ParseEnum(el.GetString() ?? "", target);
            // a list or set of enum constants travels by their names
            if (ReflectionMapper.ElementEnum(target) is not null) return el.Deserialize(target, EnumsByName);
            // Complex values (grid row lists…) arrive with camelCase keys — bind them as the web wire.
            return el.Deserialize(target, WebJson);
        }
        catch (Exception e)
        {
            // An unconvertible wire value leaves the property at its server-side value; logged so a
            // field that "never saves" can be traced to the value the client actually sent.
            MateuLogging.For("Mateu.State").LogWarning("Wire value {Value} could not be converted to {Type}: {Error}",
                raw, target.Name, e.Message);
            return null;
        }
    }
}
