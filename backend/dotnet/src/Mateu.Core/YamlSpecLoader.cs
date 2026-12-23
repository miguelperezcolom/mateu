using Microsoft.Extensions.Logging;
using System.Collections.Concurrent;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>
/// Loads a page defined in a YAML file under <c>specs/ui/</c> relative to the working directory —
/// the .NET analogue of Java's classpath-based YamlUidlLoader. A spec is a component tree, optionally
/// wrapped in an envelope with a <c>viewModel:</c> key naming the logic class that supplies state and
/// actions (the YAML supplies only the layout). The binding is by convention, as everywhere in Mateu:
/// a FormField <c>id="name"</c> binds to the ModelView's <c>Name</c> property, a Button
/// <c>actionId="save"</c> to its <c>Save()</c> method.
/// </summary>
/// <remarks>
/// Specs are static files, so each route is parsed once and cached (a miss is cached too, so an
/// unmatched route — checked on every request that has no view class — does not stat the disk each
/// time). Editing a spec during development needs a restart to be picked up. Override the specs
/// directory with the MATEU_SPECS_DIR environment variable (default: <c>specs/ui</c> under the cwd).
/// </remarks>
internal sealed class YamlSpecLoader : ISpecsCache
{
    /// <summary>A parsed page spec: the layout, plus the ModelView class name when the YAML declares
    /// one, plus its <c>layoutDelta:</c> (empty when none; a delta-only page has no Layout).</summary>
    public sealed record Spec(string? ModelView, IComponent? Layout)
    {
        public LayoutDelta Delta { get; init; } = LayoutDelta.Empty;

        /// <summary>The deserialised source tree, kept only when the spec depends on WHO asks
        /// (access keys) or in which LANGUAGE (<c>${i18n.…}</c>) — it is re-derived per request.</summary>
        public object? Source { get; init; }

        /// <summary>Ids of declared <c>actions:</c> the caller may not run (403 if invoked).</summary>
        public IReadOnlySet<string> RefusedActions { get; init; } = new HashSet<string>();

        /// <summary>Ids of fields hidden or read-only for the caller: their client values are dropped.</summary>
        public IReadOnlySet<string> LockedFields { get; init; } = new HashSet<string>();

        /// <summary>Ids of fields REMOVED for the caller (eyesOnly:/access:) — a subset of
        /// <see cref="LockedFields"/>: their value must not travel at all, not even as a route seed
        /// (a read-only field keeps its seed: it is drawn, with its value).</summary>
        public IReadOnlySet<string> HiddenFields { get; init; } = new HashSet<string>();

        public bool DependsOnRequest => Source is not null;

        /// <summary>The <c>pageType:</c> the definition declares (wire name), or null — inferred.</summary>
        public string? PageType { get; init; }

        /// <summary>The page type the page template the definition fills stands for (wire name), or
        /// null — what a page WRAPPED for its seeds carries when it declares no <c>pageType:</c>
        /// (Java's SeededYamlPage.declaredPageType → PageTypeResolver.ofTemplate). It never wraps a
        /// page by itself: a bare templated page keeps its bare shape.</summary>
        public string? TemplatePageType { get; init; }

        /// <summary>A <c>type: AppShell</c> definition (the deserialised tree, access keys already
        /// applied for the caller on a personalised spec): the route serves an APP, not a page.</summary>
        public IDictionary<object, object>? Shell { get; init; }

        /// <summary>The definition's own <c>actions:</c> (beside <c>layout:</c>), as the caller may run
        /// them — a refused one (<c>access:</c>) is already gone on a personalised spec. What a
        /// definition-only page advertises (Java's SeededYamlPage.actions).</summary>
        public IReadOnlyList<YamlDeclaredActions.Declared> Actions { get; init; } = [];

        /// <summary>The definition's own <c>triggers:</c> (beside <c>layout:</c>), as wire triggers —
        /// what a definition-only page fires without a click (Java's SeededYamlPage.triggers).</summary>
        public IReadOnlyList<object> Triggers { get; init; } = [];

