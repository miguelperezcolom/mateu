using System.ComponentModel.DataAnnotations;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Mateu.Dtos;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

// Capability listings: the CapabilityCrud bridge serving only the declared routes/buttons (Java: CapabilityCrud).
internal sealed partial class SyncHandler
{
    private (CapabilityProfile Profile, string BaseRoute)? ResolveCapability(RunActionRqDto rq)
    {
        // a sub-resource island (/_subresource/<Host>/<property>): addressed by its type
        if (RoutedTabs.IslandCrud(registry, rq.Route, rq.ServerSideType) is { } island
            && CapabilityProfile.Of(island.Type) is { } embedded)
            return (embedded, island.BaseRoute);
        if (!string.IsNullOrEmpty(rq.ServerSideType)
            && registry.Resolve(rq.ServerSideType, null) is { } byName
            && CapabilityProfile.Of(byName) is { } p1)
            return (p1, registry.BaseOf(byName, rq.Route));

        if (registry.ResolveByPrefix(rq.Route) is { } pref && CapabilityProfile.Of(pref.Type) is { } p2)
            return (p2, "/" + pref.BaseRoute);

        return null;
    }

    private UIIncrementDto HandleCapabilityListing(CapabilityProfile profile, string baseRoute, RunActionRqDto rq)
    {
        // a list in a tab moves inside its tab
        var answer = InsideIsland(profile.ListingType, baseRoute, rq,
            r => OrNotFound(() => HandleCapabilityAction(profile, baseRoute, r), baseRoute, r),
            profile.RowType, profile.FiltersType, profile.DetailType, profile.EditorType, profile.FormType);
        // a conflict-dialog button: whatever it answers, the dialog it was pressed in closes
        return IsFromConflictDialog(rq)
            ? answer with
            {
                Commands = [UICommandDto.CloseModal() with { TargetComponentId = Target(rq) }, .. answer.Commands],
            }
            : answer;
    }

