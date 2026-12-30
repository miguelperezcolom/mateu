using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>What a page says a list it embeds is about comes from the page's address and from the
/// server, never from the request.
///
/// <see cref="ScopeSeals"/> binds a list to the page that drew it. The page itself is drawn from a
/// request too: its address (<c>/bookings/7</c>) and the state the browser holds, which used to win over
/// the address — so a request for <c>/bookings/7</c> naming another booking in its state drew the page,
/// and sealed its lists, for that other booking, while whoever checked the address had seen 7. For the
/// properties of a page that say what a list it embeds is about (<see cref="Feeding"/>), and only for
/// those, a value is taken from the first of:
/// <list type="bullet">
/// <item>the page's own seal (<c>_pageSeal</c>, in the state the server answered): what the server itself
/// set, for this caller; over the address only when the page was drawn at this address;</item>
/// <item>the address: the path parameters of the route;</item>
/// <item>a property the user can edit: the request — it is what the user typed;</item>
/// <item>a property the user cannot edit ([ReadOnly], [Hidden]): what the page itself says, else the
/// query string. When neither says anything and the request claims a value, the request is refused: a list
/// with no parent may list all.</item>
/// </list>
/// No kind of page can forget it, for it is not theirs to remember:
/// <list type="bullet">
/// <item>the rule is applied by the binder itself (<see cref="Bind"/>, behind
/// <c>SyncHandler.BindState</c>), whoever calls it: a plain view, a wizard, a master-detail, an editable
/// view, a crud's record;</item>
/// <item>a list is sealed only for a page object that came through here (<see cref="Vouched"/>): bound by
/// <see cref="Bind"/>, loaded by the application's store (<see cref="FromServer{T}"/>), or built by the
/// page (<see cref="Built{T}"/>). A page made any other way draws its lists without a seal, and they answer
/// 403;</item>
/// <item>and only while the page AGREES (<see cref="Bound"/>): the page's own code may make a list about any
/// of its properties, whatever its name, so nothing the user cannot edit and nothing the address names may
/// hold a value of the request that neither the address, nor the page's seal, nor the page itself says.
/// </item>
/// </list></summary>
internal sealed class PageScope
{
    // ── The request in flight, and the page objects it vouches for ───────────────

    internal sealed class Request
    {
        public required string? Route { get; init; }
        public required bool Loading { get; init; }
        /// <summary>A page built with nothing from the request: all it has is its address.</summary>
        public bool ByAddress { get; init; }
        /// <summary>While the server lays over a page what it said itself.</summary>
        public bool ServerSays { get; init; }
        /// <summary>The fields the page's YAML layout, or a business component it draws, locks for the
        /// caller.</summary>
        public IReadOnlySet<string> LockedElsewhere { get; init; } = new HashSet<string>();
        /// <summary>What the list this request is of was given: by the page it is embedded in, or by its
        /// address.</summary>
        public Dictionary<string, object?> Given { get; } = [];
        /// <summary>What is declared of every property of a type, for this request's caller.</summary>
        private readonly Dictionary<(Type, string?), Dictionary<string, bool>> _locks = [];

        public Dictionary<string, bool> Locks(Type type)
        {
            var at = (type, ReflectionMapper.FormMode);
            if (_locks.TryGetValue(at, out var known)) return known;
            var found = EditableNow.Locks(type);
            var elsewhere = typeof(IComponentTreeSupplier).IsAssignableFrom(type)
                ? LockedElsewhere.Concat(MateuCatalogs.AppWideLockedBy().Keys).ToHashSet() : LockedElsewhere;
            foreach (var key in found.Keys.Where(k => elsewhere.Contains(k.Split('-')[0])).ToList()) found[key] = true;
            return _locks[at] = found;
        }
        public required IReadOnlyDictionary<string, object?> Address { get; init; }
        public required IReadOnlyDictionary<string, string>? Query { get; init; }
        /// <summary>Page objects bound here, loaded by the store, or built by a page.</summary>
        public List<object> Known { get; } = [];
        /// <summary>The records creation forms start from: not stored yet.</summary>
        public List<object> Blank { get; } = [];
        /// <summary>Every record a crud or a listing draws, stored or not.</summary>
        public List<object> Records { get; } = [];
        /// <summary>Those of them rebuilt from the request.</summary>
        public List<object> Rebuilt { get; } = [];
        /// <summary>The pages bound from this request's state (not records).</summary>
        public List<Bound> Pages { get; } = [];
        /// <summary>The stored record this request is of (null in it: the store has it no more), and whether
        /// nothing of it can be edited there.</summary>
        public (object? Stored, bool Whole)? Record { get; set; }
    }

    private static readonly AsyncLocal<Request?> InFlight = new();

    private sealed class Scope(Request? before) : IDisposable
    {
        public void Dispose() => InFlight.Value = before;
    }

    /// <summary>The request whose state is bound from here on, until disposed.</summary>
    public static IDisposable Begin(RouteRegistry? routes, RunActionRqDto rq, IReadOnlyDictionary<string, string>? query,
        IReadOnlySet<string>? lockedElsewhere = null) =>
        Resume(new Request
        {
            LockedElsewhere = lockedElsewhere ?? new HashSet<string>(),
            Route = rq.Route, Loading = string.IsNullOrEmpty(rq.ActionId), Address = Address(routes, rq), Query = query,
        });

    /// <summary>The request in flight, for what is drawn of it later (<see cref="Resume"/>).</summary>
    public static Request? Current => InFlight.Value;

    /// <summary>What is drawn from here on is still of <paramref name="request"/>: an item its task streams.</summary>
    public static IDisposable Resume(Request? request)
    {
        var scope = new Scope(InFlight.Value);
        InFlight.Value = request;
        return scope;
    }

    /// <summary><paramref name="state"/> — a request's, with whatever its parameters or its rows laid over
    /// it — with every property the request may not decide as the page says it. What the server does on a
    /// page's behalf (a proxied call, the re-check of an action's enabledWhen) reads this, never the request.
    /// <paramref name="but"/>: left as it is.</summary>
    public static Dictionary<string, object?> Checked(IReadOnlyDictionary<string, object?> state, string? but = null)
    {
        var known = new Dictionary<string, object?>(state);
        if (InFlight.Value is not { } current) return known;
        // a page with no object of its own (a definition) still has an address
        var says = current.Pages.Count == 0 ? current.Address : current.Pages.SelectMany(p => p.Checked(current));
        foreach (var (key, value) in says)
            if (key != but) Lay(known, key, value);
        foreach (var (key, value) in current.Given)
            if (key != but) Lay(known, key, value);
        if (current.Record is { Stored: { } stored } record)
            foreach (var (key, locked) in ReflectionMapper.InCrudForm("edit", () => EditableNow.Locks(stored.GetType(), stored)))
                if ((locked || record.Whole) && key != but) Lay(known, key, OnTheWire(At(stored, key)));
        return known;
    }