        /// <summary>A <c>type: Form</c> definition declaring <c>confirmOnNavigationIfDirty: true</c>.</summary>
        public bool ConfirmOnNavigationIfDirty { get; init; }
    }

    private static readonly Spec None = new(null, null);
    private readonly ConcurrentDictionary<string, Spec> _byRoute = new();
    private readonly string _dir;

    /// <summary>When a route's registry entry names a <c>definition</c>, THAT file is the layout —
    /// instead of the <c>&lt;route&gt;.yaml</c> convention, which ties a screen's layout to its URL
    /// and so prevents one definition from serving several routes.</summary>
    private readonly RouteRegistry _registry;

    /// <summary>Resolves <c>type: Partial</c> nodes against <c>&lt;specs&gt;/partials/</c>, so a
    /// definition can reuse a piece rather than repeat it.</summary>
    private readonly PartialRegistry _partials;

    /// <summary>The catalogue <c>${i18n.…}</c> expressions resolve against.</summary>
    private readonly TranslationRegistry _translations;

    /// <summary>The field types (<c>types.yaml</c> + code suppliers) a <c>fieldType:</c> reference
    /// in a definition is resolved against, before the tree is built.</summary>
    private readonly FieldTypeRegistry _fieldTypes;

    public YamlSpecLoader(string? dir = null, RouteRegistry? registry = null, PartialRegistry? partials = null,
        TranslationRegistry? translations = null, FieldTypeRegistry? fieldTypes = null)
    {
        _dir = dir ?? Environment.GetEnvironmentVariable("MATEU_SPECS_DIR")
                   ?? Path.Combine("specs", "ui");
        _registry = registry ?? new RouteRegistry(_dir);
        _partials = partials ?? new PartialRegistry(_dir);
        _translations = translations ?? new TranslationRegistry(dir: _dir);
        _fieldTypes = fieldTypes ?? new FieldTypeRegistry(_dir);
        DevSpecs.Register(this);
    }

    /// <summary>The route registry this loader resolves definitions through.</summary>
    public RouteRegistry Routes => _registry;

