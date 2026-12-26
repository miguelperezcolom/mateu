using System.Collections.Concurrent;
using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>Requests that name the class of a record, and not the one of its list.</summary>
internal sealed partial class SyncHandler
{
    /// <summary>A request may name a class that some list declares as a part of itself (its records' page or one of their
    /// forms, its filters, or a class nested in one of them) when the application registers it (a component adapter draws
    /// it): having no page of its own, it is judged by those lists. When one of them is closed to the caller, by an address
    /// or by a role on its class, another has to open the record to them, or be open to them when it is of its filters; or,
    /// unless an address closes the very class of the records, a page they may open has to show the class or say an action
    /// answers it.
    /// <para>A list is judged too, when it is only within others (inside a record, at any depth, or in the dialog of a
    /// field): with nothing of those open to the caller, something else open to them has to show it.
    /// So is a form the application doesn't register, which the server finds through the page that holds it: an open one
    /// has to.</para></summary>
    private void EnsureRecordOfAnOpenList(RunActionRqDto rq)
    {
        // it asks the same of the same classes for every page of the application: each is answered once
        Asked.Value = new Answers();
        try { JudgeByTheLists(rq); }
        finally { Asked.Value = null; }
    }

    /// <summary>What was already answered for the caller of this request, while it is judged and no longer.</summary>
    private sealed class Answers
    {
        public readonly Dictionary<string, (List<string> Every, List<string> Inline)> Bindings = [];
        public readonly Dictionary<Type, bool> AtAnOpenAddress = [], OpensSomeRecord = [];
        public List<RouteEntry>? Closed;
    }

    private static readonly AsyncLocal<Answers?> Asked = new();

    private static TAnswer Once<TKey, TAnswer>(Dictionary<TKey, TAnswer>? answers, TKey of, Func<TAnswer> answer) where TKey : notnull =>
        answers is null ? answer() : answers.TryGetValue(of, out var known) ? known : answers[of] = answer();

    private void JudgeByTheLists(RunActionRqDto rq)
    {
        if ((registry.TypeByName(rq.ServerSideType) ?? RoutedTabs.IslandCrud(registry, rq.Route, rq.ServerSideType)?.Type) is not { } form
            || EveryAddressOf(form).Any()) return;
        var known = KnownLists();
        List<Type> lists = IsList(form) ? [] : [.. known.Where(list => IsOfTheRecords(list, form) || IsOfTheFilters(list, form))];
        bool IsWhollyClosed(Type list) => !IsForTheCaller(list) || !IsAtAnOpenAddress(list);
        bool OpensNone(Type list) => IsWhollyClosed(list) || !OpensSomeRecord(list);
        var within = known.Any(list => list != form
            && ((RecordsOf(list).Concat(AnsweredBy(list, ofARecord: true)).Any(r => r == form || Within(r).Contains(form)) && OpensNone(list))
                || (AnsweredBy(list, ofARecord: false).Concat(FiltersOf(list) is { } f ? [f] : []).Any(a => a == form || Within(a).Contains(form)) && IsWhollyClosed(list))));
        bool Closes(Type list) => !IsForTheCaller(list) || (IsOfTheRecords(list, form) && ClosedAddressesOf(list).Count > 0)
            || (IsOfTheFilters(list, form) && !IsAtAnOpenAddress(list));
        var pages = Pages().Where(p => EveryAddressOf(p).Any());
        within = within || (!IsList(form) && registry.Registered(form.FullName) is null && pages.Any(p => Within(p).Contains(form)));
        if (!within && !lists.Any(Closes)) return;
        var byAddress = lists.Any(list => RecordsOf(list).Contains(form) && ClosedAddressesOf(list).Count > 0);
        // what the pages they may open show: in a list, or as a record of one, and what is in none
        var (theirs, shown) = (new HashSet<Type>(), new HashSet<Type>());
        void Look(Type type, bool ofAList)
        {
            if (!IsForTheCaller(type) || !(ofAList || IsList(type) ? theirs : shown).Add(type)) return;
            var aList = IsList(type);
            var opensNone = aList && OpensNone(type);
            var closed = opensNone ? RecordsOf(type) : [];
            var kept = KeptFromTheCaller(type, rq.Route);
            foreach (var (gate, held, by, of) in ShownBy(type).OrderByDescending(m => m.Of == Of.Itself)) // what its own actions answer is no record of a list
                if (!(of != Of.Itself && closed.Contains(held)) && !(opensNone && of == Of.ARecord) && !kept.Contains(by) && ActionGuard.Authorized(gate))
                    Look(held, ofAList || (aList && of != Of.Itself));
        }
        foreach (var page in pages.Where(IsAtAnOpenAddress)) Look(page, false);
        if (within && !theirs.Contains(form) && !shown.Contains(form)) ActionGuard.Deny($"nothing open to the caller shows {form.FullName}");
        if (IsList(form) || lists.Count == 0 || (!byAddress && shown.Contains(form))) return;
        var ofAForm = (rq.ActionId ?? "").StartsWith("nested-form-action-", StringComparison.Ordinal);
        foreach (var list in lists.Where(theirs.Contains))
        {
            if (IsOfTheFilters(list, form) && IsAtAnOpenAddress(list)) return;
            if (!IsOfTheRecords(list, form)) continue;
            try
            {
                var element = RecordsOf(list)[0];
                EnsurePageReachable(list, element, "", null, false, ofAForm, rq,
                    OfflineCatalog.CrudElement(list) is null ? _ => null : id => FindIn(Activator.CreateInstance(list)!)(id));
                return;
            }
            catch (MateuForbiddenException) { } // another one may
        }
        ActionGuard.Deny($"no list opens this {form.FullName} to the caller");
    }

