using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>
/// The access keys of a YAML definition, applied for ONE request — the data twin of [EyesOnly] /
/// [ReadOnlyUnless] / [DisabledUnless], matched by the very same predicate
/// (<see cref="ActionGuard.Satisfies"/>). (Mirrors Java's io.mateu.core.application.security.YamlAccess.)
///
/// <para>The keys are an overlay every component accepts (like <c>note:</c>): this pass reads them
/// off the deserialised tree BEFORE it is built into components, rewrites a COPY for the caller and
/// strips them, so what reaches the wire is what this caller may see.</para>
/// <list type="bullet">
/// <item><c>eyesOnly:</c> (or <c>access:</c>) on a component — removed;</item>
/// <item><c>readOnlyUnless:</c> — <c>readOnly: true</c> on it and on every field under it;</item>
/// <item><c>disabledUnless:</c> — <c>disabled: true</c> (a FormField becomes read-only);</item>
/// <item><c>access:</c> on an <c>actions:</c> entry — removed, its id reported as refused (403 when
/// invoked anyway) and any Button naming it disabled;</item>
/// <item><c>access:</c> on a menu item — removed; a RouteLink with none inherits its route's.</item>
/// </list>
/// Hidden or read-only fields are reported as LOCKED: their client-sent values are dropped.
/// </summary>
internal static class YamlAccess
{
    public const string AccessKey = "access";
    public const string EyesOnlyKey = "eyesOnly";
    public const string ReadOnlyUnlessKey = "readOnlyUnless";
    public const string DisabledUnlessKey = "disabledUnless";

    private static readonly string[] Keys = [AccessKey, EyesOnlyKey, ReadOnlyUnlessKey, DisabledUnlessKey];

    /// <summary>The tree for one request, plus the refused action ids, the locked field ids (hidden
    /// or read-only) and the hidden ones alone — the fields REMOVED for the caller, whose value must
    /// not travel at all (a read-only field's does: it is drawn, with its value).</summary>
    public sealed record Applied(object? Tree, IReadOnlySet<string> RefusedActions, IReadOnlySet<string> LockedFields,
        IReadOnlySet<string> HiddenFields)
    {
        /// <summary>As the full record, with no field hidden from the caller.</summary>
        public Applied(object? tree, IReadOnlySet<string> refusedActions, IReadOnlySet<string> lockedFields)
            : this(tree, refusedActions, lockedFields, new HashSet<string>()) { }
    }

    /// <summary>An <c>access:</c>-shaped node as a restriction, or null when absent/empty. A bare
    /// string or list is the roles shorthand.</summary>
    public static Access? AccessOf(object? node)
    {
        Access? access = node switch
        {
            null => null,
            string s => new Access(Roles: Strings(s)),
            IDictionary<object, object> map => new Access(
                Strings(map.TryGetValue("roles", out var r) ? r : null),
                Strings(map.TryGetValue("groups", out var g) ? g : null),
                Strings(map.TryGetValue("scopes", out var sc) ? sc : null),
                Strings(map.TryGetValue("permissions", out var p) ? p : null)),
            IEnumerable<object> list => new Access(Roles: Strings(list)),
            _ => null,
        };
        return access is not null && access.Restricts() ? access : null;
    }

    private static List<string> Strings(object? node) => node switch
    {
        null => [],
        string s => s.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList(),
        IEnumerable<object> list => list.Where(i => i is not null).Select(i => i.ToString()!).ToList(),
        _ => [node.ToString()!],
    };

    /// <summary>What the caller must ALL hold where a definition says who may open or run something (a route, a
    /// file of routes, a UI, an action): there is nothing there to show read-only or disabled, so every access
    /// key closes it.</summary>
    public static IReadOnlyList<Access> GatesOf(object? node) =>
        node is IDictionary<object, object> map
            ? Keys.Select(k => AccessOf(map.TryGetValue(k, out var v) ? v : null)).OfType<Access>().ToList()
            : [];

