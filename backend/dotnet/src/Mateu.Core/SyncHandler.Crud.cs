using System.ComponentModel.DataAnnotations;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Mateu.Dtos;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

// Crud<T>: list / detail / edit / new / save / delete, bulk actions, export, inline row update and optimistic locking (Java: crud action handlers, FilteredAutoCrud, OptimisticLock).
internal sealed partial class SyncHandler
{
    // ── CRUD ───────────────────────────────────────────────────────────────────
    private (Type Type, Type Element, string BaseRoute)? ResolveCrud(RunActionRqDto rq)
    {
        // a crud bound in the AUTHORED route table (a record master's tab): mounted at the shortest
        // prefix of the route bound to it (Java's ActionInstanceCreator.mountOf)
        if (!string.IsNullOrEmpty(rq.ServerSideType)
            && RoutedTabs.MountOf(_routes, rq.Route, rq.ServerSideType) is { } mount
            && registry.TypeByName(rq.ServerSideType) is { } bound
            && ReflectionMapper.CrudElementType(bound) is { } boundElement)
            return (bound, boundElement, mount);
        // a sub-resource island (/_subresource/<Host>/<property>): addressed by its type
        if (RoutedTabs.IslandCrud(registry, rq.Route, rq.ServerSideType) is { } island
            && ReflectionMapper.CrudElementType(island.Type) is { } islandElement)
            return (island.Type, islandElement, island.BaseRoute);
        if (!string.IsNullOrEmpty(rq.ServerSideType) && registry.Resolve(rq.ServerSideType, null) is { } byName
            && ReflectionMapper.CrudElementType(byName) is { } el1)
            return (byName, el1, registry.BaseOf(byName, rq.Route));

        if (registry.ResolveByPrefix(rq.Route) is { } pref
            && ReflectionMapper.CrudElementType(pref.Type) is { } el2)
            return (pref.Type, el2, "/" + pref.BaseRoute);

        return null;
    }

    /// <summary>Stamped on both conflict-dialog buttons: the action they re-dispatch answers by
    /// closing the dialog too (Java's OptimisticLock.FROM_CONFLICT_DIALOG). Without it the dialog
    /// stayed open over the result.</summary>
    internal const string FromConflictDialog = "_conflictDialog";

    private static bool IsFromConflictDialog(RunActionRqDto rq) =>
        string.Equals(StateString(GetState(rq.Parameters, FromConflictDialog)), "true",
            StringComparison.OrdinalIgnoreCase);

    private UIIncrementDto HandleCrud(Type crudType, Type element, string baseRoute, RunActionRqDto rq)
    {
        // a list in a tab moves inside its tab
        var answer = InsideIsland(crudType, baseRoute, rq,
            r => OrNotFound(() => HandleCrudAction(crudType, element, baseRoute, r), baseRoute, r), element);
        // a conflict-dialog button: whatever it answers, the dialog it was pressed in closes (the
        // topmost overlay — an edit drawer under it is closed, or not, by the answer)
        return IsFromConflictDialog(rq)
            ? answer with
            {
                Commands = [UICommandDto.CloseModal() with { TargetComponentId = Target(rq) }, .. answer.Commands],
            }
            : answer;
    }

    /// <summary>The edit drawer re-sent with the STORED record (refreshed in place), its unsaved
    /// changes cleared.</summary>
    private UIIncrementDto ReloadedDrawer(Type crudType, Type element, object crud, string id, string baseRoute, RunActionRqDto rq)
    {
        var drawer = CrudDrawer(crudType, element, GetOrNew(crud, crudType, element, id), "edit",
            $"{baseRoute}/{id}/edit", rq, crud);
        return drawer with { Commands = [.. drawer.Commands, new UICommandDto(Target(rq), "MarkAsClean", null)] };
    }