    /// <summary>The spec for a route AS THIS REQUEST SEES IT: one that declares access keys or
    /// <c>${i18n.…}</c> is re-derived from its source for the caller (<paramref name="granted"/>)
    /// and <paramref name="locale"/> — on the server, so the wire already carries what this caller
    /// may see, in their language. (Mirrors Java's YamlUidlLoader.loadSpec(route, httpRequest).)</summary>
    public Spec? LoadSpec(string? route, Func<Access?, bool> granted, string? locale)
    {
        var spec = LoadSpec(route);
        if (spec is not { DependsOnRequest: true }) return spec;
        // Who may see what is decided FIRST, and a failure there is never answered with the shared
        // spec: that one has no restriction applied, so falling back to it handed the caller the
        // very layout, state and actions the access keys were taking away (mirrors Java).
        var source = spec.Source;
        object? tree;
        IReadOnlySet<string> refused = new HashSet<string>(), locked = new HashSet<string>(), hidden = new HashSet<string>();
        try
        {
            // the action catalogue's restricted entries this page names (not its own): enforced
            // like the page's own refused actions (mirrors Java's catalogueActionsRefusedIn)
            var catalogueRefused = ActionRegistry.CatalogueIdsNamedBy(source);
            catalogueRefused.IntersectWith(MateuCatalogs.RefusedActions);
            if (YamlAccess.DeclaresAccess(source) || catalogueRefused.Count > 0)
            {
                var applied = YamlAccess.Apply(source, granted, path => _registry.IsReachable(path, granted),
                    catalogueRefused);
                (tree, refused, locked, hidden) = (applied.Tree, applied.RefusedActions, applied.LockedFields, applied.HiddenFields);
            }
            else tree = YamlAccess.DeepCopy(source);
        }
        catch (Exception e)
        {
            MateuLogging.For("Mateu.Yaml").LogError(e, "Could not apply the access keys of the YAML spec for {Route}", route);
            throw new InvalidOperationException($"the access keys of the definition for route '{route}' could not be applied", e);
        }
        if (HidesThePage(source, tree))
            // The caller may see NOTHING of the page: refused like a class-level [EyesOnly], before
            // any state is hydrated or any action runs — there is no restricted version to serve.
            ActionGuard.Deny($"the definition of route '{route}' is hidden from the caller (eyesOnly:/access: on its root)");
        try
        {
            tree = _translations.TranslateTree(tree, locale);
        }
        catch (Exception e)
        {
            // A translation problem is not an authorization one: the caller keeps the page THEY may
            // see, restrictions applied, just untranslated.
            MateuLogging.For("Mateu.Yaml").LogWarning("Could not translate the YAML spec for {Route} (served untranslated): {Error}", route, e.Message);
        }
        // an app shell is not built into components: the caller's copy of its tree is the spec
        if (spec.Shell is not null)
            return spec with { Shell = tree as IDictionary<object, object>, Source = null, RefusedActions = refused, LockedFields = locked, HiddenFields = hidden };
        try
        {
            var (_, layout, delta) = YamlComponentBuilder.ParsePageNode(tree, _partials, _fieldTypes);
            return spec with
            {
                Layout = layout, Delta = delta, Source = null, RefusedActions = refused, LockedFields = locked, HiddenFields = hidden,
                // re-read from the caller's copy: a refused action is gone, its texts translated
                Actions = YamlDeclaredActions.Of(tree).Where(a => !refused.Contains(a.Dto.Id)).ToList(),
                Triggers = YamlDeclaredTriggers.Of(tree),
            };
        }
        catch (Exception e)
        {
            MateuLogging.For("Mateu.Yaml").LogError(e, "Could not build the personalised YAML spec for {Route}", route);
            throw new InvalidOperationException($"the definition for route '{route}' could not be personalised for the caller", e);
        }
    }

    /// <summary>Whether applying the access keys took the whole page away: the root itself was
    /// removed, or the <c>layout:</c> of an envelope was (what is left is no page).</summary>
    internal static bool HidesThePage(object? source, object? applied) =>
        applied is null
        || (source is IDictionary<object, object> s && s.TryGetValue("layout", out var layout) && layout is not null
            && (applied is not IDictionary<object, object> a || !a.TryGetValue("layout", out var kept) || kept is null));

    /// <summary>Dev mode: a spec changed — every parsed definition is read again on next use.</summary>
    public void InvalidateSpecs()
    {
        _byRoute.Clear();
        _notBuilt.Clear();
        _inlineBindings = null;
    }

    /// <summary>The definitions that are YAML but no page, and why, by the route they answer.</summary>
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> _notBuilt = new();

    /// <summary>Why the definition of <paramref name="route"/> could not be built, or null.</summary>
    internal string? NotBuilt(string? route) =>
        LoadSpec(route) is null ? _notBuilt.GetValueOrDefault(Normalize(route)) : null;

    private volatile IReadOnlyDictionary<string, IReadOnlyList<string>>? _inlineBindings;

