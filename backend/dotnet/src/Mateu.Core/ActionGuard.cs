using Mateu.Dtos;
using System.Collections;
using System.Reflection;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

/// <summary>The security gate of the action pipeline (mirrors Java's action authorization).
///
/// <para>An actionId arrives from the wire, so it must only ever reach a method that is DECLARED
/// as an action. <see cref="ResolveAction"/> accepts a public instance method (never one declared
/// by <see cref="object"/>, never a property/event accessor, never a generic definition) whose
/// camelCase name is the actionId AND that is either</para>
/// <list type="bullet">
/// <item>marked as an action: [Action], [Button] or [Fab] (directly or through a composed
/// attribute), or</item>
/// <item>advertised by the view itself: an [OnRowSelected] value, a [SubscribeTo] action, the
/// IRefreshOnChange refresh action, a [Section] affordance (EditAction/AddAction/ViewMoreAction),
/// any *ActionId of the view's component tree (fluent archetype
/// tree, [AutoPage]-inferred tree or the YAML layout bound to it), of its IRuleSupplier rules or of
/// its IAppActionsSupplier header actions.</item>
/// </list>
/// <para>Methods declared by the framework's own base classes (Mateu.Uidl / Mateu.Core) are never
/// reachable through the advertised path — only when they carry an action marker. Bulk row
/// actions (<c>action-on-row-*</c>) only reach [ListToolbarButton] methods
/// (<see cref="ResolveRowAction"/>).</para>
///
/// <para>Once resolved, <see cref="EnsureMayInvoke"/> enforces the access attributes at
/// invocation — [DisabledUnless] and [EyesOnly] ([Audience] is a projection, not a gate) — and <see cref="EnsureViewVisible"/>
/// enforces a class-level [EyesOnly] on a view resolved from the wire.</para></summary>
internal static class ActionGuard
{
    /// <summary>The identity provider of the request being handled (AsyncLocal because the
    /// SyncHandler is a singleton shared across requests).</summary>
    private static readonly AsyncLocal<Func<Identity?>?> IdentitySource = new();

    private static readonly HashSet<Assembly> FrameworkAssemblies =
        [typeof(ButtonAttribute).Assembly, typeof(ActionGuard).Assembly, typeof(Mateu.Dtos.ActionDto).Assembly];

    internal static void SetIdentity(Func<Identity?>? source) => IdentitySource.Value = source;

    /// <summary>The identity of the request being handled (null when anonymous).</summary>
    internal static Identity? CurrentIdentity() => IdentitySource.Value?.Invoke();

    /// <summary>Whether the caller passes <paramref name="gate"/> — the same rule as the mapper
    /// (Java's Authorizer): AND across declared dimensions, OR within each; nothing declared →
    /// unrestricted; no identity → unauthorized.</summary>
    internal static bool Authorized(IdentityGatedAttribute? gate) =>
        gate is null || Satisfies(gate.Roles, gate.Groups, gate.Scopes, gate.Permissions, IdentitySource.Value?.Invoke());

    /// <summary>Whether the caller satisfies an <see cref="Access"/> authored as data (YAML
    /// <c>access:</c> / <c>eyesOnly:</c> / <c>readOnlyUnless:</c> / <c>disabledUnless:</c>) — the SAME
    /// predicate as the attributes: one rule, two spellings.</summary>
    internal static bool Authorized(Access? access) =>
        access is null || Satisfies(access.RolesOrEmpty, access.GroupsOrEmpty, access.ScopesOrEmpty,
            access.PermissionsOrEmpty, IdentitySource.Value?.Invoke());

    /// <summary>The identity predicate shared by every gate: AND across declared dimensions, OR
    /// within each; nothing declared → true; no identity → false.</summary>
    internal static bool Satisfies(IReadOnlyList<string> roles, IReadOnlyList<string> groups,
        IReadOnlyList<string> scopes, IReadOnlyList<string> permissions, Identity? id)
    {
        if (roles.Count + groups.Count + scopes.Count + permissions.Count == 0) return true;
        if (id is null) return false;
        return Matches(roles, id.Roles) && Matches(groups, id.Groups)
               && Matches(scopes, id.Scopes) && Matches(permissions, id.Permissions);

        static bool Matches(IReadOnlyList<string> declared, IReadOnlyList<string>? held) =>
            declared.Count == 0 || (held is not null && declared.Any(held.Contains));
    }

    /// <summary>Whether the wire may WRITE this property: an [EyesOnly] field the caller cannot see
    /// or a [ReadOnlyUnless]/[DisabledUnless] field (or class) the caller cannot edit is dropped, keeping the
    /// server-side value (mirrors Java's Hydrater).</summary>
    internal static bool MayWrite(PropertyInfo p) =>
        // what the server said itself is not the caller's to be refused
        PageScope.Current is { ServerSays: true } || (Opened(p) && !ShutByAFile(p));

