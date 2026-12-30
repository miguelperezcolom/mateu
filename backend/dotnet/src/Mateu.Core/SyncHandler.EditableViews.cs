using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// Editable views (Java: EditableView / AutoEditableView) and master-detail views (Java:
// MasterDetailView). Java's MultiView mediators flip their inner route; this port answers the same
// action ids directly: a top-level page NAVIGATES (like its Crud<T>), an embedded island re-renders
// in place.
internal sealed partial class SyncHandler
{
    /// <summary>An editable / master-detail view named by the request: by serverSideType, else by the
    /// route (its own <c>[UI]</c> route, or a sub-route of it: <c>/edit</c>, <c>/view</c>, <c>/__md/x</c>).</summary>
    private (Type Type, string BaseRoute)? ResolveOrchestratedView(RunActionRqDto rq)
    {
        static bool Orchestrated(Type t) =>
            ReflectionMapper.IsEditableView(t) || (typeof(IMasterDetailView).IsAssignableFrom(t) && !t.IsAbstract);
        if (!string.IsNullOrEmpty(rq.ServerSideType) && registry.Resolve(rq.ServerSideType, null) is { } byName
            && Orchestrated(byName))
            return (byName, registry.BaseOf(byName, rq.Route));
        if (registry.ResolveByPrefix(rq.Route) is { } pref && Orchestrated(pref.Type))
            return (pref.Type, "/" + pref.BaseRoute);
        return null;
    }

    /// <summary>The route below the view's own (<c>edit</c>, <c>view</c>, <c>__md/x</c>…), "" when none.</summary>
    private static string SubRoute(string baseRoute, string? route)
    {
        var r = "/" + MateuRegistry.Normalize(route);
        var bp = baseRoute.TrimEnd('/');
        return r.Length > bp.Length && r.StartsWith(bp + "/", StringComparison.Ordinal) ? r[(bp.Length + 1)..] : "";
    }

    private UIIncrementDto HandleOrchestratedView(Type type, string baseRoute, RunActionRqDto rq)
    {
        ActionGuard.EnsureViewVisible(type);
        var instance = Activator.CreateInstance(type)!;
        // what the page it is embedded in fixes: from the page's seal, never from the request
        var fixedScope = ScopeSeals.FixedScope(type, OwnProperties(type), rq, IslandFlags(rq).Embedded);
        BindState(instance, ScopeSeals.TrustedState(rq.ComponentState, fixedScope), fixedScope: fixedScope);
        if (fixedScope is not null) SetScope(instance, fixedScope, clear: false);
        return instance is IEditableView editable
            ? HandleEditableView(type, editable, baseRoute, rq)
            : HandleMasterDetail(type, (IMasterDetailView)instance, baseRoute, rq);
    }

    // ── Editable views ─────────────────────────────────────────────────────────

    /// <summary>A read-only view refuses the edit route and the edit/save actions — not only undrawn
    /// (mirrors Java's EditableView.checkEditable → 403).</summary>
    private static void EnsureEditable(Type type, IEditableView view)
    {
        if (ReflectionMapper.EditableViewReadOnly(type, view))
            throw new MateuForbiddenException($"edit: {type.FullName} is read-only");
    }