    /// <summary>The definition files that declare <c>viewModel:</c> THEMSELVES, by the view model
    /// they name → the convention routes they answer (their path under the specs directory without
    /// <c>.yaml</c>). A type such a file names is BOUND by it, like a routes.yaml entry binds its
    /// viewModel (Java's YamlUidlLoader.computeBindings). Read once; dev mode reads it again.</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<string>> InlineBindings()
    {
        if (_inlineBindings is { } known) return known;
        var found = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        try
        {
            if (Directory.Exists(_dir))
                foreach (var file in Directory.EnumerateFiles(_dir, "*.yaml", SearchOption.AllDirectories)
                             .OrderBy(f => f, StringComparer.Ordinal))
                {
                    string? name;
                    try
                    {
                        name = YamlComponentBuilder.Read(File.ReadAllText(file)) is IDictionary<object, object> root
                               && root.TryGetValue("viewModel", out var vm) ? vm as string : null;
                    }
                    catch (Exception)
                    {
                        // an unreadable file still binds the view it names: its page is refused
                        name = UnreadableFiles.ViewModelIn(file);
                    }
                    if (string.IsNullOrWhiteSpace(name)) continue;
                    var relative = Path.GetRelativePath(_dir, file).Replace('\\', '/');
                    var route = relative[..^".yaml".Length];
                    (found.TryGetValue(name.Trim(), out var list) ? list : found[name.Trim()] = []).Add(route);
                }
        }
        catch (IOException)
        {
            // a specs directory that cannot be listed binds nothing
        }
        catch (UnauthorizedAccessException)
        {
        }
        var result = found.ToDictionary(kv => kv.Key, kv => (IReadOnlyList<string>)kv.Value, StringComparer.Ordinal);
        _inlineBindings = result;
        return result;
    }

    /// <summary>The partial registry this loader resolves refs against. Tests register in code.</summary>
    public PartialRegistry Partials => _partials;

    /// <summary>The parsed spec for a route (<c>specs/ui/&lt;route&gt;.yaml</c>), or null when there is none.</summary>
    public Spec? LoadSpec(string? route)
    {
        var key = Normalize(route);
        if (!_byRoute.TryGetValue(key, out var spec))
        {
            spec = Parse(key);
            // the key is the REQUEST's route: past the cap a lookup is answered without being
            // remembered, so a caller walking made-up routes cannot grow the table without bound
            // (GA review 2, D9 — the S8 pattern); the deployment's own routes fill it first
            if (_byRoute.Count < MaxCachedRoutes) spec = _byRoute.GetOrAdd(key, spec);
        }
        return ReferenceEquals(spec, None) ? null : spec;
    }

    /// <summary>The top-level <c>title:</c> of a layout file named by a route's <c>layout:</c>
    /// (relative to the specs directory), or null — the trail's name for a level that declares none
    /// of its own (Java's RouteTrail.definitionTitleOf).</summary>
    internal string? DefinitionTitleOf(string? definition)
    {
        if (string.IsNullOrWhiteSpace(definition)) return null;
        try
        {
            var trimmed = definition.Trim().TrimStart('/');
            var path = Path.Combine(_dir, trimmed);
            if (!IsUnder(_dir, path) || !File.Exists(path)) return null;
            if (YamlComponentBuilder.Deserialize(File.ReadAllText(path)) is not IDictionary<object, object> root)
                return null;
            return root.TryGetValue("title", out var title) && title is string text && !string.IsNullOrWhiteSpace(text)
                ? text
                : null;
        }
        catch (Exception)
        {
            return null;
        }
    }

    /// <summary>How many routes' lookups (found or not) are remembered.</summary>
    internal const int MaxCachedRoutes = 4096;

    /// <summary>How many lookups are remembered now. Tests.</summary>
    internal int CachedRoutes => _byRoute.Count;