    /// <summary>What the class itself says of writing the property.</summary>
    internal static bool Opened(PropertyInfo p) => ReadableValues.Shown(p) && LeavesOpen(p) && LeavesEnabled(p);

    /// <summary>Whether a definition file that is of the property's class hides it from this caller or locks it: all
    /// the files of the class count, wherever the object is.</summary>
    internal static bool ShutByAFile(PropertyInfo p) => LockedByAFile(p) || ReadableValues.HiddenByAFile(p);

    internal static bool LockedByAFile(PropertyInfo p) => ReadableValues.Locked(p);

    /// <summary>[ReadOnlyUnless], of the property or its class.</summary>
    internal static bool LeavesOpen(PropertyInfo p) =>
        Authorized(p.Find<ReadOnlyUnlessAttribute>())
        && (p.DeclaringType is not { } owner || Authorized(owner.Find<ReadOnlyUnlessAttribute>()));

    /// <summary>[DisabledUnless] of the property.</summary>
    internal static bool LeavesEnabled(PropertyInfo p) => Authorized(p.Find<DisabledUnlessAttribute>());

    private static bool IsFramework(Type? type) => type is not null && FrameworkAssemblies.Contains(type.Assembly);

    /// <summary>Whom a member is for.</summary>
    internal static EyesOnlyAttribute? Gate(MemberInfo member) => member.Find<EyesOnlyAttribute>();

    internal static bool HasActionMarker(MethodInfo m) =>
        m.Find<ActionAttribute>() != null || m.Find<ButtonAttribute>() != null
        || m.Find<ToolbarAttribute>() != null || m.Find<FabAttribute>() != null;

    /// <summary>The actions of a class; with those with no attribute too, which only a layout advertises, when they are
    /// asked for <paramref name="ofAList"/>. Those of a record are the buttons that a list puts on its page.</summary>
    internal static IEnumerable<(MethodInfo Method, bool OfARecord)> Actions(Type type, bool ofAList = false)
    {
        var contract = ofAList && !type.IsInterface
            ? type.GetInterfaces().Where(IsFramework).SelectMany(i => type.GetInterfaceMap(i).TargetMethods).ToHashSet() : [];
        return type.GetMethods()
            .Where(m => HasActionMarker(m) || m.Find<ListToolbarButtonAttribute>() != null || m.Find<GroupActionAttribute>() != null
                || m.Find<ViewToolbarButtonAttribute>() != null
                || (ofAList && !m.IsSpecialName && !m.IsStatic && !IsFrameworkMethod(m) && m.GetBaseDefinition().DeclaringType != typeof(object) && !contract.Contains(m)))
            .Select(m => (m, m.Find<ViewToolbarButtonAttribute>() != null));
    }

    /// <summary>Declared by a framework base class (or overriding a framework virtual).</summary>
    private static bool IsFrameworkMethod(MethodInfo m) =>
        IsFramework(m.DeclaringType) || IsFramework(m.GetBaseDefinition().DeclaringType);

    private static IEnumerable<MethodInfo> Candidates(Type type, string name) =>
        type.GetMethods(BindingFlags.Public | BindingFlags.Instance)
            .Where(m => !m.IsSpecialName && !m.IsGenericMethodDefinition
                        && m.DeclaringType != typeof(object)
                        && m.GetBaseDefinition().DeclaringType != typeof(object)
                        && Naming.CamelCase(m.Name) == name);

    /// <summary>The view's own method of that name, for a row that offers it.</summary>
    internal static MethodInfo? RowMethod(Type type, string name) =>
        Candidates(type, name).FirstOrDefault(m => !IsFrameworkMethod(m));

    /// <summary>The method <paramref name="actionId"/> may invoke on a view, or null when no
    /// declared action has that id (see the class summary for the recognition rule).</summary>
    internal static MethodInfo? ResolveAction(Type type, object instance, string actionId, IComponent? layoutOverride)
    {
        HashSet<string>? advertised = null;
        foreach (var m in Candidates(type, actionId))
        {
            if (HasActionMarker(m)) return m;
            if (IsFrameworkMethod(m)) continue;
            advertised ??= AdvertisedIds(type, instance, layoutOverride);
            if (advertised.Contains(actionId)) return m;
        }
        return null;
    }

    /// <summary>Whether a tree-referenced action id has a method on the view that
    /// <see cref="ResolveAction"/> would run once the id is advertised: a marked method, or a public
    /// one of the view itself (not the framework's).</summary>
    /// <summary>Every <c>*ActionId</c> a component tree references, in tree order — generic, like
    /// Java's TreeActionHarvester, so a component that names an action needs no case anywhere.</summary>
    internal static List<string> TreeActionIds(object? root)
    {
        var ids = new List<string>();
        Walk(root, ids, new HashSet<object>(ReferenceEqualityComparer.Instance), 0);
        return ids;
    }