    private UIIncrementDto HandleEditableView(Type type, IEditableView view, string baseRoute, RunActionRqDto rq)
    {
        var (embedded, inline) = IslandFlags(rq);
        var editing = SubRoute(baseRoute, rq.Route).Split('/')[0] == "edit";
        var viewRoute = baseRoute.TrimEnd('/') + "/view";
        var editRoute = baseRoute.TrimEnd('/') + "/edit";
        switch (rq.ActionId)
        {
            case null or "":
                // an island taking part in its host's save opens on its editor, with no Save of its own
                if (embedded && HostSaveKey(rq) is { } hostSave && !ReflectionMapper.EditableViewReadOnly(type, view))
                    return EditableViewPage(type, view, "edit", rq, embedded, inline, hostSave);
                if (editing) EnsureEditable(type, view);
                return EditableViewPage(type, view, editing ? "edit" : "view", rq, embedded, inline);
            case "edit":
                EnsureEditable(type, view);
                return embedded
                    ? EditableViewPage(type, view, "edit", rq, embedded, inline)
                    : Navigate(editRoute, null, rq);
            case "save":
            {
                EnsureEditable(type, view);
                StepUpGate.CheckClass(type, "save");
                IdempotencyKeys.Checkpoint(); // editable: a repeated key may now answer from memory
                var editor = view.LoadEditor();
                // only what the editor form let the user write: a [ReadOnly] (or hidden-in-editor,
                // create-only, generated) property keeps the loaded value — the crud editor's rule
                BindState(editor, ReflectionMapper.WritableOnSave(editor.GetType(), rq.ComponentState, creating: false), record: true, creating: false);
                // save is advertised validationRequired: re-check on the server what the client was
                // told to check (Java's AutoEditableView.save → ServerConstraintCheck); a view that supplies its
                // own rules told it those only
                if (view is not IValidationSupplier && _mapper.Violations(editor.GetType(), editor) is { Count: > 0 } broken)
                    throw new UserFacingException(ReflectionMapper.ValidationTitle, string.Join("\n", broken));
                view.SaveEditor(editor);
                return embedded
                    ? LandOnView(type, view, rq, inline, "Saved successfully")
                    : Navigate(viewRoute, "Saved successfully", rq);
            }
            case "cancel-edit":
                return embedded ? LandOnView(type, view, rq, inline, null) : Navigate(viewRoute, null, rq);
            default:
            {
                // any other action is the shown model's own ([Button]/[Toolbar] of the view or the editor)
                var model = PageScope.FromServer(editing ? view.LoadEditor() : view.LoadView());
                // what its user cannot edit of it is what was loaded, whatever the request says
                PageScope.OfRecord(CopyOf(model, model.GetType()), whole: !editing);
                // what is typed is not saved by looking an option up: the view may hand out what it stores
                if (rq.ActionId.StartsWith("search-", StringComparison.Ordinal) || rq.ActionId.StartsWith("codesearch-", StringComparison.Ordinal))
                    model = CopyOf(model, model.GetType());
                BindState(model, rq.ComponentState, record: true);
                // a [Lookup] field searches its options through the view (or the model) that supplies them
                if (NamesNestedLookup(rq.ActionId)) return NestedLookup(model, LookupHost(view, model), rq);
                if (rq.ActionId.StartsWith("search-", StringComparison.Ordinal))
                    return FieldSearch(LookupHost(view, model), rq);
                if (rq.ActionId.StartsWith("codesearch-", StringComparison.Ordinal))
                    return FieldCodeSearch(model.GetType(), rq);
                return RunAction(model.GetType(), model, rq, null);
            }
        }
    }

    /// <summary>An embedded island back on its view page: re-rendered in place, its unsaved changes
    /// cleared (the editor it leaves was unmounted, never reloaded — Java's EditableView.navigate).</summary>
    private UIIncrementDto LandOnView(Type type, IEditableView view, RunActionRqDto rq, bool inline, string? message)
    {
        var page = EditableViewPage(type, view, "view", rq, true, inline);
        return page with
        {
            Commands = [.. page.Commands, new UICommandDto(Target(rq), "MarkAsClean", null)],
            Messages = message is null ? page.Messages : [.. page.Messages, new MessageDto("success", "middle", "", message, 3000)],
        };
    }

    private UIIncrementDto EditableViewPage(Type type, IEditableView view, string mode, RunActionRqDto rq, bool embedded,
        bool inline, string? hostSave = null)
    {
        var model = PageScope.FromServer(mode == "edit" ? view.LoadEditor() : view.LoadView());
        var route = string.IsNullOrEmpty(rq.ConsumedRoute) ? "_empty" : rq.ConsumedRoute!;
        var component = _mapper.MapEditableViewPage(type, view, model, mode, route, embedded, inline, hostSave);
        // the seal of what its page fixes travels with each of its pages, as a list's does
        if (ScopeSeals.TokenOf(rq) is { } seal && component.InitialData is IDictionary<string, object?> initial)
            component = component with
            {
                InitialData = new Dictionary<string, object?>(initial) { [ScopeSeals.SealMarker] = seal },
            };
        return FragmentResponse(_mapper.TitleOf(model.GetType(), model), component, rq,
            LookupLabels(_mapper, model.GetType(), model, LookupHost(view, model)), emitWindowTitle: !embedded);
    }

    /// <summary>Who answers a [Lookup] field's options and labels: the editable view when it
    /// supplies them (it holds the context), else the shown model.</summary>
    private static object LookupHost(IEditableView view, object model) =>
        view is IOptionsSupplier or ILookupLabelSupplier ? view : model;

    // ── [ViewToolbarButton] on a crud's record view ────────────────────────────

