using System.Collections;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Json;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

internal sealed partial class SyncHandler
{
    /// <summary>The refusal when the rows of a list say too little to know which stored one each is.</summary>
    internal static string RowsUnclear(string list) =>
        $"The rows of {list} can't be told apart. Reload the page and change them one at a time.";

    /// <summary>Whether the value of <paramref name="p"/> holds, at any depth, something this caller may not read or
    /// change: said by the class it declares, or by the real one of what <paramref name="instance"/> has there. Such a
    /// value is laid over the server's, object by object, and never taken whole from the request.</summary>
    internal static bool Keeps(PropertyInfo p, object instance)
    {
        if (PageScope.Current is { ServerSays: true }) return false;
        if (Holds(p.PropertyType, [])) return true;
        return p.CanRead && !IsPlain(p.PropertyType) && HoldsNow(p.GetValue(instance), new HashSet<object>(ReferenceEqualityComparer.Instance), []);
    }

    /// <summary>The same of a value there is, only what this caller may not read or change.</summary>
    private static bool KeepsFromThem(Type declared, object held) => PageScope.Current is not { ServerSays: true }
        && (Holds(declared, [], FromThem) || HoldsNow(held, new HashSet<object>(ReferenceEqualityComparer.Instance), [], FromThem));

    /// <summary>Whether a value holds, at any depth, something the caller may not read or change.</summary>
    internal static bool Keeps(object? value) =>
        PageScope.Current is not { ServerSays: true } && HoldsNow(value, new HashSet<object>(ReferenceEqualityComparer.Instance), []);

    /// <summary>The class an object is of: not the one a persistence library made of it to load it later.</summary>
    internal static Type ClassOf(object value)
    {
        var type = value.GetType();
        while (type.Assembly.IsDynamic && type.BaseType is { } above && above != typeof(object)) type = above;
        return type;
    }

    /// <summary>Whether something the server has there, at any depth, is of another class than the one it is declared
    /// as (a subclass): a request cannot say which, nor what is only of it.</summary>
    internal static bool OfOtherClass(Type declared, object? value) =>
        PageScope.Current is not { ServerSays: true } && OfOtherClass(declared, value, new HashSet<object>(ReferenceEqualityComparer.Instance));

    private static bool OfOtherClass(Type declared, object? value, HashSet<object> seen)
    {
        if (value is null || IsPlain(value.GetType()) || !seen.Add(value)) return false;
        if (value is IDictionary or IEnumerable)
        {
            var element = ReadableValues.ElementTypes(declared).LastOrDefault() ?? typeof(object);
            return (value is IDictionary map ? map.Values : (IEnumerable)value).Cast<object?>().Any(v => OfOtherClass(element, v, seen));
        }
        var type = ClassOf(value);
        return type != (Nullable.GetUnderlyingType(declared) ?? declared)
               || ReflectionMapper.EditableProperties(type).Any(p => p.CanRead && !IsPlain(p.PropertyType) && OfOtherClass(p.PropertyType, p.GetValue(value), seen));
    }

