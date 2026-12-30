using System.Collections;
using System.ComponentModel.DataAnnotations;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// Searching: listings, crud search, filters, sort, paging, totals and grouping (Java: SearchActionHandler, SearchRequestBuilder, FilterStateAssembler, CrudStore.find/summaries).
internal sealed partial class SyncHandler
{
    /// <summary>Answers a lookup field's search-&lt;fieldId&gt; action: the view's
    /// IOptionsSupplier options for that field, filtered by the typed text (case-insensitive
    /// containment on the label) and paged, returned as a data-only fragment keyed by the field
    /// (mirrors Java's SearchFieldActionRunner).</summary>
    private static UIIncrementDto FieldSearch(object instance, RunActionRqDto rq)
    {
        var fieldId = rq.ActionId!["search-".Length..];
        return instance is IOptionsSupplier supplier
            ? OptionsPage(fieldId, supplier.Options(fieldId), rq)
            : Error($"no lookup options supplier found for field {fieldId}");
    }

    /// <summary>Whether the action is a lookup's of a nested form: search-&lt;form&gt;-&lt;field&gt; or
    /// codesearch-&lt;form&gt;-&lt;field&gt;, at any depth.</summary>
    private static bool NamesNestedLookup(string? actionId) =>
        actionId is not null
        && (actionId.StartsWith("search-", StringComparison.Ordinal) || actionId.StartsWith("codesearch-", StringComparison.Ordinal))
        && actionId.IndexOf('-', actionId.IndexOf('-') + 1) > 0;

    /// <summary>Answers it, when <paramref name="form"/> draws that field for the caller: with the options
    /// of the object holding the field, or else <paramref name="view"/>'s for its whole id. The form is the
    /// object on screen, with the request's state; <paramref name="only"/>, the properties of it that are
    /// drawn, when they are not all.</summary>
    private UIIncrementDto NestedLookup(object form, object view, RunActionRqDto rq, IEnumerable<PropertyInfo>? only = null)
    {
        var fieldId = rq.ActionId![(rq.ActionId!.IndexOf('-') + 1)..];
        if (_mapper.FindNestedLookup(form, fieldId, only) is not var (owner, property)) throw ActionGuard.NoSuchAction(rq.ActionId!);
        if (rq.ActionId.StartsWith("codesearch-", StringComparison.Ordinal))
            return property.Find<SearchableAttribute>() is { } searchable
                ? OpenSelector(searchable.Selector, fieldId, rq, SearchableSelection.IsMultiValued(property),
                    owner is ILookupLabelSupplier || form is not ILookupLabelSupplier ? owner : form)
                : throw ActionGuard.NoSuchAction(rq.ActionId);
        if (property.Find<LookupAttribute>() is null) throw ActionGuard.NoSuchAction(rq.ActionId);
        var own = (owner as IOptionsSupplier)?.Options(Naming.CamelCase(property.Name)).ToList();
        return own is { Count: > 0 } ? OptionsPage(fieldId, own, rq) : FieldSearch(view, rq);
    }

    private static UIIncrementDto OptionsPage(string fieldId, IEnumerable<Option> options, RunActionRqDto rq)
    {
        var searchText = StateString(GetState(rq.Parameters, "searchText"))?.ToLowerInvariant() ?? "";
        var page = ToInt(GetState(rq.Parameters, "page"), 0);
        var size = ToInt(GetState(rq.Parameters, "size"), 50);
        if (size <= 0) size = 50;

        var all = options
            .Where(o => searchText.Length == 0
                        || o.Label.Contains(searchText, StringComparison.OrdinalIgnoreCase))
            .ToList();
        var content = all.Skip(page * size).Take(size)
            .Select(o => new OptionDto(o.Value, o.Label)).ToList();
        var data = new Dictionary<string, object?>
        {
            [fieldId] = new { content, pageSize = size, pageNumber = page, totalElements = all.Count },
        };
        return UIIncrementDto.Of(fragments:
            [new UIFragmentDto(rq.InitiatorComponentId ?? "", null, null, data, "Replace", null)]);
    }

    /// <summary>Opens a [Searchable] field's selector dialog: the selector Listing (with its
    /// Select column, own actions and OnLoad search) rides as the content of a Dialog emitted as
    /// an Add fragment; the host field id travels in the selector's initial data so the row pick
    /// can address it back (mirrors Java's CodeSearchFieldActionRunner).</summary>
    private UIIncrementDto FieldCodeSearch(Type hostType, RunActionRqDto rq)
    {
        var fieldId = rq.ActionId!["codesearch-".Length..];
        var property = ReflectionMapper.EditableProperties(hostType)
            .FirstOrDefault(p => Naming.CamelCase(p.Name) == fieldId);
        if (property is not null && !ActionGuard.Authorized(ActionGuard.Gate(property)))
            ActionGuard.Deny($"{hostType.FullName}.{property.Name} denied by [EyesOnly]");
        // a multi-valued field's selector adds to what the field holds, named by the view model or itself
        var multi = property is not null && SearchableSelection.IsMultiValued(property);
        var named = multi && typeof(ILookupLabelSupplier).IsAssignableFrom(hostType) ? Activator.CreateInstance(hostType) : null;
        return OpenSelector(property?.Find<SearchableAttribute>()?.Selector, fieldId, rq, multi, named);
    }