    private UIIncrementDto HandleCapabilityAction(CapabilityProfile profile, string baseRoute, RunActionRqDto rq)
    {
        ActionGuard.EnsureViewVisible(profile.ListingType);
        var listing = Activator.CreateInstance(profile.ListingType)!;
        // what the page it is embedded in fixes (its booking): whose rows it lists
        ApplyScope(listing, rq, IslandFlags(rq).Embedded);
        var (mode, id) = ParseCrudRoute(baseRoute, rq.Route);
        var inDrawer = rq.ActionId is "view" or "edit" && profile.EditInDrawer;
        EnsureRecordReachable(profile.ListingType, baseRoute,
            [AsTyped(id ?? (inDrawer ? CapabilityRowId(rq, profile) : null), profile.IdType)], FindIn(profile, listing),
            edits: inDrawer || rq.ActionId is "edit" or "save" || (string.IsNullOrEmpty(rq.ActionId) && mode == "edit"));
        if (profile.CanCreate && (rq.ActionId is "new" or "create" || mode == "new")) EnsureMayCreate(profile.ListingType, baseRoute);

        // Reference fields on the detail/edit/create forms keep working like on cruds.
        if (NamesNestedLookup(rq.ActionId))
        {
            var creating = mode == "new" && profile.CanCreate;
            if (creating) EnsureMayCreate(profile.ListingType, baseRoute);
            var named = id ?? CapabilityRowId(rq, profile);
            EnsureRecordReachable(profile.ListingType, baseRoute, [AsTyped(named, profile.IdType)], FindIn(profile, listing));
            var form = creating ? CapabilityCreationForm(profile, listing)
                : profile.CanEdit && named is not null ? CapabilityEdit(profile, listing, named)
                : throw ActionGuard.NoSuchAction(rq.ActionId!);
            var shown = CopyOf(form, form.GetType()); // what is typed is not saved yet
            BindState(shown, ReflectionMapper.WritableOnSave(shown.GetType(), rq.ComponentState, creating), record: true, creating: creating);
            return NestedLookup(shown, listing, rq);
        }
        if (rq.ActionId?.StartsWith("search-") == true) return FieldSearch(listing, rq);
        if (rq.ActionId?.StartsWith("codesearch-") == true) return FieldCodeSearch(profile.EditorType, rq);
        // A listing that opted into an export answers it with the whole filtered result set.
        if (ExportKind(listing, rq.ActionId) is { } export)
        {
            rq = NarrowListingQuery(rq, profile.RowType, profile.FiltersType);
            var all = new SearchRequest(
                profile.Searchable ? SearchText(rq) : null,
                profile.FiltersType is { } filtersType ? AssembleFilters(filtersType, rq.ComponentState) : null,
                null,
                new Pageable(0, int.MaxValue, PageableOf(rq).Sort)) with { FilterState = rq.ComponentState, Ids = IdSetFilter.Of(rq.ComponentState) };
            return ExportRows(export, profile.ListingInterface.GetMethod("Search")!.Invoke(listing, [all]),
                profile.RowType, profile.ListingType, rq);
        }

        var splits = profile.ListingType.IsDefined(typeof(SplitCrudAttribute), true);
        var bridged = profile.CanView || profile.CanEdit || profile.CanCreate || profile.CanDelete;
        return rq.ActionId switch
        {
            // the detail's own buttons, on its record page
            _ when mode == "view" && id is not null && profile.CanView && IsRecordAction(profile, rq.ActionId) =>
                RunRecordAction(profile, listing, id, $"{baseRoute}/{id}", rq),
            // [SplitCrud]: the record opens beside the list
            "view" when splits && profile.CanView && CapabilityRowId(rq, profile) is { } besideId =>
                CapabilityDrawer(profile, profile.DetailType, CapabilityView(profile, listing, besideId),
                    "view", $"{baseRoute}/{besideId}", rq),
            "cancel-view" when splits => UIIncrementDto.Of(commands: [UICommandDto.CloseModal() with { TargetComponentId = Target(rq) }]),
            "search" => CapabilitySearch(profile, listing, rq),
            UploadImport.Action when listing is IUploadEnabled => RunImport(listing, rq),
            // Editable without navigable: rows open the EDITOR in a drawer over the listing (the
            // "editable listing" idiom — there is no view page in this mode).
            "view" or "edit" when profile.EditInDrawer && CapabilityRowId(rq, profile) is { } drawerId =>
                CapabilityEditDrawer(profile, listing, drawerId, baseRoute, rq),
            "new" when profile.EditInDrawer && profile.CanCreate =>
                CapabilityCreateDrawer(profile, listing, baseRoute, rq),
            // Navigable: the row click navigates to the read-only detail route.
            "view" when profile.CanView && CapabilityRowId(rq, profile) is { } viewId =>
                UIIncrementDto.Of(commands: [new UICommandDto(Target(rq), "NavigateTo", $"{baseRoute}/{viewId}")]),
            // Edit on the record's page: the row's id, else the record the page's route names — the
            // detail need not carry the id (a card of the record), and without the route's the
            // press fell through to "no such action" and answered 403
            "edit" when profile.CanEdit && (CapabilityRowId(rq, profile) ?? id) is { } editId =>
                UIIncrementDto.Of(commands: [new UICommandDto(Target(rq), "NavigateTo", $"{baseRoute}/{editId}/edit")]),
            "new" when profile.CanCreate =>
                UIIncrementDto.Of(commands: [new UICommandDto(Target(rq), "NavigateTo", $"{baseRoute}/new")]),
            // a declared write: a repeated Idempotency-Key may answer from memory only from here on
            "save" when profile.CanEdit => AfterCheckpoint(profile.ListingType, rq.ActionId, () => CapabilitySave(profile, listing, baseRoute, rq)),
            "create" when profile.CanCreate => AfterCheckpoint(profile.ListingType, rq.ActionId, () => CapabilityCreate(profile, listing, baseRoute, rq)),
            "delete" when profile.CanDelete => AfterCheckpoint(profile.ListingType, rq.ActionId, () => CapabilityDelete(profile, listing, baseRoute, rq)),
            IRestorable<string>.RestoreAction when profile.CanDelete => AfterCheckpoint(profile.ListingType, rq.ActionId, () => UIIncrementDto.Of(
                fragments: CapabilitySearch(profile, listing, rq).Fragments, messages: [Restore(listing, baseRoute, rq)])),
            // the conflict dialog's Reload: the drawer shows the stored record, as a crud's does
            "cancel-edit" when profile.EditInDrawer && IsFromConflictDialog(rq) && (id ?? CapabilityEditedId(rq, profile)) is { } reloadId =>
                Reloaded(CapabilityEditDrawer(profile, listing, reloadId, baseRoute, rq), rq),
            "cancel-new" or "cancel-edit" or "cancel-view" when profile.EditInDrawer =>
                UIIncrementDto.Of(commands: [UICommandDto.CloseModal() with { TargetComponentId = Target(rq) },
                    new UICommandDto(Target(rq), "MarkAsClean", null)]),
            // an abandoned edit goes back to the record it was opened from, as a crud's does
            "cancel-edit" when profile.CanView && id is not null => Navigate($"{baseRoute}/{id}", null, rq),
            "cancel-new" or "cancel-edit" or "cancel-view" => Navigate(baseRoute, null, rq),
            null or "" => mode switch
            {
                "new" when profile.CanCreate => CapabilityEntity(
                    profile, profile.FormType, CapabilityCreationForm(profile, listing),
                    "new", $"{baseRoute}/new", rq),
                // a record that lives on another page: View answers where it is (a Uri), and the
                // row goes there (mirrors Java's Navigable returning a URI)
                "view" when profile.CanView && id is not null => CapabilityView(profile, listing, id) switch
                {
                    Uri uri => Navigate(uri.IsAbsoluteUri ? uri.AbsoluteUri : uri.OriginalString, null, rq),
                    // a view that answers a component (a NotFound of its own) is drawn as it is
                    IComponent drawn => FragmentResponse(Title(profile.ListingType), ComponentMapper.Map(drawn), rq),
                    var detail => CapabilityEntity(profile, profile.DetailType, detail,
                        "view", $"{baseRoute}/{id}", rq),
                },
                "edit" when profile.CanEdit && profile.CanView && id is not null => CapabilityEntity(
                    profile, profile.EditorType, CapabilityEdit(profile, listing, id),
                    "edit", $"{baseRoute}/{id}/edit", rq),
                _ => FragmentResponse(listing is ITitleSupplier ? _mapper.TitleOf(profile.ListingType, listing) : Title(profile.ListingType),
                    _mapper.MapCapabilityListing(profile, baseRoute), rq),
            },
            // the listing's own [Toolbar] methods, as a bridged listing sends them
            { } aid when aid.StartsWith("action-on-row-")
                         && ActionGuard.ResolveRowAction(profile.ListingType, aid["action-on-row-".Length..]) is null
                         && OwnToolbarMethod(profile.ListingType, aid["action-on-row-".Length..]) is { } toolbarMethod =>
                RunOwnToolbar(profile.ListingType, toolbarMethod, listing, rq, () => CapabilitySearch(profile, listing, rq)),
            { } aid when bridged && aid.StartsWith("action-on-row-")
                         && ReflectionMapper.SuppliedRecordMethod(listing, aid["action-on-row-".Length..]) is { } named =>
                RunOwnAction(profile.ListingType, named, listing, rq),
            { } aid when aid.StartsWith("action-on-row-") =>
                CapabilityActionOnRows(profile, listing, rq, aid["action-on-row-".Length..]),
            // a plain listing dispatches its bulk methods by their own name (Java's Listing.actions)
            { } aid when ActionGuard.ResolveRowAction(profile.ListingType, aid) is not null =>
                CapabilityActionOnRows(profile, listing, rq, aid),
            // the listing's own [Toolbar] methods (Java's @Toolbar)
            { } aid when OwnToolbarMethod(profile.ListingType, aid) is { } own =>
                RunOwnToolbar(profile.ListingType, own, listing, rq, () => CapabilitySearch(profile, listing, rq)),
            // its [Action] methods, by their own name (an undoable toast's, a dialog's button)
            { } aid when bridged && OwnActionMethod(profile.ListingType, aid) is { } declared =>
                RunOwnAction(profile.ListingType, declared, listing, rq),
            // a button of the toolbar it supplies that names a method of it
            { } aid when bridged && ReflectionMapper.SuppliedRecordMethod(listing, aid) is { } supplied =>
                RunOwnAction(profile.ListingType, supplied, listing, rq),
            _ => throw ActionGuard.NoSuchAction($"{rq.ActionId}"),
        };
    }