    /// <summary><paramref name="state"/> without what this request's caller may not see: for a text they are
    /// shown.</summary>
    public static IReadOnlyDictionary<string, object?> Seen(IReadOnlyDictionary<string, object?> state)
    {
        if (InFlight.Value is not { } current) return state;
        var seen = new Dictionary<string, object?>(state);
        foreach (var shown in current.Pages.Select(p => p.Page).Concat(current.Record is { Stored: { } stored } ? [stored] : []))
            foreach (var key in EditableNow.Unseen(shown.GetType())) Lay(seen, key, null);
        return seen;
    }

    /// <summary>What the list this request is of was given: <paramref name="fixedScope"/>, by the page it is
    /// embedded in, else by its address.</summary>
    public static void OfList(Type list, IReadOnlyDictionary<string, object?>? fixedScope)
    {
        if (InFlight.Value is not { } current) return;
        var own = Readable(list).Select(p => Naming.CamelCase(p.Name)).ToHashSet();
        foreach (var (key, value) in current.Address.Where(e => own.Contains(e.Key)).Concat(ScopeSeals.Sealed(fixedScope?.ToDictionary(e => e.Key, e => e.Value)))) current.Given[key] = value;
    }

    /// <summary>Every property of <paramref name="page"/>, and whether the user cannot edit it: as the server's
    /// own page says of one bound from the request, and as it says itself of one the server made.</summary>
    private static Dictionary<string, bool> LocksOf(Request current, object page) =>
        current.Pages.FirstOrDefault(p => ReferenceEquals(p.Page, page))?.Locks ?? EditableNow.Locks(page.GetType(), page);

    /// <summary>This request is of the record <paramref name="stored"/>, as the store has it now: what the user
    /// cannot edit of it (<paramref name="whole"/>: anything, on a page that edits nothing) is that one's to
    /// say.</summary>
    public static void OfRecord(object? stored, bool whole = false)
    {
        if (InFlight.Value is { } current) current.Record = (stored, whole);
    }

    /// <summary>This request is of <paramref name="record"/>, which a creation form is making: what the user cannot
    /// edit there is what the server's own new record says.</summary>
    public static void OfNew(object record)
    {
        if (InFlight.Value is not { } current) return;
        foreach (var (key, locked) in ReflectionMapper.InCrudForm("new", () => EditableNow.Locks(record.GetType(), record)))
            if (locked) current.Given[key] = OnTheWire(At(record, key));
    }

    /// <summary><paramref name="value"/> as what <paramref name="state"/> says of <paramref name="key"/>,
    /// however the request spelled it (nested, flattened with dashes or with dots).</summary>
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

    /// <summary>What <paramref name="draw"/> answers, drawn as part of <paramref name="request"/>.</summary>
    public static T During<T>(Request? request, Func<T> draw)
    {
        using var resumed = Resume(request);
        return draw();
    }

    /// <summary><paramref name="made"/>, which the application's store loaded: the lists it embeds may be
    /// sealed for what it says. Never for an object filled from the request.</summary>
    public static T FromServer<T>(T made)
    {
        if (made is not null) InFlight.Value?.Known.Add(made);
        return made;
    }

    /// <summary><paramref name="made"/>, the record a creation form starts from: the server's own, and not
    /// stored yet — a list it embeds has no parent, so it is empty and its store is never asked
    /// (<see cref="NoParent"/>).</summary>
    public static object Blank(object made)
    {
        InFlight.Value?.Blank.Add(made);
        return DrawnRecord(made);
    }

    /// <summary><paramref name="made"/>, rebuilt from the request, is the record its action runs on: what the
    /// action builds is about it. Not vouched for: that is the binder's to say.</summary>
    public static void OnScreen(object made, bool unsaved = false)
    {
        InFlight.Value?.Records.Add(made);
        InFlight.Value?.Rebuilt.Add(made);
        if (unsaved) InFlight.Value?.Blank.Add(made);
    }

    /// <summary><paramref name="made"/>, a record the framework draws: whoever its lists are of, it says it.</summary>
    public static T DrawnRecord<T>(T made)
    {
        if (made is not null) InFlight.Value?.Records.Add(made);
        return FromServer(made);
    }

    /// <summary>What a list has no parent for: its record is not stored yet; its page gives it one, and it is
    /// empty.</summary>
    public const string NotStored = "new", NoParentGiven = "none";