    /// <summary><paramref name="items"/> under the access keys <paramref name="holder"/> declares, where the
    /// holder itself is not drawn and they are (a partial or its reference, an entry of the component
    /// catalogue): stacked in a <c>VerticalLayout</c> that carries them. The same items when it declares none.</summary>
    internal static List<T> Guarded<T>(IDictionary<object, object> holder, List<T> items)
    {
        var keys = Keys.Where(holder.ContainsKey).ToList();
        if (items.Count == 0 || keys.Count == 0) return items;
        var stack = new Dictionary<object, object> { ["type"] = "VerticalLayout" };
        foreach (var key in keys) stack[key] = holder[key];
        stack["content"] = items.Cast<object>().ToList();
        return [(T)(object)stack];
    }

    /// <summary>The <c>readOnlyUnless:</c> / <c>disabledUnless:</c> of a definition file that close what they
    /// are on (<see cref="GatesOf"/>): on a route, a file of routes, a UI or an action.</summary>
    internal static IReadOnlySet<string> ClosingLocks(object? node, string? at = null)
    {
        var found = new SortedSet<string>(StringComparer.Ordinal);
        if (node is IDictionary<object, object> map)
        {
            var type = map.TryGetValue("type", out var t) ? t as string : null;
            if (at is not null || type is "UI" or "Routes" || (map.TryGetValue("routes", out var r) && r is IEnumerable<object>))
                foreach (var key in new[] { ReadOnlyUnlessKey, DisabledUnlessKey })
                    if (AccessOf(map.TryGetValue(key, out var v) ? v : null) is not null) found.Add(key);
            if (at == "actions") return found;
            foreach (var (name, child) in map)
                if (name is "routes" or "actions") found.UnionWith(ClosingLocks(child, (string)name));
                else if (at is null) found.UnionWith(ClosingLocks(child));
                else if (name is "children") found.UnionWith(ClosingLocks(child, "routes"));
        }
        else if (node is IEnumerable<object> list)
            foreach (var child in list) found.UnionWith(ClosingLocks(child, at));
        return found;
    }

    /// <summary>One log line for each definition file that has them: whoever wrote one may expect a read-only
    /// page.</summary>
    internal static void NoteClosingLocks(string dir)
    {
        if (!Directory.Exists(dir)) return;
        foreach (var file in Directory.EnumerateFiles(dir, "*.*", SearchOption.AllDirectories)
                     .Where(f => f.EndsWith(".yaml") || f.EndsWith(".yml")).OrderBy(f => f, StringComparer.Ordinal))
        {
            object? root;
            try { root = YamlComponentBuilder.Deserialize(File.ReadAllText(file)); }
            catch { continue; } // said where it is used
            var name = Path.GetFileNameWithoutExtension(file);
            var keys = ClosingLocks(root, root is not IDictionary<object, object> && (name is "routes" or "actions") ? name : null);
            if (keys.Count == 0) continue;
            Microsoft.Extensions.Logging.LoggerExtensions.LogWarning(MateuLogging.For("Mateu.Yaml"),
                "{File}: {Keys} on a route, a UI or an action closes it to whoever does not meet it: there is nothing there to show read-only. Write access: there; for a read-only page, put the key on its layout",
                Path.GetRelativePath(dir, file).Replace('\\', '/'), string.Join(" and ", keys.Select(k => $"'{k}'")));
        }
    }

    /// <summary>One log line for each page file that ends in <c>.yml</c>: a page is looked for in the <c>.yaml</c> file
    /// of its route's name, so it is not read, and neither are the rules in it. The files a kind is read by, the
    /// partials and the ones another file names are read with either ending.</summary>
    internal static void NoteIgnoredPages(string dir)
    {
        foreach (var at in IgnoredPages(dir))
            Microsoft.Extensions.Logging.LoggerExtensions.LogWarning(MateuLogging.For("Mateu.Yaml"),
                "{File} is not read, so the page and the rules in it do not count: page files end in .yaml. Rename it to {Name}.yaml", at, at[..^".yml".Length]);
    }