    private static UIIncrementDto Reloaded(UIIncrementDto drawer, RunActionRqDto rq) =>
        drawer with { Commands = [.. drawer.Commands, new UICommandDto(Target(rq), "MarkAsClean", null)] };

    private static MethodInfo? OwnToolbarMethod(Type type, string actionId) =>
        type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .FirstOrDefault(m => m.Find<ToolbarAttribute>() is not null && m.Find<ListToolbarButtonAttribute>() is null
                                 && Naming.CamelCase(m.Name) == actionId);

    private static UIIncrementDto RunOwnToolbar(Type type, MethodInfo method, object listing, RunActionRqDto rq,
        Func<UIIncrementDto> search)
    {
        ActionGuard.EnsureMayInvoke(type, method, rq.ActionId!, listing, rq);
        var result = method.Invoke(listing, BuildArguments(method, rq));
        return result is null ? search() : MapResult(SearchingTheListing(result), rq);
    }

    internal static MethodInfo? OwnActionMethod(Type type, string actionId) =>
        type.GetMethods(BindingFlags.Public | BindingFlags.Instance)
            .FirstOrDefault(m => m.Find<ActionAttribute>() is not null && m.Find<ListToolbarButtonAttribute>() is null
                                 && m.Find<ToolbarAttribute>() is null && Naming.CamelCase(m.Name) == actionId);

