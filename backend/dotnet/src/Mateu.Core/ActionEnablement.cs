using System.Collections;
using System.Reflection;
using System.Text.Json;
using System.Text.RegularExpressions;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>
/// The enablement of a button (design/backoffice-components.md §B, implementation contract): the
/// <c>Selection</c> sugar compiled into <c>enabledWhen</c>, and the SERVER re-check (D-B2) — before
/// an action runs, the <c>enabledWhen</c> of the button that dispatches it is evaluated with
/// <see cref="ProxyExpression"/> over <c>state</c> (the component state), <c>appState</c>,
/// <c>selection</c> and <c>selectionCount</c>; false → refused with the button's interpolated
/// <c>disabledReason</c> (else <see cref="NotAvailable"/>) and the method never runs. An expression
/// naming a client-only root (<c>data</c>, <c>appData</c>) or outside the subset is not checked.
/// The .NET twin of Java's ActionEnablement and Python's action_enablement.
/// </summary>
internal static class ActionEnablement
{
    /// <summary>The refusal when the button declares no reason (identical in the three backends).</summary>
    public const string NotAvailable = "This action is not available.";

    /// <summary>The refusal when the page says the button is enabled and the stored record no longer does.</summary>
    public const string NoLonger = "This is no longer possible. Reload the page and try again.";

    /// <summary>The roots only the browser has: an expression naming one is not re-checked.</summary>
    private static readonly string[] ClientOnly = ["data", "appData"];

    /// <summary>A button's enablement as it goes on the wire.</summary>
    internal sealed record Compiled(string? EnabledWhen, string? DisabledReason, bool RowsSelectedRequired);

    /// <summary>The <paramref name="selection"/> sugar compiled into <c>enabledWhen</c>: ANDed BEFORE a
    /// declared one, with the default reason only when neither a reason nor an expression is declared;
    /// <see cref="Selection.Many"/> also requires selected rows. <paramref name="openItem"/>: an action of
    /// a collection-detail page, whose selection is the OPEN ITEM (it has no checked rows, so
    /// <c>selectionCount</c> would always be 0).</summary>
    internal static Compiled Compile(Selection selection, string? enabledWhen, string? disabledReason,
        bool openItem = false)
    {
        enabledWhen = Blank(enabledWhen);
        disabledReason = Blank(disabledReason);
        var (rule, reason) = selection switch
        {
            Selection.None when openItem => ("!state._selectedId", "Clear the selection first"),
            Selection.One or Selection.Many when openItem => ("!!state._selectedId", "Select an item"),
            Selection.None => ("selectionCount == 0", "Clear the selection first"),
            Selection.One => ("selectionCount == 1", "Select one row"),
            Selection.Many => ("selectionCount >= 1", "Select at least one row"),
            _ => ((string?)null, (string?)null),
        };
        if (rule is null) return new Compiled(enabledWhen, disabledReason, false);
        var compiled = enabledWhen is null ? rule : $"({rule}) && ({enabledWhen})";
        var why = disabledReason ?? (enabledWhen is null ? reason : null);
        return new Compiled(compiled, why, selection == Selection.Many && !openItem);
    }

    /// <summary>The declared tree members of an action method: each from the first of [Toolbar],
    /// [ListToolbarButton], [Button] declaring it.</summary>
    internal sealed record Declared(string? Section, string? EnabledWhen, string? VisibleWhen,
        string? DisabledReason, string? Confirm, Selection Selection, bool OpenItem = false)
    {
        public Compiled Compiled => Compile(Selection, EnabledWhen, DisabledReason, OpenItem);
    }

    internal static Declared Of(MethodInfo m)
    {
        var toolbar = m.Find<ToolbarAttribute>();
        var bulk = m.Find<ListToolbarButtonAttribute>();
        var button = m.Find<ButtonAttribute>();
        string? First(Func<ToolbarAttribute, string?> t, Func<ListToolbarButtonAttribute, string?> l,
            Func<ButtonAttribute, string?> b) =>
            Blank(toolbar is null ? null : t(toolbar)) ?? Blank(bulk is null ? null : l(bulk))
            ?? Blank(button is null ? null : b(button));
        var selection = toolbar?.Selection is { } ts and not Selection.Any ? ts
            : bulk?.Selection is { } ls and not Selection.Any ? ls
            : button?.Selection ?? Selection.Any;
        return new Declared(
            First(t => t.Section, l => l.Section, b => b.Section),
            First(t => t.EnabledWhen, l => l.EnabledWhen, b => b.EnabledWhen),
            First(t => t.VisibleWhen, l => l.VisibleWhen, b => b.VisibleWhen),
            First(t => t.DisabledReason, l => l.DisabledReason, b => b.DisabledReason),
            First(t => t.Confirm, l => l.Confirm, b => b.Confirm),
            selection,
            typeof(ICollectionDetail).IsAssignableFrom(m.DeclaringType));
    }