    private static bool IsPlain(Type type)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        var ns = type.Namespace ?? "";
        return type.IsPrimitive || type.IsEnum || type == typeof(string)
               || (!typeof(IEnumerable).IsAssignableFrom(type) && (ns == "System" || ns.StartsWith("System.", StringComparison.Ordinal)))
               || typeof(IComponent).IsAssignableFrom(type) || typeof(Delegate).IsAssignableFrom(type);
    }

    /// <summary>A text, a number, or something as it was sent: it has nothing of its own to lay anything over.</summary>
    private static bool IsValue(object value) => value is System.Text.Json.Nodes.JsonNode
        || (IsPlain(value.GetType()) && !IsHolder(value.GetType()) && value is not (IComponent or Delegate));

    /// <summary>What the platform makes to hold others (a pair, a tuple, a Lazy): what is written of one is what it holds.</summary>
    private static bool IsHolder(Type type) =>
        type.IsGenericType && !typeof(Delegate).IsAssignableFrom(type) && !typeof(IComponent).IsAssignableFrom(type) && IsPlain(type)
        && Nullable.GetUnderlyingType(type) is null;

    /// <summary>The properties to judge: those a request can write or, to read, all of them.</summary>
    private static IEnumerable<PropertyInfo> Judged(Type type, bool toRead) => !toRead ? ReflectionMapper.EditableProperties(type)
        : type.GetProperties(BindingFlags.Public | BindingFlags.Instance).Where(p => p.CanRead && p.GetIndexParameters().Length == 0);

    /// <summary>Whether something of the type, at any depth, is not the caller's. With <paramref name="own"/>, which says
    /// so, it is about what they read.</summary>
    private static bool Holds(Type type, HashSet<Type> seen, Func<PropertyInfo, bool>? own = null)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        var reads = own is not null && !ReferenceEquals(own, FromThem);
        if (reads && IsHolder(type)) return type.GetGenericArguments().Any(t => Holds(t, seen, own));
        if (IsPlain(type) || !seen.Add(type)) return false;
        if (typeof(IEnumerable).IsAssignableFrom(type)) return ReadableValues.ElementTypes(type).Any(e => Holds(e, seen, own));
        return Judged(type, reads).Any(p => !(own ?? OwnAlways)(p) || Holds(p.PropertyType, seen, own));
    }

    /// <summary>What a property has now; nothing when it can't be worked out.</summary>
    private static object? In(PropertyInfo p, object value)
    {
        try { return p.GetValue(value); }
        catch (TargetInvocationException) { return null; }
    }

    private static bool HoldsNow(object? value, HashSet<object> seen, HashSet<Type> clear, Func<PropertyInfo, bool>? own = null)
    {
        if (value is null) return false;
        var type = value.GetType();
        var reads = own is not null && !ReferenceEquals(own, FromThem);
        if (reads && IsHolder(type))
        {
            if (Holds(type, [], own)) return true;
            // what is really in it; one that is not made yet (a Lazy, a Task) is not made to look
            if (value is System.Runtime.CompilerServices.ITuple tuple)
                return Enumerable.Range(0, tuple.Length).Any(i => HoldsNow(tuple[i], seen, clear, own));
            return type.GetGenericTypeDefinition() == typeof(KeyValuePair<,>)
                   && Judged(type, true).Any(p => HoldsNow(p.GetValue(value), seen, clear, own));
        }
        if (IsPlain(type) || !seen.Add(value)) return false;
        if (value is IDictionary map) return map.Keys.Cast<object?>().Concat(map.Values.Cast<object?>()).Any(v => HoldsNow(v, seen, clear, own));
        if (value is IEnumerable items) return items.Cast<object?>().Any(v => HoldsNow(v, seen, clear, own));
        if (!clear.Contains(type))
        {
            if (Holds(type, [], own)) return true;
            clear.Add(type);
        }
        return Judged(type, reads).Any(p => (!IsPlain(p.PropertyType) || (reads && IsHolder(p.PropertyType)) || p.PropertyType == typeof(object))
                                                      && HoldsNow(In(p, value), seen, clear, own));
    }

    /// <summary>The text a page writes a value as (<paramref name="plain"/>, or its ToString()). Null when something
    /// inside it, at any depth, is not for the caller to read, unless its class says its own name: what the compiler
    /// writes of a record is all its properties.</summary>
    internal static string? Said(object? value, Func<object, string?>? plain = null) =>
        value is null || (Hides(value) && !ReflectionMapper.NamesItself(value)) ? null : plain is null ? value.ToString() : plain(value);

    /// <summary>Whether there is something in <paramref name="value"/>, at any depth, this caller may not read.</summary>
    internal static bool Hides(object? value) =>
        HoldsNow(value, new HashSet<object>(ReferenceEqualityComparer.Instance), [], ReadableValues.MayRead);

    /// <summary>Whether the property is this caller's: to see and to change.</summary>
    private static bool Theirs(PropertyInfo p) => ReadableValues.MayRead(p) && ReflectionMapper.ForCurrentAudience(p) && ActionGuard.MayWrite(p);

    /// <summary>Whether no form lets anybody write the property, when it is a record that is being saved: see
    /// <see cref="ReflectionMapper.Fixed"/>. In the state of a page nothing says so: there it comes back from the browser
    /// as it was sent.</summary>
    private static bool NoForms(PropertyInfo p, bool isNew, bool byForm = true) =>
        Creating.Value is { } creating && !Chosen.Value && PageScope.Current is not { ServerSays: true }
        && ReflectionMapper.Fixed(p, p.ReflectedType ?? p.DeclaringType!, isNew || creating, byForm);

    /// <summary>The names of what no form of an object of the class writes (a new one, or one that was there).
    /// <paramref name="inForm"/>: it is drawn as part of the record's form, so one that is not there yet is in the form of
    /// an existing record.</summary>
    private static IEnumerable<string> FixedIn(Type type, bool isNew, bool inForm = false) => Creating.Value is not { } creating ? []
        : ReflectionMapper.EditableProperties(type).Where(p => NoForms(p, isNew, byForm: !(inForm && isNew && !creating))).Select(p => Naming.CamelCase(p.Name));

    /// <summary>Whether the record that is being saved is a new one: so is all it has. Null when what is bound is not to
    /// be saved.</summary>
    private static readonly AsyncLocal<bool?> Creating = new();

    /// <summary>Whether what is bound is an object chosen among others: another one is another object, and comes whole.</summary>
    private static readonly AsyncLocal<bool> Chosen = new();

    /// <summary>Whether the property of an object that was there is the caller's, and some form writes it.</summary>
    private static bool Own(PropertyInfo p) => Theirs(p) && !NoForms(p, false) && !RowButtons.Is(p);

    private static bool OwnAlways(PropertyInfo p) => Own(p) && !NoForms(p, true);

    /// <summary>Only what is kept from this caller, and not what no form writes.</summary>
    private static readonly Func<PropertyInfo, bool> FromThem = Theirs;

    /// <summary>What the request says of a value, laid over <paramref name="held"/>, the server's: an object over the
    /// object there, a map key by key, a list row by row (<see cref="Rows"/>). Null: nothing to write.</summary>
    private static object? Laid(JsonElement raw, Type declared, object? held, PropertyInfo of, IReadOnlySet<string> shut)
    {
        if (declared == typeof(object))
        {
            // nothing says of what class it is: it is what was sent, unless there is something there to say it
            if (raw.ValueKind is not (JsonValueKind.Object or JsonValueKind.Array) || held is null || IsValue(held)) return ConvertValue(raw, declared);
            if (held is IEnumerable) declared = held.GetType();
        }
        if (raw.ValueKind == JsonValueKind.Object && !typeof(IEnumerable).IsAssignableFrom(declared) && held is not IEnumerable)
        {
            var target = held is not null ? Copy(held) : Made(declared);
            if (target is null) return null;
            BindInner(target, AsStateMap(raw)!, shut.Concat(FixedIn(target.GetType(), held is null)).ToHashSet());
            return target;
        }
        if (raw.ValueKind == JsonValueKind.Object) return LaidMap(raw, declared, held, of, shut);
        if (raw.ValueKind != JsonValueKind.Array) return null;
        if (ReadableValues.ElementTypes(declared).FirstOrDefault() is not { } element) return null;
        var stored = held is IEnumerable now ? now.Cast<object?>().ToList() : [];
        var posted = raw.EnumerateArray().ToList();
        var bound = (IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(element))!;
        if (typeof(IEnumerable).IsAssignableFrom(element) || posted.Any(r => r.ValueKind == JsonValueKind.Array))
        {
            // a list in a list has nothing to be told by but its place
            if (stored.Count > 0 && posted.Count != stored.Count && (Keeps(held) || Holds(declared, []) || OfSeveralClasses(declared, held)))
            {
                if (Holds(declared, [], FromThem) || OfSeveralClasses(declared, held)
                    || HoldsNow(held, new HashSet<object>(ReferenceEqualityComparer.Instance), [], FromThem))
                {
                    if (BindsPage.Value != true) throw new UserFacingException(RowsUnclear(ReflectionMapper.NameFor(of)));
                    UnclearInAPage(element);
                }
                stored = LeftAsTheyWere(posted, stored);
            }
            for (var i = 0; i < posted.Count; i++)
                if (Laid(posted[i], element, stored.ElementAtOrDefault(i), of, shut) is { } inner) bound.Add(inner);
        }
        else
        {
            var rows = posted.Select(r => AsStateMap(r)).OfType<Dictionary<string, object?>>().ToList();
            var known = stored.OfType<object>().ToList();
            // a list that says of no class what its rows are says it with the ones there, when they are all of one
            var single = known.Select(ClassOf).Distinct().ToList() is [var only] && (element == typeof(object) || element.IsAbstract) ? only : null;
            var rowType = single ?? element;
            var own = known.Select(ClassOf).Append(rowType).Distinct().ToList();
            if (single is not null && BindsPage.Value != true && !InTheirPlaces(rows, known.Count)) throw new UserFacingException(RowsUnclear(ReflectionMapper.NameFor(of)));
            var over = Rows(rows, known, rowType, own, of);
            // a new row is of the declared class, and keeps from the caller what the ones there keep too
            var also = shut.Concat(own.SelectMany(t => ReflectionMapper.EditableProperties(t)).Where(p => !Theirs(p))
                .Select(p => Naming.CamelCase(p.Name))).ToHashSet();
            var i = -1;
            foreach (var one in posted)
            {
                // a text or a number among them, in a list of anything
                if (one.ValueKind != JsonValueKind.Object)
                {
                    if (element == typeof(object) && ConvertValue(one, element) is { } said) bound.Add(said);
                    continue;
                }
                i++;
                if (over[i] is null && rowType == typeof(object))
                {
                    if (ConvertValue(one, element) is { } sent) bound.Add(sent);
                    continue;
                }
                var row = over[i] is { } mine ? Copy(mine) : Made(rowType);
                if (row is null)
                {
                    // a new row of a class nobody can make (an interface, an abstract class): refused, not dropped
                    if (over[i] is null && BindsPage.Value != true) throw new UserFacingException(RowNotMade(ReflectionMapper.NameFor(of)));
                    continue;
                }
                BindInner(row, rows[i], (over[i] is null ? also : shut).Concat(FixedIn(row.GetType(), over[i] is null)).ToHashSet());
                bound.Add(row);
            }
        }
        if (declared.IsArray)
        {
            var array = Array.CreateInstance(element, bound.Count);
            bound.CopyTo(array, 0);
            return array;
        }
        if (declared.IsInstanceOfType(bound)) return bound;
        if (typeof(IList).IsAssignableFrom(declared) && declared.GetConstructor(Type.EmptyTypes) is not null)
        {
            var list = (IList)Activator.CreateInstance(declared)!;
            foreach (var row in bound) list.Add(row);
            return list;
        }
        // a collection that takes its rows in its constructor (a queue, a stack, a read-only list)
        if (FromRows(declared, bound) is { } made) return made;
        return NotBuilt(declared, of);
    }

    /// <summary>Whether, in a save, <paramref name="raw"/> brings rows to a list that says of no class that can be made
    /// (an interface or an abstract class): those go row by row, so that one nobody can make is refused (<see cref="Laid"/>)
    /// and not dropped with the rest of the list.</summary>
    private static bool RowsOfNoClass(Type declared, object? raw) => BindsPage.Value != true
        && raw is JsonElement { ValueKind: JsonValueKind.Array } rows && rows.EnumerateArray().Any(r => r.ValueKind == JsonValueKind.Object)
        && ReadableValues.ElementTypes(declared).FirstOrDefault() is { } element && element != typeof(object)
        && (element.IsInterface || element.IsAbstract) && !typeof(IEnumerable).IsAssignableFrom(element);

    /// <summary>The refusal when a new row can't be made: the list says of no class that can be created.</summary>
    internal static string RowNotMade(string list) =>
        $"A new row can't be added to {list}: it doesn't say which kind of row to create. Nothing was saved.";

    /// <summary>The refusal when a collection that holds something kept from the caller can't be built here.</summary>
    internal static string CannotSave(string field) =>
        $"{field} can't be saved from this page: its kind of collection can't be rebuilt here. Nothing was saved.";

    /// <summary>A collection nobody here knows how to build: refused, so that nothing is said to be saved while
    /// this one is not. In a page's own state (no save), the server's stays, as before.</summary>
    private static object? NotBuilt(Type declared, PropertyInfo of)
    {
        if (BindsPage.Value != true) throw new UserFacingException(CannotSave(ReflectionMapper.NameFor(of)));
        MateuLogging.For("Mateu.State").LogWarning(
            "{Property} not bound: {Type} holds what the caller may not change, and can't be rebuilt", of.Name, declared.Name);
        return null;
    }

    /// <summary>An instance of <paramref name="declared"/> made by the constructor that takes its rows (or, for a map,
    /// its entries), from <paramref name="rows"/>. Null when it has none.</summary>
    private static object? FromRows(Type declared, object rows)
    {
        if (declared.IsAbstract || declared.IsInterface) return null;
        foreach (var c in declared.GetConstructors())
        {
            if (c.GetParameters() is not [{ } only] || !only.ParameterType.IsInstanceOfType(rows)) continue;
            try { return c.Invoke([rows]); }
            catch (Exception) { /* the next one */ }
        }
        return null;
    }

    private static object? LaidMap(JsonElement raw, Type declared, object? held, PropertyInfo of, IReadOnlySet<string> shut)
    {
        // its keys as the type of the map reads them; its values, one by one
        IDictionary? built;
        try { built = JsonSerializer.SerializeToElement(new Dictionary<string, object?>()).Deserialize(declared, WebJson) as IDictionary; }
        catch (Exception) { built = null; }
        var generic = declared.GetInterfaces().Append(declared).FirstOrDefault(i => i.IsGenericType
            && (i.GetGenericTypeDefinition() == typeof(IDictionary<,>) || i.GetGenericTypeDefinition() == typeof(IReadOnlyDictionary<,>)))?.GetGenericArguments();
        // one that can't be written to (a read-only map): its entries are gathered in a plain one, and it is made from them
        var readOnly = built is null || built.IsReadOnly;
        if (readOnly)
        {
            if (generic is null) return NotBuilt(declared, of);
            built = (IDictionary)Activator.CreateInstance(typeof(Dictionary<,>).MakeGenericType(generic))!;
        }
        var values = generic?[1] ?? ReadableValues.ElementTypes(built!.GetType()).FirstOrDefault() ?? typeof(object);
        var keys = generic?[0] ?? typeof(string);
        var before = held as IDictionary;
        // a map that says of no class what it holds says it with what is there, when it is all of one: as a list does
        var single = (values == typeof(object) || values.IsAbstract) && before?.Values.OfType<object>().Select(ClassOf).Distinct().ToList() is [var only]
            && !IsPlain(only) && !typeof(IEnumerable).IsAssignableFrom(only) ? only : null;
        foreach (var entry in raw.EnumerateObject())
        {
            if (ConvertValue(JsonSerializer.SerializeToElement(entry.Name), keys) is not { } key) continue;
            var there = before?.Contains(key) == true ? before[key] : null;
            var value = there is null && single is not null && entry.Value.ValueKind == JsonValueKind.Object
                ? Laid(entry.Value, single, null, of, shut.Concat(ReflectionMapper.EditableProperties(single).Where(p => !Theirs(p))
                    .Select(p => Naming.CamelCase(p.Name))).ToHashSet())
                : entry.Value.ValueKind is JsonValueKind.Object or JsonValueKind.Array ? Laid(entry.Value, values, there, of, shut) ?? there
                : ConvertValue(entry.Value, values) ?? there;
            if (value is not null || !values.IsValueType || Nullable.GetUnderlyingType(values) is not null) built![key] = value;
        }
        if (!readOnly) return built;
        return FromRows(declared, built!) ?? NotBuilt(declared, of);
    }

    /// <summary>An object of the class as the server makes it. A C# <c>record</c> whose constructor asks for its values
    /// gets the ones that it declares, and nothing in the others.</summary>
    private static object? Made(Type type)
    {
        if (type.IsAbstract || type.IsInterface) return null;
        if (type.IsValueType && type.GetConstructors().Length == 0 || type.GetConstructor(Type.EmptyTypes) is not null) return Activator.CreateInstance(type);
        try
        {
            // the one that declares its values, not the one that copies another
            var made = type.GetConstructors().Where(c => c.GetParameters() is not [{ } only] || only.ParameterType != type)
                .OrderByDescending(c => c.GetParameters().Length).FirstOrDefault();
            if (made is not null)
                return made.Invoke(made.GetParameters().Select(p => p.HasDefaultValue ? p.DefaultValue
                    : p.ParameterType.IsValueType ? Activator.CreateInstance(p.ParameterType) : null).ToArray());
        }
        catch (Exception)
        {
            // it does not take nothing for an answer: what it declares outside its constructor is all there is
        }
        return RuntimeHelpers.GetUninitializedObject(type);
    }

    /// <summary>Whether what is bound is the state of a page (true) or a record, or a row, to save (false). Null when
    /// nothing is being bound.</summary>
    private static readonly AsyncLocal<bool?> BindsPage = new();
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<Type, bool> SaidUnclear = new();

    private static void UnclearInAPage(Type type)
    {
        while (typeof(IEnumerable).IsAssignableFrom(type) && ReadableValues.ElementTypes(type).FirstOrDefault() is { } inner) type = inner;
        if (SaidUnclear.TryAdd(type, true))
            ActionGuard.Warn($"A list of {type.Name} in a page says no id, and its rows can't be told apart: what the user may not change "
                + "of the ones they changed is what the class says. Give the rows a visible id. (Said once per class.)");
    }

    /// <summary>The stored list each posted one still is, when it says the same as only that one; null for the others.</summary>
    private static List<object?> LeftAsTheyWere(List<JsonElement> posted, List<object?> stored)
    {
        var said = stored.Select(one => PageScope.Canonical(ReadableValues.Of(one))).ToList();
        var asked = posted.Select(one => PageScope.Canonical((object?)one)).ToList();
        return asked.Select(text => said.Count(s => s == text) == 1 && asked.Count(s => s == text) == 1 ? stored[said.IndexOf(text)] : null).ToList();
    }

    /// <summary>Which stored row each posted one is, in a list with something the caller may not read or change,
    /// or with rows of another class than it declares; null for a new one. In this order, the same in the four
    /// backends: by an id the caller has; the ones they left as they were; the number they were drawn with, when none
    /// is missing and it contradicts nothing; the only one left at its place, or any when they all keep the same.
    /// Whatever is still unclear is refused: a wrong guess gives one row what another one hides. Rows of one class that
    /// keep nothing from the caller are never refused: one that nothing tells is a new one. Nor is the state of a page: only
    /// the rows left as they were are told then, and the others are new ones. Where the rows have an id that the caller
    /// can't see, that is all that ever tells them in a page.</summary>
    private static object?[] Rows(List<Dictionary<string, object?>> posted, List<object> stored, Type element, List<Type> types, PropertyInfo of)
    {
        var over = new object?[posted.Count];
        try
        {
            if (stored.Count > 0) TellRows(posted, stored, element, types, over);
        }
        catch (UnclearException)
        {
            // rows of one class that keep nothing from the caller are never refused: one that nothing tells is a new one
            if (types.Any(t => Holds(t, [], FromThem)) || types.Count > 1)
            {
                if (BindsPage.Value != true) throw new UserFacingException(RowsUnclear(ReflectionMapper.NameFor(of)));
                UnclearInAPage(element);
            }
            else if (!types.Any(t => Holds(t, []))) return over;
            Array.Clear(over);
            TellRows(posted, stored, element, types, over, unchanged: true);
        }
        return over;
    }

    private sealed class UnclearException : Exception;

    /// <summary>A list that says of no class what its rows are is drawn without their fields: only their place tells them,
    /// and only while all the stored ones are there. False when one is missing, or is not where it was.</summary>
    private static bool InTheirPlaces(List<Dictionary<string, object?>> posted, int stored)
    {
        bool Bare(int i) => posted[i].Keys.All(k => k.StartsWith('_')) && PageScope.Canonical(posted[i].GetValueOrDefault("_rowNumber")) is var number && (number.Length == 0 || IsNumber(number));
        bool Same(int i) => i < posted.Count && Bare(i) && PageScope.Canonical(posted[i].GetValueOrDefault("_rowNumber")) is var number && (number.Length == 0 || number == $"{i}");
        return !Enumerable.Range(0, Math.Min(posted.Count, stored)).Any(Bare) || Enumerable.Range(0, stored).All(Same);
    }

    /// <summary>Whether a row's number is one: what a row that was added has there is not.</summary>
    private static bool IsNumber(string text) => decimal.TryParse(text, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out _);

    /// <summary>Whether a list, or one of the lists in it, has a row of another class than it declares, or of several.</summary>
    private static bool OfSeveralClasses(Type declared, object? held)
    {
        while (typeof(IEnumerable).IsAssignableFrom(declared) && !IsPlain(declared) && ReadableValues.ElementTypes(declared).FirstOrDefault() is { } inner) declared = inner;
        var classes = new HashSet<Type>();
        if (declared != typeof(object)) classes.Add(declared);
        void Walk(object? one)
        {
            if (one is null || IsPlain(one.GetType())) return;
            if (one is IEnumerable items) foreach (var each in items) Walk(each);
            else classes.Add(ClassOf(one));
        }
        Walk(held);
        return classes.Count > 1;
    }

    private static void TellRows(List<Dictionary<string, object?>> posted, List<object> stored, Type element, List<Type> types, object?[] over, bool unchanged = false)
    {
        var free = new HashSet<int>(Enumerable.Range(0, stored.Count));
        void Take(int row, int one)
        {
            over[row] = stored[one];
            free.Remove(one);
        }
        Exception Unclear() => new UnclearException();

        if (EntityIds.PropertyOf(element) is { } id && types.All(t => EntityIds.PropertyOf(t) is { } own && Theirs(own)))
        {
            for (var row = 0; row < posted.Count; row++)
            {
                var wanted = IdText(id, posted[row].GetValueOrDefault(Naming.CamelCase(id.Name)));
                if (wanted.Length == 0) continue;
                var one = free.Order().Where(i => IdText(id, id.GetValue(stored[i])) == wanted).Cast<int?>().FirstOrDefault();
                if (one is { } found) Take(row, found);
            }
            return;
        }

        if (types.All(t => !Holds(t, [])) && !stored.Any(r => OfOtherClass(element, r)))
        {
            // nothing here to mix up: by its place
            for (var row = 0; row < Math.Min(posted.Count, stored.Count); row++) over[row] = stored[row];
            return;
        }

        if (BindsPage.Value == true && types.Any(t => EntityIds.PropertyOf(t) is { } own && !Theirs(own)))
        {
            // never by a number or a place, where another one may be by now: by all they see of only one of those there,
            // or of several that keep the same from them
            var shown = stored.Select(r => ReflectionMapper.GridRow(r.GetType(), r).Where(e => !e.Key.StartsWith('_')).ToDictionary(e => e.Key, e => PageScope.Canonical(e.Value))).ToList();
            for (var row = 0; row < posted.Count; row++)
            {
                var alike = Enumerable.Range(0, stored.Count).Where(i => shown[i].Keys.Any(posted[row].ContainsKey)
                    && shown[i].All(e => PageScope.Canonical(posted[row].GetValueOrDefault(e.Key)) == e.Value)).ToList();
                if (alike.Any(free.Contains) && alike.Select(i => Kept(stored[i], element)).Distinct().Count() == 1) Take(row, alike.First(free.Contains));
            }
            bool Added(int row) => PageScope.Canonical(posted[row].GetValueOrDefault("_rowNumber")) is { Length: > 0 } number && !IsNumber(number);
            if (free.Count > 0 && Enumerable.Range(0, posted.Count).Any(row => over[row] is null && !Added(row))) UnclearInAPage(element);
            return;
        }

        var numbers = new int?[posted.Count];
        var broken = false;
        var added = new bool[posted.Count];
        for (var row = 0; row < posted.Count; row++)
        {
            var text = PageScope.Canonical(posted[row].GetValueOrDefault("_rowNumber"));
            if (text.Length == 0) continue;
            if (!decimal.TryParse(text, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var number)) added[row] = true;
            else if (number < 0 || number != decimal.Truncate(number)) broken = true;
            else numbers[row] = number < int.MaxValue ? (int)number : int.MaxValue;
        }
        var said = numbers.OfType<int>().ToList();
        if (said.Where(n => n < stored.Count).GroupBy(n => n).Any(g => g.Count() > 1)) broken = true;
        if (broken)
        {
            if (!unchanged) throw Unclear();
            Array.Clear(numbers);
        }
        var counts = said.Count == stored.Count && said.All(n => n < stored.Count);

        var seen = stored.Select(r => ReflectionMapper.GridRow(r.GetType(), r).ToDictionary(e => e.Key, e => PageScope.Canonical(e.Value))).ToList();
        // a locked value the request makes up is not the caller's to say: it does not make the row another one
        var asked = seen.Select((texts, i) => texts.Where(e => ReflectionMapper.EditableProperties(stored[i].GetType())
            .Any(p => Naming.CamelCase(p.Name) == e.Key && Own(p))).ToDictionary(e => e.Key, e => e.Value)).ToList();
        var twins = new Dictionary<string, (List<int> Ones, List<int> Rows)>();
        for (var row = 0; row < posted.Count; row++)
        {
            if (added[row]) continue;
            var same = Enumerable.Range(0, stored.Count).Where(i => Unchanged(posted[row], seen[i])).ToList();
            if (same.Count == 0) same = Enumerable.Range(0, stored.Count).Where(i => Unchanged(posted[row], asked[i])
                // one it has of another stored row says it is that one, changed
                && !seen[i].Any(e => !asked[i].ContainsKey(e.Key) && posted[row].TryGetValue(e.Key, out var said) && said is not null
                    && PageScope.Canonical(said) != e.Value && seen.Any(other => other.GetValueOrDefault(e.Key) == PageScope.Canonical(said)))).ToList();
            // they look the same, and nothing says that they are not where they were
            if (same.Count > 1 && said.Count == 0 && !broken && !added.Any(a => a) && posted.Count == stored.Count && same.Contains(row) && free.Contains(row)) same = [row];
            if (same.Count > 1)
            {
                var ones = string.Join(",", same);
                if (!twins.ContainsKey(ones)) twins[ones] = (same, []);
                twins[ones].Rows.Add(row);
            }
            if (same.Count != 1 || !free.Contains(same[0])) continue;
            Take(row, same[0]);
            if (numbers[row] != same[0]) counts = false;
        }
        // the ones that look the same are all there still, and nothing says that they are others
        foreach (var (ones, rows) in twins.Values)
        {
            if (broken || rows.Count != ones.Count || !ones.All(free.Contains)) continue;
            if (rows.All(row => numbers[row] is null)) for (var i = 0; i < rows.Count; i++) Take(rows[i], ones[i]);
            else if (ones.All(one => rows.Any(row => numbers[row] == one))) foreach (var row in rows) Take(row, numbers[row]!.Value);
        }
        var left = Enumerable.Range(0, posted.Count).Where(row => over[row] is null && !added[row]).ToList();
        if (unchanged)
        {
            if (Creating.Value is not null) TellByWhatIsFixed();
            return;
        }

        // The rows still untold in a list that keeps nothing from this caller, only what no form writes: by those values,
        // which came with them; then by the number they were drawn with, or by their place, when there are as many (a list
        // that is numbered again after one is taken out says another row's). The rest are new ones.
        void TellByWhatIsFixed()
        {
            foreach (var row in left.ToList())
                foreach (var one in free.OrderBy(i => i != numbers[row]).ThenBy(i => i).ToList())
                {
                    var kept = ReflectionMapper.EditableProperties(stored[one].GetType()).Where(p => NoForms(p, false))
                        .Select(p => Naming.CamelCase(p.Name)).Where(n => posted[row].ContainsKey(n) && seen[one].ContainsKey(n)).ToList();
                    if (kept.Count == 0 || !kept.All(n => PageScope.Canonical(posted[row][n]) == seen[one][n])) continue;
                    Take(row, one);
                    left.Remove(row);
                    break;
                }
            if (posted.Count < stored.Count) return;
            foreach (var row in left.Where(row => numbers[row] is { } at && free.Contains(at)).ToList())
                if (free.Contains(numbers[row]!.Value))
                {
                    Take(row, numbers[row]!.Value);
                    left.Remove(row);
                }
            if (posted.Count == stored.Count) foreach (var row in left.Where(free.Contains).ToList()) Take(row, row);
        }
        if (left.Count == 0 || free.Count == 0) return;
        if (counts)
        {
            foreach (var row in left.Where(row => numbers[row] is not null)) Take(row, free.Contains(numbers[row]!.Value) ? numbers[row]!.Value : throw Unclear());
            return;
        }
        if (left.Count == 1 && free.Count == 1 && free.Contains(left[0]) && added.Count(a => !a) == stored.Count)
        {
            Take(left[0], left[0]);
            return;
        }
        var kept = free.Select(i => Kept(stored[i], element)).Distinct().ToList();
        // one that is not at its place may be new, and what another one hides is not for it: only its defaults are
        if (kept.Count > 1 || (!free.All(left.Contains) && kept[0] != Kept(Made(element), element))) throw Unclear();
        foreach (var row in left.Where(free.Contains).ToList()) Take(row, row);
        foreach (var row in left.Where(row => over[row] is null))
            if (free.Count > 0) Take(row, free.Min());
    }

    /// <summary>Whether the caller left the row as they saw it.</summary>
    private static bool Unchanged(Dictionary<string, object?> posted, Dictionary<string, string> seen)
    {
        var known = posted.Where(e => seen.ContainsKey(e.Key)).ToList();
        return known.Count > 0 && known.All(e => PageScope.Canonical(e.Value) == seen[e.Key]);
    }

    /// <summary>What the object keeps from the caller, at any depth, as one text: also the class it is of and what is only
    /// of it, where another is declared.</summary>
    private static string Kept(object? value, Type declared, int depth = 0)
    {
        if (value is null || depth > 8 || IsPlain(value.GetType())) return "";
        var element = ReadableValues.ElementTypes(declared).LastOrDefault() ?? typeof(object);
        if (value is IDictionary map)
            return "{" + string.Join(",", map.Keys.Cast<object>().Select(k => (Key: $"{k}", Kept: Kept(map[k], element, depth + 1))).Where(e => e.Kept.Length > 2)
                .OrderBy(e => e.Key, StringComparer.Ordinal)) + "}";
        if (value is IEnumerable items) return "[" + string.Join(",", items.Cast<object?>().Select(i => Kept(i, element, depth + 1))) + "]";
        var other = ClassOf(value) is var type && type != (Nullable.GetUnderlyingType(declared) ?? declared) ? type.FullName : null;
        return other + JsonSerializer.Serialize(ReflectionMapper.EditableProperties(value.GetType()).Where(p => p.CanRead)
            .Select(p => (p.Name, Kept: Theirs(p) && !NoForms(p, false) && (other is null || declared.GetProperty(p.Name) is not null) ? Kept(p.GetValue(value), p.PropertyType, depth + 1) : "=" + PageScope.Canonical(p.GetValue(value))))
            .Where(e => e.Kept.Length > 0).Select(e => new[] { e.Name, e.Kept }));
    }
}