    internal static IEnumerable<string> IgnoredPages(string dir)
    {
        if (!Directory.Exists(dir)) yield break;
        var roots = new SortedDictionary<string, object?>(StringComparer.Ordinal);
        foreach (var file in Directory.EnumerateFiles(dir, "*.*", SearchOption.AllDirectories).Where(f => f.EndsWith(".yaml") || f.EndsWith(".yml")))
        {
            try { roots[Path.GetRelativePath(dir, file).Replace('\\', '/')] = YamlComponentBuilder.Deserialize(File.ReadAllText(file)); }
            catch { } // said where it is used
        }
        var named = new HashSet<string>(StringComparer.Ordinal);
        void NamedIn(object? node)
        {
            if (node is string text) { if (text.Trim().EndsWith(".yml", StringComparison.Ordinal)) named.Add(text.Trim().TrimStart('/')); }
            else if (node is IDictionary<object, object> map) foreach (var child in map.Values) NamedIn(child);
            else if (node is IEnumerable<object> list) foreach (var child in list) NamedIn(child);
        }
        foreach (var root in roots.Values) NamedIn(root);
        foreach (var (at, root) in roots)
        {
            if (!at.EndsWith(".yml", StringComparison.Ordinal) || at.StartsWith("partials/", StringComparison.Ordinal) || named.Contains(at)) continue;
            if (root is not IDictionary<object, object> page || page.TryGetValue("type", out var type) && type is not null and not "") continue;
            if (!page.ContainsKey("layout") && !page.ContainsKey("layoutDelta") && !page.ContainsKey("viewModel")) continue;
            yield return at;
        }
    }

    /// <summary>Whether the tree declares any access key anywhere — a tree that does not can be shared.</summary>
    public static bool DeclaresAccess(object? node) => node switch
    {
        IDictionary<object, object> map => Keys.Any(k => map.ContainsKey(k)) || map.Values.Any(DeclaresAccess),
        IEnumerable<object> list when node is not string => list.Any(DeclaresAccess),
        _ => false,
    };

    /// <summary>A deep copy of a deserialised YAML tree (maps and lists; scalars are immutable).</summary>
    public static object? DeepCopy(object? node) => node switch
    {
        IDictionary<object, object> map => map.ToDictionary(kv => kv.Key, kv => DeepCopy(kv.Value)),
        string s => s,
        IEnumerable<object> list => list.Select(DeepCopy).ToList<object?>(),
        _ => node,
    };

    /// <summary>Applies the access keys of <paramref name="root"/> for the current caller, on a COPY.</summary>
    /// <param name="root">The deserialised definition.</param>
    /// <param name="granted">Whether the caller satisfies a restriction (the identity predicate).</param>
    /// <param name="routeReachable">Whether the caller may reach a route — for a RouteLink that
    /// declares no <c>access:</c> of its own (null = no inheritance).</param>
    /// <param name="alsoRefused">Ids of actions refused from elsewhere — the action catalogue's
    /// restricted entries the tree names — treated like the page's own refused actions.</param>
    public static Applied Apply(object? root, Func<Access?, bool> granted, Func<string, bool>? routeReachable = null,
        IEnumerable<string>? alsoRefused = null)
    {
        var walker = new Walker(granted, routeReachable);
        if (alsoRefused is not null) walker.Refused.UnionWith(alsoRefused);
        var copy = DeepCopy(root);
        if (walker.Removes(copy, null)) return new Applied(null, walker.Refused, walker.Locked, walker.Hidden);
        walker.Walk(copy, null, false);
        if (walker.Refused.Count > 0) DisableButtonsFor(copy, walker.Refused);
        return new Applied(copy, walker.Refused, walker.Locked, walker.Hidden);
    }

    private sealed class Walker(Func<Access?, bool> isGranted, Func<string, bool>? routeReachable)
    {
        /// <summary>No restriction always passes, whatever the predicate says about null.</summary>
        private bool Granted(Access? access) => access is null || isGranted(access);

        public HashSet<string> Refused { get; } = [];
        public HashSet<string> Locked { get; } = [];
        /// <summary>The fields REMOVED for the caller — a subset of <see cref="Locked"/>.</summary>
        public HashSet<string> Hidden { get; } = [];

        private static string? Str(IDictionary<object, object> map, string key) =>
            map.TryGetValue(key, out var v) ? YamlComponentBuilder.Scalar(v) : null;