    /// <summary>A declared button's wire with its tree members (the selection compiled).</summary>
    internal static ButtonDto Dressed(ButtonDto dto, MethodInfo m)
    {
        var declared = Of(m);
        var compiled = declared.Compiled;
        return dto with
        {
            Section = declared.Section,
            EnabledWhen = compiled.EnabledWhen,
            VisibleWhen = declared.VisibleWhen,
            DisabledReason = compiled.DisabledReason,
            Confirm = declared.Confirm,
            RowsSelectedRequired = dto.RowsSelectedRequired || compiled.RowsSelectedRequired,
        };
    }

    // ── the server re-check (D-B2) ──────────────────────────────────────────────────────────

    /// <summary>Refuses <paramref name="actionId"/> when the button dispatching it declares an
    /// <c>enabledWhen</c> that is false for this request.
    /// <paramref name="posted"/>: the request as the browser sent it, when <paramref name="rq"/> carries the
    /// stored rows in the place of the selected ones.</summary>
    internal static void Ensure(object? instance, MethodInfo? method, string actionId, RunActionRqDto rq, RunActionRqDto? posted = null)
    {
        var (enabledWhen, reason) = Find(instance, method, actionId);
        if (enabledWhen is null) return;
        var grid = method is null ? null : BulkBarGridOf(method, actionId);
        var scope = ScopeOf(rq, grid);
        // null: outside the subset, only the client decides
        bool? Holds(Scope over)
        {
            try
            {
                return ProxyExpression.NamesRoot(enabledWhen, ClientOnly) ? null
                    : ProxyExpression.Truthy(ProxyExpression.EvaluateWithRoots(enabledWhen, over.State, over.Roots));
            }
            catch (ProxyExpression.UnsupportedException) { return null; }
            catch (Exception e)
            {
                // nobody can say it is enabled: a member of a missing value…
                EditableNow.Warn($"refused: '{actionId}' of {rq.ServerSideType} is enabled when \"{enabledWhen}\", which cannot be evaluated over what the page holds ({e.GetType().Name}). Write it so that it can be when a value is missing (state.name?.length > 0)");
                return false;
            }
        }
        var record = PageScope.Current?.Record;
        var gone = record is { Stored: null };
        if (Holds(scope) is not { } enabled || (enabled && !gone)) return;
        // the page is behind the store: it says itself that the button is enabled
        if (gone || ((record is not null || posted is not null) && Holds(ScopeOf(posted ?? rq, grid, asSent: true)) == true))
            throw new UserFacingException(NoLonger);
        var text = reason is null ? null : Blank(Interpolate(reason, scope with { State = PageScope.Seen(scope.State) }));
        throw new UserFacingException(text ?? NotAvailable);
    }

    /// <summary>The <c>enabledWhen</c> (and reason) of the button that dispatches
    /// <paramref name="actionId"/>: the action method's attributes first, then a fluent button of the
    /// view's component tree, then an app header action.</summary>
    private static (string? EnabledWhen, string? Reason) Find(object? instance, MethodInfo? method, string actionId)
    {
        if (method is not null)
        {
            var compiled = Of(method).Compiled;
            if (compiled.EnabledWhen is not null) return (compiled.EnabledWhen, compiled.DisabledReason);
        }
        if (instance is IComponentTreeSupplier supplier)
        {
            IComponent? tree;
            try { tree = supplier.Component(); }
            catch (Exception e) { throw Undrawn(instance, actionId, e); }
            if (FindButton(tree, actionId, new HashSet<object>(ReferenceEqualityComparer.Instance), 0) is { } b)
                return (Blank(b.EnabledWhen), Blank(b.DisabledReason));
        }
        if (instance is IAppActionsSupplier app)
        {
            IReadOnlyList<AppHeaderAction>? actions;
            try { actions = app.AppActions(); }
            catch (Exception e) { throw Undrawn(instance, actionId, e); }
            if (FindHeaderAction(actions, actionId) is { } h)
                return (Blank(h.EnabledWhen), Blank(h.DisabledReason));
        }
        return (null, null);
    }

    /// <summary>Nobody can say whether the button is enabled: it is not.</summary>
    private static UserFacingException Undrawn(object instance, string actionId, Exception failure)
    {
        EditableNow.Warn($"{instance.GetType().FullName} could not be drawn, so '{actionId}' is refused: {failure.Message}");
        return new UserFacingException(NotAvailable);
    }

    private static AppHeaderAction? FindHeaderAction(IEnumerable<AppHeaderAction>? actions, string actionId)
    {
        foreach (var a in actions ?? [])
        {
            if (a.ActionId == actionId && Blank(a.EnabledWhen) is not null) return a;
            if (FindHeaderAction(a.Children, actionId) is { } child) return child;
        }
        return null;
    }