    private static UIIncrementDto RunOwnAction(Type type, MethodInfo method, object listing, RunActionRqDto rq)
    {
        ActionGuard.EnsureMayInvoke(type, method, rq.ActionId!, listing, rq);
        var result = Awaited(method.Invoke(listing, BuildArguments(method, rq)));
        return result is null ? UIIncrementDto.Of(commands: [ListingChanged(rq)]) : MapResult(SearchingTheListing(result), rq);
    }

    /// <summary>What makes the list search again with its own filters.</summary>
    internal const string ListingChangedEvent = "mateu-crud:listing-changed";

    private static UICommandDto ListingChanged(RunActionRqDto rq) =>
        UICommandDto.DispatchEvent(ListingChangedEvent) with { TargetComponentId = Target(rq) };

    /// <summary><c>RunAction("search")</c> with no target answered by one of its actions means the listing's search:
    /// run by the component that sent the action, which is the page around the listing, the rows stayed as they were.</summary>
    private static object SearchingTheListing(object answer) => answer switch
    {
        UICommandDto command when IsSearch(command) =>
            UICommandDto.DispatchEvent(ListingChangedEvent) with { TargetComponentId = command.TargetComponentId },
        System.Collections.IEnumerable many and not string when many.Cast<object>().Any(a => a is UICommandDto c && IsSearch(c)) =>
            many.Cast<object>().Select(SearchingTheListing).ToList(),
        _ => answer,
    };

    private static bool IsSearch(UICommandDto command)
    {
        if (command.Type != "RunAction" || command.Data is null) return false;
        var data = JsonSerializer.SerializeToElement(command.Data);
        return data.TryGetProperty("actionId", out var id) && id.GetString() == "search"
               && !data.TryGetProperty("targetComponentId", out _);
    }

    /// <summary>Claims the request's Idempotency-Key (<see cref="IdempotencyKeys.Checkpoint"/>) — the
    /// write is declared, so it passed its checks — then runs it.</summary>
    private static UIIncrementDto AfterCheckpoint(Type listingType, string? actionId, Func<UIIncrementDto> write)
    {
        StepUpGate.CheckClass(listingType, actionId);
        IdempotencyKeys.Checkpoint();
        return write();
    }

    private static UIIncrementDto CapabilitySearch(CapabilityProfile profile, object listing, RunActionRqDto rq)
    {
        rq = WithDeclaredPageSize(rq, listing);
        rq = NarrowListingQuery(rq, profile.RowType, profile.FiltersType);
        // Free text only when the listing declared ISearchable; typed filters only when it
        // declared IFilterable (mirrors Java's SearchRequestBuilder).
        var request = new SearchRequest(
            profile.Searchable ? SearchText(rq) : null,
            profile.FiltersType is { } filtersType ? AssembleFilters(filtersType, rq.ComponentState) : null,
            null,
            PageableOf(rq)) with { FilterState = rq.ComponentState, Ids = IdSetFilter.Of(rq.ComponentState) };
        var found = profile.ListingInterface.GetMethod("Search")!.Invoke(listing, [request]);
        return EmitListingData(found, profile.RowType, rq, listing);
    }