    /// <summary>Why the list <paramref name="island"/> that <paramref name="host"/> embeds has no parent: it is
    /// empty then, and its store is never asked. <paramref name="host"/> is the list itself when a page's own code
    /// built it. Null for a list that has one, for one its page gives none (a list of its own), and for one whose
    /// parent the user can still choose.</summary>
    public static string? NoParent(object host, Type island, IReadOnlyDictionary<string, object?> scope)
    {
        if (InFlight.Value is not { } current) return null;
        if (OfNoStoredRecord(host, scope.Values)) return NotStored;
        var builtByCode = island.IsInstanceOfType(host);
        // what is on screen: the page of this request, else the record it is of
        var page = builtByCode ? current.Pages.LastOrDefault()?.Page ?? current.Records.LastOrDefault() : host;
        if (page is null) return null;
        var type = page.GetType();
        var names = ScopeSeals.SimpleOwnNames(island).ToHashSet();
        var fields = Readable(type).Where(p => !IsList(p)).ToDictionary(p => Naming.CamelCase(p.Name));
        var sub = Readable(type).FirstOrDefault(p => p.PropertyType == island && p.Find<SubresourceAttribute>() is not null);
        bool Inside(List<object> records) => records.Any(made => Holds(made, page, new HashSet<object>(ReferenceEqualityComparer.Instance)));
        var ofRecord = Inside(current.Records);
        var unstored = Inside(current.Blank);
        var locks = LocksOf(current, page);
        // the list's property -> where it comes from, whether a Context names it
        var given = fields.Where(f => names.Contains(f.Key)).ToDictionary(f => f.Key, f => (From: f.Value, Explicit: false));
        foreach (var pair in sub?.Find<SubresourceAttribute>()?.Context ?? [])
        {
            var parts = pair.Split('=', 2);
            var source = parts[^1].Trim();
            if ((fields.GetValueOrDefault(source) ?? fields.Values.FirstOrDefault(p => p.Name == source)) is { } from) given[parts[0].Trim()] = (from, true);
        }
        // a Context names the parents: what else the page says under a name of the list's is a filter, not one
        var declared = given.Values.Any(g => g.Explicit);
        if (declared) given = given.Where(g => g.Value.Explicit).ToDictionary(g => g.Key, g => g.Value);
        bool Named(PropertyInfo p) => current.Address.ContainsKey(Naming.CamelCase(p.Name));
        // a number nobody set is its type's default: a real one when the address or the store gave it
        bool Empty(string target)
        {
            if (Text(scope.GetValueOrDefault(target)) is not { Length: > 0 } text) return true;
            if (!given.TryGetValue(target, out var g) || !g.From.PropertyType.IsValueType || Nullable.GetUnderlyingType(g.From.PropertyType) is not null) return false;
            return text == Text(Activator.CreateInstance(g.From.PropertyType)) && !Named(g.From) && !(ofRecord && !unstored);
        }
        if (builtByCode || sub is null)
        {
            // a list the page's code builds has no Context to say which property its parent goes in
            var onScreen = FixedOnScreen(current, page, ofRecord);
            if (names.Any(n => onScreen.Contains(Canonical(scope.GetValueOrDefault(n))))) return null; // it was handed what is on screen
            // ...and what the page says under the same name, and the list does not, was not handed over
            foreach (var target in given.Keys.Where(t => Empty(t) && !NoValue.Contains(Canonical(ValueOf(given[t].From, page)))).ToList()) given.Remove(target);
        }
        var counting = given.Where(g => ofRecord || Named(g.Value.From) || locks.GetValueOrDefault(Naming.CamelCase(g.Value.From.Name))).ToList();
        // a record not stored yet has nothing to give what a Context names, even when another property says something
        if (unstored && counting.Any(g => g.Value.Explicit && Empty(g.Key))) return NotStored;
        return counting.Count > 0 && given.Keys.Concat(declared ? [] : current.Address.Keys.Where(names.Contains)).All(Empty) ? NoParentGiven : null;
    }

    /// <summary>What names nobody, as text.</summary>
    private static readonly HashSet<string> NoValue = ["", "0", "false"];

    /// <summary>What is on screen and the user cannot have typed, as text: what the address says, what the page
    /// says of the properties they cannot edit, the record as the store has it.</summary>
    private static HashSet<string> FixedOnScreen(Request current, object page, bool ofRecord)
    {
        var asStored = ofRecord && (current.Record is not null || !current.Rebuilt.Any(made => ReferenceEquals(made, page)));
        var from = asStored && current.Record is { } record ? record.Stored : page;
        var values = from is null ? [] : LocksOf(current, from).Where(s => asStored || s.Value).Select(s => At(from, s.Key));
        return current.Address.Values.Concat(values).Select(Canonical).Where(text => !NoValue.Contains(text)).ToHashSet();
    }

    /// <summary>Whether the list <paramref name="host"/> embeds is about a record that is not stored yet: a
    /// creation form's, when nothing says whose list it is, or only the id the form was just given
    /// does.</summary>
    private static bool OfNoStoredRecord(object host, IEnumerable<object?> scope)
    {
        if (InFlight.Value?.Blank.FirstOrDefault(made =>
                Holds(made, host, new HashSet<object>(ReferenceEqualityComparer.Instance))) is not { } record) return false;
        var given = Readable(record.GetType())
            .Where(p => Naming.CamelCase(p.Name) == "id" || p == EntityIds.PropertyOf(record.GetType()) || p.Find<GeneratedValueAttribute>() is not null)
            .Select(p => ValueOf(p, record)).Where(Says).Select(Canonical).ToHashSet();
        var said = scope.Where(Says).Select(Canonical).ToList();
        return said.Count == 0 || said.Any(given.Contains);
    }

    /// <summary><paramref name="view"/>, which a page built in its own code (an EmbeddedView, what an action
    /// returned): vouched for as its page is. A component is no page: what it embeds is checked where it is
    /// drawn.</summary>
    public static T Built<T>(T view) => view is null or IComponent or string || view.GetType().IsValueType ? view : FromServer(view);

    /// <summary>Whether what <paramref name="host"/> says may be sealed: it, or the page object that holds
    /// it, came through here, and the pages of this request agree. Outside a request there is nobody to
    /// distrust.</summary>
    public static bool Vouched(object host)
    {
        if (InFlight.Value is not { } current) return true;
        return current.Known.Any(root => Holds(root, host, new HashSet<object>(ReferenceEqualityComparer.Instance)))
               && current.Pages.All(p => !p.Disagrees(current));
    }

    private static bool Holds(object? root, object wanted, HashSet<object> seen)
    {
        if (ReferenceEquals(root, wanted)) return true;
        if (root is null or string or System.Collections.IEnumerable or Type or Delegate || root.GetType().IsValueType
            || Meta.IsOfTheRuntime(root.GetType()) || !seen.Add(root)) return false;
        return ReflectionMapper.EditableProperties(root.GetType()).Any(p => Holds(ValueOf(p, root), wanted, seen));
    }

    internal static object? ValueOf(PropertyInfo p, object of)
    {
        try { return p.CanRead && p.GetIndexParameters().Length == 0 ? p.GetValue(of) : null; }
        catch (TargetInvocationException) { return null; }
    }

    /// <summary>How the binder writes an object's values, and runs its hooks.</summary>
    internal sealed record Writer(Action<object, IDictionary<string, object?>> Values, Action<object> Hooks);