    /// <summary>The members of a page that its files, and those of what it extends, hide from the caller or refuse them
    /// to run, by their wire names.</summary>
    private HashSet<string> KeptFromTheCaller(Type page, string? route)
    {
        var kept = new HashSet<string>();
        for (var type = page; type is not null && type != typeof(object); type = type.BaseType)
        {
            var (hidden, _, refused, _) = KeptByFiles(type, route);
            kept.UnionWith(hidden);
            kept.UnionWith(refused);
        }
        return kept;
    }

    private IEnumerable<string> EveryAddressOf(Type page) => page.FullName is { } name ? registry.RoutesOf(name).Concat(Lazily(() => BindingsOf(name).Every)) : [];

    private static IEnumerable<string> Lazily(Func<IEnumerable<string>> more)
    {
        foreach (var each in more()) yield return each;
    }

    private IEnumerable<Type> Pages() => registry.RegisteredTypes
        .Concat(_routes.Authored().Routes.Select(e => e.ViewModel).Concat(_yaml.InlineBindings().Keys).Select(registry.TypeByName).OfType<Type>()).Distinct();

    /// <summary>Whether one of the addresses of a class is open to the caller, or it has none. Where an app serves it is
    /// not one of them: it is closed there too.</summary>
    private bool IsAtAnOpenAddress(Type type) => Once(Asked.Value?.AtAnOpenAddress, type, () => type.FullName is not { } name
        || registry.RoutesOf(name).Take(1).Any(IsOpen)
        || (BindingsOf(name).Every is var every && (every.Count == 0 ? registry.RoutesOf(name).Count == 0 : every.Any(IsOpen))));

    private bool IsOpen(string address) => _routes.IsReachable(address, ActionGuard.Authorized);

    /// <summary>Whether the caller may open one of its records: any other, or one with an address of its own.</summary>
    private bool OpensSomeRecord(Type list) => Once(Asked.Value?.OpensSomeRecord, list, () =>
    {
        var closed = ClosedRoutes().ToList();
        return closed.Count == 0 || _routes.Authored().Routes.SelectMany(e => (e.Route ?? "").Trim('/').Split('/'))
            .Where(id => id.Length > 0 && id[0] != ':' && id is not ("new" or "edit")).Prepend("any-other").Distinct()
            .Any(OpenRecordsOf(list, "", closed));
    });

    private List<Type> KnownLists()
    {
        var known = new HashSet<Type>();
        foreach (var page in Pages()) if (known.Add(page)) known.UnionWith(Within(page));
        return [.. known.Where(IsList).OrderBy(t => t.FullName, StringComparer.Ordinal)];
    }

    private static bool IsOfTheRecords(Type list, Type form) => RecordsOf(list).Any(r => r == form || FormsIn(r).Contains(form));

    /// <summary>The filters are for whoever may open the list, whatever closes its records.</summary>
    private static bool IsOfTheFilters(Type list, Type form) => FiltersOf(list) is { } filters
        && (filters == form || FormsIn(filters).Contains(form));

