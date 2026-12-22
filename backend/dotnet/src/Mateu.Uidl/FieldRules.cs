using System.Collections.Concurrent;

namespace Mateu.Uidl;

/// <summary>What one scope says about one field of a view: required, visible and read-only, each
/// null when the scope says nothing about it (each attribute is inherited independently down the
/// scope chain). <see cref="FieldId"/> is the field's wire id (the camel-cased property name,
/// <c>taxId</c>). (C# analogue of Java's io.mateu.uidl.data.FieldOverride.) EXPERIMENTAL — field
/// rules by scope (since 3.4).</summary>
public sealed record FieldOverride(string Scope, string FieldId, bool? Required = null, bool? Visible = null,
    bool? ReadOnly = null);

/// <summary>The field rules by scope of an app: required / visible / read-only switches per field
/// of a view, kept as data (an administrator changes them without a deploy) and inherited down a
/// scope chain (<see cref="IFieldRuleScopes"/>), the most specific scope winning per attribute.
/// The answer wins over the declaration, both ways ([Required], [Hidden], [ReadOnly] and the
/// per-view suppliers) — never over access rules ([EyesOnly], [ReadOnlyUnless], [DisabledUnless]),
/// a read-only view, a generated value or the technical id.
///
/// <para>Implemented by any parameterless class in the scanned assemblies, or registered as a
/// service; several stores' answers are concatenated. With none, nothing is overridden. Mateu asks
/// once per view per request.</para>
///
/// (C# analogue of Java's io.mateu.uidl.interfaces.FieldOverrideStore.) EXPERIMENTAL — field rules
/// by scope (since 3.4).</summary>
public interface IFieldOverrideStore
{
    /// <summary>Every entry of the scopes of <paramref name="scopeChain"/> (most general first) for
    /// the view <paramref name="viewId"/> — the simple name of the form's type (<c>Customer</c>).
    /// Mateu merges them: per field and per attribute the entry whose scope comes latest in the
    /// chain wins; entries for scopes outside the chain are ignored.</summary>
    IReadOnlyList<FieldOverride> Overrides(string viewId, IReadOnlyList<string> scopeChain);
}

/// <summary>The scope chain of a request for the field rules an <see cref="IFieldOverrideStore"/>
/// holds: opaque scope keys, MOST GENERAL FIRST — <c>["global", "region:NORTH", "site:BCN",
/// "user:ann"]</c>. Mateu does not know what a region or a site is, so the app says. Implemented by
/// any parameterless class in the scanned assemblies, or registered as a service; the first one
/// answering a non-empty chain wins. With none the chain is <c>["global"]</c>, plus
/// <c>user:&lt;name&gt;</c> when the host knows the caller. (C# analogue of Java's
/// io.mateu.uidl.interfaces.FieldRuleScopes.) EXPERIMENTAL — field rules by scope (since 3.4).</summary>
public interface IFieldRuleScopes
{
    /// <summary>The scope chain of the request, most general first; null or empty = not answered.
    /// <paramref name="appState"/> carries the request's [AppContext] values (the header's
    /// selectors), <paramref name="user"/> the caller's name (null when anonymous).
    /// <see cref="FieldRuleScopes.FromAppContext"/> builds the usual chain.</summary>
    IReadOnlyList<string>? ScopeChain(IReadOnlyDictionary<string, object?> appState, string? user);
}

/// <summary>Helpers for <see cref="IFieldRuleScopes"/>. EXPERIMENTAL — field rules by scope
/// (since 3.4).</summary>
public static class FieldRuleScopes
{
    /// <summary>The scope every chain starts with.</summary>
    public const string Global = "global";