    /// <summary>Binds the request's state to <paramref name="instance"/>: the ONE way in.
    /// <paramref name="record"/>: a crud's record, a row, a form's object — not the page at the address,
    /// whose parameters are not its own; what the user cannot edit keeps what the object holds.
    /// <paramref name="fixedScope"/>: what the seal of the page it is embedded in says.</summary>
    public static void Bind(Writer writer, object instance, IDictionary<string, object?> state, bool record,
        IReadOnlyDictionary<string, object?>? fixedScope)
    {
        if (InFlight.Value is not { } current)
        {
            writer.Values(instance, state);
            writer.Hooks(instance);
            return;
        }
        var page = new PageScope(current, instance.GetType(), state, record, fixedScope,
            made => Silent(writer, instance.GetType(), current, fixedScope, made), says => Server(writer, instance.GetType(), current, says));
        var before = page.Guarded.ToDictionary(key => key, key => At(instance, key));
        Putting.Value = (instance, [.. page.Written(instance, current.Loading), .. ScopeSeals.Sealed(fixedScope?.ToDictionary(e => e.Key, e => e.Value)).Keys]);
        try { writer.Values(instance, page.State); }
        finally { Putting.Value = null; }
        // as bound: what the page's code does with it from here on is its own
        if (!record) current.Pages.Add(new Bound(instance, page, before, writer));
        current.Known.Add(instance);
        writer.Hooks(instance);
        if (!record) page.Check(instance);
    }

    /// <summary>The page as its own code leaves it when neither the request nor its query string says anything
    /// (and as far as its code gets: one opened by a link may not load without it). <paramref name="made"/>:
    /// run what fills a page after its hooks on this one.</summary>
    private static object? Silent(Writer writer, Type type, Request current, IReadOnlyDictionary<string, object?>? fixedScope, object? made)
    {
        using var alone = Resume(new Request { Route = current.Route, Loading = true, ByAddress = true, Address = current.Address, Query = null, LockedElsewhere = current.LockedElsewhere });
        try
        {
            if (made is not null)
            {
                if (made is IMasterDetailView parts) parts.LoadParts();
                else if (made is IComponentTreeSupplier tree) _ = tree.Component();
                return made;
            }
            made = Activator.CreateInstance(type)!;
            Bind(writer, made, ScopeSeals.Sealed(fixedScope?.ToDictionary(e => e.Key, e => e.Value)), record: false, fixedScope);
        }
        catch (Exception)
        {
            // what it says until then is what it says
        }
        return made;
    }

    /// <summary>The page as the server builds it when it says <paramref name="says"/> itself; null when it
    /// cannot.</summary>
    private static object? Server(Writer writer, Type type, Request current, IReadOnlyDictionary<string, object?> says)
    {
        using var alone = Resume(new Request
        {
            Route = current.Route, Loading = true, ByAddress = true, ServerSays = true, Address = current.Address, Query = null,
            LockedElsewhere = current.LockedElsewhere,
        });
        try
        {
            var made = Activator.CreateInstance(type)!;
            var state = new Dictionary<string, object?>();
            foreach (var (key, value) in says) Lay(state, key, value is null or JsonElement ? value : JsonSerializer.SerializeToElement(value, value.GetType(), Wire));
            writer.Values(made, state);
            writer.Hooks(made);
            return made;
        }
        catch (Exception e)
        {
            EditableNow.Warn($"{type.FullName} could not be built to ask what can be edited of it: {e.Message}");
            return null; // whoever cannot say does not unlock
        }
    }

    /// <summary>The refusal when nobody can say what the page says.</summary>
    private const string Reload = "This page is out of date. Reload it and try again.";

    /// <summary>A page bound from the request, and what of it only the request says.</summary>
    internal sealed class Bound
    {
        /// <summary>What the request changed of what the user cannot edit or the address names — emptying it,
        /// or switching it off, counts — unless it says just what the server or the address does.</summary>
        private readonly List<(string Key, string Held, bool Addressed)> _loose = [];
        private readonly PageScope _rule;
        private readonly Writer _writer;
        private bool? _doubt;

        public object Page { get; }
        public IReadOnlyDictionary<string, object?> Sealed => _rule._sealed;
        public Dictionary<string, bool> Locks => _rule._locks;
        public bool Unsigned => _rule._unsigned;

        public Bound(object page, PageScope rule, Dictionary<string, object?> before, Writer writer)
        {
            (Page, _rule, _writer) = (page, rule, writer);
            foreach (var key in rule.Guarded)
            {
                var value = At(page, key);
                var held = Canonical(value);
                // an empty text where there was nothing is a change too; what the address names is always
                // checked
                var changed = held != Canonical(before[key]) || value is null != before[key] is null;
                var addressed = rule._address.ContainsKey(key);
                if ((changed || (addressed && rule.State.ContainsKey(key))) && !rule.Confirmed(key, held))
                    _loose.Add((key, held, addressed));
            }
        }

        /// <summary>What the page says of each property a request may not decide, as the wire says it: what the
        /// request does when it says just what the server or the address did, else the address, the page's
        /// seal, or the page itself.</summary>
        public IEnumerable<KeyValuePair<string, object?>> Checked(Request current)
        {
            if (_rule._unsigned) throw new UserFacingException(Reload);
            object? fresh = null;
            foreach (var key in _rule.Guarded)
            {
                object? value;
                var raw = StateAt(_rule.State, key);
                if (Canonical(raw).Length == 0 && !_rule._sealed.ContainsKey(key)) raw = null; // emptied says nothing, unless the page was signed so
                var held = At(Page, key);
                if (_loose.All(l => l.Key != key) && raw is not null && (Canonical(raw) == Canonical(held) || _rule.Confirmed(key, Canonical(held)))) value = raw;
                // ...and what the page's code made of a request that says what the page does not is not the page's
                else if (_rule._address.TryGetValue(key, out var named)) value = named;
                else if (_rule._sealed.TryGetValue(key, out var own)) value = Canonical(own).StartsWith(Digest, StringComparison.Ordinal) ? null : own;
                else if (_loose.Count == 0) value = OnTheWire(held);
                else value = OnTheWire(At(fresh ??= Fresh(current) ?? throw new UserFacingException(Reload), key));
                yield return new(key, value);
            }
        }

        /// <summary>Whether some property of it holds what only the request says.</summary>
        public bool Disagrees(Request current) => _doubt ??= Find(current);

        private bool Find(Request current)
        {
            if (_loose.Count == 0) return false;
            if (_loose.Any(l => l.Addressed)) return true; // the address says another
            var fresh = Fresh(current);
            return fresh is null || _loose.Any(l => l.Held != Canonical(At(fresh, l.Key)));
        }