    private static object CapabilityView(CapabilityProfile profile, object listing, string id) =>
        PageScope.DrawnRecord(Found(() => profile.NavigableInterface!.GetMethod("View")!.Invoke(listing, [ToId(id, profile.IdType)])) ?? throw new RecordNotFound(id));

    private static object CapabilityEdit(CapabilityProfile profile, object listing, string id) =>
        PageScope.DrawnRecord(CapabilityEditOrNull(profile, listing, id) ?? throw new RecordNotFound(id));

    private static object CapabilityCreationForm(CapabilityProfile profile, object listing) =>
        PageScope.Blank(profile.CreatableInterface!.GetMethod("CreationForm")!.Invoke(listing, [])!);

    private UIIncrementDto CapabilityEntity(
        CapabilityProfile profile, Type formType, object entity, string mode, string route, RunActionRqDto rq) =>
        FragmentResponse(_mapper.TitleOf(formType, entity),
            _mapper.MapCapabilityForm(profile.ListingType, formType, entity,
                readOnly: mode == "view",
                // [SplitCrud]: the list is beside the record, so there is no way back to it
                CapabilityToolbar(profile, mode).Where(b => b.ActionId != "cancel-view"
                    || !profile.ListingType.IsDefined(typeof(SplitCrudAttribute), true)).ToList(), route, recordButtons: mode == "view",
                canEdit: profile.CanEdit), rq);

    /// <summary>Only the buttons the declared capabilities allow: the view page offers Edit only
    /// when editable; edit/create forms offer Cancel + Save.</summary>
    private static List<ButtonDto> CapabilityToolbar(CapabilityProfile profile, string mode)
    {
        if (mode == "view")
        {
            var toolbar = new List<ButtonDto> { new("Back to list", "cancel-view") { ButtonStyle = "tertiary" } };
            if (profile.CanEdit) toolbar.Add(new ButtonDto("Edit", "edit"));
            return toolbar;
        }
        return
        [
            new("Cancel", mode == "new" ? "cancel-new" : "cancel-edit"),
            new("Save", mode == "new" ? "create" : "save") { ButtonStyle = "primary" },
        ];
    }

    private UIIncrementDto CapabilityEditDrawer(
        CapabilityProfile profile, object listing, string id, string baseRoute, RunActionRqDto rq) =>
        CapabilityDrawer(profile, profile.EditorType, CapabilityEdit(profile, listing, id),
            "edit", $"{baseRoute}/{id}/edit", rq);

    private UIIncrementDto CapabilityCreateDrawer(
        CapabilityProfile profile, object listing, string baseRoute, RunActionRqDto rq) =>
        CapabilityDrawer(profile, profile.FormType, CapabilityCreationForm(profile, listing),
            "new", $"{baseRoute}/new", rq);

    /// <summary>The editable-listing drawer: the capability form riding as the content of a
    /// Drawer emitted as an Add fragment over the listing (same shape as the crud's
    /// EditInDrawer).</summary>
    private UIIncrementDto CapabilityDrawer(
        CapabilityProfile profile, Type formType, object entity, string mode, string route, RunActionRqDto rq)
    {
        var form = WithDrawerHost(_mapper.MapCapabilityForm(
            profile.ListingType, formType, entity, readOnly: mode == "view",
            // beside the list there is no way back to it
            CapabilityToolbar(profile, mode).Where(b => mode != "view" || b.ActionId != "cancel-view").ToList(), route,
            recordButtons: mode == "view", canEdit: profile.CanEdit), rq);
        var drawer = new ClientSideComponentDto(
            new DrawerMetadataDto("crud-edit-drawer", mode == "new" ? "New" : mode == "view" ? _mapper.TitleOf(formType, entity) : "Edit", form)
                { Width = "36rem", Modeless = profile.ListingType.IsDefined(typeof(SplitCrudAttribute), true) },
            "crud-edit-drawer", [], null, null, null);
        return UIIncrementDto.Of(fragments:
            [new UIFragmentDto(Target(rq), drawer, null, null, "Add", null)]);
    }