    /// <summary><c>global</c>, then <c>&lt;name&gt;:&lt;value&gt;</c> for each of
    /// <paramref name="appContextFields"/> that has a value in <paramref name="appState"/>, in the
    /// order given, then <c>user:&lt;name&gt;</c> when the caller is known:
    /// <c>FromAppContext(appState, user, "region", "site")</c> → <c>["global", "region:NORTH",
    /// "site:BCN", "user:ann"]</c>. A context with no value is left out.</summary>
    public static IReadOnlyList<string> FromAppContext(IReadOnlyDictionary<string, object?>? appState, string? user,
        params string[] appContextFields)
    {
        var chain = new List<string> { Global };
        if (appState is not null && appContextFields is not null)
            foreach (var name in appContextFields)
                if (name is not null && appState.TryGetValue(name, out var value)
                    && value?.ToString() is { } text && !string.IsNullOrWhiteSpace(text))
                    chain.Add(name + ":" + text);
        if (!string.IsNullOrWhiteSpace(user)) chain.Add("user:" + user);
        return chain;
    }
}

/// <summary>An <see cref="IFieldOverrideStore"/> in memory, for tests, samples and prototypes: set
/// the rules with <see cref="Required"/>, <see cref="Visible"/> and <see cref="ReadOnly"/> (each
/// attribute on its own; null clears it) and register the instance as a service — or subclass it
/// with a parameterless constructor that seeds the rules, so the assembly scan finds it.
/// Thread-safe. A real app keeps its rules in its own table — (scope, view, field, three nullable
/// booleans) — behind the same interface. (C# analogue of Java's
/// io.mateu.core.infra.fieldrules.InMemoryFieldOverrideStore.) EXPERIMENTAL — field rules by scope
/// (since 3.4).</summary>
public class InMemoryFieldOverrideStore : IFieldOverrideStore
{
    private readonly record struct Key(string Scope, string ViewId, string FieldId);

    private readonly ConcurrentDictionary<Key, FieldOverride> _entries = new();

    /// <inheritdoc />
    public IReadOnlyList<FieldOverride> Overrides(string viewId, IReadOnlyList<string> scopeChain) =>
        _entries.Where(e => e.Key.ViewId == viewId && scopeChain.Contains(e.Key.Scope))
            .Select(e => e.Value).ToList();

    /// <summary>In <paramref name="scope"/>, the field is required (true), optional (false) or as
    /// the scopes above say (null).</summary>
    public InMemoryFieldOverrideStore Required(string scope, string viewId, string fieldId, bool? required) =>
        Update(scope, viewId, fieldId, o => o with { Required = required });

    /// <summary>In <paramref name="scope"/>, the field is shown (true), hidden (false) or as the
    /// scopes above say (null).</summary>
    public InMemoryFieldOverrideStore Visible(string scope, string viewId, string fieldId, bool? visible) =>
        Update(scope, viewId, fieldId, o => o with { Visible = visible });

    /// <summary>In <paramref name="scope"/>, the field is read-only (true), editable (false) or as
    /// the scopes above say (null).</summary>
    public InMemoryFieldOverrideStore ReadOnly(string scope, string viewId, string fieldId, bool? readOnly) =>
        Update(scope, viewId, fieldId, o => o with { ReadOnly = readOnly });

    /// <summary>Forgets everything <paramref name="scope"/> says about the field.</summary>
    public InMemoryFieldOverrideStore Clear(string scope, string viewId, string fieldId)
    {
        _entries.TryRemove(new Key(scope, viewId, fieldId), out _);
        return this;
    }

    /// <summary>Forgets every rule.</summary>
    public InMemoryFieldOverrideStore ClearAll()
    {
        _entries.Clear();
        return this;
    }

    private InMemoryFieldOverrideStore Update(string scope, string viewId, string fieldId,
        Func<FieldOverride, FieldOverride> change)
    {
        ArgumentNullException.ThrowIfNull(scope);
        ArgumentNullException.ThrowIfNull(viewId);
        ArgumentNullException.ThrowIfNull(fieldId);
        var key = new Key(scope, viewId, fieldId);
        lock (_entries)
        {
            var current = _entries.TryGetValue(key, out var found) ? found : new FieldOverride(scope, fieldId);
            var updated = change(current);
            if (updated.Required is null && updated.Visible is null && updated.ReadOnly is null)
                _entries.TryRemove(key, out _);
            else
                _entries[key] = updated;
        }
        return this;
    }
}