    private UIIncrementDto OpenSelector(Type? selectorType, string fieldId, RunActionRqDto rq, bool multi = false, object? named = null)
    {
        if (selectorType is null || ReflectionMapper.ListingTypes(selectorType) is not { } listing)
            return Error($"no selector found for field {fieldId}");

        var component = _mapper.MapListing(selectorType, listing.Filters, listing.Row, rq.ConsumedRoute ?? "");
        var initial = new Dictionary<string, object?> { ["_fieldId"] = fieldId };
        if (multi)
        {
            var ids = GetState(rq.ComponentState, fieldId) is JsonElement { ValueKind: JsonValueKind.Array } held
                ? held.EnumerateArray().Where(e => e.ValueKind != JsonValueKind.Null).Cast<object>().ToList()
                : [];
            initial = new Dictionary<string, object?>
            {
                ["fieldId"] = fieldId,
                [SearchableSelection.Field] = fieldId,
                [SearchableSelection.Multi] = true,
                [SearchableSelection.Values] = ids,
                [SearchableSelection.Labels] = SearchableSelection.LabelsOf(fieldId, ids, named, Activator.CreateInstance(selectorType)),
            };
            component = ReflectionMapper.WithAddSelected(component);
        }
        component = component with { InitialData = initial };
        var dialog = new ClientSideComponentDto(
            new DialogMetadataDto(null, null, component), null, [], null, null, null);
        return UIIncrementDto.Of(fragments:
            [new UIFragmentDto(rq.InitiatorComponentId ?? "", dialog, null, null, "Add", null)]);
    }

    /// <summary>A selector dialog's row pick: rebuilds the clicked row, asks the ISelector for
    /// the (id, label) pair and writes it back into the host field via the event bus —
    /// value-changed sets the value, data-changed the display label, close-modal-requested
    /// dismisses the dialog (mirrors Java's Listing.handleActionOnRow("select")).</summary>
    private static UIIncrementDto SelectorRowSelected(object view, Type rowType, RunActionRqDto rq)
    {
        if (!rq.Parameters.TryGetValue("_clickedRow", out var raw)
            || raw is not JsonElement { ValueKind: JsonValueKind.Object } rowEl)
            return Error("action-on-row-select requires a _clickedRow parameter");
        var row = Activator.CreateInstance(rowType)!;
        BindState(row, rowEl.EnumerateObject().ToDictionary(x => x.Name, x => (object?)x.Value), record: true);

        var selected = (SelectedItem)view.GetType().GetMethod("Selected")!.Invoke(view, [row])!;
        return UIIncrementDto.Of(commands: SearchableSelection.Commands(Target(rq), [selected], rq.ComponentState));
    }