    private UIIncrementDto CapabilitySave(
        CapabilityProfile profile, object listing, string baseRoute, RunActionRqDto rq)
    {
        // laid over the record being edited (Edit(id)), binding only what the editor form let the
        // user write ([ReadOnly] & co. keep the loaded value — the crud editor's WritableOnSave);
        // with no record to name, a fresh editor takes what the form may write
        // A save EDITS a record the listing holds: the route's id, else the posted form's own id
        // (under the editor's key, else the row's the drawer was opened with). With no stored
        // record to start from it is refused — never run as a creation laid over nothing, which
        // zeroed every read-only field (GA round 2, N2; Java's CapabilityCrud.save, Python's).
        var recordId = ParseCrudRoute(baseRoute, rq.Route).Id ?? CapabilityEditedId(rq, profile);
        EnsureRecordReachable(profile.ListingType, baseRoute, [AsTyped(recordId, profile.IdType)], FindIn(profile, listing), edits: true);
        var editor = recordId is null ? null : CapabilityEditOrNull(profile, listing, recordId);
        if (editor is null)
            throw new UserFacingException(RecordNoLongerExists);
        // somebody saved it since the form was opened: the conflict dialog, as in a Crud. The
        // posted version answers only that: the app is handed the STORED one, and moves it itself
        var version = VersionProperty(editor.GetType());
        var was = version?.GetValue(editor);
        var posted = rq.ComponentState;
        if (version is not null)
        {
            var key = Naming.CamelCase(version.Name);
            if (was is not null && !ForceOverwrite(rq)
                && StateString(GetState(posted, key)) is { } opened && IsPostedStale(was, opened))
                return ConflictDialog(
                    "This record changed while you were editing it. Reload to see the changes"
                    + " (losing yours) or overwrite them with your version.",
                    "cancel-edit", rq.ActionId!, null, rq);
            posted = posted.Where(e => e.Key != key).ToDictionary(e => e.Key, e => e.Value);
        }
        BindState(editor, ReflectionMapper.WritableOnSave(profile.EditorType, posted, creating: false), record: true, creating: false);
        // the record saved is the one edited: a posted id never redirects the save to another
        // record carrying this one's protected values (GA round 2, D6)
        if (EntityIds.PropertyOf(editor.GetType()) is not null) EntityIds.SetId(editor, recordId!);
        var id = profile.EditableInterface!.GetMethod("Save")!.Invoke(listing, [editor]);
        if (version is not null) WarnOfAVersionThatStays(profile, listing, recordId!, version, was);
        return CapabilityPersisted(profile, baseRoute, id, rq);
    }

    private static readonly System.Collections.Concurrent.ConcurrentDictionary<Type, bool> VersionsLookedAt = new();

    /// <summary>A number may come back as text; any other version is the one that was sent, or it is not.</summary>
    private static bool IsPostedStale(object current, string posted)
    {
        var text = JsonSerializer.Serialize(current).Trim('"');
        var number = System.Globalization.NumberStyles.Float;
        var invariant = System.Globalization.CultureInfo.InvariantCulture;
        return decimal.TryParse(text, number, invariant, out var now) && decimal.TryParse(posted, number, invariant, out var then)
            ? now > then
            : text != posted;
    }

    /// <summary>Said once per editor: a [Version] its own save does not move forward guards nothing,
    /// and nobody would know until a change is lost.</summary>
    private static void WarnOfAVersionThatStays(
        CapabilityProfile profile, object listing, string id, PropertyInfo version, object? was)
    {
        if (!VersionsLookedAt.TryAdd(profile.EditorType, true)) return;
        try
        {
            var after = CapabilityEditOrNull(profile, listing, id);
            if (after is not null && Equals(was, version.GetValue(after)))
                MateuLogging.For("Mateu.Crud").LogWarning(
                    "{Listing} saved a {Editor} and its [Version] '{Property}' is still {Version}: move it forward"
                    + " in Save, or two people editing the same record overwrite each other",
                    profile.ListingType.Name, profile.EditorType.Name, version.Name, was);
        }
        catch (Exception notNow)
        {
            MateuLogging.For("Mateu.Crud").LogDebug(notNow, "The version of {Editor} could not be looked at", profile.EditorType.Name);
        }
    }