        /// <summary>The page as it is at this address when the request says nothing.</summary>
        private object? Fresh(Request current)
        {
            using var alone = Resume(new Request
            {
                Route = current.Route, Loading = true, ByAddress = true, Address = current.Address, Query = current.Query,
                LockedElsewhere = current.LockedElsewhere,
            });
            try
            {
                var page = Activator.CreateInstance(Page.GetType())!;
                Bind(_writer, page, ScopeSeals.Sealed(_rule._fixed?.ToDictionary(e => e.Key, e => e.Value)), record: false, _rule._fixed);
                return page;
            }
            catch (Exception) { return null; } // a page that cannot say vouches for nothing
        }
    }

    private static object? OnTheWire(object? value) => value switch
    {
        null or string or bool or JsonElement => value,
        _ => JsonSerializer.SerializeToElement(value, value.GetType(), Wire),
    };

    private static readonly JsonSerializerOptions Wire = new(JsonSerializerDefaults.Web)
    {
        Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() },
        ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles,
    };

    /// <summary>A value as one text whichever side wrote it: typed by the page, or read from the wire.</summary>
    internal static string Canonical(object? value)
    {
        switch (value)
        {
            case null: return "";
            case string text: return text;
            case bool flag: return flag ? "true" : "false";
            case Enum e: return e.ToString();
            case JsonElement json: return Canonical(json);
        }
        try { return Canonical(JsonSerializer.SerializeToElement(value, value.GetType(), Wire)); }
        catch (Exception) { return "?" + value.GetType().FullName; } // no wire value: the request cannot say it
    }

    private static string Canonical(JsonElement json) => json.ValueKind switch
    {
        JsonValueKind.Null or JsonValueKind.Undefined => "",
        JsonValueKind.String => json.GetString()!,
        JsonValueKind.True => "true",
        JsonValueKind.False => "false",
        JsonValueKind.Number => json.TryGetDecimal(out var number)
            ? (number / 1.0000000000000000000000000000m).ToString(System.Globalization.CultureInfo.InvariantCulture)
            : json.GetDouble().ToString("R", System.Globalization.CultureInfo.InvariantCulture),
        JsonValueKind.Array => JsonSerializer.Serialize(json.EnumerateArray().Select(Canonical)),
        _ => JsonSerializer.Serialize(new SortedDictionary<string, string>(json.EnumerateObject()
            .Where(p => !p.Name.StartsWith('_')).Select(p => (p.Name, Value: Canonical(p.Value))).Where(p => p.Value.Length > 0)
            .GroupBy(p => p.Name).ToDictionary(g => g.Key, g => g.Last().Value), StringComparer.Ordinal)),
    };

    /// <summary>How a value too long for a seal is said in it.</summary>
    private const string Digest = "#sha256:";

    /// <summary>A value as a seal says it: one too long, by its digest.</summary>
    private static object? SealedForm(object? value)
    {
        var text = value switch
        {
            string s => s,
            JsonElement { ValueKind: JsonValueKind.String } el => el.GetString(),
            _ => null,
        };
        var plain = text is not null ? text.Length <= 100
            : value is null or Enum or JsonElement { ValueKind: not (JsonValueKind.Array or JsonValueKind.Object) } || value.GetType().IsValueType;
        if (plain) return value is Enum e ? e.ToString() : value;
        return Digest + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes(Canonical(value))));
    }

    /// <summary>The value of the property a dash path names (<c>section-parentId</c>).</summary>
    private static object? At(object? page, string key)
    {
        foreach (var step in key.Split('-'))
            page = page?.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance)
                .FirstOrDefault(p => Naming.CamelCase(p.Name) == step) is { } property ? ValueOf(property, page) : null;
        return page;
    }

    /// <summary>What a state says of <paramref name="key"/>, nested or flattened — read as the binder reads it.</summary>
    private static object? StateAt(IReadOnlyDictionary<string, object?> state, string key)
    {
        var path = key.Split('-');
        foreach (var step in path[..^1]) state = NestedState(state, step);
        return state.GetValueOrDefault(path[^1]);
    }

    // ── What a page says ─────────────────────────────────────────────────────────

    private static readonly ConcurrentDictionary<Type, bool> Embedding = new();

    /// <summary>Whether a page's code builds what it shows: the list it embeds may be about any property.</summary>
    private static bool BuildsItsTree(Type type) =>
        typeof(IComponentTreeSupplier).IsAssignableFrom(type) || typeof(ICollectionDetail).IsAssignableFrom(type);

    /// <summary>Whether a page's own properties are what it is about, whatever it shows.</summary>
    private static bool IsAboutItself(Type type) =>
        typeof(IMasterDetailView).IsAssignableFrom(type)
        || (typeof(IEditableView).IsAssignableFrom(type) && ScopeSeals.IsScoped(type));

    /// <summary>Whether a page draws a list: one it (or a section of it) declares or holds, or any its code
    /// builds.</summary>
    public static bool Embeds(Type type) => Embedding.GetOrAdd(type, t => BuildsItsTree(t) || IsAboutItself(t) || DeclaresList(t, []));

    private static bool DeclaresList(Type type, Type[] within) => Readable(type).Any(p =>
        IsList(p) || (ReflectionMapper.IsNestedFormPropertyType(p) && p.PropertyType != type && !within.Contains(p.PropertyType)
                      && DeclaresList(p.PropertyType, [.. within, type])));

    private static PropertyInfo[] Readable(Type type)
    {
        try { return type.GetProperties(BindingFlags.Public | BindingFlags.Instance); }
        catch (Exception) { return []; }
    }

    /// <summary>Whether a page may show a list at all: it embeds one, or has code of its own (an action may
    /// open one).</summary>
    private static bool Opens(Type type) => Embeds(type)
        || type.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance).Any(m =>
            !m.IsSpecialName && m.DeclaringType is { } by && by != typeof(object) && by.Assembly != typeof(IComponent).Assembly
            && m.GetCustomAttribute<System.Runtime.CompilerServices.CompilerGeneratedAttribute>() is null);

    /// <summary>The state key a page's seal travels under.</summary>
    public const string PageSeal = "_pageSeal";

    private static readonly ConcurrentDictionary<Type, IReadOnlyList<string>> Cache = new();

    /// <summary>How many times a page is asked what can be edited of it before what still changes counts as
    /// locked.</summary>
    private const int Rounds = 5;

    private readonly Type _type;
    private readonly List<string[]> _claims = [];
    private readonly IReadOnlyDictionary<string, object?> _sealed = new Dictionary<string, object?>();
    private readonly IReadOnlyDictionary<string, object?> _address = new Dictionary<string, object?>();
    private readonly IReadOnlyDictionary<string, object?>? _fixed;
    private readonly IReadOnlyDictionary<string, string>? _query;
    private readonly Lazy<object?> _saidAlone;
    private readonly Lazy<object?> _later;
    private readonly bool _here;

    /// <summary>Every property, and whether the user cannot edit it.</summary>
    private readonly Dictionary<string, bool> _locks;

    /// <summary>Its code decides what can be edited, the request says something, and no signature says of what
    /// page.</summary>
    private readonly bool _unsigned;

    /// <summary>The properties a request may not decide: those the user cannot edit, and those the address
    /// names.</summary>
    private List<string> Guarded { get; } = [];

    /// <summary>The state the page may be bound from.</summary>
    public Dictionary<string, object?> State { get; }

    /// <summary>The wire names of <paramref name="type"/>'s properties that say what a list it embeds is
    /// about. Empty for a page that embeds none.</summary>
    public static IReadOnlyList<string> Feeding(Type type) => Cache.GetOrAdd(type, t =>
    {
        PropertyInfo[] properties;
        try { properties = t.GetProperties(BindingFlags.Public | BindingFlags.Instance); }
        catch (Exception) { return []; }
        var named = new HashSet<string>();
        foreach (var p in properties.Where(IsList))
        {
            named.UnionWith(ScopeSeals.SimpleOwnNames(p.PropertyType));
            foreach (var binding in p.GetCustomAttribute<SubresourceAttribute>(true)?.Context ?? [])
                named.Add(binding.Split('=', 2)[^1].Trim());
        }
        if (IsAboutItself(t))
            foreach (var p in properties.Where(IsSimple)) named.Add(Naming.CamelCase(p.Name));
        return properties.Where(p => !IsList(p)).Select(p => Naming.CamelCase(p.Name)).Where(named.Contains).Distinct().ToList();
    });

    private static bool IsSimple(PropertyInfo p)
    {
        var type = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
        return p.CanWrite && (type == typeof(string) || type.IsPrimitive || type == typeof(decimal) || type.IsEnum);
    }

    internal static bool IsList(PropertyInfo p) =>
        p.GetCustomAttribute<SubresourceAttribute>(true) is not null || ReflectionMapper.IsOrchestratorType(p.PropertyType);

    /// <summary><paramref name="type"/> and the sections it nests that embed a list, each with where it is
    /// and its state.</summary>
    private static IEnumerable<(Type Type, string[] Path, IReadOnlyDictionary<string, object?> State)> Levels(
        Type type, IReadOnlyDictionary<string, object?> state, string[] path, Type[] within)
    {
        if (Feeding(type).Count > 0) yield return (type, path, state);
        foreach (var p in ReflectionMapper.EditableProperties(type))
        {
            if (p.PropertyType == type || within.Contains(p.PropertyType) || IsList(p)
                || !ReflectionMapper.IsNestedFormPropertyType(p)) continue;
            var key = Naming.CamelCase(p.Name);
            foreach (var level in Levels(p.PropertyType, NestedState(state, key), [.. path, key], [.. within, type]))
                yield return level;
        }
    }

    private static Dictionary<string, object?> NestedState(IReadOnlyDictionary<string, object?> state, string key)
    {
        var nested = SyncHandler.AsStateMap(state.GetValueOrDefault(key)) ?? [];
        foreach (var (k, v) in state)
            if (k.StartsWith(key + "-", StringComparison.Ordinal)) nested[k[(key.Length + 1)..]] = v;
        return nested;
    }

    private static string? Text(object? value) => value switch
    {
        null or JsonElement { ValueKind: JsonValueKind.Null or JsonValueKind.Undefined } => null,
        IFormattable f => f.ToString(null, System.Globalization.CultureInfo.InvariantCulture),
        _ => value.ToString(),
    };

    private static bool Says(object? value) => Text(value) is { Length: > 0 } and not "0";

    private PageScope(Request current, Type type, IDictionary<string, object?> state, bool record,
        IReadOnlyDictionary<string, object?>? fixedScope, Func<object?, object?> silent, Func<IReadOnlyDictionary<string, object?>, object?> server)
    {
        (_type, _fixed, _query) = (type, fixedScope, record ? null : current.Query);
        _saidAlone = new Lazy<object?>(() => silent(null));
        _later = new Lazy<object?>(() => _saidAlone.Value is { } made ? silent(made) : null);
        State = state.ToDictionary(e => e.Key, e => e.Value);
        var levels = Levels(type, State, [], []).ToList();
        _locks = new Dictionary<string, bool>(current.Locks(type));
        var code = EditableNow.ByCode(type);
        if (record && code)
            foreach (var key in _locks.Keys.ToList()) _locks[key] = true; // what decides is not at hand
        if (record && levels.Count == 0) return;
        if (!record) _address = current.Address;
        var address = _address;
        var signed = false;
        if (!record && Text(State.GetValueOrDefault(PageSeal)) is { } token)
        {
            var sealer = ScopeSeals.Sealer;
            if (sealer.OpenSeal(token, sealer.Caller()) is { } seal && seal.IslandType == type.FullName
                && seal.Origin.StartsWith(ScopeSeals.PageOrigin, StringComparison.Ordinal))
            {
                _sealed = seal.Scope.ToDictionary(e => e.Key, e => (object?)e.Value);
                _here = seal.Origin == ScopeSeals.PageOrigin + PathOf(current.Route);
                signed = true;
            }
        }
        if (!record && code && !current.ByAddress)
        {
            var brought = _locks.Where(l => !l.Value && !address.ContainsKey(l.Key) && fixedScope?.ContainsKey(l.Key) != true
                                            && Text(StateAt(State, l.Key)) is not null).Select(l => l.Key).ToList();
            _unsigned = brought.Count > 0 && !signed;
            if (signed) Ask(brought, server);
            else foreach (var key in _locks.Keys.ToList()) _locks[key] = true;
        }
        var said = record ? [] : _locks.Select(l => (Key: l.Key, Locked: l.Value)).ToList();
        // its code may make the list about any of its properties: the address says the ones it names. An
        // action keeps what the user typed in one they can edit, and Bound checks it before any seal
        var loads = current.Loading && !record && Embeds(type);
        foreach (var (name, locked) in said)
            if (address.ContainsKey(name) && (loads || locked || current.ByAddress || !State.ContainsKey(name)) && !(_here && _sealed.ContainsKey(name))) Put([], name, address[name], _named);
        // the query string says what the page itself does not, of a property the user cannot edit
        foreach (var (name, locked) in said)
        {
            if (!locked || name.Contains('-') || address.ContainsKey(name) || fixedScope?.ContainsKey(name) == true
                || !Says(_query?.GetValueOrDefault(name))) continue;
            if (_sealed.TryGetValue(name, out var mine) && Canonical(SealedForm(State.GetValueOrDefault(name))) == Canonical(mine)) continue;
            Put([], name, Asked(name));
        }
        foreach (var level in levels)
            foreach (var name in Feeding(level.Type))
            {
                var root = level.Path.Length == 0;
                if (root && fixedScope?.ContainsKey(name) == true) continue;
                var key = string.Join("-", level.Path.Append(name));
                var addressed = level.Path.Length == 0 && address.ContainsKey(name);
                var locked = _locks.GetValueOrDefault(key, true);
                if (_unsigned && Says(level.State.GetValueOrDefault(name)) && !addressed) throw new UserFacingException(Reload);
                if (_sealed.TryGetValue(key, out var own) && (locked || addressed) && (_here || !addressed)) Put(level.Path, name, own, _signed);
                else if (addressed) Put(level.Path, name, address[name], _named);
                else if (locked && root && Asked(name) is { } asked) Put(level.Path, name, asked);
                else if (locked)
                {
                    if (Says(level.State.GetValueOrDefault(name))) _claims.Add([.. level.Path, name]);
                    Put(level.Path, name, null);
                }
            }
        Guarded = said.Where(f => (f.Locked || address.ContainsKey(f.Key)) && fixedScope?.ContainsKey(f.Key) != true)
            .Select(f => f.Key).Distinct().ToList();
    }

    /// <summary>What can be edited NOW, of a page whose code decides it. The server's page (its address, the
    /// caller, what is signed) says what can be edited; that is taken from the request, and it is asked again with
    /// it, until nothing changes. So whatever unlocks a property is something the user could edit. A value stays
    /// only if its property can be edited in the end; what does not settle is locked.</summary>
    private void Ask(List<string> brought, Func<IReadOnlyDictionary<string, object?>, object?> server)
    {
        var says = new Dictionary<string, object?>();
        foreach (var key in _locks.Keys)
            if ((_address.TryGetValue(key, out var named) ? named : Own(key)) is { } value) says[key] = value;
        var claims = brought.Select(key => (Key: key, Value: StateAt(State, key)))
            .Where(c => Canonical(c.Value) != Canonical(says.GetValueOrDefault(c.Key))).ToDictionary(c => c.Key, c => c.Value);
        HashSet<string> Can(IEnumerable<string> accepted)
        {
            var with = new Dictionary<string, object?>(says);
            foreach (var key in accepted) with[key] = claims[key];
            if (server(with) is not { } page) return [];
            var asked = EditableNow.Locks(_type, page);
            return _locks.Where(l => !l.Value && !asked.GetValueOrDefault(l.Key, true)).Select(l => l.Key).ToHashSet();
        }
        var (before, taken, barred) = (new HashSet<string>(), new HashSet<string>(), new HashSet<string>());
        var editable = Can(taken);
        var settled = false;
        for (var round = 0; round < Rounds && !settled; round++)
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
        foreach (var key in _locks.Keys.ToList())
        {
            _locks[key] = _locks[key] || !editable.Contains(key) || barred.Contains(key);
            if (!_locks[key] || _address.ContainsKey(key) || _fixed?.ContainsKey(key) == true) continue;
            var path = key.Split('-');
            Put(path[..^1], path[^1], Own(key), _signed);
        }
    }

    /// <summary>What the server signed of <paramref name="key"/>: a long value, as the request says it while it is
    /// that one.</summary>
    private object? Own(string key)
    {
        var value = _sealed.GetValueOrDefault(key);
        if (!Canonical(value).StartsWith(Digest, StringComparison.Ordinal)) return Canonical(value).Length == 0 ? null : value;
        var raw = StateAt(State, key);
        return Canonical(SealedForm(raw)) == Canonical(value) ? raw : null;
    }

    /// <summary>What the query string says of a property the user cannot edit: only when the page says
    /// nothing.</summary>
    private string? Asked(string name) =>
        _query?.GetValueOrDefault(name) is { } value && Says(value) && !Says(At(_saidAlone.Value, name))
        // what fills a property after the hooks: a master-detail's loading, the code that builds a tree
        && !Says(At(_later.Value, name)) ? value : null;

    /// <summary>Whether what the request says of <paramref name="key"/> (<paramref name="held"/>, once bound)
    /// is what the page's seal, or its address, says.</summary>
    private bool Confirmed(string key, string held)
    {
        var raw = StateAt(State, key);
        var addressed = _address.TryGetValue(key, out var named);
        if (_sealed.TryGetValue(key, out var own) && (_here || !addressed) && Canonical(SealedForm(raw)) == Canonical(own)) return true;
        var said = addressed ? named : Asked(key);
        return said is not null && (Canonical(said) == held || Canonical(said) == Canonical(raw));
    }

    private static string PathOf(string? route) => MateuRegistry.Normalize((route ?? "").Split('?')[0]);

    /// <summary>The properties of <paramref name="instance"/> whose value in the state being bound the server put
    /// there: none of them is the request's.</summary>
    internal static IReadOnlySet<string> PutIn(object instance) =>
        Putting.Value is { } now && ReferenceEquals(now.Page, instance) ? now.Names : new HashSet<string>();

    private static readonly AsyncLocal<(object Page, HashSet<string> Names)?> Putting = new();

    /// <summary>What it signed itself; what the address names, that anybody writes; and nothing of the query.</summary>
    private readonly HashSet<string> _signed = [], _named = [];

    /// <summary>Of a field a definition file keeps from the caller: what the page signed is written, or its lists would
    /// lose what they are about. What the address names only says what is shown or what a list is about, and never
    /// takes the place of a value the server has.</summary>
    private HashSet<string> Written(object instance, bool loading) => [.. _signed, .. _named.Where(name =>
        (loading || Feeding(_type).Contains(name)) && DeclaresNothing(At(instance, name)))];

    /// <summary>Of a page just made, whose properties have what the class declares: a parent is often declared as an
    /// empty text or a zero. A stored record is not asked this: what it has is what it has.</summary>
    internal static bool DeclaresNothing(object? value) => Canonical(value) is "" or "0" || value is Guid guid && guid == Guid.Empty;

    private void Put(string[] path, string name, object? value, HashSet<string>? by = null)
    {
        if (path.Length == 0) by?.Add(name);
        IDictionary<string, object?> level = State;
        for (var i = 0; i < path.Length; i++)
        {
            level.Remove(string.Join("-", path[i..].Append(name)));
            var nested = SyncHandler.AsStateMap(level.TryGetValue(path[i], out var held) ? held : null);
            if (nested is null && value is null) return;
            level[path[i]] = nested ??= [];
            level = nested;
        }
        level.Remove(name);
        // as the wire says it: the binder converts it to the property's type
        if (value is not null) level[name] = value is JsonElement ? value : JsonSerializer.SerializeToElement(value, value.GetType(), Wire);
    }

    /// <summary>Refuses the request when it claims a value the page itself does not say.</summary>
    public void Check(object instance)
    {
        foreach (var claim in _claims)
        {
            object? value = instance;
            foreach (var step in claim)
                value = value?.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance)
                    .FirstOrDefault(p => Naming.CamelCase(p.Name) == step && p.CanRead)?.GetValue(value);
            if (!Says(value))
                throw new MateuForbiddenException(
                    $"Forbidden: {_type.FullName}: the request says '{string.Join("-", claim)}', which only the page can");
        }
    }

    /// <summary>A page with the seal of its own values, from the state it is answered with: those its
    /// address does not say.</summary>
    public static ComponentDto Sealed(ComponentDto component, RunActionRqDto rq) =>
        component is ServerSideComponentDto page ? Sealed(page, Address(RoutedTabs.Tables.Routes, rq), rq.Route) : component;

    /// <summary>A page drawn inside another, with its seal: it answers on <paramref name="route"/>, or on the
    /// page's own when it has none.</summary>
    public static ServerSideComponentDto SealedInside(ServerSideComponentDto page, string? route)
    {
        if (InFlight.Value is not { } current) return page;
        var at = string.IsNullOrEmpty(route) || route == "_empty" ? current.Route : route;
        return Sealed(page, AddressAt(RoutedTabs.Tables.Routes, at, page.ServerSideType), at);
    }

    private static ServerSideComponentDto Sealed(ServerSideComponentDto page, IReadOnlyDictionary<string, object?> address, string? route)
    {
        if (page.InitialData is not IReadOnlyDictionary<string, object?> { Count: > 0 } initial
            || RoutedTabs.Tables.Registry?.TypeByName(page.ServerSideType) is not { } type || !Opens(type)) return page;
        var current = InFlight.Value;
        // a page that did not come through here may say whatever the request did
        if (current is not null && !current.Known.Any(root => root.GetType() == type)) return page;
        var doubtful = current is not null && current.Pages.Any(p => p.Disagrees(current));
        var before = current?.Pages.FirstOrDefault(p => p.Page.GetType() == type)?.Sealed;
        var feeds = Levels(type, initial, [], []).SelectMany(l => Feeding(l.Type).Select(n => string.Join("-", l.Path.Append(n)))).ToHashSet();
        var scope = new Dictionary<string, object?>();
        // one whose code decides what can be edited says all it was drawn with: any of it may be locked next, and
        // a request of a page nobody signed says nothing new
        var code = EditableNow.ByCode(type);
        if (code && current?.Pages.Any(p => p.Unsigned && p.Page.GetType() == type) == true) return page;
        // what the caller may not see is not in the state, and is not to be read in its signature either
        // (nor what the layout it is drawn with hides from them)
        List<string> unseen = [.. EditableNow.Unseen(type), .. SyncHandler.HiddenForRequest.Value ?? []];
        foreach (var (key, locked) in current?.Locks(type) ?? EditableNow.Locks(type))
        {
            if (unseen.Any(u => key == u || key.StartsWith(u + "-", StringComparison.Ordinal))) continue;
            var value = StateAt(initial, key);
            if (address.TryGetValue(key, out var named) ? Canonical(named) == Canonical(value) : !(locked || code)) continue;
            // nothing to say: the list has no parent, and a request that claims one is refused
            if (feeds.Contains(key) && !Says(value)) continue;
            if (!feeds.Contains(key)) value = SealedForm(value);
            // in doubt, what the page says may have been made of what only the request said: nothing new
            if (!doubtful || (before is not null && before.TryGetValue(key, out var own) && Canonical(own) == Canonical(value)))
                scope[key] = value;
        }
        if (!code && scope.Values.All(v => Canonical(v).Length == 0)) return page;
        var sealer = ScopeSeals.Sealer;
        var seal = sealer.IssueSeal(type.FullName!, ScopeSeals.PageOrigin + PathOf(route), scope, sealer.Caller());
        return page with { InitialData = new Dictionary<string, object?>(initial) { [PageSeal] = seal } };
    }

    /// <summary>The path parameters of the request's route, where the type it names is mounted.</summary>
    private static IReadOnlyDictionary<string, object?> Address(RouteRegistry? routes, RunActionRqDto rq) =>
        AddressAt(routes, rq.Route, rq.ServerSideType);

    private static Dictionary<string, object?> AddressAt(RouteRegistry? routes, string? route, string? type)
    {
        var address = new Dictionary<string, object?>();
        if (RoutedTabs.EntryOf(routes, route, type) is not { } match)
        {
            // a [UI] route with parameters
            foreach (var (k, v) in RoutedTabs.Tables.Registry?.PathParams(route) ?? address) address[k] = v;
            return address;
        }
        foreach (var (k, v) in match.PathParams) address[k] = v;
        foreach (var (k, v) in match.Entry.FixedParams) address[k] = v;
        return address;
    }

    /// <summary><paramref name="record"/> with what the STORED one says its lists are about, whatever the
    /// page's state said.</summary>
    public static void KeepStored(object record, IReadOnlyDictionary<string, object?> stored)
    {
        foreach (var p in record.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance))
            if (p.CanWrite && stored.TryGetValue(Naming.CamelCase(p.Name), out var value)) p.SetValue(record, value);
    }

    /// <summary>What <paramref name="record"/> says its lists are about, before a page's state is bound over it.</summary>
    public static Dictionary<string, object?> Said(object record) =>
        record.GetType().GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.CanRead && Feeding(record.GetType()).Contains(Naming.CamelCase(p.Name)))
            .ToDictionary(p => Naming.CamelCase(p.Name), p => p.GetValue(record));
}