    /// <summary>«Add selected» of a multi-valued field's selector: every checked row, through the selector's
    /// own reading of them (<see cref="ISelectedItemsSupplier{TRow}"/>) or else one by one.</summary>
    private static UIIncrementDto SelectorRowsAdded(object view, Type rowType, RunActionRqDto rq)
    {
        var raw = GetState(rq.Parameters, "crud_selected_items") ?? GetState(rq.ComponentState, "crud_selected_items");
        var rows = (IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(rowType))!;
        if (raw is JsonElement { ValueKind: JsonValueKind.Array } checkedRows)
            foreach (var el in checkedRows.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Object))
            {
                var row = Activator.CreateInstance(rowType)!;
                BindState(row, el.EnumerateObject().ToDictionary(x => x.Name, x => (object?)x.Value), record: true);
                rows.Add(row);
            }
        var own = typeof(ISelectedItemsSupplier<>).MakeGenericType(rowType);
        var picked = own.IsInstanceOfType(view)
            ? (IEnumerable<SelectedItem>)own.GetMethod("SelectedItems")!.Invoke(view, [rows])!
            : rows.Cast<object>().Select(row => (SelectedItem)view.GetType().GetMethod("Selected")!.Invoke(view, [row])!);
        return UIIncrementDto.Of(commands: SearchableSelection.Commands(Target(rq), picked.ToList(), rq.ComponentState));
    }

    /// <summary>A declarative Listing's search: hydrates the TYPED filters from the component
    /// state — &lt;field&gt;_from/&lt;field&gt;_to keys assemble into DateRange/NumberRange, value
    /// lists (or comma-joined strings after a URL restore) into enum sets, blank/unparseable
    /// bounds and stale constants dropped (mirrors Java's FilterStateAssembler) — bundles them
    /// with the free text and the pageable into one SearchRequest (the capability-model search
    /// signature, mirrors Java's SearchRequestBuilder), calls Search(request) and sorts +
    /// paginates the returned rows when the listing didn't page them itself.</summary>
    private static UIIncrementDto ListingSearch(object view, Type filtersType, Type rowType, RunActionRqDto rq)
    {
        rq = WithDeclaredPageSize(rq, view);
        rq = NarrowListingQuery(rq, rowType, filtersType);
        var request = new SearchRequest(
            SearchText(rq), AssembleFilters(filtersType, rq.ComponentState), null, PageableOf(rq)) with { FilterState = rq.ComponentState, Ids = IdSetFilter.Of(rq.ComponentState) };
        var found = view.GetType().GetMethod("Search", [typeof(SearchRequest)])!.Invoke(view, [request]);
        return EmitListingData(found, rowType, rq, view);
    }

    /// <summary>A search that asks no page size (<c>size</c> absent, or 0 and below) gets the
    /// listing's DECLARED default ([PageSize] / IPageSizeSupplier); the user's own size always wins
    /// (Java's SearchRequestBuilder.withDeclaredSize / SearchActionHandler).</summary>
    internal static RunActionRqDto WithDeclaredPageSize(RunActionRqDto rq, object listing)
    {
        var declared = ReflectionMapper.DeclaredPageSize(listing.GetType(), listing);
        if (declared <= 0) return rq;
        var state = rq.ComponentState;
        if (state is not null && state.ContainsKey("size") && ToInt(GetState(state, "size"), 0) > 0) return rq;
        var withSize = state is null ? new Dictionary<string, object?>() : new Dictionary<string, object?>(state);
        withSize["size"] = declared;
        return rq with { ComponentState = withSize };
    }

    /// <summary>The Pageable of a listing request, read from the component state (page/size/sort
    /// — mirrors Java's SearchRequestBuilder.pageable).</summary>
    private static Pageable PageableOf(RunActionRqDto rq) =>
        new(ToInt(GetState(rq.ComponentState, "page"), 0),
            ToInt(GetState(rq.ComponentState, "size"), 10),
            EnumerateSort(rq.ComponentState).Select(s => new SortSpec(s.field, s.descending)).ToList());

    /// <summary>Emits a search's ListingData as the standard listing data fragment: an unpaged
    /// result (ListingData.From) is sorted + paginated by the engine; a paged one (a listing that
    /// ran the count + page queries itself) goes to the wire as-is with its real total.</summary>
    private static UIIncrementDto EmitListingData(object? found, Type rowType, RunActionRqDto rq, object? listing = null)
    {
        var props = RowProperties(rowType);
        if (found is null) return PageRows([], props, rq);
        var content = ((System.Collections.IEnumerable)found.GetType().GetProperty("Content")!.GetValue(found)!)
            .Cast<object>().ToList();
        var returned = content.Count;
        content = IdSetFilter.Narrow(content, IdSetFilter.Of(rq.ComponentState));
        var summaries = ListingSummaries(found, content, rowType, listing);
        if (found.GetType().GetProperty("TotalElements")!.GetValue(found) is not long total)
            return PageRows(content, props, rq, summaries, wholeResult: true, listing: listing);
        var page = ToInt(GetState(rq.ComponentState, "page"), 0);
        // a page the search did not narrow itself: one page of the requested rows (Java's IdSetFilter.narrow)
        if (content.Count != returned) (total, page) = (content.Count, 0);
        var size = ToInt(GetState(rq.ComponentState, "size"), 10);
        if (size <= 0) size = content.Count == 0 ? 1 : content.Count;
        var rows = content.Select(item => listing is null ? RowDict(item, props) : WithLookupLabels(RowDict(item, props), item, props, listing)).ToList();
        return CrudData(rows, size, page, total, summaries, rq);
    }

    /// <summary>The group/aggregate companion of a custom listing's search: the groups the listing
    /// computed itself, else counted groups synthesized from the rows it returned by the row
    /// class's [GroupBy] column — then the [GroupAction]s the listing vetoes per group (Java's
    /// Listing.handleAction: withSynthesizedGroups + GroupActions.applyVisibility).</summary>
    private static Dictionary<string, object?> ListingSummaries(object found, List<object> content, Type rowType, object? listing)
    {
        var extras = new Dictionary<string, object?>();
        var groups = found.GetType().GetProperty("Groups")?.GetValue(found) as IReadOnlyList<GroupSummary>;
        if (groups is not { Count: > 0 }) groups = GroupSummaries.Synthesize(content, rowType);
        groups = GroupSummaries.ApplyVisibility(listing, groups);
        // a [GroupBy] column the caller may not read is no grouping for this caller: its groups
        // are its values (GA review 2, D5); nor is an aggregate of a hidden column sent
        var hidden = ReflectionMapper.EditableProperties(rowType)
            .Where(p => !ReadableValues.MayRead(p)).Select(p => Naming.CamelCase(p.Name)).ToHashSet();
        if (GroupSummaries.GroupByProperty(rowType) is { } groupBy && !ReadableValues.MayRead(groupBy)) groups = null;
        if (found.GetType().GetProperty("Aggregates")?.GetValue(found) is IReadOnlyDictionary<string, object?> aggregates)
            extras["aggregates"] = hidden.Count == 0
                ? aggregates
                : aggregates.Where(a => !hidden.Contains(a.Key)).ToDictionary(a => a.Key, a => a.Value);
        // [Summary]: the band the listing computed itself, else the one of the rows it returned
        // — neither when it is keyed by, or totals, a column the caller may not read
        var band = SummaryBands.IsTheCallers(rowType)
            ? found.GetType().GetProperty("Summary")?.GetValue(found) as ListingSummaryBand
              ?? SummaryBands.FromRows(rowType, content)
            : null;
        if (band is not null) extras["summary"] = SummaryBands.ToWire(band);
        if (groups is { Count: > 0 })
            extras["groups"] = groups.Select(g =>
            {
                var group = new Dictionary<string, object?>
                {
                    ["value"] = g.Value,
                    ["count"] = g.Count,
                    ["aggregates"] = g.Aggregates is null ? new Dictionary<string, object?>()
                        : hidden.Count == 0 ? g.Aggregates
                        : g.Aggregates.Where(a => !hidden.Contains(a.Key)).ToDictionary(a => a.Key, a => a.Value),
                };
                if (g.HiddenActions is { Count: > 0 }) group["hiddenActions"] = g.HiddenActions;
                return group;
            }).ToList();
        return extras;
    }

    private static UIIncrementDto CrudData(List<Dictionary<string, object?>> rows, int size, int page, long total,
        Dictionary<string, object?>? extras, RunActionRqDto rq)
    {
        var crud = new Dictionary<string, object?>
        {
            ["page"] = new { content = Numbered(rows, page, Math.Max(size, 1)), pageSize = size, pageNumber = page, totalElements = total },
        };
        if (extras is not null)
            foreach (var (key, value) in extras) crud[key] = value;
        var data = new Dictionary<string, object?> { ["crud"] = crud };
        return UIIncrementDto.Of(fragments: [new UIFragmentDto(Target(rq), null, null, data, "Replace", null)]);
    }

    private static object AssembleFilters(Type filtersType, IReadOnlyDictionary<string, object?> state)
    {
        var invariant = System.Globalization.CultureInfo.InvariantCulture;
        var filters = Activator.CreateInstance(filtersType)!;
        string? Bound(string key) => state.TryGetValue(key, out var raw) ? StateString(raw) : null;
        foreach (var p in ReflectionMapper.EditableProperties(filtersType))
        {
            var key = Naming.CamelCase(p.Name);
            var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
            if (t == typeof(DateRange))
            {
                DateOnly? lower = DateOnly.TryParse(Bound(key + "_from") ?? "", invariant, out var l) ? l : null;
                DateOnly? upper = DateOnly.TryParse(Bound(key + "_to") ?? "", invariant, out var u) ? u : null;
                if (lower is not null || upper is not null) p.SetValue(filters, new DateRange(lower, upper));
            }
            else if (t == typeof(NumberRange))
            {
                decimal? lower = decimal.TryParse(Bound(key + "_from") ?? "", System.Globalization.NumberStyles.Any, invariant, out var l) ? l : null;
                decimal? upper = decimal.TryParse(Bound(key + "_to") ?? "", System.Globalization.NumberStyles.Any, invariant, out var u) ? u : null;
                if (lower is not null || upper is not null) p.SetValue(filters, new NumberRange(lower, upper));
            }
            else if (ReflectionMapper.EnumSetElementType(p) is { } el)
            {
                if (!state.TryGetValue(key, out var raw)) continue;
                var set = Activator.CreateInstance(typeof(HashSet<>).MakeGenericType(el))!;
                var add = set.GetType().GetMethod("Add")!;
                foreach (var v in MultiValues(raw))
                    if (Enum.TryParse(el, v, ignoreCase: true, out var constant)) add.Invoke(set, [constant]);
                p.SetValue(filters, set);
            }
            else if (state.TryGetValue(key, out var raw) && raw is not null)
            {
                var value = ConvertValue(raw, p.PropertyType);
                if (value is not null) p.SetValue(filters, value);
            }
        }
        return filters;
    }

    /// <summary>Sorts (Pageable.sort), paginates and serializes rows into the standard listing
    /// data fragment — shared by crud and declarative-listing searches.</summary>
    private static UIIncrementDto PageRows(List<object> items, List<PropertyInfo> props, RunActionRqDto rq,
        Dictionary<string, object?>? extras = null, bool wholeResult = false, object? listing = null)
    {
        var propByCamel = props.ToDictionary(p => Naming.CamelCase(p.Name), p => p);
        foreach (var spec in EnumerateSort(rq.ComponentState).AsEnumerable().Reverse())
        {
            if (!propByCamel.TryGetValue(spec.field, out var prop)) continue;
            items = (spec.descending
                ? items.OrderByDescending(it => Comparable(prop.GetValue(it)), SortKeyComparer.Instance)
                : items.OrderBy(it => Comparable(prop.GetValue(it)), SortKeyComparer.Instance)).ToList();
        }
        var total = items.Count;
        var page = ToInt(GetState(rq.ComponentState, "page"), 0);
        var size = ToInt(GetState(rq.ComponentState, "size"), 10);
        if (size <= 0) size = total == 0 ? 1 : total;
        var rows = items.Skip(page * size).Take(size).Select(item => listing is null ? RowDict(item, props) : WithLookupLabels(RowDict(item, props), item, props, listing)).ToList();
        // a listing's whole, unpaged result that fits the first page IS that page: its size is the
        // rows it holds, as Java's ListingData.from(rows) says (Page(pageSize = rows.size()))
        var pageSize = wholeResult && page == 0 && total <= size ? total : size;
        return CrudData(rows, pageSize, page, total, extras, rq);
    }

    /// <summary>Stamps each row of a listing page with <c>_rowNumber</c>, its position in the WHOLE
    /// result (<c>page * size + i</c>): the id the web grid tells rows apart by
    /// (<c>item-id-path="_rowNumber"</c> — selection, the active row, details). Java's DataMapper
    /// stamps every page it serves.</summary>
    private static List<Dictionary<string, object?>> Numbered(List<Dictionary<string, object?>> rows, int page, int size)
    {
        for (var i = 0; i < rows.Count; i++) rows[i]["_rowNumber"] = page * size + i;
        return rows;
    }

    /// <summary>The most rows one listing page may ask for (env <c>MATEU_LISTING_MAX_PAGE_SIZE</c>,
    /// Java's <c>mateu.listing.max-page-size</c>; default 500).</summary>
    internal static int MaxPageSize { get; set; } =
        int.TryParse(Environment.GetEnvironmentVariable("MATEU_LISTING_MAX_PAGE_SIZE"), out var max) && max > 0 ? max : 500;

    /// <summary>What a client may ask a listing search (or export) for, applied before it runs
    /// (Java's ListingQueryGuard): a page below zero is the first, a page size above
    /// <see cref="MaxPageSize"/> — or none at all (0 or below, which here means "every row") — is
    /// that maximum, and a sort or filter on a field the caller may not read ([EyesOnly] on the row
    /// or the filters class) is dropped: the order or the matching rows of a hidden column tell its
    /// values as well as the column would.</summary>
    internal static RunActionRqDto NarrowListingQuery(RunActionRqDto rq, Type? rowType, Type? filtersType)
    {
        var state = rq.ComponentState;
        if (state is null) return rq;
        var narrowed = new Dictionary<string, object?>(state);
        var changed = false;
        if (state.ContainsKey("page") && ToInt(GetState(state, "page"), 0) < 0)
        {
            narrowed["page"] = 0;
            changed = true;
        }
        if (state.ContainsKey("size") && ToInt(GetState(state, "size"), MaxPageSize) is var size
            && (size <= 0 || size > MaxPageSize))
        {
            narrowed["size"] = MaxPageSize;
            changed = true;
        }
        var hidden = new HashSet<string>();
        foreach (var type in new[] { rowType, filtersType }.Where(t => t is not null).Distinct())
            foreach (var p in ReflectionMapper.EditableProperties(type!))
                if (!ReadableValues.MayRead(p)) hidden.Add(Naming.CamelCase(p.Name));
        // a sort names a column or a PATH into the row (badge.code, what a search backed by a
        // database sorts by): either way through a property the caller may not read
        bool Refused(string field) =>
            hidden.Contains(field) || (rowType is not null && NamesWhatTheCallerMayNotRead(rowType, field));
        if (hidden.Count > 0 || rowType is not null)
        {
            var sorts = EnumerateSort(state).ToList();
            if (sorts.Any(s => Refused(s.field)))
            {
                narrowed["sort"] = JsonSerializer.SerializeToElement(sorts.Where(s => !Refused(s.field))
                    .Select(s => new { field = s.field, direction = s.descending ? "descending" : "ascending" }));
                changed = true;
            }
        }
        if (hidden.Count > 0)
        {
            foreach (var name in hidden)
                foreach (var key in new[] { name, name + "_from", name + "_to" })
                    changed |= narrowed.Remove(key);
        }
        return changed ? rq with { ComponentState = narrowed } : rq;
    }

    /// <summary>Whether a sort field — a column, or a path into the row — goes through or ends in a
    /// property the caller may not read (Java's ListingQueryGuard.namesWhatTheCallerMayNotRead). A
    /// segment that names no property ends the walk: there is nothing known to refuse.</summary>
    internal static bool NamesWhatTheCallerMayNotRead(Type rowType, string path)
    {
        var type = rowType;
        foreach (var segment in path.Split('.'))
        {
            var property = type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
                .FirstOrDefault(p => string.Equals(p.Name, segment, StringComparison.OrdinalIgnoreCase));
            if (property is null) return false;
            if (!ReadableValues.MayRead(property)) return true;
            type = Nullable.GetUnderlyingType(property.PropertyType) ?? property.PropertyType;
            if (type != typeof(string)
                && type.GetInterfaces().Append(type).FirstOrDefault(i =>
                    i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IEnumerable<>)) is { } many)
                type = many.GetGenericArguments()[0];
        }
        return false;
    }

    /// <summary>The properties a listing row carries FOR THIS CALLER: an [EyesOnly] property the
    /// caller may not see is neither a cell of the row (at any level of a tree) nor a sort, filter
    /// or summary key — hiding only its column left the value in the row data (Java's listing
    /// columns and DataMapper apply the same predicate).</summary>
    internal static List<PropertyInfo> RowProperties(Type rowType) =>
        ReflectionMapper.EditableProperties(rowType)
            .Where(ReadableValues.MayRead)
            .ToList();

    /// <summary>A listing row with its [Lookup] properties' LABELS beside their ids
    /// (&lt;field&gt;-label): the column reads it (GridColumn.labelPath), so "t-3" is drawn "Platform",
    /// and the id stays the row's value. The label is the listing's, when it is an
    /// ILookupLabelSupplier (as on a form); with none, nothing is added. (Java's
    /// DataMapper.withLookupLabels.)</summary>
    private static Dictionary<string, object?> WithLookupLabels(Dictionary<string, object?> row, object item, List<PropertyInfo> props, object listing)
    {
        if (listing is not ILookupLabelSupplier labels) return row;
        foreach (var p in props)
        {
            if (p.Find<LookupAttribute>() is null || p.GetValue(item) is not { } id) continue;
            var fieldId = Naming.CamelCase(p.Name);
            var label = id is System.Collections.IEnumerable ids and not string
                ? string.Join(", ", ids.Cast<object>().Select(each => labels.Label(fieldId, each)).Where(l => l is not null))
                : labels.Label(fieldId, id);
            if (label is not null) row[fieldId + "-label"] = label;
        }
        return row;
    }

    /// <summary>A row as a camelCase dict; a self-referential children list (tree layouts)
    /// recurses so every level of the hierarchy rides in the same payload.</summary>
    private static Dictionary<string, object?> RowDict(object item, List<PropertyInfo> props) =>
        props.ToDictionary(p => Naming.CamelCase(p.Name), p =>
        {
            if (ReflectionMapper.GridRowType(p) is { } childType
                && p.GetValue(item) is System.Collections.IEnumerable children)
            {
                var childProps = RowProperties(childType);
                return (object?)children.Cast<object>().Select(child => RowDict(child, childProps)).ToList();
            }
            return MappedCell(p, p.GetValue(item));
        });

    /// <summary>A row cell as it travels: a [Status] property becomes a status chip (its value,
    /// the mapped tone — else the default — and the value humanised as its message), a
    /// [MappedValue] property its mapped text (else the default); anything else as is. (Java's
    /// DataMapper.mapPojo: StatusFieldMapper / MappedValueFieldMapper.)</summary>
    /// <summary>A value to sort or filter by: none when something in it is not for the caller to read.</summary>
    private static object? Comparable(object? value) => Said(value) is null ? null : value;

    private static object? MappedCell(PropertyInfo p, object? value)
    {
        // a multilingual cell has room for one text: the UI's language, else the first one written
        if (p.Find<MultilingualAttribute>() != null && value is System.Collections.IDictionary texts)
            return MultilingualSupport.Preferred(texts, MultilingualSupport.UiLanguage);
        if (p.Find<StatusAttribute>() is { } status)
        {
            if (Said(value) is not { } text) return null;
            var tone = p.FindAll<StatusMappingAttribute>().FirstOrDefault(m => m.From == text)?.To
                       ?? status.DefaultStatus;
            return new Dictionary<string, object?>
            {
                ["type"] = tone.ToString().ToUpperInvariant(),
                ["message"] = Naming.HumanizeConstant(text),
                ["value"] = text,
            };
        }
        if (p.Find<MappedValueAttribute>() is { } mapped)
        {
            var text = Said(value) ?? "null";
            return p.FindAll<ValueMappingAttribute>().FirstOrDefault(m => m.From == text)?.To ?? mapped.DefaultValue;
        }
        // a nested object (or a list / map of them) leaves out what the caller may not read
        // (GA review 2, D5: a nested cell went out raw, hidden values included)
        return CellValue(ReadableValues.Of(value));
    }

    private static UIIncrementDto CrudSearch(object instance, Type element, RunActionRqDto rq)
    {
        rq = WithDeclaredPageSize(rq, instance);
        rq = NarrowListingQuery(rq, element, element);
        var props = RowProperties(element);
        var summarySpec = SummarySpecOf(props);
        // The [GroupBy] column is the implicit primary sort, so rows of the same group stay
        // contiguous in the listing (the user's own sort applies within groups; mirrors Java's
        // ListingSummarySpec.prependGroupSort).
        var sort = PrependGroupSort(EnumerateSort(rq.ComponentState).ToList(), summarySpec);

        // Database pushdown: an overridden Find runs search+filter+sort+paginate as one query
        // and returns the page with its real total — skip the in-memory pipeline entirely
        // ([Aggregate]/[GroupBy] summaries are still computed in memory over Fetch, the analogue
        // of Java's default CrudRepository.summaries over findAll()).
        var pageable = new Pageable(
            ToInt(GetState(rq.ComponentState, "page"), 0),
            ToInt(GetState(rq.ComponentState, "size"), 10),
            sort.Select(s => new SortSpec(s.field, s.descending)).ToList());
        // the four-argument Find: the range / multi-select conditions arrive TYPED (Java's
        // FilterCriteriaBuilder); its default delegates to the three-argument one
        var found = instance.GetType().GetMethod("Find",
                [typeof(string), typeof(IReadOnlyDictionary<string, object?>), typeof(IReadOnlyList<FilterCriterion>), typeof(Pageable)])!
            .Invoke(instance, [SearchText(rq), rq.ComponentState, FilterCriteria.Of(element, rq.ComponentState), pageable]);
        if (found is not null)
        {
            var content = (System.Collections.IEnumerable)found.GetType().GetProperty("Content")!.GetValue(found)!;
            var totalElements = (long)found.GetType().GetProperty("TotalElements")!.GetValue(found)!;
            var returned = content.Cast<object>().ToList();
            var kept = IdSetFilter.Narrow(returned, IdSetFilter.Of(rq.ComponentState));
            if (kept.Count != returned.Count)
                (totalElements, pageable) = (kept.Count, pageable with { Page = 0 });
            var pushedRows = kept.Select(item => WithLookupLabels(RowDict(item, props), item, props, instance)).ToList();
            var pushedCrud = new Dictionary<string, object?>
            {
                ["page"] = new { content = Numbered(pushedRows, pageable.Page, pageable.Size), pageSize = pageable.Size, pageNumber = pageable.Page, totalElements },
            };
            AttachSummaries(pushedCrud, summarySpec,
                () => FilteredRows(instance, rq, props));
            AttachSummaryBand(pushedCrud, element, () => FilteredRows(instance, rq, props));
            var pushedData = new Dictionary<string, object?> { ["crud"] = pushedCrud };
            return UIIncrementDto.Of(fragments: [new UIFragmentDto(Target(rq), null, null, pushedData, "Replace", null)]);
        }

        var propByCamel = props.ToDictionary(p => Naming.CamelCase(p.Name), p => p);

        // filter
        var items = FilteredRows(instance, rq, props);

        // sort — Pageable.sort is a list of { field, direction:'ascending'|'descending' }; applied
        // last-spec-first so the first spec is the primary key.
        foreach (var sortSpec in sort.AsEnumerable().Reverse())
        {
            if (!propByCamel.TryGetValue(sortSpec.field, out var prop)) continue;
            var ordered = sortSpec.descending
                ? items.OrderByDescending(it => Comparable(prop.GetValue(it)), SortKeyComparer.Instance)
                : items.OrderBy(it => Comparable(prop.GetValue(it)), SortKeyComparer.Instance);
            items = ordered.ToList();
        }

        var total = items.Count;
        // paginate in memory
        var page = ToInt(GetState(rq.ComponentState, "page"), 0);
        var size = ToInt(GetState(rq.ComponentState, "size"), 10);
        if (size <= 0) size = total == 0 ? 1 : total;
        var window = items.Skip(page * size).Take(size);

        var rows = new List<Dictionary<string, object?>>();
        foreach (var item in window)
        {
            var row = new Dictionary<string, object?>();
            foreach (var p in props) row[Naming.CamelCase(p.Name)] = MappedCell(p, p.GetValue(item));
            rows.Add(WithLookupLabels(row, item, props, instance));
        }
        var crudData = new Dictionary<string, object?>
        {
            ["page"] = new { content = Numbered(rows, page, size), pageSize = size, pageNumber = page, totalElements = total },
        };
        AttachSummaries(crudData, summarySpec, () => items);
        AttachSummaryBand(crudData, element, () => items);
        var data = new Dictionary<string, object?> { ["crud"] = crudData };
        return UIIncrementDto.Of(fragments: [new UIFragmentDto(Target(rq), null, null, data, "Replace", null)]);
    }

    /// <summary>Fetch + the smart-search-bar filters: the WHOLE filtered result set the
    /// summaries aggregate over (not just the visible page).</summary>
    private static List<object> FilteredRows(object instance, RunActionRqDto rq, List<PropertyInfo> props)
    {
        var fetched = (System.Collections.IEnumerable)instance.GetType().GetMethod("Fetch")!.Invoke(instance, [SearchText(rq)])!;
        return IdSetFilter.Narrow(fetched.Cast<object>().Where(item => MatchesFilters(item, props, rq.ComponentState)).ToList(),
            IdSetFilter.Of(rq.ComponentState));
    }

    // ── Listing aggregates + row grouping ([Aggregate]/[GroupBy], mirrors Java's
    // ListingSummarySpec + CrudRepository.summaries) ─────────────────────────────

    /// <summary>What the row class asks to be summarized: the [Aggregate] columns
    /// (camelCase field id → function) and the [GroupBy] column, read once per request.</summary>
    private sealed record SummarySpec(
        List<(string Key, PropertyInfo Property, AggregateFunction Function)> Aggregates,
        PropertyInfo? GroupBy)
    {
        public bool IsEmpty => Aggregates.Count == 0 && GroupBy is null;

        public string? GroupKey => GroupBy is null ? null : Naming.CamelCase(GroupBy.Name);
    }

    private static SummarySpec SummarySpecOf(List<PropertyInfo> props) =>
        new(
            props.Select(p => (Property: p, Attribute: p.Find<AggregateAttribute>()))
                .Where(x => x.Attribute is not null)
                .Select(x => (Naming.CamelCase(x.Property.Name), x.Property, x.Attribute!.Function))
                .ToList(),
            props.FirstOrDefault(p => p.Find<GroupByAttribute>() != null));

    /// <summary>Prepends the group column to the sort (unless the user already sorts by it
    /// first), deduping any other occurrence of it.</summary>
    private static List<(string field, bool descending)> PrependGroupSort(
        List<(string field, bool descending)> sort, SummarySpec spec)
    {
        if (spec.GroupKey is not { } groupKey) return sort;
        if (sort.Count > 0 && sort[0].field == groupKey) return sort;
        var prepended = new List<(string field, bool descending)> { (groupKey, false) };
        prepended.AddRange(sort.Where(s => s.field != groupKey));
        return prepended;
    }

    /// <summary>Attaches the aggregation companion of the search next to the page: "aggregates"
    /// carries the totals of every [Aggregate] column over the WHOLE filtered result set (the
    /// listing's totals footer) and "groups" one summary per [GroupBy] group — its value (as
    /// text), row count and per-group aggregates, sorted case-insensitively by value (mirrors
    /// Java's ListingData.aggregates/groups filled by CrudRepository.summaries).</summary>
    private static void AttachSummaries(
        Dictionary<string, object?> crudData, SummarySpec spec, Func<List<object>> filteredRows)
    {
        if (spec.IsEmpty) return;
        var rows = filteredRows();
        crudData["aggregates"] = AggregateOver(rows, spec);
        crudData["groups"] = spec.GroupBy is null
            ? new List<Dictionary<string, object?>>()
            : rows.GroupBy(row => ValueOf(spec.GroupBy.GetValue(row)))
                .OrderBy(group => group.Key, StringComparer.OrdinalIgnoreCase)
                .Select(group => new Dictionary<string, object?>
                {
                    ["value"] = group.Key,
                    ["count"] = (long)group.Count(),
                    ["aggregates"] = AggregateOver(group.ToList(), spec),
                })
                .ToList();
    }

    /// <summary>[Summary] on the row class: the band over the WHOLE filtered result set, recomputed
    /// with every search so it follows the filters (Java's FilteredAutoCrud + CrudStore.summaries).</summary>
    private static void AttachSummaryBand(Dictionary<string, object?> crudData, Type rowType, Func<List<object>> filteredRows)
    {
        if (SummaryBands.DeclaredOn(rowType) is null) return;
        if (SummaryBands.FromRows(rowType, filteredRows()) is { } band)
            crudData["summary"] = SummaryBands.ToWire(band);
    }

    // Java keys groups by String.valueOf(value) — a null group value becomes "null".
    private static string ValueOf(object? value) => Said(value) ?? "null";

    /// <summary>One aggregate per [Aggregate] column over <paramref name="rows"/>: count counts
    /// non-null values; sum/avg/min/max run over the numeric values as doubles (a column with no
    /// numeric values is omitted) — mirrors Java's CrudRepository.aggregateOver.</summary>
    private static Dictionary<string, object?> AggregateOver(List<object> rows, SummarySpec spec)
    {
        var totals = new Dictionary<string, object?>();
        foreach (var (key, property, function) in spec.Aggregates)
        {
            var values = rows.Select(property.GetValue).Where(value => value is not null).ToList();
            if (function == AggregateFunction.Count)
            {
                totals[key] = (long)values.Count;
                continue;
            }
            var numbers = values
                .Where(value => value is byte or sbyte or short or ushort or int or uint or long or ulong or float or double or decimal)
                .Select(value => Convert.ToDouble(value))
                .ToList();
            if (numbers.Count == 0) continue;
            totals[key] = function switch
            {
                AggregateFunction.Sum => numbers.Sum(),
                AggregateFunction.Avg => numbers.Average(),
                AggregateFunction.Min => numbers.Min(),
                AggregateFunction.Max => numbers.Max(),
                _ => null,
            };
        }
        return totals;
    }

    private static IEnumerable<(string field, bool descending)> EnumerateSort(Dictionary<string, object?>? state)
    {
        if (state is null || !state.TryGetValue("sort", out var raw) || raw is null) yield break;
        if (raw is System.Text.Json.JsonElement je && je.ValueKind == System.Text.Json.JsonValueKind.Array)
        {
            foreach (var el in je.EnumerateArray())
            {
                // the grid sends {fieldId, direction}; {field, …} is the Sort record's own shape —
                // reading only "field" dropped every sort a user clicked on a crud header
                var field = el.TryGetProperty("field", out var f) ? f.GetString() ?? ""
                    : el.TryGetProperty("fieldId", out var fid) ? fid.GetString() ?? "" : "";
                var dir = el.TryGetProperty("direction", out var d) ? d.GetString() ?? "ascending" : "ascending";
                if (field.Length > 0) yield return (field, dir == "descending");
            }
        }
    }

    /// <summary>Applies the smart search bar's filter values (component state) over the fetched
    /// rows, mirroring the Java defaults: strings by case-insensitive containment, bools/numbers
    /// by equality, enums as IN over the multi-select values (list, or comma-joined after a URL
    /// restore), and &lt;field&gt;_from/&lt;field&gt;_to range bounds for temporals and
    /// [RangeFilter] numerics. A filter counts as applied when its key is present and non-blank.</summary>
    private static bool MatchesFilters(object item, List<PropertyInfo> props, IReadOnlyDictionary<string, object?> state)
    {
        foreach (var p in props)
        {
            var key = Naming.CamelCase(p.Name);
            var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
            var value = Comparable(p.GetValue(item));

            var from = state.TryGetValue(key + "_from", out var rawFrom) ? StateString(rawFrom) : null;
            var to = state.TryGetValue(key + "_to", out var rawTo) ? StateString(rawTo) : null;
            if (!InRange(value, t, from, to)) return false;

            if (!state.TryGetValue(key, out var raw)) continue;
            if (t.IsEnum)
            {
                var wanted = MultiValues(raw);
                if (wanted.Count > 0 && !wanted.Contains(value?.ToString() ?? "")) return false;
                continue;
            }
            var text = StateString(raw);
            if (string.IsNullOrWhiteSpace(text)) continue;
            if (t == typeof(string))
            {
                if (!(value?.ToString() ?? "").Contains(text, StringComparison.OrdinalIgnoreCase)) return false;
            }
            else if (t == typeof(bool))
            {
                if (bool.TryParse(text, out var wanted) && !Equals(value, wanted)) return false;
            }
            else if (ReflectionMapper.IsNumeric(t))
            {
                if (decimal.TryParse(text, System.Globalization.NumberStyles.Any,
                        System.Globalization.CultureInfo.InvariantCulture, out var wanted)
                    && (value is null || Convert.ToDecimal(value) != wanted)) return false;
            }
            else if (!string.Equals(value?.ToString(), text, StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }
        }
        return true;
    }

    /// <summary>Range bounds compare at date granularity for temporals (the widget picks days)
    /// and as decimals for numerics; blank/unparseable bounds are ignored rather than fatal.</summary>
    private static bool InRange(object? value, Type t, string? from, string? to)
    {
        if (string.IsNullOrWhiteSpace(from) && string.IsNullOrWhiteSpace(to)) return true;
        if (value is null) return false;
        var invariant = System.Globalization.CultureInfo.InvariantCulture;
        if (ReflectionMapper.IsTemporal(t))
        {
            var day = value is DateOnly d ? d : DateOnly.FromDateTime((DateTime)value);
            if (!string.IsNullOrWhiteSpace(from) && DateOnly.TryParse(from, invariant, out var lower) && day < lower) return false;
            if (!string.IsNullOrWhiteSpace(to) && DateOnly.TryParse(to, invariant, out var upper) && day > upper) return false;
            return true;
        }
        if (ReflectionMapper.IsNumeric(t))
        {
            var v = Convert.ToDecimal(value);
            if (!string.IsNullOrWhiteSpace(from)
                && decimal.TryParse(from, System.Globalization.NumberStyles.Any, invariant, out var lower) && v < lower) return false;
            if (!string.IsNullOrWhiteSpace(to)
                && decimal.TryParse(to, System.Globalization.NumberStyles.Any, invariant, out var upper) && v > upper) return false;
        }
        return true;
    }

    // multi-select values arrive as an array from a live client and comma-joined after a URL restore
    private static List<string> MultiValues(object? raw) => raw switch
    {
        JsonElement { ValueKind: JsonValueKind.Array } el =>
            el.EnumerateArray()
                .Select(e => e.ValueKind == JsonValueKind.String ? e.GetString() ?? "" : e.GetRawText())
                .Where(v => v != "").ToList(),
        _ => (StateString(raw) ?? "")
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList(),
    };
}