    /// <summary>What the listing shows of a record, or the one it edits when it has no page for it.</summary>
    private static Func<string, object?> FindIn(CapabilityProfile profile, object listing) => id =>
        (profile.CanView ? profile.NavigableInterface!.GetMethod("View") : profile.EditableInterface?.GetMethod("Edit"))
            ?.Invoke(listing, [ToId(id, profile.IdType)]);

    private UIIncrementDto CapabilityCreate(
        CapabilityProfile profile, object listing, string baseRoute, RunActionRqDto rq)
    {
        // laid over the creation form the user was shown, binding only what it let them write
        var form = CapabilityCreationForm(profile, listing);
        BindState(form, ReflectionMapper.WritableOnSave(profile.FormType, rq.ComponentState, creating: true), record: true, creating: true);
        if (EntityIds.PropertyOf(form.GetType())?.GetValue(form)?.ToString() is { Length: > 0 } chosen
            && ClosedAddressesOf(profile.ListingType).Count > 0
            && Found(() => FindIn(profile, listing)(chosen)) is not null)
            EnsureRecordReachable(profile.ListingType, baseRoute, [chosen], FindIn(profile, listing));
        var id = profile.CreatableInterface!.GetMethod("Create")!.Invoke(listing, [form]);
        // a create's confirmation offers "Add another" (the drawer closes onto the listing's New)
        if (!profile.EditInDrawer)
            return NavigateAfterCreate(profile.CanView && id is not null ? $"{baseRoute}/{id}" : baseRoute, rq);
        return CapabilityPersisted(profile, baseRoute, id, rq);
    }

    /// <summary>After a save/create: drawer mode closes the drawer emitting the saved event and
    /// re-runs the search in place (no navigation — same contract as the crud's EditInDrawer);
    /// otherwise navigate back to the detail (navigable) or the listing.</summary>
    private static UIIncrementDto CapabilityPersisted(
        CapabilityProfile profile, string baseRoute, object? id, RunActionRqDto rq)
    {
        if (profile.EditInDrawer)
            return UIIncrementDto.Of(
                commands:
                [
                    new UICommandDto(Target(rq), "MarkAsClean", null),
                    UICommandDto.CloseModal(SavedInDrawerEvent) with { TargetComponentId = Target(rq) },
                    // the listing the drawer was opened from searches again with its own state
                    new UICommandDto(Target(rq), "RunAction",
                        new { actionId = "search", targetComponentId = DrawerHost(rq) }),
                ],
                messages: [new MessageDto("success", "middle", "", "Saved", 3000)]);
        return Navigate(profile.CanView && id is not null ? $"{baseRoute}/{id}" : baseRoute, "Saved", rq);
    }

    private UIIncrementDto CapabilityDelete(CapabilityProfile profile, object listing, string baseRoute, RunActionRqDto rq)
    {
        var idField = EntityIds.FieldName(profile.RowType);
        var ids = (System.Collections.IList)Activator.CreateInstance(
            typeof(List<>).MakeGenericType(profile.IdType))!;
        var deleted = new List<string>();
        if (GetState(rq.ComponentState, "crud_selected_items")
            is JsonElement { ValueKind: JsonValueKind.Array } selected)
            foreach (var rowEl in selected.EnumerateArray())
                if (rowEl.ValueKind == JsonValueKind.Object
                    && rowEl.TryGetProperty(idField, out var idEl)
                    && StateString(idEl) is { } raw)
                {
                    ids.Add(ToId(raw, profile.IdType));
                    deleted.Add(raw);
                }
        // all of them or none
        EnsureRecordReachable(profile.ListingType, baseRoute, ids.Cast<object?>().Select(i => i?.ToString()), FindIn(profile, listing));
        profile.DeletableInterface!.GetMethod("DeleteAllById")!.Invoke(listing, [ids]);
        var refreshed = CapabilitySearch(profile, listing, rq);
        return UIIncrementDto.Of(
            fragments: refreshed.Fragments,
            // a listing declaring IRestorable offers the way back (W-V-DELETE-FEEDBACK)
            messages: [RestorableOf(listing.GetType()) is not null && deleted.Count > 0
                ? UndoableDeleted(deleted)
                : new MessageDto("success", "middle", "", "Deleted", 3000)]);
    }