    private UIIncrementDto HandleCrudAction(Type crudType, Type element, string baseRoute, RunActionRqDto rq)
    {
        ActionGuard.EnsureViewVisible(crudType);
        var crud = Activator.CreateInstance(crudType)!;
        // a crud inside a record master's tab gets the chain's path parameters (its customerId), and
        // the request state hydrates its own properties (a sub-resource's parent context) — Java's
        // mountOf + the orchestrator hydrated from the component state
        foreach (var (p, v) in RoutedTabs.ScopeValuesFor(crudType)) SetSimple(p, crud, v);
        ApplyScope(crud, rq, hydrate: true);
        var (mode, id) = ParseCrudRoute(baseRoute, rq.Route);
        // A drawer's Save names no record in its route (it is sent with the listing's): the record
        // is the one the drawer's form state names. Read off the route alone, a save of an EXISTING
        // record from the drawer ran as a create and stored a copy under a new id.
        if (id is null && rq.ActionId == "save" && EditInDrawer(crud)) id = RowId(rq, element);
        // the record this action opens or writes, wherever the request names it
        var writes = rq.ActionId is "create" or "save" or "save-and-next";
        var named = id ?? (rq.ActionId == "save-and-next" || (rq.ActionId is "view" or "edit" or "cancel-edit" && EditInDrawer(crud)) ? RowId(rq, element) : null);
        EnsureRecordReachable(crudType, baseRoute, [named], FindIn(crud), edits: writes || rq.ActionId == "edit" || (string.IsNullOrEmpty(rq.ActionId) && mode == "edit"));
        var ofAForm = NamesNestedLookup(rq.ActionId)
            || rq.ActionId?.StartsWith(ReflectionMapper.NestedFormActionPrefix, StringComparison.Ordinal) == true;
        if (ofAForm || rq.ActionId?.StartsWith(ReflectionMapper.ActionOnViewPrefix, StringComparison.Ordinal) == true)
            EnsurePageReachable(crudType, element, baseRoute, id, mode == "new", ofAForm, rq, FindIn(crud));
        if (rq.ActionId == "new" || mode == "new" || (writes && named is null)) EnsureMayCreate(crudType, baseRoute);

        // The row editing actions of a list property of the entity form (Java resolves the list on
        // the crud's entity class: FieldCrudActionRunner.getViewModelClass).
        if (FieldCrudTarget(element, rq.ActionId) is { } fieldCrud)
            return HandleFieldCrud(fieldCrud.Property, fieldCrud.FieldId, fieldCrud.Suffix, rq);
        // A [Lookup] field on the entity form searches its options through the crud view.
        if (rq.ActionId?.StartsWith("search-") == true && !NamesNestedLookup(rq.ActionId)) return FieldSearch(crud, rq);
        // A [Searchable] field on the entity form opens its selector dialog.
        if (rq.ActionId?.StartsWith("codesearch-") == true && !NamesNestedLookup(rq.ActionId)) return FieldCodeSearch(element, rq);
        // A nested data object of the ENTITY (its record form's sub-form): Java's record form is
        // the entity's own server-side component, so the method runs on the entity's nested object
        // hydrated from the form's flattened state (RunMethodActionRunner). A detached copy: an
        // in-memory Get may hand out the stored instance itself, and an action must persist nothing.
        // Its lookups are searched on the same object.
        if (NamesNestedLookup(rq.ActionId)
            || rq.ActionId?.StartsWith(ReflectionMapper.NestedFormActionPrefix, StringComparison.Ordinal) == true)
        {
            // a drawer's form: its address is the list's
            var record = id ?? (mode != "new" && NamesNestedLookup(rq.ActionId) ? RowId(rq, element) : null);
            var stored = record is null ? null : GetOrNew(crud, crudType, element, record);
            var entity = stored is null ? New(element) : CopyOf(stored, element);
            if (stored is not null) PageScope.OfRecord(stored);
            PageScope.OnScreen(entity, unsaved: record is null);
            BindState(entity, ReflectionMapper.WritableOnSave(element, rq.ComponentState, creating: record is null), record: true);
            if (NamesNestedLookup(rq.ActionId)) return NestedLookup(entity, crud, rq);
            return RunNestedFormAction(element, entity, rq, null);
        }

        // the WRITES the crud does not offer are refused (403), not only undrawn (mirrors Java's
        // CrudWriteGate): a [ReadOnly] crud, CanCreate/CanEdit/CanDelete narrowed, a Disabled/Off
        // Create or Delete — a crafted request used to create, save and delete anyway
        // — and so are the ways INTO a write: New / Edit and the /new, /{id}/edit routes (a create
        // the crud does not allow used to open its form and only refuse the save)
        // Create or update is decided by the ROUTE (CrudSave: no id = insert), so that is what is
        // gated, whatever the action calls itself.
        // once a built-in write passed its gate, a repeated Idempotency-Key may be answered from
        // memory (IdempotencyKeys.Checkpoint) — never before: a refused write is never replayed
        if (rq.ActionId is "create" or "save")
        {
            EnsureWriteAllowed(crud, crudType, id is null ? "create" : "save");
            StepUpGate.CheckClass(crudType, rq.ActionId);
            IdempotencyKeys.Checkpoint();
        }
        else if (rq.ActionId is "save-and-next" or "update-row" or "delete" or "new" or "edit")
        {
            EnsureWriteAllowed(crud, crudType, rq.ActionId);
            if (rq.ActionId == "save-and-next" && (id ?? RowId(rq, element)) is null)
                EnsureWriteAllowed(crud, crudType, "create");
            StepUpGate.CheckClass(crudType, rq.ActionId);
            IdempotencyKeys.Checkpoint();
        }
        // the Undo of a delete is gated like the delete it reverses
        else if (rq.ActionId == IRestorable<string>.RestoreAction)
        {
            EnsureWriteAllowed(crud, crudType, "delete");
            StepUpGate.CheckClass(crudType, rq.ActionId);
            IdempotencyKeys.Checkpoint();
        }
        else if (string.IsNullOrEmpty(rq.ActionId) && mode is "new" or "edit")
            EnsureWriteAllowed(crud, crudType, mode);

        return rq.ActionId switch
        {
            "search" => CrudSearch(crud, element, rq),
            UploadImport.Action when crud is IUploadEnabled => RunImport(crud, rq),
            "create" or "save" => CrudSave(crud, crudType, element, id, rq, baseRoute),
            // the edit drawer's "Save and next" (CrudDisplay.SaveAndNext): the id rides the route
            // of the drawer's form, or its state
            "save-and-next" => CrudSave(crud, crudType, element, id ?? RowId(rq, element), rq, baseRoute),
            "update-row" => UpdateRow(crud, crudType, element, rq),
            // CrudDisplay: a Disabled (or Off) New/Delete cannot be forced from the client either
            "delete" or "new" when !Allowed(DisplayOf(crud), rq.ActionId!) =>
                Error($"Action not available: {rq.ActionId}"),
            // Delete on the LISTING: the rows selected in the grid (Java's DeleteActionHandler)
            "delete" when id is null => DeleteSelected(crud, element, baseRoute, rq),
            // the Undo of an undoable delete (IRestorable): restore, then the listing searches again
            IRestorable<string>.RestoreAction => UIIncrementDto.Of(
                fragments: CrudSearch(crud, element, rq).Fragments, messages: [Restore(crud, baseRoute, rq)]),
            "delete" => Navigate(baseRoute, Delete(crud, id), rq),
            // Crud.CsvExportable / ExcelExportable / PdfExportable: only a crud that offers the
            // export answers its export-* action (the id is wire input).
            { } exportId when ExportKind(crud, exportId) is { } kind => Export(kind, crud, element, rq),
            // EditInDrawer (the Redwood "Create and Edit - Drawer" template): New and row clicks
            // open the crud form in a Drawer over the listing instead of navigating; cancels just
            // close it. Route-based /new — /{id}/edit deep links keep working unchanged.
            "new" when EditInDrawer(crud) =>
                CrudDrawer(crudType, element, PageScope.Blank(New(element)), "new", $"{baseRoute}/new", rq, crud),
            "view" or "edit" when EditInDrawer(crud) && RowId(rq, element) is { } rowId =>
                CrudDrawer(crudType, element, GetOrNew(crud, crudType, element, rowId), "edit",
                    $"{baseRoute}/{rowId}/edit", rq, crud),
            // the conflict dialog's Reload: discard my changes and show THEIRS in the same drawer
            // (the open drawer is refreshed in place); HandleCrud closes the dialog
            "cancel-edit" when EditInDrawer(crud) && IsFromConflictDialog(rq) && (id ?? RowId(rq, element)) is { } reloadId =>
                ReloadedDrawer(crudType, element, crud, reloadId, baseRoute, rq),
            "cancel-new" or "cancel-edit" or "cancel-view" when EditInDrawer(crud) =>
                UIIncrementDto.Of(commands: [UICommandDto.CloseModal() with { TargetComponentId = Target(rq) },
                    new UICommandDto(Target(rq), "MarkAsClean", null)]),
            // the id column's link (first column, actionId "view"): open the record's route
            "view" when RowId(rq, element) is { } viewId => Navigate($"{baseRoute}/{viewId}", null, rq),
            // The form's toolbar (New, Edit, Add another, Cancel, Back to list) moves between the
            // crud's routes. Java's mediator answers them (NewActionHandler, CancelToListActionHandler…);
            // without them here every one of those buttons answered "Action not found".
            "new" => Navigate($"{baseRoute.TrimEnd('/')}/new", null, rq),
            "edit" when id is not null => Navigate($"{baseRoute.TrimEnd('/')}/{id}/edit", null, rq),
            "cancel-new" or "cancel-view" => Navigate(baseRoute, null, rq),
            "cancel-edit" => Navigate(id is null ? baseRoute : $"{baseRoute.TrimEnd('/')}/{id}", null, rq),
            null or "" => mode switch
            {
                "new" => RenderEntity(crudType, element, PageScope.Blank(New(element)), "new", $"{baseRoute}/new", rq),
                // edit in place (Crud.EditInPlace, design A1): the record's page IS its edit form —
                // Save / Reload, the unsaved-changes guard on, no /edit hop
                "view" when RecordPageEdits(crud, crudType) =>
                    RenderEntity(crudType, element, GetOrNew(crud, crudType, element, id), "edit", $"{baseRoute}/{id}", rq,
                        crudType.GetProperty("ReloadLabel")?.GetValue(crud) as string ?? "Reload"),
                "view" => RenderEntity(crudType, element, GetOrNew(crud, crudType, element, id), "view", $"{baseRoute}/{id}", rq),
                "edit" => RenderEntity(crudType, element, GetOrNew(crud, crudType, element, id), "edit", $"{baseRoute}/{id}/edit", rq),
                _ => RenderCrudList(crudType, crud, baseRoute, rq),
            },
            { } aid when aid.StartsWith("action-on-row-") => ActionOnRows(crud, crudType, element, rq),
            // a [ViewToolbarButton] of the record view page (Java's ActionOnViewActionHandler)
            { } viewAction when viewAction.StartsWith(ReflectionMapper.ActionOnViewPrefix) =>
                ActionOnView(crud, crudType, element, id ?? RowId(rq, element), baseRoute, rq),
            { } aid when OwnToolbarMethod(crudType, aid) is { } own =>
                RunOwnToolbar(crudType, own, crud, rq, () => CrudSearch(crud, element, rq)),
            _ => throw ActionGuard.NoSuchAction($"{rq.ActionId}"),
        };
    }