        private static object? Get(IDictionary<object, object> map, string key) =>
            map.TryGetValue(key, out var v) ? v : null;

        public bool Removes(object? node, string? containerKey)
        {
            if (node is not IDictionary<object, object> map) return false;
            var access = AccessOf(Get(map, AccessKey));
            var linkRefused = access is null && routeReachable is not null
                              && Str(map, "type") == "RouteLink"
                              && Str(map, "route") is { } route
                              && !routeReachable(route);
            var granted = containerKey == "actions"
                ? GatesOf(map).All(Granted)
                : Granted(access) && Granted(AccessOf(Get(map, EyesOnlyKey)));
            if (!linkRefused && granted) return false;
            if (containerKey == "actions" && Str(map, "id") is { } id) Refused.Add(id);
            LockFieldsUnder(map, hide: true);
            return true;
        }

        public void Walk(object? node, string? containerKey, bool readOnly)
        {
            if (node is IDictionary<object, object> map)
            {
                var isField = Str(map, "type") == "FormField";
                if (!Granted(AccessOf(Get(map, ReadOnlyUnlessKey)))) readOnly = true;
                if (!Granted(AccessOf(Get(map, DisabledUnlessKey))))
                {
                    readOnly = true; // what it holds cannot be changed either
                    if (!isField) map["disabled"] = true;
                }
                if (readOnly && isField)
                {
                    map["readOnly"] = true;
                    Lock(map);
                }
                else if (readOnly && (map.ContainsKey("readOnly") || Str(map, "type") == "ComponentRef")) map["readOnly"] = true;
                foreach (var k in Keys) map.Remove(k);
                foreach (var name in map.Keys.ToList())
                {
                    var child = map[name];
                    if (child is IDictionary<object, object> && Removes(child, name?.ToString()))
                        map.Remove(name!);
                    else if (child is IDictionary<object, object> or List<object?>)
                    {
                        var wasNonEmpty = child is List<object?> { Count: > 0 };
                        Walk(child, name?.ToString(), readOnly);
                        // a menu group whose every entry was taken away is no group at all
                        if (wasNonEmpty && child is List<object?> { Count: 0 }
                                        && name?.ToString() == "submenu" && Str(map, "type") == "Menu")
                            map["__emptied"] = true;
                    }
                }
            }
            else if (node is List<object?> list)
            {
                for (var i = list.Count - 1; i >= 0; i--)
                {
                    if (Removes(list[i], containerKey))
                    {
                        list.RemoveAt(i);
                        continue;
                    }
                    Walk(list[i], containerKey, readOnly);
                    if (list[i] is IDictionary<object, object> m && m.ContainsKey("__emptied")) list.RemoveAt(i);
                }
            }
        }

        private void Lock(IDictionary<object, object> field)
        {
            if (Str(field, "id") is { } id) Locked.Add(id);
        }

        private void LockFieldsUnder(object? node, bool hide)
        {
            switch (node)
            {
                case IDictionary<object, object> map:
                    if (Str(map, "type") == "FormField")
                    {
                        Lock(map);
                        if (hide && Str(map, "id") is { } id) Hidden.Add(id);
                    }
                    foreach (var v in map.Values) LockFieldsUnder(v, hide);
                    break;
                case List<object?> list:
                    foreach (var v in list) LockFieldsUnder(v, hide);
                    break;
            }
        }
    }

    /// <summary>Disables every Button that names an action the caller may not run.</summary>
    private static void DisableButtonsFor(object? node, IReadOnlySet<string> refused)
    {
        switch (node)
        {
            case IDictionary<object, object> map:
                if (map.TryGetValue("type", out var t) && t?.ToString() == "Button"
                    && map.TryGetValue("actionId", out var a) && a?.ToString() is { } actionId
                    && refused.Contains(actionId))
                    map["disabled"] = true;
                foreach (var v in map.Values) DisableButtonsFor(v, refused);
                break;
            case List<object?> list:
                foreach (var v in list) DisableButtonsFor(v, refused);
                break;
        }
    }
}