    /// <summary>A [ListToolbarButton] bulk action on the listing: same dispatch as on cruds —
    /// the selected rows rebuilt as typed row objects fill a List&lt;TRow&gt; parameter; a
    /// null/void result re-runs the capability search.</summary>
    private static UIIncrementDto CapabilityActionOnRows(CapabilityProfile profile, object listing, RunActionRqDto rq, string name)
    {
        var method = ActionGuard.ResolveRowAction(profile.ListingType, name);
        if (method is null) throw ActionGuard.NoSuchAction($"{rq.ActionId}");
        ActionGuard.EnsureMayInvoke(profile.ListingType, method, rq.ActionId!, listing, rq);
        var result = method.Invoke(listing, BuildBulkArguments(method, rq));
        if (result is null) return CapabilitySearch(profile, listing, rq);
        result = SearchingTheListing(result);
        // only messages: the rows changed all the same, so they are searched again and told (as a crud's)
        if (!MessagesOnly(result)) return MapResult(result, rq);
        var said = MapResult(result, rq);
        var found = CapabilitySearch(profile, listing, rq);
        return found with { Messages = [.. found.Messages, .. said.Messages] };
    }

    /// <summary>The record id of a row action, from the action parameters or the component state
    /// (under the row type's camelCased Id property).</summary>
    /// <summary>What a save answers when the record it edits is not stored — the same text in Java
    /// and Python.</summary>
    internal const string RecordNoLongerExists =
        "This record no longer exists. Reload the list to see the current records.";

    /// <summary>The id of the record a save with no route id edits: the posted form's id under the
    /// editor's key, else under the row's.</summary>
    private static string? CapabilityEditedId(RunActionRqDto rq, CapabilityProfile profile)
    {
        if (EntityIds.PropertyOf(profile.EditorType) is { } editorId)
        {
            var key = char.ToLowerInvariant(editorId.Name[0]) + editorId.Name[1..];
            if (StateString(GetState(rq.ComponentState, key)) is { Length: > 0 } posted) return posted;
        }
        return CapabilityRowId(rq, profile) is { Length: > 0 } row ? row : null;
    }

    /// <summary>Edit(id), or null when the listing holds no such record (null, or a KeyNotFound /
    /// InvalidOperation thrown the LINQ-Single way).</summary>
    private static object? CapabilityEditOrNull(CapabilityProfile profile, object listing, string id) =>
        PageScope.FromServer(Found(() => profile.EditableInterface!.GetMethod("Edit")!.Invoke(listing, [ToId(id, profile.IdType)])));

    private static object? Found(Func<object?> load)
    {
        try
        {
            return load();
        }
        catch (TargetInvocationException e)
            when (e.InnerException is KeyNotFoundException or InvalidOperationException)
        {
            return null;
        }
        catch (FormatException)
        {
            return null; // an id that is not even of the listing's id type names no record
        }
    }

    private static string? CapabilityRowId(RunActionRqDto rq, CapabilityProfile profile)
    {
        var idField = EntityIds.FieldName(profile.RowType);
        return StateString(GetState(rq.Parameters, idField))
            ?? StateString(GetState(rq.ComponentState, idField));
    }

    /// <summary>The id as the listing takes it (<c>07</c> is record 7 of one whose ids are numbers).</summary>
    private static string? AsTyped(string? raw, Type idType)
    {
        try { return raw is null ? null : ToId(raw, idType).ToString(); }
        catch (Exception) { return raw; } // no id of this listing: whoever looks for it says so
    }

    /// <summary>Maps the raw route/state id into the listing's declared TId (mirrors Java's
    /// CrudIdConverter for the well-known scalar id types).</summary>
    private static object ToId(string raw, Type idType)
    {
        var t = Nullable.GetUnderlyingType(idType) ?? idType;
        if (t == typeof(string)) return raw;
        if (t == typeof(int)) return int.Parse(raw, System.Globalization.CultureInfo.InvariantCulture);
        if (t == typeof(long)) return long.Parse(raw, System.Globalization.CultureInfo.InvariantCulture);
        if (t == typeof(Guid)) return Guid.Parse(raw);
        if (t.IsEnum) return Enum.Parse(t, raw, ignoreCase: true);
        return Convert.ChangeType(raw, t, System.Globalization.CultureInfo.InvariantCulture);
    }
}