    /// <summary>A [ListToolbarButton] bulk action: runs the named method on the crud with the
    /// grid's selected rows (componentState crud_selected_items) rebuilt as typed entities — a
    /// List&lt;T&gt; parameter receives them. A null/void result re-runs the search so the
    /// listing reflects the changes; anything else maps as a regular action result (mirrors
    /// Java's ActionOnRowActionHandler).</summary>
    private static UIIncrementDto ActionOnRows(object crud, Type crudType, Type element, RunActionRqDto rq)
    {
        var name = rq.ActionId!["action-on-row-".Length..];
        // Only a [ListToolbarButton] method is a bulk row action — never Save/Delete/any public
        // method of the crud (security: the actionId comes from the wire).
        var method = ActionGuard.ResolveRowAction(crudType, name);
        if (method is null) throw ActionGuard.NoSuchAction($"{rq.ActionId}");
        // the selection is the STORED rows it names, for the rule's re-check and for the method alike
        var posted = rq;
        rq = WithStoredSelection(crud, crudType, element, rq);
        ActionGuard.EnsureMayInvoke(crudType, method, rq.ActionId!, crud, rq, ReferenceEquals(posted, rq) ? null : posted);
        var result = method.Invoke(crud, BuildBulkArguments(method, rq));
        if (result is null) return CrudSearch(crud, element, rq);
        // A result that only TELLS the user something (a Message, or a list of them) changed the
        // rows all the same: the listing is searched again and the messages ride along — it used to
        // keep showing the stale rows. Anything else is the method's own answer.
        if (MessagesOnly(result))
        {
            var refreshed = CrudSearch(crud, element, rq);
            var told = MapResult(result, rq);
            return refreshed with { Messages = [.. refreshed.Messages, .. told.Messages] };
        }
        return MapResult(result, rq);
    }

    /// <summary>The most rows one bulk action reads again — the bound an export has (Java's
    /// StoredSelection).</summary>
    internal const int MaxSelectedRows = 10_000;

    /// <summary><paramref name="rq"/> with its selection read again from the crud (Java's
    /// StoredSelection). The browser posts the selected rows whole (crud_selected_items); the
    /// re-check of EnabledWhen over <c>selection</c> and the List&lt;T&gt; handed to the method both
    /// read them, so a row with a real id and values of the caller's choosing satisfied the rule and
    /// reached the method as the record. Each row is read again with <c>Get(id)</c> and the stored
    /// one takes its place, as the caller may read it (the shape a listing sends). A row the crud
    /// does not have (or whose id it rejects) is not selected, a row named twice counts once, more
    /// than <see cref="MaxSelectedRows"/> are refused before the crud is asked, and any other
    /// failure of <c>Get</c> stops the action.
    /// <para>The limit: a crud whose <c>Get</c> throws NotSupportedException or
    /// NotImplementedException cannot find by id and keeps the posted rows; its action must use
    /// only their ids and load what it acts on.</para></summary>
    private static RunActionRqDto WithStoredSelection(object crud, Type crudType, Type element, RunActionRqDto rq)
    {
        if (crudType.GetMethod("Get", [typeof(string)]) is not { } get) return rq;
        if (GetState(rq.ComponentState, "crud_selected_items")
            is not JsonElement { ValueKind: JsonValueKind.Array } posted || posted.GetArrayLength() == 0)
            return rq;
        var idField = EntityIds.FieldName(element);
        var byId = new Dictionary<string, JsonElement>();
        var order = new List<string>();
        foreach (var row in posted.EnumerateArray())
            if (row.ValueKind == JsonValueKind.Object && row.TryGetProperty(idField, out var idEl)
                && StateString(idEl) is { } id && byId.TryAdd(id, row))
                order.Add(id);
        if (order.Count > MaxSelectedRows)
            throw new UserFacingException($"Too many rows selected: at most {MaxSelectedRows} at a time.");
        var props = RowProperties(element);
        var stored = new List<Dictionary<string, object?>>();
        foreach (var id in order)
        {
            object? found;
            try
            {
                found = get.Invoke(crud, [id]);
            }
            catch (TargetInvocationException e) when (e.InnerException is NotSupportedException or NotImplementedException)
            {
                return rq; // a crud that cannot find by id: the action must load its rows itself
            }
            catch (TargetInvocationException e) when (e.InnerException is ArgumentException or FormatException or KeyNotFoundException)
            {
                continue; // an id this crud rejects is a row it does not have
            }
            if (found is null) continue;
            var wire = RowDict(found, props);
            // what the client keeps beside the row's own values (its position, its marks)
            foreach (var extra in byId[id].EnumerateObject())
                if (extra.Name.StartsWith('_')) wire.TryAdd(extra.Name, extra.Value);
            stored.Add(wire);
        }
        var state = new Dictionary<string, object?>(rq.ComponentState)
        {
            ["crud_selected_items"] = JsonSerializer.SerializeToElement(stored, RowJson),
        };
        return rq with { ComponentState = state };
    }

    private static bool MessagesOnly(object result) =>
        result is Message
        || (result is System.Collections.IEnumerable items and not string
            && items.Cast<object>().ToList() is { Count: > 0 } list
            && list.All(item => item is Message));

    /// <summary>Fills a bulk method's parameters: a List&lt;T&gt;/IReadOnlyList&lt;T&gt;
    /// parameter receives the selected rows rebuilt as typed entities (the same New+BindState
    /// path update-row uses); anything unfillable is null.</summary>
    private static object?[] BuildBulkArguments(MethodInfo method, RunActionRqDto rq)
    {
        var parameters = method.GetParameters();
        if (parameters.Length == 0) return [];
        var selected = rq.ComponentState.TryGetValue("crud_selected_items", out var raw)
                       && raw is JsonElement { ValueKind: JsonValueKind.Array } el
            ? el
            : (JsonElement?)null;
        return parameters.Select(p => SelectedRowElementType(p.ParameterType) is { } rowType
            ? SelectedRows(rowType, selected)
            : null).ToArray();
    }

    private static Type? SelectedRowElementType(Type t) =>
        t.IsGenericType
        && (t.GetGenericTypeDefinition() == typeof(List<>)
            || t.GetGenericTypeDefinition() == typeof(IList<>)
            || t.GetGenericTypeDefinition() == typeof(IReadOnlyList<>)
            || t.GetGenericTypeDefinition() == typeof(IEnumerable<>))
            ? t.GetGenericArguments()[0]
            : null;

    private static object SelectedRows(Type rowType, JsonElement? selected)
    {
        var rows = (System.Collections.IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(rowType))!;
        if (selected is not { } array) return rows;
        foreach (var rowEl in array.EnumerateArray())
        {
            if (rowEl.ValueKind != JsonValueKind.Object) continue;
            var row = Activator.CreateInstance(rowType)!;
            BindState(row, rowEl.EnumerateObject().ToDictionary(x => x.Name, x => (object?)x.Value), record: true);
            rows.Add(row);
        }
        return rows;
    }

    /// <summary>Whether the caller may open record <paramref name="id"/> of a list. Only the addresses
    /// the application gives the list count, never the one a request says: the ones the routes file or its
    /// [UI] gives it, and one of them has to open the record. When it has none, no closed address may hang
    /// from the page that shows it. <paramref name="baseRoute"/> only fills the parameters of an address.</summary>
    private bool RecordReachable(Type listType, string baseRoute, string id, bool edits = false)
    {
        var closed = ClosedRoutes().ToList();
        return closed.Count == 0 || OpenRecordsOf(listType, baseRoute, closed, edits)(id);
    }

    /// <summary>The entries of the routes file whose address is closed to the caller.</summary>
    private IEnumerable<RouteEntry> ClosedRoutes()
    {
        var closed = _routes.Authored().Routes.Where(e => !string.IsNullOrEmpty(e.Route) && !_routes.IsReachable(e.Route, ActionGuard.Authorized));
        return Asked.Value is { } asked ? asked.Closed ??= [.. closed] : closed;
    }

    /// <summary><see cref="RecordReachable"/> for many records: <paramref name="closed"/> and the list's addresses
    /// are looked up once. <paramref name="edits"/>: the address they are edited at has to be open too.</summary>
    private Func<string, bool> OpenRecordsOf(Type listType, string baseRoute, IReadOnlyList<RouteEntry> closed, bool edits = false)
    {
        bool Reachable(string at) => _routes.IsReachable(at, ActionGuard.Authorized);

        bool Opens(string at, string id)
        {
            var pattern = at.Trim('/');
            if (pattern.Contains(':'))
            {
                var here = string.Join('/', baseRoute.Trim('/').Split('/').Take(pattern.Split('/').Length));
                if (Alike(pattern, here)) pattern = here;
                else if (closed.Any(e => Alike(e.Route, $"{pattern}/{id}"))) return false;
            }
            return Reachable($"{pattern}/{id}");
        }

        var own = AddressesOf(listType);
        return id =>
        {
            var names = new[] { id, AsSegment(id) }.SelectMany(n => edits ? new[] { n, $"{n}/edit" } : [n]).ToList();
            return own.Count > 0 ? own.Any(at => names.All(name => Opens(at, name)))
                : !closed.Any(e => names.Any(name => IsOf(e, listType, name)));
        };
    }

