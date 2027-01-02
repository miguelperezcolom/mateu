using System.ComponentModel.DataAnnotations;
using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>Turns an annotated C# view instance into the Mateu component tree (App→Page→Card→…→FormField).</summary>
internal sealed partial class ReflectionMapper(ITranslator? translator = null, Func<Identity?>? identity = null,
    MateuRegistry? registry = null)
{
    /// <summary>Translates a user-facing string when a translator is registered, else returns it unchanged.</summary>
    private string T(string s) => translator?.Translate(s) ?? s;

    /// <summary>A text Mateu itself writes (a dialog title, a button label), through the app's
    /// translator (Java's BuiltInTexts).</summary>
    internal string Translate(string s) => T(s);

    /// <summary>Whether the caller passes <paramref name="gate"/> (mirrors Java's Authorizer):
    /// AND across declared dimensions, OR within each; nothing declared → unrestricted; no
    /// identity → unauthorized.</summary>
    private bool Authorized(IdentityGatedAttribute? gate) =>
        gate is null || ActionGuard.Satisfies(gate.Roles, gate.Groups, gate.Scopes, gate.Permissions, identity?.Invoke());

    /// <summary>[Compact] high-density style — the exact CSS-var payload Java's StyleConstants.COMPACT
    /// carries (tighter form/card spacing + Lumo sizes), ending with the --mateu-compact:1 marker.</summary>
    private const string CompactStyle =
        ";--vaadin-form-layout-row-spacing:0.2rem;--vaadin-form-layout-label-spacing:0.05rem;"
        + "--vaadin-card-padding:0.2rem 0.7rem;--vaadin-card-gap:0.15rem;--lumo-size-xl:2.2rem;"
        + "--lumo-size-l:1.8rem;--lumo-size-m:1.35rem;--lumo-size-s:1.2rem;--lumo-size-xs:1.05rem;"
        + "--lumo-space-xl:0.9rem;--lumo-space-l:0.45rem;--lumo-space-m:0.3rem;--lumo-space-s:0.18rem;"
        + "--lumo-space-xs:0.1rem;--lumo-line-height-m:1.15;--mateu-label-font-size:var(--lumo-font-size-xs);"
        + "--mateu-label-padding-bottom:1px;--mateu-label-line-height:1.1;--mateu-compact:1;";

    /// <summary>The audience projection active for the request being handled (the appState value
    /// under "audience", i.e. the [AppContext] selector named audience); null → no projection.
    /// AsyncLocal because the mapper is shared by the singleton SyncHandler across requests.</summary>
    private static readonly AsyncLocal<string?> Audience = new();

    /// <summary>The registry of the request being handled, for the mappers that run without one
    /// (ComponentMapper's EmbeddedView branch): an embedded object with a component adapter is drawn
    /// by its adapter. AsyncLocal for the same reason as <see cref="Audience"/>.</summary>
    private static readonly AsyncLocal<MateuRegistry?> CurrentRegistry = new();

    internal static void SetCurrentRegistry(MateuRegistry? current) => CurrentRegistry.Value = current;

    /// <summary>The crud sub-screen override being answered: its page gets the crud's navigation. AsyncLocal
    /// for the same reason as <see cref="Audience"/>.</summary>
    internal static readonly AsyncLocal<CrudSubPage?> SubPage = new();

    private bool _inlineValues;

    /// <summary>A view's page as part of the component around it: it has no state of its own there, so each
    /// field carries its value (Java's FormField.initialValue).</summary>
    internal static ClientSideComponentDto MapInlinePage(object view) =>
        new ReflectionMapper(registry: CurrentRegistry.Value) { _inlineValues = true }.MapEmbeddedView(view)
            .Children.OfType<ClientSideComponentDto>().First();

    /// <summary>An embedded view as its island: drawn by its component adapter when it has one (Java:
    /// ComponentToFragmentDtoMapper's EmbeddedView branch), else mapped as the view's own page.</summary>
    internal static ServerSideComponentDto MapEmbedded(object view)
    {
        var current = CurrentRegistry.Value;
        if (current?.AdapterFor(view.GetType()) is { } adapter)
            return new ReflectionMapper(registry: current).MapAdapted(view, adapter, "", out _);
        return new ReflectionMapper(registry: current).MapEmbeddedView(view);
    }

    /// <summary>Activates (or clears) the audience projection for the current request flow.</summary>
    internal static void SetCurrentAudience(string? audience) =>
        Audience.Value = string.IsNullOrWhiteSpace(audience) ? null : audience;

    /// <summary>[Audience(...)]: shown when no audience is set (full view) or when the declared
    /// values contain the current one. A UX projection, NOT security (that's [EyesOnly]).</summary>
    internal static bool ForCurrentAudience(MemberInfo member) =>
        member.Find<AudienceAttribute>() is not { } gate
        || Audience.Value is not { } current
        || gate.Audiences.Contains(current);

    /// <summary>[EyesOnly]: the member is visible only to authorized callers; an unmatched
    /// [Audience] projects it out as well.</summary>
    private bool Visible(MemberInfo member) =>
        (member is PropertyInfo p ? ReadableValues.MayRead(p) : Authorized(member.Find<EyesOnlyAttribute>())) && IsField(member);

    /// <summary>Whether the member is one of the form's fields, whoever may see it.</summary>
    internal static bool IsField(MemberInfo member) =>
        ForCurrentAudience(member)
        // a MasterDetailView's non-selected detail parts (ReflectionMapper.EditableViews.cs)
        && !HiddenParts(member)
        // [Timestamp] properties render as the header "last updated" text, never as form fields.
        && member.Find<Mateu.Uidl.TimestampAttribute>() == null
        // [Kpi] properties are hoisted into the header KPI band, never rendered as form fields.
        && member.Find<KpiAttribute>() == null
        // [HeaderBadge] properties are header chips, never form fields (Java's FormFieldFilter).
        && member.Find<HeaderBadgeAttribute>() == null
        // [Aside] properties render in the ContentLayout aside slot, not the form body.
        && member.Find<Mateu.Uidl.AsideAttribute>() == null
        // [AppContext] properties are the shell header's selectors, never form fields (Java's
        // FormFieldFilter) — they leaked into the page an app without a home renders.
        && member.Find<AppContextAttribute>() == null
        // [Avatar] / [Header] / [Footer] properties are the PAGE's blocks (Java's
        // FormFieldFilter.isPageDecoration), never form fields
        && !IsPageDecoration(member)
        // [HiddenInView] / [HiddenInEditor] / [HiddenInCreate] on the crud form being mapped
        && !HiddenInCurrentForm(member)
        // an archetype's own selection: state, never a field (Java's @Hidden _selectedId)
        && !IsArchetypeSelection(member);

    /// <summary>CollectionDetail's <c>SelectedId</c>: it rides in the state, the form never draws it.</summary>
    private static bool IsArchetypeSelection(MemberInfo member) =>
        member is PropertyInfo { Name: "SelectedId", DeclaringType: { IsGenericType: true } declaring }
        && declaring.GetGenericTypeDefinition() == typeof(CollectionDetail<>);

    /// <summary>An [Avatar], [Header] or [Footer] property: one of the page's own blocks.</summary>
    internal static bool IsPageDecoration(MemberInfo member) =>
        member.Find<Mateu.Uidl.AvatarAttribute>() is not null
        || member.Find<Mateu.Uidl.HeaderAttribute>() is not null
        || member.Find<Mateu.Uidl.FooterAttribute>() is not null;

    /// <summary>The page's avatar, header and footer blocks (Java's PageSectionExtractor): a
    /// supplier wins over the annotated properties; the avatar is sized by the page (Java's
    /// PageMapper appends "width: 4rem;height: 4rem;" to its style).</summary>
    private static (ComponentDto? Avatar, List<ComponentDto> Header, List<ComponentDto> Footer) PageBlocks(
        Type type, object instance)
    {
        List<IComponent> Of<TA>() where TA : Attribute =>
            type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
                .Where(p => p.CanRead && p.Find<TA>() is not null && ReadableValues.MayRead(p))
                .Select(p => p.GetValue(instance)).OfType<IComponent>().ToList();
        var header = instance is IHeaderSupplier hs ? hs.Header().ToList() : Of<Mateu.Uidl.HeaderAttribute>();
        var footer = instance is IFooterSupplier fs ? fs.Footer().ToList() : Of<Mateu.Uidl.FooterAttribute>();
        var avatar = instance is IAvatarSupplier avs ? avs.Avatar() : Of<Mateu.Uidl.AvatarAttribute>().FirstOrDefault();
        ComponentDto? avatarDto = null;
        if (avatar is not null && ComponentMapper.Map(avatar) is ClientSideComponentDto mapped)
            avatarDto = mapped with { Style = (mapped.Style ?? "") + ";width: 4rem;height: 4rem;" };
        return (avatarDto,
            header.Select(c => (ComponentDto)ComponentMapper.Map(c)).ToList(),
            footer.Select(c => (ComponentDto)ComponentMapper.Map(c)).ToList());
    }

    /// <summary>If the view declares any [Aside] component property, pull those into the aside slot
    /// of a ContentLayout wrapping the form (the main slot) — the C# analogue of Java's
    /// PageContentBuilder.wrapAsideIfPresent. Regions travel as slotted children main-N/aside-N.</summary>
    private List<ComponentDto> WrapAside(Type type, object instance, List<ComponentDto> mainContent)
    {
        var asideProps = type
            .GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.Find<Mateu.Uidl.AsideAttribute>() != null && ReadableValues.MayRead(p)).ToList();
        if (asideProps.Count == 0) return mainContent;
        var asideComponents = new List<ClientSideComponentDto>();
        foreach (var p in asideProps)
            if (p.GetValue(instance) is IComponent c) asideComponents.Add(ComponentMapper.Map(c));
        if (asideComponents.Count == 0) return mainContent;
        var first = asideProps[0].Find<Mateu.Uidl.AsideAttribute>()!;
        var children = new List<ComponentDto>();
        for (var i = 0; i < mainContent.Count; i++)
            children.Add(mainContent[i] is ClientSideComponentDto cs ? cs with { Slot = $"main-{i}" } : mainContent[i]);
        for (var i = 0; i < asideComponents.Count; i++) children.Add(asideComponents[i] with { Slot = $"aside-{i}" });
        var meta = new ContentLayoutMetadataDto
        {
            AsidePosition = string.IsNullOrEmpty(first.Position) ? "end" : first.Position,
            AsideWidth = first.Width,
            AsideSticky = first.Sticky,
        };
        return [new ClientSideComponentDto(meta, "content", children, null, null, null)];
    }

    /// <summary>OnCustomEvent triggers (from [SubscribeTo]) and the [Emits] name for a view type.</summary>
    private static (List<object> Triggers, string? EmitsName) EventsOf(Type type)
    {
        // [Trigger]s first, then [SubscribeTo]s — Java's TriggerMapper.createTriggers order
        var triggers = type.GetCustomAttributes<TriggerAttribute>().Select(TriggerOf).ToList();
        triggers.AddRange(type.GetCustomAttributes<SubscribeToAttribute>()
            .Select(s => (object)new CustomTriggerDto(s.Event, s.Action)
            {
                Source = s.Source.ToString().ToUpperInvariant(),
                From = string.IsNullOrWhiteSpace(s.From) ? null : s.From,
                Condition = string.IsNullOrWhiteSpace(s.Condition) ? null : s.Condition,
            }));
        // [AutoSave]: the debounced save-as-you-type trigger, after the subscriptions (Java's order)
        if (AutoSaveOf(type) is { } autoSave)
            triggers.Add(AutoSaveTrigger(autoSave.Action, autoSave.DebounceMillis));
        return (triggers, type.Find<EmitsAttribute>()?.Name);
    }

    /// <summary>A [Trigger] as its wire DTO (mirrors Java's TriggerMapper.mapToTrigger: a raw
    /// OnCustomEvent trigger listens on the component itself, SELF).</summary>
    private static object TriggerOf(TriggerAttribute t) => t.Type switch
    {
        TriggerType.OnSuccess => new OnSuccessTriggerDto(t.ActionId, t.CalledActionId, t.Condition, t.TimeoutMillis, t.Background),
        TriggerType.OnError => new OnErrorTriggerDto(t.ActionId, t.CalledActionId, t.Condition),
        TriggerType.OnValueChange => new OnValueChangeTriggerDto(t.ActionId, t.PropertyName, t.Condition),
        TriggerType.OnCustomEvent => new CustomTriggerDto(t.EventName, t.ActionId)
        {
            Source = "SELF",
            Condition = string.IsNullOrWhiteSpace(t.Condition) ? null : t.Condition,
        },
        _ => new OnLoadTriggerDto(t.ActionId, t.TimeoutMillis, t.Times, t.Condition, t.Background),
    };

    /// <summary>The action ids a view's own triggers name: each trigger's action and the action an
    /// OnSuccess/OnError trigger follows (Java's ActionMapper.triggeredActions).</summary>
    internal static IEnumerable<string> TriggeredActionIds(Type type) =>
        type.GetCustomAttributes<TriggerAttribute>()
            .SelectMany(t => t.Type is TriggerType.OnSuccess or TriggerType.OnError
                ? new[] { t.ActionId, t.CalledActionId } : new[] { t.ActionId })
            .Concat(type.GetCustomAttributes<SubscribeToAttribute>().Select(s => s.Action))
            .Concat(AutoSaveOf(type) is { } autoSave ? [autoSave.Action] : [])
            .Where(a => !string.IsNullOrEmpty(a))
            .Distinct();

    /// <summary>The class's [AutoSave] (directly or through a composed attribute), else null.</summary>
    internal static AutoSaveAttribute? AutoSaveOf(Type type) => type.Find<AutoSaveAttribute>();

    /// <summary>A list of plain values or of the application's own objects.</summary>
    private static bool IsDataList(Type type)
    {
        if (!type.IsGenericType || !typeof(System.Collections.IEnumerable).IsAssignableFrom(type)
            || type.GetGenericArguments() is not [var item]) return false;
        return item == typeof(string) || item.IsPrimitive
            || (item.IsClass && item != typeof(object) && !typeof(IComponent).IsAssignableFrom(item)
                && item.Assembly != typeof(IComponent).Assembly);
    }

    /// <summary>The AutoSave trigger on the wire: <c>{type: "AutoSave", actionId, debounceMillis}</c>
    /// (mirrors Java's AutoSaveTriggerDto; debounceMillis always travels — 0 means no debounce).</summary>
    internal static object AutoSaveTrigger(string actionId, int debounceMillis) =>
        new { type = "AutoSave", actionId, debounceMillis };

    private static MethodInfo[] DeclaredMethods(Type type) =>
        type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).InDeclarationOrder().ToArray();

    /// <summary>An [EyesOnly] action the caller may not run is refused on invocation (ActionGuard) and not
    /// advertised either: no button, no action id (Java's Authorizer.isVisible).</summary>
    private bool Offers(MethodInfo m, object? instance) =>
        ForCurrentAudience(m) && Authorized(m.Find<EyesOnlyAttribute>())
        // hidden by the view for this request (Java's PageButtonsBuilder.isVisible)
        && !(instance is IVisibilitySupplier visibility && visibility.IsHidden(m.Name));

    /// <summary>The header toolbar and button row of a page, and the methods behind them (none of them are the
    /// page's own when a supplier wins).</summary>
    private (List<ButtonDto> Toolbar, List<ButtonDto> Buttons, List<MethodInfo> Methods, bool Supplied) PageBars(
        Type type, object instance)
    {
        var declaredMethods = DeclaredMethods(type);
        // [Toolbar] methods: the header toolbar (Java's @Toolbar); advertised before the buttons
        var toolbarMethods = declaredMethods.Where(m => m.Find<ToolbarAttribute>() != null && Offers(m, instance))
            .OrderBy(m => m.Find<ToolbarAttribute>()!.Order).ToList();
        var toolbar = GroupedToolbar(toolbarMethods);
        var buttonMethods = toolbarMethods
            .Concat(declaredMethods.Where(m => m.Find<ButtonAttribute>() != null && m.Find<ToolbarAttribute>() == null && Offers(m, instance)))
            .ToList();
        // a bulk-bar button ([Button(ForGrid)]) is drawn above its grid (the grid field's
        // bulkActions), not in the page's button row — but it is still advertised
        var buttons = GroupedButtons(buttonMethods.Skip(toolbarMethods.Count).Where(m => ForGridOf(m) is null));
        if (instance is IDisabledSupplier disabledSupplier)
        {
            // disabled by the view for this request (Java's PageButtonsBuilder.isDisabled)
            var disabledIds = buttonMethods.Where(m => disabledSupplier.IsDisabled(m.Name))
                .Select(m => Naming.CamelCase(m.Name)).ToHashSet();
            toolbar = DisabledButtons(toolbar, disabledIds);
            buttons = DisabledButtons(buttons, disabledIds);
        }
        // an IToolbarSupplier / IButtonsSupplier wins over the [Toolbar] / [Button] methods; the ids
        // its buttons name are advertised when the view has a method for them (Java's
        // TreeActionHarvester over the page's toolbar and buttons)
        if (instance is IToolbarSupplier toolbarSupplier)
            toolbar = (toolbarSupplier.Toolbar() ?? []).Select(ComponentMapper.FormButton).ToList();
        if (instance is IButtonsSupplier buttonsSupplier)
            buttons = (buttonsSupplier.Buttons() ?? []).Select(ComponentMapper.FormButton).ToList();
        return (toolbar, buttons, buttonMethods, instance is IToolbarSupplier || instance is IButtonsSupplier);
    }

    public ServerSideComponentDto MapView(Type type, object instance, string route, IComponent? layoutOverride = null,
        bool embedded = false, bool inline = false)
    {
        var crudElement = CrudElementType(type);
        if (crudElement is not null) return MapCrud(type, crudElement, route, instance);
        if (CapabilityProfile.Of(type) is { } capability) return MapCapabilityListing(capability, route);
        if (ListingTypes(type) is { } listing) return MapListing(type, listing.Filters, listing.Row, route);

        // the declared [Title], else the record's own name, else the class name (TitleOf)
        var title = TitleOf(type, instance);
        ExpressionNames.Check(type);

        var declaredMethods = DeclaredMethods(type);
        bool Offered(MethodInfo m) => Offers(m, instance);
        var (toolbar, buttons, buttonMethods, suppliedBars) = PageBars(type, instance);
        if (suppliedBars) buttonMethods = [];
        var fabs = Fabs(type);
        // [Button] methods are server-side actions the renderer can invoke; a [RestAction] button
        // carries the client-side REST descriptor on its action.
        // Field-declared actions first, in Java's FieldActionCollector order: the list fields' row
        // editing actions, the [OnRowSelected] grid actions (which must be advertised or the
        // renderer drops the row click), the [Lookup] search actions — then the [Button] methods.
        // The nested data objects' actions (nested-form-action-<field>-<method>) lead (Java's
        // ActionMapper adds the nested forms' actions first).
        var actions = NestedFormActions(type, instance);
        if (suppliedBars)
            foreach (var b in toolbar.Concat(buttons))
                if (!string.IsNullOrEmpty(b.ActionId) && actions.All(x => x.Id != b.ActionId)
                    && ActionGuard.HandlesTreeAction(type, b.ActionId))
                    actions.Add(WithActionOptions(new ActionDto(b.ActionId, ValidationRequired: false), type, b.ActionId));
        actions.AddRange(FieldActions(type).Where(a => actions.All(x => x.Id != a.Id)));
        // The row buttons of its lists: unadvertised, the browser drops the click.
        if (RowButtons.AnyIn(type)) actions.Add(new ActionDto(RowButtons.Prefix + "*", ValidationRequired: false));
        actions.AddRange(buttonMethods.Select(m =>
                // a bulk-bar action works on its grid's selected rows: no submit of the form
                WithActionOptions(new ActionDto(Naming.CamelCase(m.Name), ValidationRequired: !IsBulkBarOnly(m))
                    { RestAction = RestActionOf(m), Shortcut = m.Find<ShortcutAttribute>()?.Keys },
                    type, Naming.CamelCase(m.Name)))
            .Where(a => actions.All(x => x.Id != a.Id)));
        // The section affordances ([Section(EditAction/AddAction/ViewMoreAction)]) dispatch the
        // named methods, and the header's record switcher dispatches _switchRecord — both must be
        // advertised or the renderer drops the click (mirrors Java's ActionMapper).
        // A page [Fab] dispatches its action through the page's component like any button: the
        // client only SENDS an advertised action, so an unadvertised FAB was a dead click (Java's
        // FieldActionCollector advertises @Fab methods the same way, not validated).
        foreach (var fab in fabs.Where(f => !string.IsNullOrEmpty(f.ActionId) && actions.All(x => x.Id != f.ActionId)))
            actions.Add(WithActionOptions(new ActionDto(fab.ActionId, ValidationRequired: false), type, fab.ActionId));
        foreach (var sectionAction in SectionActionIds(type).Where(a => actions.All(x => x.Id != a)))
            actions.Add(new ActionDto(sectionAction, ValidationRequired: false));
        // An [Action] method with no button is advertised too, with its [ActionOptions] — what a
        // trigger, a link or a component dispatches (Java's ActionMapper over @Action methods; its
        // validationRequired defaults to false).
        foreach (var m in declaredMethods.Where(m => m.Find<ActionAttribute>() != null && Offered(m)))
        {
            var id = Naming.CamelCase(m.Name);
            if (actions.All(x => x.Id != id))
                actions.Add(WithActionOptions(new ActionDto(id, ValidationRequired: false), type, id));
        }
        // A page [Fab] dispatches its method like a button, and the web client only SENDS what the
        // component advertises: unadvertised, a click on the floating button did nothing. No client
        // validation — a floating "Add" acts on the page, not on a filled-in form (Java's
        // FieldActionCollector).
        foreach (var fab in fabs.Where(f => actions.All(x => x.Id != f.ActionId)))
            actions.Add(WithActionOptions(new ActionDto(fab.ActionId, ValidationRequired: false), type, fab.ActionId));
        if (instance is IRecordSwitcherSupplier)
            actions.Add(new ActionDto(IRecordSwitcherSupplier.ActionId, ValidationRequired: false));

        // A component-tree view (an archetype like Dashboard/Foldout, or any IComponentTreeSupplier)
        // renders its fluent tree as the page content; actionIds referenced by the tree (metric-card
        // drill-ins, empty-state CTAs, welcome buttons) are advertised so the renderer routes them back.
        List<ComponentDto> content;
        // Page-level inference ([AutoPage]): a plain class whose structure spells an archetype
        // is composed as it — the C# analogue of Java's InferredDashboard/InferredWelcome. The
        // welcome hero title/subtitle are the declared [Title]/[Subtitle]; the image has no
        // declarative source, so setting it remains a reason to subclass Welcome.
        // A YAML page's layout (bound to this instance as its ModelView) is rendered as the page
        // content exactly like an archetype's fluent tree — its FormField ids bind to the instance's
        // state, its Button actionIds (collected below) route back to the instance's methods.
        var tree = layoutOverride
            ?? (instance is IComponentTreeSupplier supplier ? supplier.Component()
            : PageInference.ComposesDashboard(type) ? ArchetypeComposers.ComposeDashboard(instance, 0)
            : PageInference.ComposesWelcome(type)
                ? ArchetypeComposers.ComposeWelcome(
                    instance, type.Find<TitleAttribute>()?.Value, type.Find<SubtitleAttribute>()?.Value, null)
                : null);
        // A ComponentTreeSupplier view (an archetype, or an [AutoPage]-inferred dashboard/welcome)
        // is NOT a page: Java emits the supplied tree DIRECTLY as the ServerSideComponent's child,
        // with the supplier's own style() and NO Page wrapper / no SetWindowTitle — see
        // ViewTypeClassifier.isPage. A YAML-bound modelView (layoutOverride) DOES keep its page
        // (it is a reflected @UI class, only its layout is authored), so it is excluded here.
        var treeSupplierView = tree is not null && layoutOverride is null;
        if (tree is not null)
        {
            // what the business components it is made of hide is not in its state either
            if (treeSupplierView) ReadableValues.Hide(type, MateuCatalogs.HiddenBy(AuthoredSources.RefsInTree(tree)));
            // an EmbeddedView tree is an island of its own (Java's EmbeddedView branch)
            content = [ComponentMapper.MapContent(tree)];
            // The tree's action ids are advertised so the web client sends them (it only sends what
            // the component advertises). A tree-supplier view advertises the ones it has a handler
            // method for — an id it cannot handle may be an ancestor's and must not be captured
            // here (same rule as Java's TreeActionHarvester and Python's mapper). A YAML layout
            // override advertises every id its buttons reference.
            // OWNER FIRST, then the action catalogue: an id the view neither declares nor has a method
            // for runs the catalogue entry of that id (Java's TreeActionHarvester → ActionCatalogMapper),
            // so it is not advertised bare here.
            var catalogue = MateuCatalogs.Actions;
            bool FromCatalogue(string a) => catalogue.Get(a) is not null && !ActionGuard.HandlesTreeAction(type, a);
            var referenced = treeSupplierView
                ? ActionGuard.TreeActionIds(tree).Select(a => ActionNames.Named(type, a)).Where(a => ActionGuard.HandlesTreeAction(type, a)
                    || BuiltinArchetypeActions(instance).Contains(a))
                : ComponentMapper.CollectActionIds(tree).Where(a => !FromCatalogue(a));
            // a tree supplier's harvested ids carry no client validation (Java's TreeActionHarvester
            // builds them bare); a YAML layout override keeps the button default
            actions.AddRange(referenced
                .Where(a => actions.All(x => x.Id != a))
                .Select(a => new ActionDto(a, ValidationRequired: !treeSupplierView)));
            var unresolved = ActionGuard.TreeActionIds(tree).Select(a => ActionNames.Named(type, a)).Where(a => actions.All(x => x.Id != a));
            // a refused catalogue entry counts as owned: never shipped, never followed
            actions.AddRange(ActionRegistry.ReferencedBy(MateuCatalogs.Actions, unresolved,
                    actions.Select(a => a.Id).Concat(MateuCatalogs.RefusedActions))
                .Select(ActionRegistry.ToDto));
        }
        else
        {
            // A [ReadOnly] class renders as a display view (fields read-only, tabs inference may apply).
            if (BareComponents(type, instance) is { } parts)
            {
                // nothing but components: no form to lay out, each is drawn as it is (Java's FormDetector)
                content = parts;
            }
            else
            {
                content = FormCards(type, instance, type.Find<ReadOnlyAttribute>() != null);
                content = WrapAside(type, instance, content);
                // [Inline] island: a single-section form drops its card — the host section frames it
                if (inline) content = UnwrapSingleSectionCard(content);
            }
        }

        // A [WelcomeBanner] prepends a centered HeroSection (id "welcome-banner") to the page
        // content — the hero IS the banner, there is no new wire type; an empty Title falls back
        // to the view's [Title]. (Mirrors Java's ReflectionPageMapper.mapToPageComponent.)
        if (WelcomeBannerOf(type) is { } banner)
            content.Insert(0, Client(new HeroSectionMetadataDto(
                banner.Title.Length > 0 ? T(banner.Title) : title,
                banner.Subtitle.Length > 0 ? T(banner.Subtitle) : null,
                banner.Image.Length > 0 ? banner.Image : null,
                null, true)
            {
                Tone = banner.Tone == HeroTone.Auto ? null : banner.Tone.ToString().ToLowerInvariant(),
                Overline = banner.Overline.Length > 0 ? T(banner.Overline) : null,
            }, "welcome-banner", []));

        // a page authored over a crud's sub-screen gets the crud's navigation (its own ids win)
        if (SubPage.Value is { } subPage && subPage.ViewType == type)
        {
            var drawn = buttonMethods.Select(m => Naming.CamelCase(m.Name)).ToHashSet();
            List<ButtonDto> Injected(IReadOnlyList<(string Label, string ActionId)> wanted)
            {
                var add = wanted.Where(b => !drawn.Contains(b.ActionId) && !CrudSubPage.Owns(type, b.ActionId)).ToList();
                actions.AddRange(add.Where(b => actions.All(x => x.Id != b.ActionId))
                    .Select(b => new ActionDto(b.ActionId, ValidationRequired: false)));
                return add.Select(b => new ButtonDto(T(b.Label), b.ActionId)).ToList();
            }
            toolbar = [.. toolbar, .. Injected(subPage.Toolbar)];
            buttons = [.. buttons, .. Injected(subPage.Buttons)];
        }

        var compact = type.Find<CompactAttribute>() != null;
        // pageTitle is the humanized class name; title is the declared [Title] (falling back to the
        // same). Java derives pageTitle from the class, so a class whose [Title] differs from its
        // name emits two distinct header strings (mirrors ReflectionPageMapper).
        // a routed tab's own page does not repeat the tab's label (Java's PageMapper +
        // RouteChains.dedupeTitle)
        var blocks = PageBlocks(type, instance);
        var pageMeta = new PageMetadataDto(
            RoutedTabs.DedupeTitle(title), PageTitleOf(type, instance),
            instance is ISubtitleSupplier subtitleSupplier
                ? OptT(subtitleSupplier.Subtitle()) : OptT(type.Find<SubtitleAttribute>()?.Value),
            toolbar, buttons)
        {
            // an [Inline] island nests under the host section: its title demotes to a sub-heading
            Level = inline ? 1 : 0,
            Toc = type.Find<TocAttribute>()?.Value,
            PageWidth = PageWidthOf(type, instance),
            Favicon = AppText(type.Find<FavIconAttribute>()?.Value),
            PageType = PageTypeOf(type),
            Banners = Banners(type, instance),
            Badges = inline ? [] : Badges(type, instance),
            Kpis = inline ? [] : Kpis(type, instance),
            Fabs = fabs,
            PeerNav = PeerNavOf(instance),
            Switcher = SwitcherOf(instance),
            Timestamp = TimestampOf(type, instance),
            Overline = (instance as IOverlineSupplier)?.Overline() is { Length: > 0 } suppliedOverline
                ? T(suppliedOverline) : OptT(type.Find<OverlineAttribute>()?.Value),
            TitlePlaceholder = (instance as ITitlePlaceholderSupplier)?.TitlePlaceholder() is { Length: > 0 } suppliedPlaceholder
                ? T(suppliedPlaceholder) : OptT(type.Find<TitlePlaceholderAttribute>()?.Value),
            Avatar = blocks.Avatar,
            Header = blocks.Header,
            Footer = blocks.Footer,
            TitleIsText = TitledByData(type, instance) ? true : null,
            Breadcrumbs = BreadcrumbsOf(type, instance),
            NoBreadcrumbs = type.Find<NoBreadcrumbsAttribute>() is not null ? true : null,
        };
        // The tree-supplier's children ARE the supplied tree (Page-less); a reflected form wraps its
        // content in a Page. The container style comes from the supplier for a tree view (Java's
        // ComponentTreeSupplier.style(), default "max-width:900px;margin: auto;", null for the
        // archetypes that compose their own full-width layout), and from [Compact] for a form.
        var treeStyle = instance is IComponentTreeSupplier supplierStyle ? supplierStyle.Style : null;
        List<ComponentDto> children;
        string? containerStyle;
        if (treeSupplierView)
        {
            children = content;
            containerStyle = treeStyle;
            // The page bars and the canonical header pieces the view declares ([Toolbar]/[Button],
            // [Subtitle], [Overline], [Timestamp], [Kpi], badges, banners, peer navigation, a record
            // switcher) wrap the tree in a page that carries them — titled like the view unless
            // the tree names itself; a view declaring none renders exactly as before. (Mirrors
            // Java's ComponentTreeSupplierMapper.withPageBars.)
            // a plain tree draws no heading of its own: a declared title needs the page (the
            // browser writes it itself for a dashboard, a collection and a detail page)
            var titled = pageMeta.PageType == "form" && !inline
                && (instance is ITitleSupplier || type.Find<TitleAttribute>() is not null);
            if (ComposedPageHeader.Of(pageMeta, content, titled) is { } wrapper)
                children = [new ClientSideComponentDto(wrapper, null, content, null, null, null)];
            // An explicit [Size] on the view sizes its whole surface (coherence-plan #8): a
            // full-canvas screen that fills the viewport and scrolls internally. Overrides inference.
            var sizing = SizingOf(type);
            if (sizing != null && children.Count > 0 && children[0] is ClientSideComponentDto leaf)
                children = new List<ComponentDto> { leaf with { Sizing = sizing } }
                    .Concat(children.Skip(1)).ToList();
        }
        else
        {
            // the class [Style] / [CssClasses] dress the page component (Java's ReflectionPageMapper)
            var classStyle = type.Find<Mateu.Uidl.StyleAttribute>()?.Value;
            var page = new ClientSideComponentDto(
                pageMeta, null, content,
                compact ? (classStyle ?? "") + CompactStyle : classStyle,
                type.Find<Mateu.Uidl.CssClassesAttribute>()?.Value, null);
            children = [page];
            containerStyle = null;
        }

        var (triggers, emits) = EventsOf(type);
        var initialData = new Dictionary<string, object?>();
        if (instance is IComponentTreeSupplier || layoutOverride is not null)
        {
            // Tree-supplier views (archetypes) and YAML-bound modelViews: scalar properties are the
            // view's state — seed them into initialData so they round-trip through componentState
            // (a YAML FormField id="name" reads its value from the seeded "name", search text,
            // selection, switcher value…).
            foreach (var p in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
            {
                if (!p.CanRead || !p.CanWrite || !ReadableValues.MayRead(p)) continue;
                var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
                // plain values, and a list of the application's own data (what a conversation said)
                if (IsDataList(t))
                    initialData[Naming.CamelCase(p.Name)] = ReadableValues.OfForm(p.GetValue(instance), p.PropertyType);
                else if (t == typeof(string) || t.IsPrimitive || t.IsEnum || t == typeof(decimal))
                    initialData[Naming.CamelCase(p.Name)] = p.GetValue(instance);
            }
        }
        else if (tree is null)
        {
            // A plain reflected form: its fields' values ARE the view's state. Seed them into
            // initialData (and, via FragmentResponse, the fragment state) so they round-trip through
            // componentState — Java emits both, identical, instead of a per-field initialValue
            // (mirrors ReflectionUiIncrementMapper). Header-hoisted fields ([Kpi]/[Timestamp]) still
            // carry state, so they are seeded too even though they leave the form body. The
            // conformance normaliser drops default values (false / 0 / "" / empty), so an untouched
            // field simply does not appear.
            foreach (var kv in InitialDataOf(type, instance)) initialData[kv.Key] = kv.Value;
        }
        ReadableValues.WithoutHidden(type, initialData);
        // A CollectionDetail (a reflected form, as Java's): its listing's search and row-open view,
        // and the older selection / filter actions, all answered in place by the sync handler
        // (Java's @Action methods on the archetype; advertised in this fixed order).
        if (instance is ICollectionDetail)
        {
            // the selection rides under Java's key: the renderers mark the open row from
            // state._selectedId (the listing contract)
            if (initialData.Remove("selectedId", out var selected))
                initialData[ICollectionDetail.SelectedIdKey] = selected;
        }
        if (instance is ICollectionDetail)
            foreach (var id in ICollectionDetail.ActionIds)
                if (actions.All(a => a.Id != id)) actions.Add(new ActionDto(id, ValidationRequired: false));
        if (instance is IRefreshOnChange refresh)
        {
            // any field change re-renders the view in place (debounced) — the AutoSave
            // trigger the shared frontend already honors
            triggers = [.. triggers, new
            {
                type = "AutoSave", actionId = refresh.RefreshActionId,
                debounceMillis = refresh.RefreshDebounceMillis,
            }];
            // ...and the action it fires is the view's own: unadvertised, the client let it
            // bubble (web: lost; native: sent to the APP type → "Action not found"), so typing
            // in a CollectionDetail / GeneralOverview search field never filtered anything
            if (!string.IsNullOrEmpty(refresh.RefreshActionId) && actions.All(a => a.Id != refresh.RefreshActionId))
                actions.Add(new ActionDto(refresh.RefreshActionId, ValidationRequired: false));
        }
        // [RestData]: fetch the screen's initial data client-side on load — a synthetic __restdata__
        // action carrying the REST descriptor plus an OnLoad trigger that fires it (reuses the
        // [RestAction] fetch+merge path; silent load, so no success message).
        // An embedded island keeps its markers in its state, so every later request of the island
        // still says it runs embedded / [Inline] (Java seeds them into the island initialData).
        if (embedded) initialData[EmbeddedMarker] = true;
        if (inline) initialData[InlineMarker] = true;
        // The actions the view's own [SubscribeTo]s name are advertised too: the server already
        // runs them (ActionGuard counts them as declared), but the web client only SENDS what the
        // component advertises — the subscription fired, bubbled out unclaimed and was lost
        // (Java's ActionMapper.triggeredActions; same rule).
        foreach (var id in TriggeredActionIds(type))
            if (actions.All(a => a.Id != id) && ActionGuard.HandlesTreeAction(type, id))
                actions.Add(new ActionDto(id, ValidationRequired: false));
        // [AutoSave]: the debounced save may follow any change, so the component claims every
        // action ("*", first — Java's ActionMapper adds it for an @AutoSave class)
        if (AutoSaveOf(type) is not null && actions.All(a => a.Id != "*"))
            actions.Insert(0, new ActionDto("*", ValidationRequired: false));
        if (RestDataOf(type) is { } restData)
        {
            actions.Add(new ActionDto("__restdata__", ValidationRequired: false) { RestAction = restData });
            triggers = [.. triggers, new TriggerDto("OnLoad", "__restdata__")];
        }
        // Proxy mode ([RestOptions]/[RestListing]/[RestAction]/[RestData] with Proxy=true): advertise
        // the reserved __restfetch__ action so the renderer can route the fetch through the server
        // (which resolves the DECLARED source, injects ${secret.X} and fetches server-side).
        if (HasProxySource(type, instance))
            actions.Add(new ActionDto("__restfetch__"));
        return new ServerSideComponentDto(
            Guid.NewGuid().ToString(), type.FullName!, route,
            children, initialData, actions, triggers, containerStyle, null, null)
        {
            EmitsName = emits,
            ConfirmOnNavigationIfDirty = type.Find<ConfirmOnNavigationIfDirtyAttribute>() != null,
            Rules = MapRules(type, instance),
            Validations = MapValidations(type, instance: instance),
            PageWidth = PageWidthOf(type, instance),
            PageType = PageTypeOf(type),
            StaticView = type.Find<StaticViewAttribute>() != null,
        };
    }

    private string? OptT(string? s) => s is null ? null : T(s);

    /// <summary>The title of the page built from <paramref name="instance"/> — a record page is
    /// named after the RECORD (mirrors Java's <c>PageMetadataExtractor.getTitle</c>): the declared
    /// [Title] wins; else a <c>ToString()</c> the developer wrote ("Booking 123") names the record,
    /// while a component, an inherited <c>object.ToString</c> and a record's compiler-generated
    /// <c>Name { A = 1 }</c> (a field dump, not a name) fall back to the humanized class name.
    /// A record's text is DATA, not a template: its <c>${</c> is escaped.</summary>
    public string TitleOf(Type type, object? instance)
    {
        var actual = instance?.GetType() ?? type;
        // an ITitleSupplier wins over [Title] (Java's PageMetadataExtractor.getTitle)
        if (instance is ITitleSupplier titleSupplier) return T(titleSupplier.Title() ?? "");
        if (actual.Find<TitleAttribute>() is { } declared) return T(declared.Value);
        if (instance is null || instance is IComponent) return PageTitleOf(actual, instance);
        var toString = actual.GetMethod("ToString", Type.EmptyTypes);
        if (toString is null || toString.DeclaringType == typeof(object) || toString.DeclaringType == typeof(ValueType))
            return PageTitleOf(actual, instance);
        var text = instance.ToString();
        if (string.IsNullOrEmpty(text) || IsGeneratedRecordToString(actual, text))
            return PageTitleOf(actual, instance);
        return TemplateLiteral(T(text));
    }

    /// <summary>The browser-tab title: an <see cref="IPageTitleSupplier"/>, else [PageTitle], else
    /// the humanized class name (Java's PageMetadataExtractor.getPageTitle).</summary>
    internal string PageTitleOf(Type type, object? instance)
    {
        if (instance is IPageTitleSupplier supplier && supplier.PageTitle() is { Length: > 0 } supplied)
            return T(supplied);
        var actual = instance?.GetType() ?? type;
        return actual.Find<PageTitleAttribute>() is { } declared ? T(declared.Value) : T(Naming.Humanize(actual.Name));
    }

    /// <summary>The buttons (and group members) whose action is in <paramref name="ids"/>, disabled.</summary>
    private static List<ButtonDto> DisabledButtons(List<ButtonDto> buttons, HashSet<string> ids) =>
        ids.Count == 0 ? buttons : buttons.Select(b => b with
        {
            Disabled = b.Disabled || ids.Contains(b.ActionId ?? ""),
            Children = b.Children is null ? null : DisabledButtons(b.Children.ToList(), ids),
        }).ToList();

    /// <summary>Whether <see cref="TitleOf"/> names <paramref name="instance"/> with DATA — its own
    /// ToString() — rather than a declared [Title] or the class name (Java's
    /// <c>PageMetadataExtractor.titledByData</c>): such a title travels marked TitleIsText.</summary>
    internal static bool TitledByData(Type type, object? instance)
    {
        var actual = instance?.GetType() ?? type;
        if (instance is ITitleSupplier || actual.Find<TitleAttribute>() is not null || instance is null || instance is IComponent) return false;
        var toString = actual.GetMethod("ToString", Type.EmptyTypes);
        if (toString is null || toString.DeclaringType == typeof(object) || toString.DeclaringType == typeof(ValueType))
            return false;
        var text = instance.ToString();
        return !string.IsNullOrEmpty(text) && !IsGeneratedRecordToString(actual, text);
    }

    /// <summary>Whether the text of an object is a name its class writes, and not the dump of its properties.</summary>
    internal static bool NamesItself(object instance)
    {
        var toString = instance.GetType().GetMethod("ToString", Type.EmptyTypes);
        // what the platform writes of a pair, a tuple or a Lazy is what they hold, and the compiler of a record its properties
        if (toString is null || toString.DeclaringType?.Assembly == typeof(object).Assembly
            || toString.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute), false)) return false;
        return instance is not System.Collections.IEnumerable
               && instance.ToString() is { Length: > 0 } text && !IsGeneratedRecordToString(instance.GetType(), text);
    }

    /// <summary>Whether <paramref name="text"/> is the ToString the compiler synthesizes for a C#
    /// record: <c>Name { First = 1, … }</c> (<c>Name { }</c> with no members).</summary>
    private static bool IsGeneratedRecordToString(Type type, string text)
    {
        if (type.GetMethod("<Clone>$", BindingFlags.Public | BindingFlags.Instance) is null) return false; // not a record
        var prefix = type.Name + " { ";
        if (!text.StartsWith(prefix, StringComparison.Ordinal) || !text.EndsWith('}')) return false;
        var first = type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .FirstOrDefault(p => p.Name != "EqualityContract")?.Name;
        return first is null ? text == type.Name + " { }" : text.StartsWith(prefix + first + " = ", StringComparison.Ordinal);
    }

    /// <summary>Escapes a value so a label interpolator leaves it as written (Java's Templates.literal).</summary>
    private static string TemplateLiteral(string text) =>
        text.Contains("${") ? text.Replace("\\", "\\\\").Replace("${", "\\${") : text;

    /// <summary>A wizard step: title + progress bar + the current step's fields + Back/Next. The state
    /// (__step + all field values) rides in initialData so it round-trips through componentState.</summary>
    /// <summary>Maps a routed view embedded via <see cref="EmbeddedView"/> into an INDEPENDENT
    /// ServerSideComponentDto carrying the view's OWN serverSideType + actions + its page as a child,
    /// so the view's actions (a wizard's step navigation) route back to itself instead of bubbling to
    /// the host (the Guided Process Drawer pattern). Mirrors Java's ComponentToFragmentDtoMapper's
    /// EmbeddedView branch, reusing the same view→ServerSideComponent machinery a route would.</summary>
    public ServerSideComponentDto MapEmbeddedView(object view)
    {
        PageScope.Built(view);
        var type = view.GetType();
        var seeds = ScopeSeals.IsScoped(type) ? SeedsOf(type, view) : [];
        // an editable view a page built: an island of its own, that keeps what the page made it about (as a
        // property that holds it does; Java's EmbeddedView)
        if (seeds.Count > 0 && view is IEditableView && (type.GetCustomAttribute<UIAttribute>() is not null || RoutedTabs.AuthoredRouteOf(type.FullName) is not null))
            return MapEmbeddedIsland(null, view);
        // a routed view answers on its own route; a view with none is a block of the host page and
        // answers on the host's (Java's EmbeddedView branch: the consumed route, "_empty" on a load)
        var route = type.GetCustomAttribute<UIAttribute>() is { } ui ? "/" + ui.Route.Trim('/') : "_empty";
        // A wizard opens on its first step; any other routed view maps as its own page.
        if (typeof(Wizard).IsAssignableFrom(type)) return PageScope.SealedInside(MapWizard(type, view, route, 1), route);
        // what a page of its own carries in its fragment's data (a lookup's label…): the island has
        // no fragment, so it travels WITH it (Java's islandData)
        var mapped = PageScope.SealedInside(MapView(type, view, route) with { Data = SyncHandler.LookupLabels(this, type, view, view) }, route);
        // its page gives it an empty parent: it says so, or the list would be one of its own
        if (seeds.Count > 0 || (ScopeSeals.IsScoped(type) && view is not IEditableView && PageScope.NoParent(view, type, seeds) is not null))
        {
            // a list a page built (in a dialog) keeps what the page made it about: it travels, sealed, in the
            // list's own state — as a list in a tab has it
            var initial = new Dictionary<string, object?>(mapped.InitialData as IReadOnlyDictionary<string, object?> ?? new Dictionary<string, object?>());
            foreach (var (name, value) in seeds) initial[name] = value;
            foreach (var name in ReadableValues.Unreadable(type)) initial.Remove(name);
            initial[EmbeddedMarker] = true;
            if (ScopeSeals.Issue(type, type.Name + ".embedded", seeds, subresource: false, host: view) is { } seal)
                initial[ScopeSeals.SealMarker] = seal;
            mapped = mapped with { InitialData = initial };
        }
        // an island is a block of the host page, not a page: the automatic breadcrumb trail would
        // trace the HOST's menu and address above it (a trail the view DECLARES is still drawn) —
        // Java's EmbeddedView branch; a composed (tree-supplier) view gets no page of its own there
        return view is IComponentTreeSupplier ? mapped : (ServerSideComponentDto)PageBreadcrumbs.Off(mapped, deep: false);
    }

    private static ClientSideComponentDto Client(ComponentMetadataDto meta, string? id, IReadOnlyList<ComponentDto> children) =>
        new(meta, id, children, null, null, null);

    /// <summary>The ids an archetype's own tree references and the sync handler answers in place
    /// (SyncHandler's archetype branches), with no method of that name on the VIEW — the tree
    /// harvester alone left them out and those toolbars were dead in the web client.</summary>
    private static HashSet<string> BuiltinArchetypeActions(object? instance)
    {
        var ids = new HashSet<string>();
        if (instance is IComponentTreeSupplier) ids.UnionWith(["selectCollectionItem", "filterCollection", "switchRecord"]);
        if (instance is ITodoList) ids.Add("openTodoItem");
        if (instance is ICalendarPage)
            ids.UnionWith(["openCalendarEvent", "previousCalendarMonth", "nextCalendarMonth", "goCalendarToday",
                "goCalendarToDate", "switchCalendarView", "openCalendarDay", "createCalendarEvent"]);
        if (instance is IGanttPage) ids.Add("selectGanttTask");
        if (instance is IDataManagement) ids.UnionWith(["switchToGrid", "switchToGantt"]);
        if (instance is DataManagement) ids.UnionWith(["toggleEndPanel", "toggleBottomPanel"]);
        return ids;
    }
}