    /// <summary>The first fluent <see cref="Button"/> of the tree dispatching
    /// <paramref name="actionId"/> that declares an <c>enabledWhen</c>.</summary>
    private static Button? FindButton(object? node, string actionId, HashSet<object> seen, int depth)
    {
        if (node is null or string || depth > 64) return null;
        var t = node.GetType();
        if (t.IsPrimitive || t.IsEnum || t.IsValueType) return null;
        if (!seen.Add(node)) return null;
        if (node is Button b && b.ActionId == actionId && Blank(b.EnabledWhen) is not null) return b;
        if (node is IEnumerable items)
        {
            foreach (var item in items)
                if (FindButton(item, actionId, seen, depth + 1) is { } found) return found;
            return null;
        }
        if (t.Assembly != typeof(Button).Assembly) return null;
        foreach (var p in t.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            if (!p.CanRead || p.GetIndexParameters().Length > 0 || p.PropertyType == typeof(string)) continue;
            object? value;
            try { value = p.GetValue(node); }
            catch { continue; }
            if (FindButton(value, actionId, seen, depth + 1) is { } found) return found;
        }
        return null;
    }

    private sealed record Scope(IReadOnlyDictionary<string, object?> State, IReadOnlyDictionary<string, object?> Roots);

    /// <summary>The grid a bulk-bar button ([Button(ForGrid)]) acts on, as its state key reads —
    /// under the nested form it lives in (<c>nested-form-action-&lt;path&gt;-&lt;method&gt;</c>);
    /// null for any other button (Java's ActionEnablement.bulkBarGridOf).</summary>
    private static string? BulkBarGridOf(MethodInfo method, string actionId)
    {
        if (ReflectionMapper.ForGridOf(method) is not { } grid) return null;
        var path = "";
        if (actionId.StartsWith(ReflectionMapper.NestedFormActionPrefix, StringComparison.Ordinal))
        {
            var rest = actionId[ReflectionMapper.NestedFormActionPrefix.Length..];
            var last = rest.LastIndexOf('-');
            if (last >= 0) path = rest[..(last + 1)];
        }
        return path + grid;
    }

    private static Scope ScopeOf(RunActionRqDto rq, string? listingId = null, bool asSent = false)
    {
        // as the page has checked it: a read-only status is not the request's to say
        var sent = rq.ComponentState ?? new Dictionary<string, object?>();
        var state = asSent ? sent : PageScope.Checked(sent);
        var selection = SelectionOf(state, listingId);
        return new Scope(state, new Dictionary<string, object?>
        {
            ["appState"] = (IReadOnlyDictionary<string, object?>)(rq.AppState ?? new Dictionary<string, object?>()),
            ["selection"] = selection,
            ["selectionCount"] = (double)Count(selection),
        });
    }

    /// <summary>The selected rows: <c>state.crud_selected_items</c> when it is a list, else the first
    /// (by ordinal sorted key) <c>*_selected_items</c> holding a list, else an empty list.</summary>
    internal static object SelectionOf(IReadOnlyDictionary<string, object?> state, string? listingId)
    {
        // a button acting on ONE listing or grid (a bulk bar's): that grid's selection first
        // (the clients' selectionOf(state, listingId))
        if (listingId is not null && state.TryGetValue(listingId + "_selected_items", out var own) && IsList(own))
            return own!;
        return SelectionOf(state);
    }

    internal static object SelectionOf(IReadOnlyDictionary<string, object?> state)
    {
        if (state.TryGetValue("crud_selected_items", out var crud) && IsList(crud)) return crud!;
        foreach (var key in state.Keys.Where(k => k.EndsWith("_selected_items", StringComparison.Ordinal))
                     .OrderBy(k => k, StringComparer.Ordinal))
            if (IsList(state[key])) return state[key]!;
        return new List<object?>();
    }

    private static bool IsList(object? v) =>
        v is JsonElement { ValueKind: JsonValueKind.Array } || (v is IList && v is not string);

    private static int Count(object selection) => selection switch
    {
        JsonElement { ValueKind: JsonValueKind.Array } el => el.GetArrayLength(),
        IList list => list.Count,
        _ => 0,
    };

    private static readonly Regex Placeholder = new(@"\$\{([^}]*)\}", RegexOptions.Compiled);

    /// <summary>A <c>${…}</c> text against the scope: what cannot be evaluated renders empty.</summary>
    private static string Interpolate(string text, Scope scope) =>
        Placeholder.Replace(text, m =>
        {
            try
            {
                var value = ProxyExpression.EvaluateWithRoots(m.Groups[1].Value.Trim(), scope.State, scope.Roots);
                return value is null || ReferenceEquals(value, ProxyExpression.Undefined) ? "" : ProxyExpression.Text(value);
            }
            catch (Exception)
            {
                return "";
            }
        });

    private static string? Blank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;
}