    /// <summary>The addresses the routes file and its [UI] give a list. Where an app serves it is not one of
    /// them.</summary>
    private List<string> AddressesOf(Type listType) =>
        [.. _routes.Authored().Routes.Where(e => e.ViewModel == listType.FullName).Select(e => e.Route), .. registry.RoutesOf(listType.FullName!).Take(1)];

    /// <summary>The entries closed to the caller that say something of the records of a list.</summary>
    private List<RouteEntry> ClosedAddressesOf(Type listType)
    {
        var lists = AddressesOf(listType).Select(at => at.Trim('/').Split('/')).ToList();
        bool Matters(RouteEntry entry)
        {
            var segments = entry.Route.Trim('/').Split('/');
            return lists.Count == 0 ? new[] { 1, 2 }.Any(n => IsOf(entry, listType, string.Join('/', segments.TakeLast(n))))
                : lists.Any(at => Alike(string.Join('/', segments.Take(at.Length)), string.Join('/', at.Take(segments.Length))));
        }
        return ClosedRoutes().Where(Matters).OrderBy(e => e.Route, StringComparer.Ordinal).ToList();
    }

    /// <summary>Whether a closed address is the one of record <paramref name="id"/> of a list nobody gives an
    /// address: it hangs from the page that shows the list (<c>guests/:guest/rooms/:id</c>, where the guest's page
    /// shows <c>Rooms</c>) and opens no page of its own.</summary>
    private bool IsOf(RouteEntry entry, Type listType, string id)
    {
        var segments = entry.Route.Trim('/').Split('/');
        var length = id.Split('/').Length;
        if (!string.IsNullOrWhiteSpace(entry.ViewModel) || !string.IsNullOrWhiteSpace(entry.Definition)
            || !Alike(string.Join('/', segments.TakeLast(length)), id) || registry.Resolve(null, entry.Route) is not null) return false;
        var at = segments.SkipLast(length).ToArray();
        for (var n = at.Length; n >= 0; n--)
        {
            var prefix = string.Join('/', at.Take(n));
            var page = registry.Resolve(null, prefix) ?? registry.TypeByName(_routes.Match(prefix)?.Entry.ViewModel);
            if (page is not null && Shows(page, listType, n < at.Length ? at[^1] : null)) return true;
        }
        return false;
    }

    /// <summary>Whether a page, or a record of a list, shows the list, in that property when it is named.</summary>
    private static bool Shows(Type page, Type listType, string? property, int depth = 4)
    {
        if (depth == 0 || Meta.IsOfTheRuntime(page)) return false;
        // the menu of an app shows it too
        if (page.GetMethods().Any(m => m.Find<MenuItemAttribute>() is not null
                && ((m.ReturnType == listType && (property is null || m.Name.Equals(property.Replace("-", ""), StringComparison.OrdinalIgnoreCase)))
                    || Shows(m.ReturnType, listType, property, depth - 1)))) return true;
        var records = OfflineCatalog.CrudElement(page) is { } element ? [element]
            : CapabilityProfile.Of(page) is { } p ? new[] { p.DetailType, p.EditorType, p.RowType } : [];
        if (records.Length > 0) return property is not null && records.Any(r => Shows(r, listType, property, depth - 1));
        return page.GetProperties().Any(p => ClassesIn(p.PropertyType).Any(held =>
            (held == listType && (property is null || p.Name.Equals(property.Replace("-", ""), StringComparison.OrdinalIgnoreCase)))
            || Shows(held, listType, property, depth - 1)));
    }

    /// <summary>The class a property declares, or the ones of what it holds.</summary>
    private static IEnumerable<Type> ClassesIn(Type declared) =>
        declared.IsArray ? ClassesIn(declared.GetElementType()!)
        : declared.IsGenericType ? declared.GetGenericArguments().SelectMany(ClassesIn).Append(declared)
        : [declared];

    /// <summary>An id is one segment of an address, whatever is written in it.</summary>
    private static string AsSegment(string id) =>
        id.Trim('.').Length == 0 ? "|" : string.Join('|', id.Split('/', '?', '#', '%', '\\'));

    /// <summary>Whether the two addresses may be the same one, whatever their parameters are.</summary>
    private static bool Alike(string one, string other)
    {
        var (a, b) = (one.Trim('/').Split('/'), other.Trim('/').Split('/'));
        return a.Length == b.Length && a.Zip(b).All(x => x.First.StartsWith(':') || x.Second.StartsWith(':') || x.First == x.Second);
    }

    private void EnsureRecordReachable(Type listType, string baseRoute, params IEnumerable<string?> ids) =>
        EnsureRecordReachable(listType, baseRoute, ids, null);

    /// <summary><paramref name="find"/> gives the record the list has under an id: its store may find record 7 under
    /// 07.</summary>
    private void EnsureRecordReachable(Type listType, string baseRoute, IEnumerable<string?> ids, Func<string, object?>? find, bool edits = false)
    {
        var closed = ClosedRoutes().ToList();
        if (closed.Count == 0) return;
        var mayOpen = OpenRecordsOf(listType, baseRoute, closed, edits);
        var looks = find is not null && ClosedAddressesOf(listType).Count > 0;
        foreach (var id in ids)
            if (!string.IsNullOrEmpty(id) && (!mayOpen(id) || (looks && RealId(find!, id) is { Length: > 0 } real && !mayOpen(real))))
                ActionGuard.Deny($"record of {listType.FullName} denied by access: of its route");
    }

    private static string? RealId(Func<string, object?> find, string id)
    {
        try { return find(id) is { } record and not string and not Uri ? EntityIds.Of(record) : null; }
        catch { return null; } // the same call, or the write, fails next
    }

    /// <summary>Refuses the caller a create when the address for it (<c>recs/new</c>) is closed to them.</summary>
    private void EnsureMayCreate(Type listType, string baseRoute)
    {
        var closed = ClosedRoutes().Where(e => e.Route.Trim('/').Split('/')[^1] == "new").ToList();
        if (closed.Count == 0) return;
        bool Opens(string at)
        {
            var pattern = at.Trim('/');
            var here = string.Join('/', baseRoute.Trim('/').Split('/').Take(pattern.Split('/').Length));
            return !closed.Any(e => Alike(e.Route, $"{(Alike(pattern, here) ? here : pattern)}/new"));
        }
        var own = AddressesOf(listType);
        if (!(own.Count > 0 ? own.Any(Opens) : !closed.Any(e => IsOf(e, listType, "new"))))
            ActionGuard.Deny($"creating in {listType.FullName} denied by access: of its route");
    }

    /// <summary>How the list finds a record by its id; null when it shows none.</summary>
    private static Func<string, object?>? RecordsOfOwner(Type list) =>
        ReflectionMapper.CrudElementType(list) is not null ? id => FindIn(Activator.CreateInstance(list)!)(id)
        : CapabilityProfile.Of(list) is { } profile ? id => FindIn(profile, Activator.CreateInstance(list)!)(id)
        : null;

    private static Func<string, object?> FindIn(object crud) => id => crud.GetType().GetMethod("Get")!.Invoke(crud, [id]);