    /// <summary>Runs a crud's [ViewToolbarButton] method on the record shown (its stored values with
    /// the page state bound over them; an entity-typed parameter receives it). Nothing or the record
    /// back → the view page re-rendered in place; messages only → the record RELOADED with them;
    /// anything else maps as any action result. (Mirrors Java's ActionOnViewActionHandler.)</summary>
    private UIIncrementDto ActionOnView(object crud, Type crudType, Type element, string? id, string baseRoute,
        RunActionRqDto rq)
    {
        var name = rq.ActionId![ReflectionMapper.ActionOnViewPrefix.Length..];
        var method = _mapper.ViewToolbarMethods(crudType).FirstOrDefault(m => Naming.CamelCase(m.Name) == name)
                     ?? throw ActionGuard.NoSuchAction(rq.ActionId);
        // whether the button is enabled is the stored record's to say; the record page edits nothing unless
        // the crud edits in place (a record named by the state alone is read only for a condition to check)
        var recordId = id ?? (ActionEnablement.Of(method).Compiled.EnabledWhen is null ? null : RowId(rq, element));
        var stored = recordId is null ? null : OfflineTemplateOf(element, recordId) ?? crudType.GetMethod("Get")!.Invoke(crud, [recordId]);
        if (recordId is not null) PageScope.OfRecord(stored, whole: !RecordPageEdits(crud, crudType));
        ActionGuard.EnsureMayInvoke(crudType, method, rq.ActionId, crud, rq);
        // a DETACHED copy: an in-memory Get may hand back the stored instance itself, and the page
        // state bound over it must not write into the store behind the method's back
        var record = CopyOf(PageScope.FromServer((id is null ? null : stored) ?? New(element)), element);
        PageScope.OnScreen(record);
        // whose lists the record page embeds: the stored record's to say, not the request's
        var said = PageScope.Said(record);
        BindState(record, rq.ComponentState, record: true);
        PageScope.KeepStored(record, said);
        if (id is not null) EntityIds.SetId(record, id);
        var args = method.GetParameters()
            .Select(p => p.ParameterType.IsInstanceOfType(record) ? record : null).ToArray();
        object? result;
        try
        {
            result = method.Invoke(crud, args);
        }
        catch (TargetInvocationException failure) when (failure.InnerException is not null)
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(failure.InnerException).Throw();
            throw;
        }
        var route = id is null ? baseRoute : $"{baseRoute.TrimEnd('/')}/{id}";
        var messages = result switch
        {
            Message m => [m],
            IEnumerable<object> items when items.Any() && items.All(i => i is Message) => items.Cast<Message>().ToList(),
            _ => (List<Message>?)null,
        };
        if (result is null || element.IsInstanceOfType(result) || messages is not null)
        {
            var shown = element.IsInstanceOfType(result) ? result!
                : messages is not null ? GetOrNew(crud, crudType, element, id) // reloaded: the method acted on the store
                : record;
            var page = RenderEntity(crudType, element, shown, "view", route, rq);
            return messages is null ? page : page with { Messages = [.. messages.Select(MessageOf)] };
        }
        return MapResult(result, rq);
    }

    // ── Master-detail views ────────────────────────────────────────────────────

    private UIIncrementDto HandleMasterDetail(Type type, IMasterDetailView view, string baseRoute, RunActionRqDto rq)
    {
        var (embedded, inline) = IslandFlags(rq);
        var parts = _mapper.DetailParts(type);
        string? Known(string? key) => key is not null && parts.Any(p => p.Key == key) ? key : null;
        // the selection: the reload's event detail, else the page state, else the route, else the first
        var sub = SubRoute(baseRoute, rq.Route);
        var fromRoute = sub.StartsWith("__md/", StringComparison.Ordinal) ? sub["__md/".Length..].Split('/')[0] : null;
        var selected = Known(StateString(GetState(rq.ComponentState, ReflectionMapper.MasterDetailStateKey)))
                       ?? Known(fromRoute)
                       ?? (view.WhenNothingSelected == NoSelection.First ? parts.FirstOrDefault()?.Key : null);
        if (rq.ActionId is { } pick && pick.StartsWith(ReflectionMapper.MasterDetailPick, StringComparison.Ordinal))
        {
            var key = pick[ReflectionMapper.MasterDetailPick.Length..];
            if (Known(key) is null) throw ActionGuard.NoSuchAction(pick);
            // the pick is an event the page subscribes to (Java's indirection; the same wire here)
            return UIIncrementDto.Of(commands:
                [new UICommandDto(Target(rq), "DispatchEvent", new CustomEventDto(ReflectionMapper.MasterDetailEvent,
                    new Dictionary<string, object?> { ["key"] = key }))]);
        }
        if (rq.ActionId == ReflectionMapper.MasterDetailReload)
            selected = Known(StateString(GetState(rq.Parameters, "key"))) ?? selected;
        else if (!string.IsNullOrEmpty(rq.ActionId))
        {
            view.LoadParts();
            return RunAction(type, view, rq, null);
        }
        view.LoadParts();
        var route = string.IsNullOrEmpty(rq.ConsumedRoute) ? "_empty" : rq.ConsumedRoute!;
        var component = _mapper.MapMasterDetail(type, view, selected, route, embedded, inline);
        return FragmentResponse(view.PageTitle() ?? _mapper.TitleOf(type, view), component, rq,
            LookupLabels(_mapper, type, view, view), emitWindowTitle: !embedded);
    }
}
