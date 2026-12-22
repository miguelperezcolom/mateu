using System.Collections.Concurrent;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>The field rules an <see cref="IFieldOverrideStore"/> holds for the request's scope chain
/// (<see cref="IFieldRuleScopes"/>), resolved per field: required / visible / read-only, each null
/// when no scope of the chain says anything. The one place every path asks — the form's field
/// filter, the field's required and read-only flags, the client validations and rules, the server's
/// own check and the client-writable state — so they always agree (Java's FieldRuleOverrides).
///
/// <para>The request context rides an AsyncLocal set by the SyncHandler at the start of each
/// request; the merged answer per view is cached in it, so a render asking about forty fields calls
/// the store once. Outside a request (or with no store) nothing is overridden.</para></summary>
internal static class FieldRuleOverrides
{
    /// <summary>What the chain says about one field; the <c>*Scope</c> members name the scope each
    /// answer came from (for a future "overridden here" marker; not on the wire).</summary>
    internal sealed record Resolved(bool? Required, bool? Visible, bool? ReadOnly,
        string? RequiredScope = null, string? VisibleScope = null, string? ReadOnlyScope = null)
    {
        public static readonly Resolved None = new(null, null, null);

        /// <summary>Hidden by an override.</summary>
        public bool Hidden => Visible == false;

        /// <summary>Shown by an override (lifts [Hidden] / an IVisibilitySupplier).</summary>
        public bool Shown => Visible == true;

        /// <summary>Made read-only by an override.</summary>
        public bool Locked => ReadOnly == true;

        /// <summary>Made editable by an override (lifts [ReadOnly] / an IReadOnlySupplier).</summary>
        public bool Unlocked => ReadOnly == false;

        /// <summary>Whether the client may not write the field: hidden or read-only by an override.</summary>
        public bool NotClientWritable => Hidden || Locked;
    }

    private sealed class Context(IReadOnlyList<IFieldOverrideStore> stores, IReadOnlyList<IFieldRuleScopes> scopes,
        IReadOnlyDictionary<string, object?> appState, string? user)
    {
        public IReadOnlyList<IFieldOverrideStore> Stores { get; } = stores;
        private IReadOnlyList<string>? _chain;
        public readonly ConcurrentDictionary<string, IReadOnlyDictionary<string, Resolved>> Cache = new();

        public IReadOnlyList<string> Chain => _chain ??= ScopeChain(scopes, appState, user);
    }

    private static readonly AsyncLocal<Context?> Current = new();

    private static readonly IReadOnlyDictionary<string, Resolved> NoOverrides = new Dictionary<string, Resolved>();

    /// <summary>Starts the request's context: its stores and scope suppliers, its app state (the
    /// [AppContext] values) and the caller's name. No store → the context is cleared (no cost).</summary>
    internal static void Begin(IReadOnlyList<IFieldOverrideStore> stores, IReadOnlyList<IFieldRuleScopes> scopes,
        IReadOnlyDictionary<string, object?>? appState, string? user) =>
        Current.Value = stores.Count == 0
            ? null
            : new Context(stores, scopes, appState ?? new Dictionary<string, object?>(), user);

    /// <summary>Ends the request's context (tests; the next request replaces it anyway).</summary>
    internal static void End() => Current.Value = null;

    /// <summary>The overrides of the property <paramref name="propertyName"/> of the view
    /// <paramref name="viewType"/>.</summary>
    internal static Resolved Of(Type? viewType, string propertyName)
    {
        if (viewType is null || Current.Value is null) return Resolved.None;
        return ForView(viewType).TryGetValue(Naming.CamelCase(propertyName), out var resolved) ? resolved : Resolved.None;
    }

    /// <summary>Field id → its overrides, for every overridden field of <paramref name="viewType"/>.</summary>
    internal static IReadOnlyDictionary<string, Resolved> ForView(Type? viewType)
    {
        var context = Current.Value;
        if (viewType is null || context is null) return NoOverrides;
        var viewId = ViewIdOf(viewType);
        return context.Cache.GetOrAdd(viewId, id => Resolve(context.Stores, id, context.Chain));
    }

    /// <summary>The view id a store is asked with: the simple name of the form's type (a generic
    /// type without its arity suffix).</summary>
    internal static string ViewIdOf(Type viewType)
    {
        var name = viewType.Name;
        var tick = name.IndexOf('`');
        return tick > 0 ? name[..tick] : name;
    }

    /// <summary>The request's scope chain: the first <see cref="IFieldRuleScopes"/> answering a
    /// non-empty one, else <c>["global"]</c> (+ <c>user:&lt;name&gt;</c>).</summary>
    internal static IReadOnlyList<string> ScopeChain(IReadOnlyList<IFieldRuleScopes> scopes,
        IReadOnlyDictionary<string, object?> appState, string? user)
    {
        foreach (var supplier in scopes)
        {
            try
            {
                if (supplier.ScopeChain(appState, user) is { Count: > 0 } chain) return chain.ToList();
            }
            catch (Exception e) when (e is not OutOfMemoryException)
            {
                // a broken supplier has no say
            }
        }
        return FieldRuleScopes.FromAppContext(appState, user);
    }

    /// <summary>The stores' answers merged: per field and per attribute, the entry whose scope comes
    /// latest in the chain wins (a later store wins a tie); scopes outside the chain are ignored.</summary>
    internal static IReadOnlyDictionary<string, Resolved> Resolve(IReadOnlyList<IFieldOverrideStore> stores,
        string viewId, IReadOnlyList<string> chain)
    {
        var rank = new Dictionary<string, int>();
        for (var i = 0; i < chain.Count; i++) rank[chain[i]] = i;
        // field id → the winning entry per attribute [required, visible, readOnly] and its rank
        var winners = new Dictionary<string, (FieldOverride?[] Slot, int[] Best)>();
        var order = new List<string>();
        foreach (var store in stores)
        {
            IReadOnlyList<FieldOverride>? overrides;
            try
            {
                overrides = store.Overrides(viewId, chain.ToList());
            }
            catch (Exception e) when (e is not OutOfMemoryException)
            {
                continue; // a failing store has no say
            }
            if (overrides is null) continue;
            foreach (var entry in overrides)
            {
                if (entry?.FieldId is null || entry.Scope is null || !rank.TryGetValue(entry.Scope, out var position))
                    continue;
                if (!winners.TryGetValue(entry.FieldId, out var w))
                {
                    w = (new FieldOverride?[3], [-1, -1, -1]);
                    winners[entry.FieldId] = w;
                    order.Add(entry.FieldId);
                }
                bool?[] values = [entry.Required, entry.Visible, entry.ReadOnly];
                for (var a = 0; a < 3; a++)
                    if (values[a] is not null && position >= w.Best[a])
                    {
                        w.Best[a] = position;
                        w.Slot[a] = entry;
                    }
            }
        }
        if (order.Count == 0) return NoOverrides;
        var resolved = new Dictionary<string, Resolved>();
        foreach (var fieldId in order)
        {
            var slot = winners[fieldId].Slot;
            resolved[fieldId] = new Resolved(slot[0]?.Required, slot[1]?.Visible, slot[2]?.ReadOnly,
                slot[0]?.Scope, slot[1]?.Scope, slot[2]?.Scope);
        }
        return resolved;
    }
}