    /// <summary>A record's page runs a method of the application: every id the request names has to be of a record the
    /// caller may open. One that names none is a new record's form (<paramref name="ofAForm"/>), or nobody knows which
    /// it is.</summary>
    private void EnsurePageReachable(Type listType, Type element, string baseRoute, string? id, bool isNew, bool ofAForm,
        RunActionRqDto rq, Func<string, object?> find)
    {
        if (ClosedAddressesOf(listType).Count == 0) return;
        string? Initiator(string name) => GetState(rq.Parameters, "initiatorState") is JsonElement { ValueKind: JsonValueKind.Object } sent
            && sent.TryGetProperty(name, out var value) ? StateString(value) : null;
        var field = EntityIds.PropertyOf(element) is null ? "id" : EntityIds.FieldName(element);
        var ids = new[] { id, StateString(GetState(rq.Parameters, field)), StateString(GetState(rq.ComponentState, field)),
            StateString(GetState(rq.ComponentState, "_recordId")), Initiator(field), Initiator("_recordId") }.Where(i => !string.IsNullOrWhiteSpace(i)).Select(i => i!).ToList();
        if (isNew) ids = ids.Where(i => RealId(find, i) is not null).ToList(); // the id a new one is going to have
        else if (ids.Count == 0 && !ofAForm) ActionGuard.Deny($"nothing says which record of {listType.FullName} it is");
        if (isNew || ids.Count == 0) EnsureMayCreate(listType, baseRoute);
        EnsureRecordReachable(listType, baseRoute, ids, find);
    }

    private static (string Mode, string? Id) ParseCrudRoute(string baseRoute, string? route)
    {
        var r = "/" + MateuRegistry.Normalize(route);
        var bp = baseRoute.TrimEnd('/');
        var suffix = r.Length > bp.Length && r.StartsWith(bp + "/", StringComparison.Ordinal) ? r[bp.Length..].Trim('/') : "";
        if (suffix == "") return ("list", null);
        if (suffix == "new") return ("new", null);
        var parts = suffix.Split('/');
        // the record the route names: measured as ":id" (observability), whatever it looks like
        Observability.RequestObservation.RecordSegment(parts[0]);
        return parts.Length >= 2 && parts[1] == "edit" ? ("edit", parts[0]) : ("view", parts[0]);
    }

    // an island's listing is a block of the host page: it does not name the window
    private UIIncrementDto RenderCrudList(Type crudType, object crud, string baseRoute, RunActionRqDto rq) =>
        FragmentResponse(Title(crudType), _mapper.MapView(crudType, crud, baseRoute), rq,
            emitWindowTitle: RoutedTabs.RequestRoute?.Contains(ReflectionMapper.EmbeddedMarker, StringComparison.Ordinal) != true);

    private UIIncrementDto RenderEntity(Type crudType, Type element, object entity, string mode, string route, RunActionRqDto rq,
        string? reloadLabel = null) =>
        FragmentResponse(_mapper.TitleOf(element, entity),
            _mapper.MapEntityForm(crudType, element, entity, mode, route, reloadLabel: reloadLabel), rq,
            LookupLabels(_mapper, element, entity, Activator.CreateInstance(crudType)!));

    /// <summary>Whether the crud's record page is drawn as its edit form: it edits in place, keeps no
    /// drawer, and may edit (Java's Crud.recordPageEdits).</summary>
    private static bool RecordPageEdits(object crud, Type crudType) =>
        crudType.GetProperty("EditInPlace")?.GetValue(crud) as bool? == true
        && !EditInDrawer(crud)
        && crudType.GetProperty("CanEdit")?.GetValue(crud) as bool? != false
        && crudType.Find<ReadOnlyAttribute>() is null;

    private static CrudDisplay DisplayOf(object crud) =>
        (crud as ICrudAffordances)?.Display ?? CrudDisplay.Defaults;

    private static void EnsureWriteAllowed(object crud, Type crudType, string actionId)
    {
        var display = DisplayOf(crud);
        bool Can(string name) => crudType.GetProperty(name)?.GetValue(crud) as bool? ?? true;
        var readOnly = crudType.Find<ReadOnlyAttribute>() is not null;
        var allowed = !readOnly && actionId switch
        {
            "create" or "new" => Can("CanCreate") && display.Create.Enabled(),
            "delete" => Can("CanDelete") && display.Delete.Enabled(),
            // a Disabled/Off "Save and next" cannot be forced either (Java's checkSaveAndNext)
            "save-and-next" => Can("CanEdit") && display.SaveAndNext.Enabled(),
            _ => Can("CanEdit"),
        };
        if (!allowed)
            throw new MateuForbiddenException(
                $"{actionId}: {crudType.Name} does not let the user {actionId}");
    }

    private static bool Allowed(CrudDisplay display, string actionId) => actionId switch
    {
        "new" => display.Create.Enabled(),
        "delete" => display.Delete.Enabled(),
        _ => true,
    };

    /// <summary>The state key of a create/edit drawer's form naming the component the drawer was
    /// opened from (the listing): the save's refresh runs THERE, with the listing's own state.</summary>
    internal const string DrawerHostKey = "_drawerHost";

    /// <summary>The listing a drawer's save refreshes: the one its form names, else the
    /// component that sent the request (the listing itself, when it opens the drawer).</summary>
    private static string DrawerHost(RunActionRqDto rq) =>
        StateString(GetState(rq.ComponentState, DrawerHostKey)) is { Length: > 0 } host ? host : Target(rq);

    /// <summary>The drawer's form with <see cref="DrawerHostKey"/> in its initial data.</summary>
    private static ServerSideComponentDto WithDrawerHost(ServerSideComponentDto form, RunActionRqDto rq) =>
        form with { InitialData = WithDrawerHost(form.InitialData, rq)! };

    private static object? WithDrawerHost(object? initialData, RunActionRqDto rq)
    {
        if (initialData is not null and not IDictionary<string, object?>) return initialData;
        var data = initialData is IDictionary<string, object?> map
            ? new Dictionary<string, object?>(map)
            : new Dictionary<string, object?>();
        data[DrawerHostKey] = DrawerHost(rq);
        return data;
    }

    private static bool EditInDrawer(object crud) =>
        crud.GetType().GetProperty("EditInDrawer")?.GetValue(crud) as bool? ?? false;

    private static string? RowId(RunActionRqDto rq, Type element)
    {
        var idField = EntityIds.FieldName(element);
        return StateString(GetState(rq.Parameters, idField))
            ?? StateString(GetState(rq.ComponentState, idField));
    }

    /// <summary>The EditInDrawer create/edit form: the same entity form the /new — /{id}/edit
    /// routes render, wrapped in a Drawer emitted as an Add fragment over the listing.</summary>
    private UIIncrementDto CrudDrawer(
        Type crudType, Type element, object entity, string mode, string route, RunActionRqDto rq, object crud) =>
        UIIncrementDto.Of(fragments: [CrudDrawerFragment(crudType, element, entity, mode, route, rq, crud)]);

    /// <summary>The create/edit drawer as an Add fragment. It always carries the same id
    /// (crud-edit-drawer): re-sending it while it is open refreshes it in place — how "Save and
    /// next" moves it on to the next record (<paramref name="initialData"/> = that record) and how a
    /// failed save shows its <paramref name="errorMessage"/> as a danger Notice over the form with
    /// what was typed (mirrors Java's CrudDrawerBuilder).</summary>
    private UIFragmentDto CrudDrawerFragment(
        Type crudType, Type element, object entity, string mode, string route, RunActionRqDto rq, object crud,
        object? initialData = null, string? errorMessage = null)
    {
        ComponentDto form = WithDrawerHost(
            _mapper.MapEntityForm(crudType, element, entity, mode, route, crud as ICrudAffordances), rq);
        if (errorMessage is not null)
            form = new ClientSideComponentDto(new VerticalLayoutMetadataDto(), null,
            [
                new ClientSideComponentDto(
                    new NoticeMetadataDto(errorMessage, "danger", null, null, null, FullWidth: true),
                    "crud-drawer-error", [], null, null, null),
                form,
            ], "width: 100%;", null, null);
        var width = crudType.GetProperty("EditDrawerWidth")?.GetValue(crud) as string ?? "36rem";
        var drawer = new ClientSideComponentDto(
            new DrawerMetadataDto("crud-edit-drawer", mode == "new" ? "New" : "Edit", form)
                {
                    Width = width, InitialData = initialData is null ? null : WithDrawerHost(initialData, rq),
                    // [SplitCrud]: the list and the form side by side — a modeless drawer leaves the
                    // listing usable behind it (the port idiom of Java's SPLIT crud mediator)
                    Modeless = crudType.IsDefined(typeof(SplitCrudAttribute), true),
                },
            "crud-edit-drawer", [], null, null, null);
        return new UIFragmentDto(Target(rq), drawer, null,
            LookupLabels(_mapper, element, entity, Activator.CreateInstance(crudType)!), "Add", null);
    }