    internal static bool HandlesTreeAction(Type type, string actionId) =>
        Candidates(type, actionId).Any(m => HasActionMarker(m) || !IsFrameworkMethod(m));

    /// <summary>The [ListToolbarButton] method a bulk <c>action-on-row-{name}</c> may invoke, or null.</summary>
    internal static MethodInfo? ResolveRowAction(Type type, string name) =>
        Candidates(type, name).FirstOrDefault(m => m.Find<ListToolbarButtonAttribute>() != null);

    /// <summary>Enforces the access attributes of a resolved action at invocation: the render
    /// path only disables/hides the button, the wire can still name the action.
    ///
    /// <para>[Audience] is deliberately NOT enforced here: the audience is client-controlled app
    /// state, so a check on it would only stop a client that chose to be stopped. It is a
    /// projection of what is rendered (mirrors Java's AudienceGate); access control is
    /// [EyesOnly]/[DisabledUnless], matched against the server-resolved identity.</para></summary>
    /// <para>With the request (<paramref name="rq"/>), the button that dispatches the action is
    /// re-checked too: a false <c>enabledWhen</c> refuses it with its disabled reason
    /// (<see cref="ActionEnablement"/>, design D-B2) before the method runs.</para>
    internal static void EnsureMayInvoke(Type type, MethodInfo method, string actionId,
        object? instance = null, RunActionRqDto? rq = null, RunActionRqDto? posted = null)
    {
        string? reason = null;
        if (!Authorized(method.Find<DisabledUnlessAttribute>())) reason = "[DisabledUnless]";
        else if (!Authorized(method.Find<EyesOnlyAttribute>())) reason = "[EyesOnly]";
        if (reason is not null) Deny($"action '{actionId}' on {type.FullName} denied by {reason}");
        if (rq is not null) ActionEnablement.Ensure(instance, method, actionId, rq, posted);
        // a [StepUp] action waits for its proof here: answered with a challenge, it never claims its key
        StepUpGate.Check(method, type, actionId);
        // the action passed every check it is subject to: only NOW may a repeated Idempotency-Key
        // be answered from memory (a refused request never is)
        IdempotencyKeys.Checkpoint();
    }

    /// <summary>Enforces a class-level [EyesOnly] on a view type resolved from the wire.</summary>
    internal static void EnsureViewVisible(Type type)
    {
        var id = IdentitySource.Value?.Invoke();
        if (!ViewGatesSatisfied(type, id, out var reason))
            Deny($"view {type.FullName} denied by class-level {reason}");
    }

    /// <summary>Whether <paramref name="id"/> may see the view <paramref name="type"/>: its
    /// class-level [EyesOnly].</summary>
    internal static bool ViewGatesSatisfied(Type type, Identity? id, out string reason)
    {
        if (type.Find<EyesOnlyAttribute>() is { } gate
            && !Satisfies(gate.Roles, gate.Groups, gate.Scopes, gate.Permissions, id))
        {
            reason = "[EyesOnly]";
            return false;
        }
        reason = "";
        return true;
    }

    /// <summary>The refusal of an action id no handler of the view claims: wire input naming
    /// nothing — logged as a security WARN and answered 403 (the answer Java and Python give),
    /// never an error toast.</summary>
    internal static MateuForbiddenException NoSuchAction(string actionId)
    {
        // wire text: clipped and without control characters, so it cannot forge a log line
        var id = MateuLogging.Safe(actionId.Length > 120 ? actionId[..120] + "…" : actionId);
        MateuLogging.For(SecurityCategory).LogWarning(
            "action '{ActionId}': no such action — the request was rejected (403)", id);
        return new MateuForbiddenException($"Forbidden: action '{id}': no such action");
    }

    /// <summary>The log category of every security refusal (the app's ILogger, never the console).</summary>
    internal const string SecurityCategory = "Mateu.Security";

    /// <summary>Says something of who sees what in the same log.</summary>
    internal static void Warn(string what) =>
        MateuLogging.For(SecurityCategory).LogWarning("{What}", MateuLogging.Safe(what));

    internal static void Deny(string what)
    {
        var safe = MateuLogging.Safe(what);
        MateuLogging.For(SecurityCategory).LogWarning("{What} — the request was rejected (403)", safe);
        throw new MateuForbiddenException($"Forbidden: {safe}");
    }