    private Spec Parse(string normalizedRoute)
    {
        if (RouteRegistry.HasUnsafeSegments(normalizedRoute)) return None;
        var entry = _registry.Match(normalizedRoute)?.Entry;
        var declared = string.IsNullOrWhiteSpace(entry?.Definition) ? null : entry!.Definition;
        var path = Path.Combine(_dir, declared ?? normalizedRoute + ".yaml");
        // by convention, never a file outside the specs directory (GA round 2, J1)
        if (declared is null && !IsUnder(_dir, path)) return None;
        if (!File.Exists(path))
        {
            // routes.yaml names a layout file that is not there: say so, or the route answers "not
            // found" with nothing to tell a typo in the file name from a route nobody declared.
            if (declared is not null)
                MateuLogging.For("Mateu.Yaml").LogWarning(
                    "routes.yaml: route \"{Route}\" names layout \"{Layout}\", but {Path} does not exist. Check the file name (it is relative to specs/ui/) or create the file.",
                    normalizedRoute, declared, path);
            return None;
        }
        try
        {
            // partials inlined as SOURCE first, so their access keys and i18n texts are applied per
            // caller like inline ones (mirrors Java YamlPartials)
            var root = _partials.Compose(YamlComponentBuilder.Read(File.ReadAllText(path)));
            // a `type: AppShell` bound to the route: the data-driven twin of an [App] class (YamlAppShell)
            if (YamlAppShell.IsShell(root))
                return new Spec(null, null)
                {
                    Shell = (IDictionary<object, object>)root!,
                    Source = YamlAccess.DeclaresAccess(root) || TranslationRegistry.MentionsI18n(root) ? root : null,
                };
            var (modelView, layout, delta) = YamlComponentBuilder.ParsePageNode(root, _partials, _fieldTypes);
            if (layout is null && root is IDictionary<object, object> said && said.TryGetValue("layout", out var asked) && asked is not null)
                _notBuilt[normalizedRoute] = $"{declared ?? normalizedRoute + ".yaml"}: its layout is none that can be drawn";
            // one that arranges nothing may still say who sees the page, and who runs its actions
            if (layout is null && delta.IsEmpty
                && (_notBuilt.ContainsKey(normalizedRoute) || !YamlAccess.DeclaresAccess(root) && !ReferencesRestrictedCatalogueAction(root)))
                return None;
            // A spec that depends on who asks or in which language keeps its source tree, so it can
            // be re-derived per request; everything else is shared as-is.
            var dependsOnRequest = YamlAccess.DeclaresAccess(root) || TranslationRegistry.MentionsI18n(root)
                                   || ReferencesRestrictedCatalogueAction(root);
            // The definition is layout; the binding to a view model belongs to the route entry. A
            // YAML that declares viewModel: wins — but a definition shared
            // by several routes must NOT name one, or it could only ever serve the class it names.
            if (string.IsNullOrWhiteSpace(modelView) && !string.IsNullOrWhiteSpace(entry?.ViewModel))
                modelView = entry!.ViewModel;
            return new Spec(modelView, layout)
            {
                Delta = delta, Source = dependsOnRequest ? root : null,
                PageType = YamlComponentBuilder.PageTypeOf(root),
                TemplatePageType = layout is Form { Template: { } template } ? PageTemplateLayout.PageTypeOf(template) : null,
                Actions = YamlDeclaredActions.Of(root),
                Triggers = YamlDeclaredTriggers.Of(root),
                ConfirmOnNavigationIfDirty = YamlDeclaredActions.ConfirmsOnNavigationIfDirty(root),
            };
        }
        catch (Exception e)
        {
            // An unparseable definition used to answer a silent "Not found." — indistinguishable
            // from a route nobody declared. Say which file and why.
            MateuLogging.For("Mateu.Yaml").LogWarning(e, "YAML definition {Path} could not be loaded: {Error}", path, e.Message);
            _notBuilt[normalizedRoute] = UnreadableFiles.Describe(declared ?? normalizedRoute + ".yaml", e);
            return None;
        }
    }

    /// <summary>Whether the tree names a catalogue action that declares <c>access:</c> (the catalogue
    /// in effect for the request — set by the SyncHandler).</summary>
    private static bool ReferencesRestrictedCatalogueAction(object? root)
    {
        var restricted = ActionRegistry.RestrictedIn(MateuCatalogs.Actions);
        return restricted.Count > 0 && ActionRegistry.CatalogueIdsNamedBy(root).Overlaps(restricted);
    }

    private static bool IsUnder(string dir, string path)
    {
        var root = Path.GetFullPath(dir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                   + Path.DirectorySeparatorChar;
        return Path.GetFullPath(path).StartsWith(root, StringComparison.Ordinal);
    }

    private static string Normalize(string? route)
    {
        var r = route ?? "";
        var q = r.IndexOf('?');
        if (q >= 0) r = r[..q];
        r = r.Trim('/');
        return r is "_empty" or "_no_route" or "_no_home_route" ? "" : r;
    }
}