    // ── Capability listings (IListing + declared capabilities; mirrors Java's CapabilityCrud) ──

    /// <summary>What a create answers when the store saved the new record without an id — the
    /// same text in Java and Python.</summary>
    internal const string StoreAssignedNoId =
        "The record was saved without an id. The store must assign the id of a new record, or the "
        + "id field must be marked EditableOnlyWhenCreating so the user types it.";

    /// <summary>What a create answers when its id names a stored record — the same text in Java and
    /// Python.</summary>
    internal const string RecordAlreadyExists =
        "A record with this id already exists. Choose another id, or open the record to edit it.";

    /// <summary>Whether a just-created entity still has no id: a null or blank text, or an empty
    /// Guid (a number is left alone — 0 is a legitimate first id).</summary>
    private static bool SavedWithoutId(object entity)
    {
        var property = EntityIds.PropertyOf(entity.GetType());
        if (property is null) return false;
        return property.GetValue(entity) switch
        {
            null => true,
            string text => string.IsNullOrWhiteSpace(text),
            Guid guid => guid == Guid.Empty,
            _ => false,
        };
    }

    private UIIncrementDto CrudSave(object crud, Type crudType, Type element, string? id, RunActionRqDto rq, string baseRoute)
    {
        // Start from the stored entity (so untouched fields survive) and apply the edited fields.
        var stored = id is not null ? crudType.GetMethod("Get")!.Invoke(crud, [id]) : null;
        // a save at a route naming a record that is not stored edits nothing: refused, never
        // inserted — a crud with CanCreate => false created records this way (GA round 2, D7; Java's
        // FilteredAutoCrud, the same text)
        if (id is not null && stored is null)
            throw new UserFacingException(RecordNoLongerExists);
        var storedVersion = StoredVersionOf(stored);
        // The edit binds onto a DETACHED copy: an in-memory Get may return the live stored instance
        // by reference, and a refused save (stale version, a missing or broken constraint) must
        // persist NOTHING.
        var entity = stored is null ? New(element) : CopyOf(stored, element);
        // a field the form did not render ([HiddenInEditor] / [HiddenInCreate]) keeps its value
        BindState(entity, ReflectionMapper.WritableOnSave(element, rq.ComponentState, creating: id is null), record: true, creating: id is null);
        if (id is not null) EntityIds.SetId(entity, id);
        // the id is the user's to choose on a creation form: one that names a STORED record would
        // overwrite it, which is an edit — gated as one (Java's FilteredAutoCrud.create →
        // CrudWriteGate.checkEdit): a crud that does not edit refuses it (403)
        else if (EntityIds.Of(entity) is { Length: > 0 } chosen
                 && crudType.GetMethod("Get")!.Invoke(crud, [chosen]) is not null)
        {
            EnsureRecordReachable(crudType, baseRoute, [chosen], FindIn(crud));
            EnsureWriteAllowed(crud, crudType, "save");
            // …and refused even then: built from a creation form, it would REPLACE the record —
            // every field the user cannot see or write back to its default (GA round 2, N3; Java's
            // FilteredAutoCrud.create, Python's crud create). A New form creates, it never edits.
            throw new UserFacingException(RecordAlreadyExists);
        }

        var missing = RequiredMissing(entity, element, creating: id is null);
        if (missing.Count > 0)
            return Error("Please fill: " + string.Join(", ", missing));
        // and the length / range / pattern constraints the form checked — over the fields it
        // rendered, the browser being neither trusted nor the only client (Java's ServerConstraintCheck)
        var broken = _mapper.CrudConstraintViolations(element, entity, id is null ? "new" : "edit");
        if (broken.Count > 0)
            return Error(string.Join("; ", broken));

        // Optimistic locking ([Version] property): reject the editor save when someone else saved
        // in between (unless _forceOverwrite), bump the version otherwise — both no-ops without a
        // [Version] property; creating a new entity skips both (there is no stored entity yet).
        if (id is not null)
        {
            if (IsStale(entity, storedVersion, rq))
                return ConflictDialog(
                    "This record changed while you were editing it. Reload to see the changes"
                    + " (losing yours) or overwrite them with your version.",
                    "cancel-edit", rq.ActionId!, null, rq);
            BumpVersion(entity);
        }

        var saveAndNext = rq.ActionId == "save-and-next";
        if (saveAndNext && (!EditInDrawer(crud) || !DisplayOf(crud).SaveAndNext.Enabled()))
            return UIIncrementDto.Of();
        try
        {
            UnderParent(crudType, entity, rq, stored: id is not null);
        crudType.GetMethod("Save")!.Invoke(crud, [entity]);
            // a create the store keyed by no id: every new record lands on the same empty key,
            // each create replacing the last — said, never answered "Saved" (GA review 2, B-1;
            // Java's FilteredAutoCrud.create, Python's crud create)
            if (id is null && SavedWithoutId(entity))
                throw new UserFacingException(StoreAssignedNoId);
            // the audit trail's "on what": the record saved / created
            Observability.RequestObservation.RecordId(id ?? EntityIds.Of(entity));
        }
        catch (TargetInvocationException failure)
            when (failure.InnerException is not null and not MateuForbiddenException
                  && EditInDrawer(crud) && DisplayOf(crud).ErrorBanner.Shown())
        {
            // drawer mode: a failed save keeps the drawer open and shows WHY inside it (the Redwood
            // create-edit-drawer error banner) with the values the user typed, and announces it
            // assertively — nothing takes focus (mirrors Java's PersistActionHandler).
            // through the error boundary like any failed action: a UserFacingException / validation
            // as written, anything else the generic text + a reference, logged — the raw message of
            // a store exception (an SQL statement, its values) used to be shown in the drawer
            var (said, reference) = ErrorBoundary.Describe(failure.InnerException);
            if (reference is not null)
                MateuLogging.For("Mateu.Crud").LogError(failure.InnerException,
                    "Error handling action {ActionId} [ref {Reference}]", rq.ActionId, reference);
            var message = string.IsNullOrWhiteSpace(said.Text)
                ? "The record could not be saved"
                : said.Text;
            var mode = id is null ? "new" : "edit";
            var route = id is null ? $"{baseRoute}/new" : $"{baseRoute}/{id}/edit";
            return UIIncrementDto.Of(
                commands: [UICommandDto.AnnounceAssertive(message) with { TargetComponentId = Target(rq) }],
                fragments: [CrudDrawerFragment(crudType, element, entity, mode, route, rq, crud,
                    _mapper.EntityState(element, entity), message)]);
        }
        if (saveAndNext
            && (EntityIds.Of(entity) ?? id) is { } savedId
            && (crud as ICrudAffordances)?.NextIdAfter(savedId) is { } nextId
            && RecordReachable(crudType, baseRoute, nextId, edits: true))
        {
            // the drawer stays open and is re-sent with the same id for the next row — the Add
            // fragment of an open overlay refreshes it in place — while the listing refreshes
            // through the same saved event the close would have emitted
            var next = GetOrNew(crud, crudType, element, nextId);
            return UIIncrementDto.Of(
                commands:
                [
                    UICommandDto.MarkAsClean() with { TargetComponentId = Target(rq) },
                    UICommandDto.DispatchEvent(SavedInDrawerEvent) with { TargetComponentId = Target(rq) },
                    new UICommandDto(Target(rq), "RunAction",
                        new { actionId = "search", targetComponentId = DrawerHost(rq) }),
                ],
                messages: [new MessageDto("success", "middle", "", "Saved", 3000)],
                fragments: [CrudDrawerFragment(crudType, element, next, "edit", $"{baseRoute}/{nextId}/edit", rq,
                    crud, _mapper.EntityState(element, next))]);
        }
        if (EditInDrawer(crud))
        {
            // drawer mode: no navigation — close the drawer emitting the saved event and re-run
            // the listing's search in place so the new/edited row shows up.
            return UIIncrementDto.Of(
                commands:
                [
                    new UICommandDto(Target(rq), "MarkAsClean", null),
                    UICommandDto.CloseModal(SavedInDrawerEvent) with { TargetComponentId = Target(rq) },
                    // the LISTING searches again, with its own filters: run by the drawer's form
                    // (the component that sent the save), the search bubbled to the listing
                    // carrying the drawer's values as the state, read as filters
                    new UICommandDto(Target(rq), "RunAction",
                        new { actionId = "search", targetComponentId = DrawerHost(rq) }),
                ],
                messages: [new MessageDto("success", "middle", "", "Saved", 3000)]);
        }
        // a create's confirmation offers "Add another" when the crud can create (Crud<T>.CanCreate)
        if (id is null && (crudType.GetProperty("CanCreate")?.GetValue(crud) as bool? ?? true))
            return NavigateAfterCreate(baseRoute, rq);
        return Navigate(baseRoute, "Saved", rq);
    }