    /// <summary>None when they are of the class of its records.</summary>
    private static Type? FiltersOf(Type list) => list.GetInterfaces()
        .FirstOrDefault(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IFilterable<>))?.GetGenericArguments()[0] is { } filters
        && !RecordsOf(list).Contains(filters) ? filters : null;

    private static readonly ConcurrentDictionary<Type, HashSet<Type>> EverythingIn = new(), FormsOf = new();

    /// <summary>Everything a class shows, at any depth.</summary>
    private static HashSet<Type> Within(Type type) => EverythingIn.GetOrAdd(type, t => Reached(t, _ => true));

    /// <summary>The same, without going into the lists.</summary>
    private static HashSet<Type> FormsIn(Type record) => FormsOf.GetOrAdd(record, t => Reached(t, held => !IsList(held)));

    private static HashSet<Type> Reached(Type from, Func<Type, bool> into)
    {
        var all = new HashSet<Type>();
        Type[] next = [from];
        // no page is as deep as that, and a generic class may hold another of itself without end
        for (var depth = 0; depth < 8 && next.Length > 0; depth++)
            next = [.. next.Where(into).SelectMany(ShownBy).Select(m => m.Held).Where(all.Add)];
        return all;
    }

    private static bool IsList(Type type) => OfflineCatalog.CrudElement(type) is not null
        || CapabilityProfile.Of(type) is not null || ReflectionMapper.ListingTypes(type) is not null;

    private static Type[] RecordsOf(Type list) => OfflineCatalog.CrudElement(list) is { } element ? [element]
        : CapabilityProfile.Of(list) is { } p ? [p.DetailType, p.EditorType, p.FormType, p.RowType]
        : ReflectionMapper.ListingTypes(list) is { } types ? [types.Row] : [];

    /// <summary>What the actions of a list say they answer: its own ones, or those that it puts on the page of a record.</summary>
    private static IEnumerable<Type> AnsweredBy(Type list, bool ofARecord) => AnsweredOf.GetOrAdd((list, ofARecord), key =>
        [.. ActionGuard.Actions(key.List, ofAList: true).Where(a => a.OfARecord == key.OfARecord).SelectMany(a => ClassesIn(a.Method.ReturnType))
            .Where(held => !Meta.IsOfTheRuntime(held) && !held.IsGenericParameter).Distinct()]);

    private static readonly ConcurrentDictionary<(Type List, bool OfARecord), Type[]> AnsweredOf = new();

    /// <summary>What a member is of: an action of the class itself, one that a list puts on the page of a record, or neither.</summary>
    private enum Of { None, Itself, ARecord }

    private static readonly ConcurrentDictionary<Type, (EyesOnlyAttribute? For, Type Held, string By, Of Of)[]> Shown = new();

    /// <summary>What a class shows, and whom each is for: the classes of its properties and the selectors they open, what
    /// its menu and its actions say they answer, and the records and filters of a list; and the member that does.</summary>
    private static (EyesOnlyAttribute? For, Type Held, string By, Of Of)[] ShownBy(Type type) => Shown.GetOrAdd(type, t =>
    {
        if (Meta.IsOfTheRuntime(t) || t.Assembly == typeof(UIAttribute).Assembly || t.IsEnum) return [];
        return [.. t.GetProperties().Select(p => (Gate: ActionGuard.Gate(p), Type: p.PropertyType, By: Naming.CamelCase(p.Name), Of: Of.None))
            .Concat(t.GetMethods().Where(m => m.Find<MenuItemAttribute>() is not null).Select(m => (ActionGuard.Gate(m), m.ReturnType, Naming.CamelCase(m.Name), Of.None)))
            .Concat(ActionGuard.Actions(t).Select(a => (ActionGuard.Gate(a.Method), a.Method.ReturnType, Naming.CamelCase(a.Method.Name), a.OfARecord ? Of.ARecord : Of.Itself)))
            .Concat(t.GetProperties().Where(p => p.Find<SearchableAttribute>()?.Selector is not null).Select(p => (ActionGuard.Gate(p), p.Find<SearchableAttribute>()!.Selector!, Naming.CamelCase(p.Name), Of.None)))
            .Concat(RecordsOf(t).Concat(FiltersOf(t) is { } f ? [f] : []).Select(r => ((EyesOnlyAttribute?)null, r, "", Of.None)))
            .SelectMany(m => ClassesIn(m.Item2).Select(held => (m.Item1, held, m.Item3, m.Item4)))
            .Where(m => !Meta.IsOfTheRuntime(m.held) && !m.held.IsGenericParameter).Distinct()];
    });
}