    /// <summary>Every action id the view advertises besides its marked methods — the ids the
    /// mapper puts on the wire that route back to a method of the view.</summary>
    internal static HashSet<string> AdvertisedIds(Type type, object instance, IComponent? layoutOverride)
    {
        var ids = new HashSet<string>();
        foreach (var p in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
            if (p.Find<OnRowSelectedAttribute>() is { } onRow && onRow.Value.Length > 0)
                ids.Add(Naming.CamelCase(onRow.Value));
        // the actions the view's own [Trigger]s / [SubscribeTo]s name
        foreach (var id in ReflectionMapper.TriggeredActionIds(type)) ids.Add(id);
        // an app-wide shortcut's action runs on the app, whatever screen is below it
        foreach (var shortcut in type.GetCustomAttributes<AppShortcutAttribute>())
            if (!string.IsNullOrWhiteSpace(shortcut.ActionId)) ids.Add(shortcut.ActionId.Trim());
        if (instance is IRefreshOnChange refresh && !string.IsNullOrEmpty(refresh.RefreshActionId))
            ids.Add(refresh.RefreshActionId);
        // [Section(EditAction/AddAction/ViewMoreAction)] buttons dispatch the named methods
        foreach (var sectionAction in ReflectionMapper.SectionActionIds(type)) ids.Add(sectionAction);

        var seen = new HashSet<object>(ReferenceEqualityComparer.Instance);
        Collect(() => layoutOverride, ids, seen);
        Collect(() => instance is IComponentTreeSupplier supplier ? supplier.Component() : null, ids, seen);
        Collect(() => layoutOverride is null && instance is not IComponentTreeSupplier
                      && PageInference.ComposesDashboard(type)
            ? ArchetypeComposers.ComposeDashboard(instance, 0)
            : null, ids, seen);
        Collect(() => layoutOverride is null && instance is not IComponentTreeSupplier
                      && !PageInference.ComposesDashboard(type) && PageInference.ComposesWelcome(type)
            ? ArchetypeComposers.ComposeWelcome(instance, type.Find<TitleAttribute>()?.Value, null, null)
            : null, ids, seen);
        Collect(() => instance is IRuleSupplier rules ? rules.Rules() : null, ids, seen);
        Collect(() => instance is IAppActionsSupplier app ? app.AppActions() : null, ids, seen);
        // an app's menu: a rule leaf's RunAction names a method of the app (the shell dispatches it
        // on the app-level rail, like a header action) — Java's MenuRuleActions
        Collect(() => ReflectionMapper.MenuRuleLeaves(type), ids, seen);
        Collect(() => instance is IMenuSupplier menu ? menu.Menu() : null, ids, seen);
        Collect(() => instance is IAppSupplier shell ? shell.GetApp().Menu : null, ids, seen);
        // a component may name an action as the method is written: the wire's id is advertised too
        ids.UnionWith(ids.Select(a => ActionNames.Named(type, a)).ToList());
        return ids;
    }

    private static void Collect(Func<object?> source, HashSet<string> ids, HashSet<object> seen)
    {
        object? root;
        try { root = source(); }
        catch { return; }
        Walk(root, ids, seen, 0);
    }

    /// <summary>Walks a fluent component tree (or any framework record graph) collecting the value
    /// of every string property whose name ends in "ActionId" (Button.ActionId, MetricCard.ActionId,
    /// PlanningBoard.MoveActionId, Rule.ActionId, AppHeaderAction.ActionId…).</summary>
    private static void Walk(object? node, ICollection<string> ids, HashSet<object> seen, int depth)
    {
        if (node is null or string || depth > 64) return;
        if (node is ComponentRef reference)
        {
            MateuCatalogs.Within(reference, resolved => { Walk(resolved, ids, seen, depth + 1); return 0; });
            return;
        }
        var t = node.GetType();
        if (t.IsPrimitive || t.IsEnum) return;
        if (!t.IsValueType && !seen.Add(node)) return;
        // an Element's `on` maps a DOM event to an action id of the view, like an ActionId
        if (node is Element element)
            foreach (var id in element.On.Values)
                if (!string.IsNullOrWhiteSpace(id) && !ids.Contains(id)) ids.Add(id);
        if (node is IEnumerable items)
        {
            foreach (var item in items) Walk(item, ids, seen, depth + 1);
            return;
        }
        if (!IsFramework(t) && node is not IComponent) return;
        // a Form's header (toolbar, buttons…) before its content: the order Java's harvester walks
        // the wire in (the Form metadata, then its children)
        var properties = t.GetProperties(BindingFlags.Public | BindingFlags.Instance).AsEnumerable();
        if (node is Form) properties = properties.OrderBy(p => p.Name == nameof(Form.Content) ? 1 : 0);
        foreach (var p in properties)
        {
            if (!p.CanRead || p.GetIndexParameters().Length > 0) continue;
            object? value;
            try { value = p.GetValue(node); }
            catch { continue; }
            if (value is string s)
            {
                if (s.Length > 0 && p.Name.EndsWith("ActionId", StringComparison.Ordinal) && !ids.Contains(s)) ids.Add(s);
            }
            else Walk(value, ids, seen, depth + 1);
        }
    }
}