    /// <summary>Persists a single row edited in place in the listing grid (inline editing). The
    /// edited row travels in the _editedRow action parameter (mirrors Java's
    /// UpdateRowActionHandler → FilteredAutoCrud.updateRow: rebuild the entity, save).</summary>
    private UIIncrementDto UpdateRow(object crud, Type crudType, Type element, RunActionRqDto rq)
    {
        if (!rq.Parameters.TryGetValue("_editedRow", out var raw)
            || raw is not JsonElement { ValueKind: JsonValueKind.Object } rowEl)
            return Error("update-row requires an _editedRow parameter");

        // The write behind inline editing exists only where the crud edits inline and lets the user
        // edit (NM11): anywhere else a crafted update-row is refused like an action naming nothing.
        if (crudType.Find<InlineEditingAttribute>() is null
            || crudType.GetProperty("CanEdit")?.GetValue(crud) as bool? == false)
            throw new MateuForbiddenException($"Forbidden: update-row: {crudType.FullName} does not edit rows inline");

        var row = rowEl.EnumerateObject()
            .ToDictionary(prop => prop.Name, prop => (object?)prop.Value);
        // A request naming the cell the user edited writes ONLY that cell (+ the row's id and
        // version): the rest of the posted row is the browser's copy of the listing, which a
        // recycled grid cell once filled with another row's values (Java's
        // UpdateRowActionHandler.onlyTheEditedCell). An older client naming none keeps its row.
        var editedFieldRaw = GetState(rq.Parameters, "_editedField");
        var namesACell = editedFieldRaw is not null and not JsonElement { ValueKind: JsonValueKind.Null };
        var editedField = namesACell ? StateString(editedFieldRaw) : null;
        if (namesACell)
        {
            if (string.IsNullOrWhiteSpace(editedField) || !row.ContainsKey(editedField))
                return Error("update-row: the edited cell is not in the edited row");
            var versionProperty = VersionProperty(element);
            row = OnlyTheEditedCell(row, editedField, EntityIds.FieldName(element),
                versionProperty is null ? null : Naming.CamelCase(versionProperty.Name));
        }
        // The same protection as the editor's save: the row names a STORED record (an unknown id is
        // refused, never inserted), it is laid over that record (the fields it does not carry are
        // kept) and only the fields the user may write are bound (read-only / locked ones keep the
        // stored values). Versioned entities bind onto a detached copy, as the editor's save does.
        var id = StateString(GetState(row, EntityIds.FieldName(element)));
        var stored = string.IsNullOrEmpty(id) ? null : crudType.GetMethod("Get")!.Invoke(crud, [id]);
        if (stored is null)
            return Error("This row no longer exists. Reload the list to see the current rows.");
        var entity = CopyOf(stored, element);
        // the row is written by the grid's EDIT form: only what that form lets the user write
        // (WritableOnSave, the editor save's rule — a [ReadOnly] column, an [EditableOnlyWhenCreating]
        // or [GeneratedValue] field, a [HiddenInEditor] one keep the stored value) and only what
        // the grid shows (a [HiddenInList] field is no cell of it); the [Version] stays (compared)
        var hiddenInGrid = ReflectionMapper.EditableProperties(element)
            .Where(ReflectionMapper.HiddenInList).Select(p => Naming.CamelCase(p.Name)).ToHashSet();
        BindState(entity, ReflectionMapper.WritableOnSave(element, row, creating: false)
            .Where(e => !hiddenInGrid.Contains(e.Key.Split('-', 2)[0]))
            .ToDictionary(e => e.Key, e => e.Value), record: true, creating: false);
        EntityIds.SetId(entity, id!);
        // the row is the EDIT form's record: a [HiddenInEditor] field is not the user's to fill, and
        // the constraints the editor checks are checked here too (Java's FilteredAutoCrud.updateRow
        // → ServerConstraintCheck)
        var missing = RequiredMissing(entity, element, creating: false);
        if (missing.Count > 0)
            return Error("Please fill: " + string.Join(", ", missing));
        var broken = _mapper.CrudConstraintViolations(element, entity, "edit");
        if (broken.Count > 0)
            return Error(string.Join("; ", broken));

        // Optimistic locking ([Version] property): Overwrite re-sends the SAME edited row (the
        // button's parameters merge into the action request), Reload re-runs the search.
        if (IsStale(entity, StoredVersionOf(stored), rq))
            return ConflictDialog(
                "This row changed while you were editing it. Reload to see the changes or"
                + " overwrite them with your version.",
                "search", "update-row",
                editedField is null
                    ? new Dictionary<string, object?> { ["_editedRow"] = rowEl }
                    : new Dictionary<string, object?> { ["_editedRow"] = rowEl, ["_editedField"] = editedField },
                rq);
        BumpVersion(entity);

        UnderParent(crudType, entity, rq, stored: true);
        crudType.GetMethod("Save")!.Invoke(crud, [entity]);
        Observability.RequestObservation.RecordId(id);
        return UIIncrementDto.Of(messages: [new MessageDto("success", "middle", "", "Saved", 3000)]);
    }

    /// <summary>The cells an inline edit writes when the request names the edited one: that cell,
    /// plus the row's id and version (they identify and guard the record).</summary>
    internal static Dictionary<string, object?> OnlyTheEditedCell(
        Dictionary<string, object?> row, string editedField, string? idField, string? versionField)
    {
        var cells = new Dictionary<string, object?>();
        foreach (var key in new[] { idField, versionField })
            if (key is not null && row.TryGetValue(key, out var v)) cells[key] = v;
        cells[editedField] = row[editedField];
        return cells;
    }

    // ── Optimistic locking ([Version], mirrors Java's OptimisticLock) ────────────

    /// <summary>The entity's [Version] property (int or long), or null — every optimistic-locking
    /// step is a no-op without one.</summary>
    private static PropertyInfo? VersionProperty(Type entityClass) =>
        entityClass.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .FirstOrDefault(p => p.Find<VersionAttribute>() is not null);

    /// <summary>The [Version] value of the STORED entity, or null when there is no stored entity
    /// or no [Version] property (→ every optimistic-locking step is a no-op).</summary>
    private static long? StoredVersionOf(object? stored) =>
        stored is not null && VersionProperty(stored.GetType()) is { } version
            ? Convert.ToInt64(version.GetValue(stored) ?? 0L)
            : null;

    /// <summary>True when the STORED entity is newer than the incoming one (someone else saved in
    /// between). When the request carries _forceOverwrite (the conflict dialog's explicit
    /// override) the stored version is ADOPTED into the incoming entity instead, so the bump
    /// below moves it forward — stale numbers never resurrect.</summary>
    private static bool IsStale(object incoming, long? storedVersion, RunActionRqDto rq)
    {
        if (storedVersion is not { } stored || VersionProperty(incoming.GetType()) is not { } version)
            return false;
        if (!ForceOverwrite(rq) && stored > Convert.ToInt64(version.GetValue(incoming) ?? 0L))
            return true;
        // not stale (or overwritten on purpose): the record is saved FROM the stored version. The
        // client's copy only answered "did you see the latest?" — a version AHEAD of the stored one
        // (a crafted 999) used to be saved and bumped to 1000
        SetVersion(incoming, version, stored);
        return false;
    }

    /// <summary>Increments the entity's [Version] by 1 before persisting (int stays int, long
    /// stays long).</summary>
    private static void BumpVersion(object entity)
    {
        if (VersionProperty(entity.GetType()) is not { } version) return;
        SetVersion(entity, version, Convert.ToInt64(version.GetValue(entity) ?? 0L) + 1);
    }

    private static void SetVersion(object entity, PropertyInfo version, long value)
    {
        var t = Nullable.GetUnderlyingType(version.PropertyType) ?? version.PropertyType;
        version.SetValue(entity, Convert.ChangeType(value, t, System.Globalization.CultureInfo.InvariantCulture));
    }

    /// <summary>A detached property-by-property copy of the stored entity, so the editor's binding
    /// never mutates the live stored instance.</summary>
    private static object CopyOf(object source, Type element)
    {
        // of the class the store gave, which may be a subclass of the crud's: what is only of it is stored too
        var type = element.IsInstanceOfType(source) ? ClassOf(source) : element;
        if (type != element && type.GetConstructor(Type.EmptyTypes) is null) return Copy(source);
        var copy = New(type);
        foreach (var p in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
            if (p.CanRead && p.CanWrite) p.SetValue(copy, p.GetValue(source));
        return copy;
    }

    private static bool ForceOverwrite(RunActionRqDto rq) =>
        string.Equals(StateString(GetState(rq.Parameters, "_forceOverwrite")), "true",
            StringComparison.OrdinalIgnoreCase);

    /// <summary>The conflict dialog (mirrors Java's OptimisticLock.conflictDialog): reload
    /// (discard my changes and see theirs) or overwrite (my version wins, explicitly — the button
    /// re-dispatches the save action with _forceOverwrite merged into its parameters). Emitted
    /// like any action-returned overlay: an Add fragment on the initiator. Both buttons carry
    /// <see cref="FromConflictDialog"/> so their answer closes it; English texts through the
    /// app's translator.</summary>
    private UIIncrementDto ConflictDialog(
        string text, string reloadActionId, string overwriteActionId,
        IReadOnlyDictionary<string, object?>? overwriteParameters, RunActionRqDto rq)
    {
        var reloadParameters = new Dictionary<string, object?> { [FromConflictDialog] = true };
        var parameters = new Dictionary<string, object?>(reloadParameters) { ["_forceOverwrite"] = true };
        foreach (var (key, value) in overwriteParameters ?? new Dictionary<string, object?>())
            parameters[key] = value;
        return MapResult(new Dialog
        {
            HeaderTitle = _mapper.Translate("Modified by another user"),
            Width = "30rem",
            Content = new VerticalLayout
            {
                Content =
                [
                    new Text(_mapper.Translate(text)),
                    new HorizontalLayout
                    {
                        Style = "justify-content: flex-end; gap: 0.5rem;",
                        Content =
                        [
                            new Button(_mapper.Translate("Reload"), reloadActionId) { Parameters = reloadParameters },
                            new Button(_mapper.Translate("Overwrite"), overwriteActionId)
                            {
                                Primary = true,
                                Parameters = parameters,
                            },
                        ],
                    },
                ],
            },
        }, rq);
    }

    private static object New(Type element)
    {
        var entity = Activator.CreateInstance(element)!;
        // under a record master, a new child starts with its properties named like the chain's path
        // parameters filled in (Java's FilteredAutoCrud.buildCreationForm + scopeValuesFor)
        foreach (var (p, v) in RoutedTabs.ScopeValuesFor(element)) SetSimple(p, entity, v);
        return entity;
    }

    /// <summary>The public properties an APPLICATION base class of the crud declares (between it
    /// and Mateu's Crud&lt;T&gt;).</summary>
    private static IEnumerable<PropertyInfo> OwnBaseProperties(Type crudType)
    {
        for (var t = crudType.BaseType; t is not null && t.Assembly != typeof(Crud<>).Assembly; t = t.BaseType)
            foreach (var p in t.GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
                yield return p;
    }

    /// <summary>Sets a simple property from a wire value (a string, a number, a JsonElement).</summary>
    private static void SetSimple(PropertyInfo p, object target, object? value)
    {
        if (value is null || !p.CanWrite) return;
        var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
        try
        {
            object? converted = value is System.Text.Json.JsonElement el
                ? System.Text.Json.JsonSerializer.Deserialize(el.GetRawText(), t)
                : t.IsInstanceOfType(value) ? value
                : t.IsEnum ? Enum.Parse(t, value.ToString()!, true)
                : Convert.ChangeType(value, t, System.Globalization.CultureInfo.InvariantCulture);
            p.SetValue(target, converted);
        }
        catch (Exception)
        {
            // a value that does not fit the property is no context
        }
    }

    private static object GetOrNew(object crud, Type crudType, Type element, string? id)
    {
        if (id is null) return PageScope.Blank(New(element));
        // an offline pack's template sub-request asks for the template record: an empty one under
        // the template id, never a stored record (no value of a real record reaches a template)
        return PageScope.DrawnRecord(OfflineTemplateOf(element, id) ?? crudType.GetMethod("Get")!.Invoke(crud, [id]) ?? throw new RecordNotFound(id));
    }

    private static string? Delete(object crud, string id)
    {
        crud.GetType().GetMethod("Delete")!.Invoke(crud, [id]);
        // the audit trail's "on what" (never the record's values)
        Observability.RequestObservation.RecordId(id);
        return "Deleted";
    }

    /// <summary>Delete on the listing: every row selected in the grid (componentState
    /// crud_selected_items, by its id field), then the listing searches again in place.</summary>
    private UIIncrementDto DeleteSelected(object crud, Type element, string baseRoute, RunActionRqDto rq)
    {
        var idField = EntityIds.FieldName(element);
        var deleted = new List<string>();
        if (GetState(rq.ComponentState, "crud_selected_items")
            is JsonElement { ValueKind: JsonValueKind.Array } selected)
            foreach (var row in selected.EnumerateArray())
                if (row.ValueKind == JsonValueKind.Object
                    && row.TryGetProperty(idField, out var idEl)
                    && StateString(idEl) is { } rowId)
                    deleted.Add(rowId);
        // all of them or none
        EnsureRecordReachable(crud.GetType(), baseRoute, deleted, FindIn(crud));
        foreach (var rowId in deleted) Delete(crud, rowId);
        var refreshed = CrudSearch(crud, element, rq);
        return UIIncrementDto.Of(
            fragments: refreshed.Fragments,
            // a crud declaring IRestorable offers the way back (W-V-DELETE-FEEDBACK)
            messages: [RestorableOf(crud.GetType()) is not null && deleted.Count > 0
                ? UndoableDeleted(deleted)
                : new MessageDto("success", "middle", "", "Deleted", 3000)]);
    }

    private static List<string> RequiredMissing(object entity, Type element, bool? creating = null) =>
        // a supplier's rules replace the annotated ones, as on the client
        entity is IValidationSupplier ? [] : ReflectionMapper.EditableProperties(element)
            // a field the form did not render cannot be asked for (Java's ServerConstraintCheck)
            .Where(p => creating is null || !ReflectionMapper.HiddenInForm(p, creating.Value ? "new" : "edit"))
            // nor one the user cannot edit: a locked field carries no constraint
            .Where(p => ReflectionMapper.IsEditable(element, p))
            .Where(p => p.Find<RequiredAttribute>() != null
                        && string.IsNullOrWhiteSpace(p.GetValue(entity)?.ToString()))
            .Select(p => p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name))
            .ToList();
}
