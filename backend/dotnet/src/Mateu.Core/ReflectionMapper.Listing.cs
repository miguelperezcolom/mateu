using System.ComponentModel.DataAnnotations;
using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

// Listings, CRUDs, capability listings and grid fields (Java: ListRouteResolver, PageListingBuilder, ListingColumnBuilder, GridColumnBuilder).
internal sealed partial class ReflectionMapper
{
    /// <summary>If <paramref name="type"/> derives from Crud&lt;T&gt;, returns T; else null.</summary>
    internal static Type? CrudElementType(Type type)
    {
        for (var t = type; t is not null; t = t.BaseType)
            if (t.IsGenericType && t.GetGenericTypeDefinition() == typeof(Crud<>))
                return t.GetGenericArguments()[0];
        return null;
    }

    /// <summary>If <paramref name="type"/> derives from Listing&lt;TFilters, TRow&gt;, returns
    /// (TFilters, TRow); else null.</summary>
    internal static (Type Filters, Type Row)? ListingTypes(Type type)
    {
        for (var t = type; t is not null; t = t.BaseType)
            if (t.IsGenericType && t.GetGenericTypeDefinition() == typeof(Listing<,>))
                return (t.GetGenericArguments()[0], t.GetGenericArguments()[1]);
        return null;
    }

    /// <summary>A declarative Listing view: a read-only searchable listing — columns from the Row
    /// type, the smart search bar from the Filters type (typed DateRange/NumberRange/ISet
    /// properties render range and multi-select widgets — the type is the developer's explicit
    /// ask, mirroring Java's PageListingBuilder.isTypedFilter).</summary>
    /// <summary>Whether the listing view acts as a selector dialog (implements ISelector).</summary>
    internal static bool IsSelector(Type viewType) =>
        viewType.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(ISelector<>));

    /// <summary>Whether an exporter writes a format (set by the SyncHandler from its exporters): Mateu
    /// ships no Excel / PDF engine, so a format nobody writes gets no button. Defaults to the
    /// built-in CSV writer only.</summary>
    internal Func<ExportFormat, bool> ExportOffered { get; set; } = format => format == ExportFormat.Csv;

    /// <summary>The export buttons of a listing that opted in (ICrudExports: CsvExportable /
    /// ExcelExportable / PdfExportable) and whose format an exporter writes, first in the toolbar in
    /// Java's order, plus their actions — any Listing exports in Java, not only a Crud
    /// (Listing.csvExportable &amp; co).</summary>
    /// <summary>The History button of an <see cref="IAuditable"/> view (its own
    /// <see cref="IAuditable.HistoryLabel"/>), or null.</summary>
    internal ButtonDto? HistoryButton(Type viewType, object? instance) =>
        typeof(IAuditable).IsAssignableFrom(viewType)
            ? new ButtonDto(T((instance as IAuditable)?.HistoryLabel ?? "History"), IAuditable.HistoryAction)
            : null;

    /// <summary>Java's FilterLayoutSelector: no filters or a light set (≤ 4u) inline, 6+ filters
    /// or a heavy set (&gt; 8u) in a drawer, else a popover. A filter weighs its WeightEstimator
    /// base, ×1.5 for a date range (two pickers) or a list box.</summary>
    internal static string FiltersLayoutOf(IReadOnlyList<FormFieldMetadataDto> filters)
    {
        if (filters.Count == 0) return "inline";
        var total = filters.Sum(FilterWeight);
        if (total <= 4.0) return "inline";
        if (filters.Count >= 6 || total > 8.0) return "drawer";
        return "popover";
    }

    private static double FilterWeight(FormFieldMetadataDto f)
    {
        var weight = f.Stereotype switch
        {
            "icon" => 1.0,
            "combobox" or "select" => 2.0,
            "link" => 2.5,
            "image" => 4.0,
            "html" or "richText" or "markdown" or "textarea" => 5.0,
            _ => f.DataType switch
            {
                "bool" or "boolean" => 1.0,
                "status" or "integer" => 1.5,
                "number" or "date" or "money" => 2.0,
                "dateTime" or "dateRange" => 2.5,
                _ => 3.0,
            },
        };
        return f.DataType == "dateRange" || f.Stereotype == "listBox" ? weight * 1.5 : weight;
    }

    private void AddExportButtons(object? listing, List<ButtonDto> toolbar, List<ActionDto> actions)
    {
        if (listing is not ICrudExports exports) return;
        var at = 0;
        foreach (var (on, format) in new[]
                 {
                     (exports.CsvExportable, ExportFormat.Csv),
                     (exports.ExcelExportable, ExportFormat.Excel),
                     (exports.PdfExportable, ExportFormat.Pdf),
                 })
        {
            if (!on || !ExportOffered(format)) continue;
            toolbar.Insert(at++, new ButtonDto(format.ButtonLabel(), format.ActionId()));
            actions.Add(new ActionDto(format.ActionId(), ValidationRequired: false));
        }
    }

    /// <summary>A reflected column whose row property carries [FieldType]: the catalogue type's
    /// attributes are its DEFAULTS — label (unless [Label]), data type, stereotype (unless the
    /// property declares one), width/autoWidth and the status tones — the same rule a YAML
    /// <c>fieldType:</c> reference follows. An unknown id is warned about and changes nothing.</summary>
    private static GridColumnDto WithFieldType(GridColumnDto column, Type row)
    {
        var p = row.GetProperties().FirstOrDefault(x => Naming.CamelCase(x.Name) == column.Metadata.Id);
        if (p?.Find<FieldTypeAttribute>() is not { } declared) return column;
        if (MateuCatalogs.FieldTypes.Get(declared.Id) is not { } type)
        {
            FieldTypeResolver.Apply(new Dictionary<object, object> { [FieldTypeResolver.Key] = declared.Id, ["id"] = column.Metadata.Id },
                MateuCatalogs.FieldTypes, KnownUnknownTypes);
            return column;
        }
        var m = column.Metadata;
        var ownStereotype = ColumnStereotypeOf(p);
        return column with
        {
            Metadata = m with
            {
                Label = p.Find<LabelAttribute>() is null && !string.IsNullOrWhiteSpace(type.Label) ? type.Label : m.Label,
                DataType = string.IsNullOrWhiteSpace(type.DataType) ? m.DataType : type.DataType,
                Stereotype = ownStereotype is null && !string.IsNullOrWhiteSpace(type.Stereotype) ? type.Stereotype : m.Stereotype,
                Width = m.Width ?? (string.IsNullOrWhiteSpace(type.Width) ? null : type.Width),
                AutoWidth = type.AutoWidth ?? m.AutoWidth,
                Tones = type.Tones is { Count: > 0 } tones ? tones : m.Tones,
            },
        };
    }

    /// <summary>The [FieldType] ids already warned about as unknown (once per process).</summary>
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, bool> KnownUnknownTypes = new();

    /// <summary>The page size a listing's metadata carries: its declared default
    /// (<see cref="DeclaredPageSize"/>), else the renderer's 10.</summary>
    private static int PageSizeOf(Type viewType, object? instance) =>
        DeclaredPageSize(viewType, instance) is > 0 and var declared ? declared : 10;

    /// <summary>The DEFAULT page size a listing declares: its IPageSizeSupplier answer (when above
    /// 0), else its class's [PageSize], else 0 — none declared (Java's PageSizeSupplier.of).</summary>
    internal static int DeclaredPageSize(Type viewType, object? instance)
    {
        if (instance is IPageSizeSupplier supplier && supplier.PageSize() is > 0 and var supplied) return supplied;
        return viewType.Find<PageSizeAttribute>() is { Value: > 0 } declared ? declared.Value : 0;
    }

    /// <summary>A multi-valued field's selector (Java's PageListingBuilder): its rows can be checked, and «Add
    /// selected» writes them all.</summary>
    internal static ServerSideComponentDto WithAddSelected(ServerSideComponentDto component)
    {
        ComponentDto WithButton(ComponentDto node) => node is not ClientSideComponentDto client
            ? node
            : client.Metadata is CrudMetadataDto crud
                ? client with
                {
                    Metadata = crud with
                    {
                        RowsSelectionEnabled = true,
                        Toolbar = [.. crud.Toolbar, new ButtonDto("Add selected", SearchableSelection.AddSelected) { ButtonStyle = "primary" }],
                    },
                }
                : client with { Children = client.Children.Select(WithButton).ToList() };

        return component with
        {
            Children = component.Children.Select(WithButton).ToList(),
            Actions = [.. component.Actions, new ActionDto(SearchableSelection.AddSelected, ValidationRequired: false, RowsSelectedRequired: true)],
        };
    }

    internal ServerSideComponentDto MapListing(Type viewType, Type filters, Type row, string route)
    {
        var title = viewType.Find<TitleAttribute>()?.Value ?? Naming.Humanize(viewType.Name);
        var instance = Activator.CreateInstance(viewType);
        // A SmartSearchPage is search-first: its optional PageSubtitle rides as an intro text over
        // the crud, and the page starts EMPTY — no OnLoad→search preload trigger (mirrors Java's
        // SmartSearchPage archetype).
        var smartSearch = instance as ISmartSearchPage;
        // A self-referential children list makes rows hierarchical (GridLayout "tree"); it rides
        // inside the row dicts, never as a column.
        var columns = FrozenAtTheirEdges(EditableProperties(row)
            .Where(p => GridRowType(p) is null && Visible(p) && !HiddenColumn(p)))
            .Select(p => new GridColumnDto(new GridColumnMetaDto(
                Naming.CamelCase(p.Name),
                p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name))
            {
                DataType = ListingColumnDataType(p),
                Aggregate = AggregateOf(p),
                Stereotype = ColumnStereotypeOf(p),
                CaptionPath = CaptionPathOf(p),
                LeadingPath = LeadingPathOf(p),
                TooltipPath = TooltipPathOf(p),
                ValueLabels = ValueLabelsOf(p),
                // [IconFor] / [ToneWhen]: icons by value, cell tones by rule (Java's ListingColumnBuilder)
                Icons = IconsOf(p),
                ToneWhen = ToneRulesOf(p),
                // a [Lookup] column draws its label (the row's <field>-label), the id stays the value
                LabelPath = p.Find<LookupAttribute>() != null ? Naming.CamelCase(p.Name) + "-label" : null,
            }))
            .Select(c => AsListingColumn(WithFieldType(c, row), row))
            .ToList();
        // HeroSearch<TFilters,TRow> is Java's HeroSearch<Filters, Row>: a PLAIN listing (no
        // interaction capability), so it advertises a non-validating search and the open row/view
        // wildcards, its title is the page's (none on the listing) and its filters lay out inline.
        var hero = instance as IHeroSearch;
        var actions = hero is null
            ? new List<ActionDto> { new("search") }
            :
            [
                new("search", ValidationRequired: false),
                new("action-on-row-*", ValidationRequired: false),
                new("action-on-view-*", ValidationRequired: false),
            ];
        var toolbar = new List<ButtonDto>();
        AddExportButtons(instance, toolbar, actions);
        UploadImport.AddTo(viewType, toolbar, actions, 0, T);
        if (IsSelector(viewType))
        {
            // The rows of a selector dialog show a Select button (the frontend keys on the
            // "select" action column) and clicking dispatches action-on-row-select.
            columns.Add(new GridColumnDto(new GridColumnMetaDto("select", "Select")
            {
                DataType = "action",
                Stereotype = "button",
            }));
            actions.Add(new ActionDto("action-on-row-select", ValidationRequired: false));
        }
        // [GroupAction] methods become buttons on the [GroupBy] group header rows, dispatched as
        // row actions carrying the group value in _groupValue (Java: PageListingBuilder).
        var groupActions = GroupActionButtons(viewType);
        foreach (var button in groupActions)
            actions.Add(new ActionDto("action-on-row-" + button.ActionId, ValidationRequired: false));
        var gridLayout = viewType.GetMethod("GridLayout")!
            .Invoke(instance, []) as string ?? "auto";
        var gridLayouts = GridLayoutsOf(viewType, instance);
        var crud = Client(new CrudMetadataDto(hero is null ? RoutedTabs.DedupeTitle(title) : null, columns, toolbar)
        {
            CanEdit = false,
            // [PageSize] / IPageSizeSupplier: the listing's DEFAULT page size
            PageSize = PageSizeOf(viewType, instance),
            FiltersLayout = hero is null ? "auto" : "inline",
            Filters = MapListingFilters(filters),
            GridLayout = GridLayouts.DefaultOf(gridLayout, gridLayouts),
            GridLayouts = GridLayouts.Offered(gridLayout, gridLayouts),
            GroupBy = GroupByOf(row),
            // [ToneWhen] on the row class, [GroupBy(Display = Span)], [Summary(Position)] (3.0.23)
            RowToneWhen = ToneRulesOf(row),
            GroupDisplay = GroupDisplayOf(row),
            GroupColumns = GroupColumnsOf(row),
            SummaryPosition = SummaryPositionOf(row),
            GroupActions = groupActions,
            RowStatusField = RowStatusFieldOf(row),
            DragType = DragTypeOf(viewType),
            BulkBar = viewType.Find<BulkBarAttribute>() != null,
            InfiniteScrolling = viewType.Find<InfiniteScrollingAttribute>() != null,
            // [Compact] on the crud/listing: dense rows (Java: Listing.compact)
            Compact = viewType.Find<CompactAttribute>() != null,
            // [RestListing]: rows fetched client-side from an arbitrary REST endpoint.
            RowsSource = RestListingOf(viewType),
            // SmartSearchPage.PreSearchContent: shown in place of the results until the first
            // search (the Redwood smart-filter-search dashboard slot); null when none.
            PreSearch = smartSearch?.PreSearchContent() is { } preSearch
                ? [ComponentMapper.Map(preSearch)]
                : null,
            // A listing fills the space its parent leaves and scrolls internally (coherence-plan #8).
        }, "crud", []) with { Sizing = "fill", Style = ListingBoxStyle };
        var pageChildren = new List<ComponentDto>();
        // HeroSearch<TFilters,TRow>: the centered hero over the listing (as on the crud one)
        if (hero is not null)
            pageChildren.Add(Client(new HeroSectionMetadataDto(
                hero.HeroTitle(), hero.HeroSubtitle(), hero.HeroImage(), null, true), "hero", []));
        if (smartSearch?.PageSubtitle() is { } subtitle)
            pageChildren.Add(Client(new TextMetadataDto(subtitle), "page-subtitle", []));
        pageChildren.Add(crud);
        // [Compact]: the page carries the high-density preset + --mateu-compact:1, as a [Compact] view
        var page = hero is not null
            // Java's HeroSearch is a ComponentTreeSupplier: hero + listing in a full-width
            // STRETCH vertical layout, no page frame
            ? Client(new VerticalLayoutMetadataDto
                {
                    Spacing = true, HorizontalAlignment = "STRETCH", FullWidth = true,
                }, null, pageChildren)
            : Client(new PageMetadataDto(null, null, null, [], []), null, pageChildren)
                with { Style = viewType.Find<CompactAttribute>() != null ? CompactStyle : null };
        // A smart-search page starts EMPTY (the user searches); plain listings preload their rows.
        var triggers = ListingTriggers(viewType, smartSearch is null && hero is null);
        return new ServerSideComponentDto(
            Guid.NewGuid().ToString(), viewType.FullName!, hero is null ? route : "_empty", [page],
            new Dictionary<string, object?>(), actions, triggers, null, null, null)
        {
            PageWidth = PageWidthOf(viewType, instance),
            PageType = PageTypeOf(viewType),
        };
    }

    internal static Type? EnumSetElementType(PropertyInfo p)
    {
        var t = p.PropertyType;
        if (!t.IsGenericType) return null;
        var def = t.GetGenericTypeDefinition();
        if (def != typeof(ISet<>) && def != typeof(HashSet<>)) return null;
        var arg = t.GetGenericArguments()[0];
        return arg.IsEnum ? arg : null;
    }

    private List<FormFieldMetadataDto> MapListingFilters(Type filters) => WithMainFilters(filters,
        EditableProperties(filters)
            .Where(ReadableValues.MayRead) // an [EyesOnly] filter the caller may not read is not offered
            .Select(p =>
            {
                var label = p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name);
                var id = Naming.CamelCase(p.Name);
                var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
                if (t == typeof(DateRange))
                    return new FormFieldMetadataDto(id, "date", label) { Stereotype = "dateRange", OptionsColumns = 0 };
                if (t == typeof(NumberRange))
                    return new FormFieldMetadataDto(id, "number", label) { Stereotype = "numberRange", OptionsColumns = 0 };
                if (EnumSetElementType(p) is { } el)
                    return new FormFieldMetadataDto(id, "string", label)
                    {
                        Stereotype = "multiSelect",
                        Options = Enum.GetNames(el).Select(n => new OptionDto(n, T(EnumLabel(el, n)))).ToList(),
                        OptionsColumns = 0,
                    };
                if (t.IsEnum)
                    return new FormFieldMetadataDto(id, "string", label)
                    {
                        Stereotype = "select",
                        Options = Enum.GetNames(t).Select(n => new OptionDto(n, T(EnumLabel(t, n)))).ToList(),
                        OptionsColumns = 0,
                    };
                // a filter lays out no options grid: Java sends no optionsColumns for one
                return new FormFieldMetadataDto(id, InferDataType(t, p), label) { OptionsColumns = 0 };
            })
            .ToList());

    /// <summary>W-V-TABLE-ID: a listing whose rows open by click leaves its TECHNICAL id out of the
    /// columns — the row is the link now, and a generated id tells the user nothing. The id is the
    /// DECLARED one (<c>[Id]</c>, else <c>Id</c>), whatever its type; a <c>[Label]</c> on it keeps it
    /// (a business code the developer named), and the only column always stays. The row data keeps
    /// the id. Same rule as Java's <c>TechnicalIdColumn</c> and Python's <c>without_technical_id</c>.</summary>
    /// <summary>Each [Frozen] column moved to its edge (Java's ListingColumnBuilder.frozenAtTheirEdges):
    /// the start-frozen columns first, then the rest, then the end-frozen ones — each group in
    /// declaration order. A grid only freezes from its edges: a frozen column left in the middle of
    /// the row would overlap its neighbours.</summary>
    internal static List<PropertyInfo> FrozenAtTheirEdges(IEnumerable<PropertyInfo> properties)
    {
        var all = properties.ToList();
        if (all.All(p => p.Find<FrozenAttribute>() is null)) return all;
        FrozenEdge? EdgeOf(PropertyInfo p) => p.Find<FrozenAttribute>()?.Edge;
        return all.Where(p => EdgeOf(p) == FrozenEdge.Start)
            .Concat(all.Where(p => EdgeOf(p) is null))
            .Concat(all.Where(p => EdgeOf(p) == FrozenEdge.End))
            .ToList();
    }

    internal static List<PropertyInfo> WithoutTechnicalId(
        IEnumerable<PropertyInfo> properties, Type rowType, bool rowsClickable)
    {
        var list = properties.ToList();
        if (!rowsClickable || list.Count < 2) return list;
        var id = EntityIds.PropertyOf(rowType);
        if (id is null || id.GetCustomAttribute<LabelAttribute>(inherit: true) is not null) return list;
        list.RemoveAll(p => p.Name == id.Name);
        return list;
    }

    private ServerSideComponentDto MapCrud(Type viewType, Type element, string route, object? instance = null)
    {
        var crud = instance ?? Activator.CreateInstance(viewType);
        // HeroSearch: a centered hero header over the listing, results as cards, no auto-search.
        var hero = crud as IHeroSearch;
        var title = viewType.Find<TitleAttribute>()?.Value ?? Naming.Humanize(viewType.Name);
        // The crud's capability hooks (Crud<T>.CanView & co, default true): per-crud restrictions
        // remove the matching chrome — no New without CanCreate, no selection/Delete without
        // CanDelete, no clickable rows without CanView/CanEdit (mirrors Java's Crud switches).
        bool Hook(string name) => viewType.GetProperty(name)?.GetValue(crud) as bool? ?? true;
        bool Hook0(string name) => viewType.GetProperty(name)?.GetValue(crud) as bool? ?? false;
        // A crud that opens, edits or deletes records must know which property identifies them:
        // refuse at render time with the fix, instead of null ids and broken edits later.
        if (Hook("CanView") || Hook("CanEdit") || Hook("CanDelete")) EntityIds.Require(element);
        var canView = Hook("CanView");
        var canEdit = Hook("CanEdit");
        var canCreate = Hook("CanCreate");
        var canDelete = Hook("CanDelete");
        var rowsClickable = canView || canEdit;
        // Crud.Display (CrudDisplay): New/Delete On|Off|Disabled on top of the capability hooks —
        // Off removes the button, Disabled shows it inert (mirrors Java's ListRouteResolver).
        var display = (crud as ICrudAffordances)?.Display ?? CrudDisplay.Defaults;
        // Class-level [InlineEditing]: every data column is edited in place, except the ones an
        // edit never takes from the client (EditableInARow); each committed cell dispatches the
        // crud's update-row action (Java parity).
        var inlineEditing = viewType.Find<InlineEditingAttribute>() != null;
        var columns = FrozenAtTheirEdges(WithoutTechnicalId(EditableProperties(element).Where(p => Visible(p) && !HiddenColumn(p)), element, rowsClickable))
            .Select((p, index) =>
            {
                var editable = inlineEditing && EditableInARow(p, element);
                return new GridColumnDto(new GridColumnMetaDto(
                    Naming.CamelCase(p.Name),
                    p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name))
                {
                    // a LISTING column keeps the number-ness of its field so the renderers
                    // right-align it (Java: ColumnTypeMapper.getDataTypeForListingColumn)
                    DataType = ListingColumnDataType(p),
                    Editable = editable,
                    EditorType = editable ? EditorTypeOf(p) : null,
                    EditorOptions = editable ? EditorOptionsOf(p) : null,
                    Aggregate = AggregateOf(p),
                    Stereotype = ColumnStereotypeOf(p),
                    CaptionPath = CaptionPathOf(p),
                    LeadingPath = LeadingPathOf(p),
                    TooltipPath = TooltipPathOf(p),
                    ValueLabels = ValueLabelsOf(p),
                    // [IconFor] / [ToneWhen]: icons by value, cell tones by rule (Java's ListingColumnBuilder)
                    Icons = IconsOf(p),
                    ToneWhen = ToneRulesOf(p),
                // a [Lookup] column draws its label (the row's <field>-label), the id stays the value
                LabelPath = p.Find<LookupAttribute>() != null ? Naming.CamelCase(p.Name) + "-label" : null,
                    // The first column is the row-open affordance (mirrors the Java crud wire).
                    ActionId = rowsClickable && index == 0 ? "view" : null,
                });
            })
            .Select(c => AsListingColumn(WithFieldType(c, element), element))
            .ToList();
        var toolbar = new List<ButtonDto>();
        // a search is a read: it validates nothing (Java's CrudActionsBuilder)
        var actions = new List<ActionDto> { new("search", ValidationRequired: false) };
        if (canCreate && display.Create.Shown())
        {
            toolbar.Add(new ButtonDto("New", "new") { Disabled = !display.Create.Enabled() });
            actions.Add(new ActionDto("new", ValidationRequired: false));
        }
        // Export the listing (Crud.CsvExportable / ExcelExportable / PdfExportable): the whole
        // filtered set as a download, buttons first in the toolbar in Java's order (mirrors
        // ListRouteResolver; a button only when an IListingExporter writes the format).
        var exports = new (string Hook, ExportFormat Format)[]
        {
            ("CsvExportable", ExportFormat.Csv),
            ("ExcelExportable", ExportFormat.Excel),
            ("PdfExportable", ExportFormat.Pdf),
        };
        var exportAt = 0;
        foreach (var (hook, format) in exports)
        {
            if (!Hook0(hook) || !ExportOffered(format)) continue;
            toolbar.Insert(exportAt++, new ButtonDto(format.ButtonLabel(), format.ActionId()));
            actions.Add(new ActionDto(format.ActionId(), ValidationRequired: false));
        }
        // IAuditable: History, ahead of the exports (Java's ListRouteResolver + CrudActionsBuilder)
        if (HistoryButton(viewType, instance) is { } crudHistory)
        {
            toolbar.Insert(0, crudHistory);
            actions.Add(new ActionDto(IAuditable.HistoryAction, ValidationRequired: false));
        }
        // IUploadEnabled: Import, ahead of History (Java's ListRouteResolver)
        UploadImport.AddTo(viewType, toolbar, actions, 0, T);
        if (canDelete && display.Delete.Shown())
        {
            toolbar.Add(new ButtonDto("Delete", "delete") { Disabled = !display.Delete.Enabled(), Color = "error" });
            // the client asks for confirmation and needs a selection (Java's CrudActionsBuilder) —
            // unless the crud can undo it (IRestorable): then its toast offers Undo instead
            var restorable = SyncHandler.RestorableOf(viewType) is not null;
            actions.Add(new ActionDto("delete", ValidationRequired: false,
                ConfirmationRequired: !restorable, RowsSelectedRequired: true));
            if (restorable) actions.Add(new ActionDto(IRestorable<string>.RestoreAction, ValidationRequired: false));
        }
        if (rowsClickable) actions.Add(new ActionDto("view", ValidationRequired: false));
        if (inlineEditing) actions.Add(new ActionDto("update-row"));
        // [ListToolbarButton] methods: BULK list actions — listing toolbar buttons dispatching
        // action-on-row-<method> over the grid's selected rows, LEADING the toolbar (Java's
        // Crud.addButtonsToList + CrudActionsBuilder, run before the built-in buttons).
        var (bulkButtons, bulkActions) = BulkToolbar(viewType, "action-on-row-");
        toolbar.InsertRange(0, bulkButtons);
        actions.AddRange(bulkActions);
        var crudGridLayout = viewType.GetMethod("GridLayout", Type.EmptyTypes)?.Invoke(crud, []) as string ?? "auto";
        var crudGridLayouts = GridLayoutsOf(viewType, crud);
        // what the crud says over its rows (subtitle, banners): its title goes up with them
        var island = RoutedTabs.HidesListingTitle();
        var subtitle = island ? null : crud is ISubtitleSupplier subtitled
            ? OptT(subtitled.Subtitle()) : OptT(viewType.Find<SubtitleAttribute>()?.Value);
        var banners = island ? [] : Banners(viewType, crud!);
        var titleOnPage = !string.IsNullOrWhiteSpace(subtitle) || banners.Count > 0;
        // a sub-resource island's listing draws no title: the host draws it above the island
        var crudComponent = Client(new CrudMetadataDto(island || titleOnPage ? null : RoutedTabs.DedupeTitle(title),
            columns, toolbar)
        {
            Filters = MapCrudFilters(element),
            CrudlType = hero is not null ? "cards" : "table",
            GroupBy = GroupByOf(element),
            // [ToneWhen] on the row class, [GroupBy(Display = Span)], [Summary(Position)] (3.0.23)
            RowToneWhen = ToneRulesOf(element),
            GroupDisplay = GroupDisplayOf(element),
            GroupColumns = GroupColumnsOf(element),
            SummaryPosition = SummaryPositionOf(element),
            RowStatusField = RowStatusFieldOf(element),
            DragType = DragTypeOf(viewType),
            // [Compact] on the crud/listing: dense rows (Java: Listing.compact)
            Compact = viewType.Find<CompactAttribute>() != null,
            RowsSelectionEnabled = canDelete,
            BulkBar = viewType.Find<BulkBarAttribute>() != null,
            InfiniteScrolling = viewType.Find<InfiniteScrollingAttribute>() != null,
            // [PageSize] / IPageSizeSupplier: the listing's DEFAULT page size
            PageSize = PageSizeOf(viewType, crud),
            // Crud.GridLayouts(): the layouts the user may switch between (Java's Crud.gridLayouts)
            GridLayout = GridLayouts.DefaultOf(crudGridLayout, crudGridLayouts),
            GridLayouts = GridLayouts.Offered(crudGridLayout, crudGridLayouts),
        }, "crud", []) with { Sizing = "fill", Style = ListingBoxStyle };
        var pageChildren = new List<ComponentDto>();
        if (hero is not null)
            pageChildren.Add(Client(new HeroSectionMetadataDto(
                hero.HeroTitle(), hero.HeroSubtitle(), hero.HeroImage(), null, true), null, []));
        pageChildren.Add(crudComponent);
        // [Compact]: the page carries the high-density preset + --mateu-compact:1, as a [Compact] view
        var page = Client(new PageMetadataDto(titleOnPage ? RoutedTabs.DedupeTitle(title) : null, null, subtitle, [], [])
            { Banners = banners }, null, pageChildren)
            with { Style = viewType.Find<CompactAttribute>() != null ? CompactStyle : CrudFullWidthStyle };
        // A hero-search page starts EMPTY (the user searches); plain cruds preload their rows.
        var triggers = ListingTriggers(viewType, hero is null);
        return new ServerSideComponentDto(
            Guid.NewGuid().ToString(), viewType.FullName!, route, [page],
            new Dictionary<string, object?>(), actions, triggers, null, null, null)
        {
            Style = CrudFullWidthStyle,
            PageWidth = PageWidthOf(viewType, instance),
            PageType = PageTypeOf(viewType),
        };
    }

    /// <summary>A capability listing (IListing + declared capabilities): the listing table with
    /// ONLY the chrome its declared capabilities ask for — the search box when ISearchable, the
    /// filter bar when IFilterable, clickable rows when INavigable/IEditable, New when ICreatable,
    /// selection + Delete when IDeletable; a bare listing is just the table (mirrors Java's
    /// CapabilityCrud + CapabilityListingSyncTest contract).</summary>
    /// <summary>Said once per class: what a page draws and a list with records does not.</summary>
    private static void WarnOfWhatIsNotDrawn(Type type)
    {
        if (!CapabilityProfile.WarnedAbout.TryAdd(type, true)) return;
        var log = MateuLogging.For("Mateu.Crud");
        foreach (var m in type.GetMethods(BindingFlags.Public | BindingFlags.Instance))
            if (m.Find<ButtonAttribute>() is not null && m.Find<ToolbarAttribute>() is null
                && m.Find<ListToolbarButtonAttribute>() is null && m.Find<ViewToolbarButtonAttribute>() is null)
                log.LogWarning("{Type}.{Method} is a [Button] and a listing with capabilities draws none: use [Toolbar],"
                               + " or [ListToolbarButton] when it works on the selected rows", type.FullName, m.Name);
        foreach (var p in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
            if (p.Find<HeaderBadgeAttribute>() is not null)
                log.LogWarning("{Type}.{Property} is a [HeaderBadge] and a listing with capabilities draws none: use [Kpi],"
                               + " or implement ISubtitleSupplier", type.FullName, p.Name);
    }

    internal ServerSideComponentDto MapCapabilityListing(CapabilityProfile profile, string route)
    {
        var viewType = profile.ListingType;
        var title = T(viewType.Find<TitleAttribute>()?.Value ?? Naming.Humanize(viewType.Name));
        var instance = Activator.CreateInstance(viewType);
        var rowsClickable = profile.CanView || profile.CanEdit;
        // Java promotes a listing declaring an INTERACTION capability to a crud (CapabilityCrud):
        // the title rides on the listing and the page is the crud's full-width page. A listing
        // declaring none stays a plain listing page: the title is the PAGE's, the filters lay out
        // inline and it is not routed through a crud (route "_empty").
        var bridged = profile.CanView || profile.CanEdit || profile.CanCreate || profile.CanDelete;
        // what the listing says over its rows: its own title, subtitle and banners (an island's
        // host draws its header itself)
        if (instance is ITitleSupplier titled) title = T(titled.Title() ?? "");
        var island = RoutedTabs.HidesListingTitle();
        var subtitle = island ? null : instance is ISubtitleSupplier subtitled
            ? OptT(subtitled.Subtitle()) : OptT(viewType.Find<SubtitleAttribute>()?.Value);
        var banners = island ? [] : Banners(viewType, instance!);
        var kpis = island ? [] : Kpis(viewType, instance!);
        // a crud's title goes up with them (a subtitle reads under its title)
        var titleOnPage = bridged && (!string.IsNullOrWhiteSpace(subtitle) || banners.Count > 0 || kpis.Count > 0);
        var columns = FrozenAtTheirEdges(WithoutTechnicalId(
                EditableProperties(profile.RowType).Where(p => GridRowType(p) is null && Visible(p) && !HiddenColumn(p)),
                profile.RowType, rowsClickable))
            .Select((p, index) => new GridColumnDto(new GridColumnMetaDto(
                Naming.CamelCase(p.Name),
                p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name))
            {
                DataType = ListingColumnDataType(p),
                Aggregate = AggregateOf(p),
                Stereotype = ColumnStereotypeOf(p),
                CaptionPath = CaptionPathOf(p),
                LeadingPath = LeadingPathOf(p),
                TooltipPath = TooltipPathOf(p),
                ValueLabels = ValueLabelsOf(p),
                // [IconFor] / [ToneWhen]: icons by value, cell tones by rule (Java's ListingColumnBuilder)
                Icons = IconsOf(p),
                ToneWhen = ToneRulesOf(p),
                // a [Lookup] column draws its label (the row's <field>-label), the id stays the value
                LabelPath = p.Find<LookupAttribute>() != null ? Naming.CamelCase(p.Name) + "-label" : null,
                // Rows open through their first column: the read-only detail when navigable, the
                // edit drawer when editable-without-navigable (both dispatch "view").
                ActionId = rowsClickable && index == 0 ? "view" : null,
            }))
            .Select(c => AsListingColumn(WithFieldType(c, profile.RowType), profile.RowType))
            .ToList();
        var toolbar = new List<ButtonDto>();
        var actions = new List<ActionDto> { new("search", ValidationRequired: false) };
        if (!bridged)
        {
            // what a plain Java listing advertises: its search and the row/view action wildcards
            actions.Add(new ActionDto("action-on-row-*", ValidationRequired: false));
            actions.Add(new ActionDto("action-on-view-*", ValidationRequired: false));
        }
        AddExportButtons(instance, toolbar, actions);
        if (rowsClickable) actions.Add(new ActionDto("view", ValidationRequired: false));
        if (profile.CanCreate)
        {
            toolbar.Add(new ButtonDto("New", "new"));
            actions.Add(new ActionDto("new"));
            actions.Add(new ActionDto("create"));
            actions.Add(new ActionDto("cancel-new", ValidationRequired: false));
        }
        if (profile.CanDelete)
        {
            toolbar.Add(new ButtonDto("Delete", "delete") { Color = "error" });
            var restorable = SyncHandler.RestorableOf(viewType) is not null;
            actions.Add(new ActionDto("delete", ValidationRequired: false,
                ConfirmationRequired: !restorable, RowsSelectedRequired: true));
            if (restorable) actions.Add(new ActionDto(IRestorable<string>.RestoreAction, ValidationRequired: false));
        }
        if (profile.CanEdit)
        {
            actions.Add(new ActionDto("edit", ValidationRequired: false));
            actions.Add(new ActionDto("save"));
            actions.Add(new ActionDto("cancel-edit", ValidationRequired: false));
        }
        if (profile.CanView) actions.Add(new ActionDto("cancel-view", ValidationRequired: false));
        // [ListToolbarButton] bulk methods declared on the listing itself (the behaviour source),
        // LEADING the toolbar. A bridged listing (a CRUD) reaches them as action-on-row-<method>
        // (Java's CapabilityCrud → Crud.addButtonsToList); a plain one by
        // the method's own name, right after search (Java's Listing.actions + PageListingBuilder).
        var (bulkButtons, bulkActions) = BulkToolbar(viewType, bridged ? "action-on-row-" : "");
        // what a listing with capabilities declares is sent up to it
        toolbar.InsertRange(0, bulkButtons);
        actions.InsertRange(1, bulkActions);
        // IAuditable: the History button (Java's PageListingBuilder / CrudActionsBuilder) — on the
        // listing's toolbar and, on a plain listing, beside the title
        var pageToolbar = bulkButtons.ToList();
        // the listing's own [Toolbar] methods (Java's @Toolbar): page buttons, run by their name. With
        // capabilities they follow its list buttons in the listing's toolbar, as Java draws them
        var ownAt = bulkButtons.Count;
        foreach (var m in viewType.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
                     .InDeclarationOrder()
                     .Where(m => m.Find<ToolbarAttribute>() is not null && m.Find<ListToolbarButtonAttribute>() is null
                                 && Offers(m, instance) && !(bridged && instance is IToolbarSupplier))
                     .OrderBy(m => m.Find<ToolbarAttribute>()!.Order))
        {
            var button = MapToolbarButton(m);
            // a listing with capabilities runs it as it runs its list buttons
            if (bridged) button = button with { ActionId = "action-on-row-" + button.ActionId };
            toolbar.Insert(bridged ? ownAt++ : toolbar.Count, button);
            pageToolbar.Add(button);
            if (actions.All(a => a.Id != button.ActionId))
                actions.Add(new ActionDto(button.ActionId, ValidationRequired: false)
                    { Shortcut = button.Shortcut });
        }
        if (bridged)
        {
            if (instance is IToolbarSupplier supplied)
                // what it supplies wins over its [Toolbar] methods; a button naming a method of it runs it
                foreach (var button in (supplied.Toolbar() ?? []).Select(ComponentMapper.FormButton)
                             .Select(b => SuppliedRecordMethod(instance, b.ActionId) is not null
                                 ? b with { ActionId = "action-on-row-" + b.ActionId } : b))
                {
                    toolbar.Insert(ownAt++, button);
                    pageToolbar.Add(button);
                    if (actions.All(a => a.Id != button.ActionId))
                        actions.Add(new ActionDto(button.ActionId, ValidationRequired: false));
                }
            foreach (var m in viewType.GetMethods(BindingFlags.Public | BindingFlags.Instance).InDeclarationOrder())
            {
                var name = Naming.CamelCase(m.Name);
                if (SyncHandler.OwnActionMethod(viewType, name) == m && actions.All(a => a.Id != name))
                    actions.Add(new ActionDto(name, ValidationRequired: false)
                        { Shortcut = m.Find<ShortcutAttribute>()?.Keys });
            }
            WarnOfWhatIsNotDrawn(viewType);
        }
        // IUploadEnabled: Import (Java's PageListingBuilder), ahead of History
        if (UploadImport.AddTo(viewType, toolbar, actions, toolbar.Count, T) is { } upload) pageToolbar.Add(upload);
        if (HistoryButton(viewType, instance) is { } history)
        {
            toolbar.Add(history);
            pageToolbar.Add(history);
            actions.Add(new ActionDto(IAuditable.HistoryAction, ValidationRequired: false));
        }
        var listingTriggers = ListingTriggers(viewType, true);
        // an action of its own that changed the rows searches them again
        if (bridged) listingTriggers.Add(new CustomTriggerDto(SyncHandler.ListingChangedEvent, "search") { Source = "DOCUMENT" });
        List<FormFieldMetadataDto> listingFilters = profile.FiltersType is { } filtersType ? MapListingFilters(filtersType) : [];
        var gridLayout = viewType.GetMethod("GridLayout", Type.EmptyTypes)?.Invoke(instance, []) as string ?? "auto";
        var gridLayouts = GridLayoutsOf(viewType, instance);
        var crud = Client(new CrudMetadataDto(bridged && !titleOnPage ? RoutedTabs.DedupeTitle(title) : null, columns, toolbar)
        {
            Searchable = profile.Searchable,
            FiltersLayout = bridged ? "auto" : FiltersLayoutOf(listingFilters),
            Filters = listingFilters,
            GridLayout = GridLayouts.DefaultOf(gridLayout, gridLayouts),
            GridLayouts = GridLayouts.Offered(gridLayout, gridLayouts),
            GroupBy = GroupByOf(profile.RowType),
            // [ToneWhen] on the row class, [GroupBy(Display = Span)], [Summary(Position)] (3.0.23)
            RowToneWhen = ToneRulesOf(profile.RowType),
            GroupDisplay = GroupDisplayOf(profile.RowType),
            GroupColumns = GroupColumnsOf(profile.RowType),
            SummaryPosition = SummaryPositionOf(profile.RowType),
            RowStatusField = RowStatusFieldOf(profile.RowType),
            DragType = DragTypeOf(viewType),
            // [Compact] on the crud/listing: dense rows (Java: Listing.compact)
            Compact = viewType.Find<CompactAttribute>() != null,
            // a bulk button works on the checked rows: it brings the boxes
            RowsSelectionEnabled = profile.CanDelete || bulkActions.Any(a => a.RowsSelectedRequired),
            BulkBar = viewType.Find<BulkBarAttribute>() != null,
            InfiniteScrolling = viewType.Find<InfiniteScrollingAttribute>() != null,
            // [PageSize] / IPageSizeSupplier: the listing's DEFAULT page size
            PageSize = PageSizeOf(viewType, instance),
        }, "crud", []) with { Sizing = "fill", Style = ListingBoxStyle };
        var compact = viewType.Find<CompactAttribute>() != null;
        var page = bridged
            ? Client(new PageMetadataDto(titleOnPage ? RoutedTabs.DedupeTitle(title) : null, null, subtitle, [], [])
                { Banners = banners, Kpis = kpis }, null, [crud])
                with { Style = compact ? CompactStyle : CrudFullWidthStyle }
            // the page header shows the title and the listing's bulk buttons on one line (Java's
            // ReflectionPageMapper.listingPageToolbar)
            : Client(new PageMetadataDto(title, T(Naming.Humanize(viewType.Name)), null, pageToolbar, [])
                { PageType = PageTypeOf(viewType), Subtitle = subtitle, Banners = banners, Kpis = kpis }, null, [crud])
                with { Style = compact ? CompactStyle : null };
        return new ServerSideComponentDto(
            Guid.NewGuid().ToString(), viewType.FullName!, bridged ? route : "_empty", [page],
            new Dictionary<string, object?>(), actions,
            listingTriggers, null, null, null)
        {
            Style = bridged ? CrudFullWidthStyle : null,
            PageWidth = PageWidthOf(viewType, instance),
            PageType = PageTypeOf(viewType),
        };
    }

    /// <summary>A capability listing's detail/edit/create form: the reflected form of the type
    /// the capability method returned, under the listing's title, with a caller-supplied toolbar
    /// (only the buttons the declared capabilities allow).</summary>
    internal ServerSideComponentDto MapCapabilityForm(
        Type listingType, Type formType, object entity, bool readOnly,
        IReadOnlyList<ButtonDto> toolbar, string route, bool recordButtons = false, bool canEdit = false)
    {
        // named after the RECORD, like Java's EditableView/CrudFormComponentBuilder (getTitle(entity))
        var title = TitleOf(formType, entity);
        var own = recordButtons ? RecordButtons(entity, canEdit) : (Toolbar: [], Buttons: [], Actions: []);
        // the record's own buttons lead its toolbar, before the way back and Edit
        var page = Client(new PageMetadataDto(title, recordButtons ? null : title, null, [.. own.Toolbar, .. toolbar], own.Buttons)
            {
                TitleIsText = TitledByData(formType, entity) ? true : null,
                // what the record declares for its page (IBannerSupplier, [Banner])
                Banners = Banners(formType, entity),
                // its [HeaderBadge] and [Kpi] members are no fields of the form: the header draws them
                Badges = recordButtons ? Badges(formType, entity) : [],
                Kpis = recordButtons ? Kpis(formType, entity) : [],
            }, null,
            // a record made of components shows them
            recordButtons && entity is IComponentTreeSupplier tree
                ? [ComponentMapper.Map(tree.Component())]
                : FormCards(formType, entity, readOnly));
        // a record's view is a detail page, laid out as a crud's (Java's EditableView)
        if (recordButtons) page = page with { Style = "max-width:900px;margin: auto;" };
        // The entity's field values ride in initialData / the fragment state (Java parity), so a
        // detail/edit/create form arrives prefilled.
        return new ServerSideComponentDto(
            Guid.NewGuid().ToString(), listingType.FullName!, route, [page],
            InitialDataOf(formType, entity),
            // the toolbar's actions, advertised (answered in place — see MapEntityForm): the web
            // client only SENDS what the component advertises
            [.. NestedLookupActions(formType, entity), .. FieldActions(formType), .. toolbar.Select(b => new ActionDto(b.ActionId,
                ValidationRequired: b.ActionId is "create" or "save")), .. own.Actions,
             .. recordButtons && RowButtons.AnyIn(formType) ? [new ActionDto(RowButtons.Prefix + "*", ValidationRequired: false)] : (ActionDto[])[],
             .. recordButtons && entity is IComponentTreeSupplier made
                 ? ActionGuard.TreeActionIds(made.Component()).Where(a => ActionGuard.HandlesTreeAction(formType, a)
                       && own.Actions.All(x => x.Id != a)).Distinct().Select(a => new ActionDto(a, ValidationRequired: false))
                 : []],
            [], null, null, null)
        {
            Rules = MapRules(formType, entity),
            Validations = readOnly ? [] : MapValidations(formType, instance: entity),
            PageType = recordButtons ? "detail" : PageTypeOf(listingType),
            Style = recordButtons ? "width: 100%;" : null,
            // an editable/creation form guards its unsaved changes, routed or in the editable
            // listing's drawer (Java's MultiView edit/new + CrudDrawerBuilder): closing it asks first
            ConfirmOnNavigationIfDirty = !readOnly || formType.Find<ConfirmOnNavigationIfDirtyAttribute>() != null,
        };
    }

    internal static IEnumerable<PropertyInfo> EditableProperties(Type type) =>
        type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p is { CanRead: true, CanWrite: true });

    /// <summary>The [Aggregate] function of a listing column as its wire name (the lowercase Java
    /// enum: sum|avg|min|max|count); null on non-aggregated columns.</summary>
    internal static string? AggregateOf(PropertyInfo p) =>
        p.Find<AggregateAttribute>()?.Function.ToString().ToLowerInvariant();

    /// <summary>The rich "primary" column stereotype (coherence-plan #6) when the property carries
    /// [PrimaryColumn]; null otherwise. (Mirrors Java's ColumnTypeMapper.getStereotypeForColumn.)</summary>
    internal static string? ColumnStereotypeOf(PropertyInfo p) =>
        p.Find<PrimaryColumnAttribute>() is not null ? "primary"
        // [Money]: the cell is written as an amount ("89.50" in the UI's locale), as Java's
        // @Stereotype(money) column (ColumnTypeMapper.getStereotypeForColumn)
        : p.Find<MoneyAttribute>() is not null ? "money"
        : null;

    internal static string? CaptionPathOf(PropertyInfo p) =>
        p.Find<PrimaryColumnAttribute>()?.Caption is { Length: > 0 } c ? c : null;

    /// <summary>[Tooltip("otherField")]: hovering the cell shows another field of the row (mirrors
    /// Java's ListingColumnBuilder.tooltipPathOf; the ports have no fixed column widths, so there
    /// is no own-name fallback).</summary>
    internal static string? TooltipPathOf(PropertyInfo p) =>
        p.Find<TooltipAttribute>()?.Value is { Length: > 0 } t && !string.IsNullOrWhiteSpace(t) ? t : null;

    internal static string? LeadingPathOf(PropertyInfo p) =>
        p.Find<PrimaryColumnAttribute>()?.Leading is { Length: > 0 } l ? l : null;

    /// <summary>The drag type of a listing whose rows can be dragged ([DragRows] on its class);
    /// null = none (mirrors ListingSummarySpec.dragTypeOf).</summary>
    internal static string? DragTypeOf(Type listing) =>
        listing.Find<DragRowsAttribute>() is { Type: { } t } && !string.IsNullOrWhiteSpace(t) ? t : null;

    /// <summary>The [GroupBy] column of a row class (camelCase field id); one per row class —
    /// first declared wins. Null when the class declares none (mirrors ListingSummarySpec).</summary>
    /// <summary>The [GroupAction] buttons of a listing class: label + camelCased method name.</summary>
    internal static List<ButtonDto> GroupActionButtons(Type listingType) =>
        listingType.GetMethods(BindingFlags.Public | BindingFlags.Instance).InDeclarationOrder()
            .Select(m => (Method: m, Attribute: m.Find<GroupActionAttribute>()))
            .Where(x => x.Attribute is not null)
            .Select(x => new ButtonDto(x.Attribute!.Label, Naming.CamelCase(x.Method.Name)))
            .GroupBy(b => b.ActionId).Select(g => g.First())
            .ToList();

    /// <summary>[IconFor] on a row property: value → icon (blank tone/label omitted); null when
    /// none (Java's ListingSummarySpec.iconsOf + GridColumnMapper.mapIcons).</summary>
    internal static IReadOnlyDictionary<string, IconSpecDto>? IconsOf(PropertyInfo p)
    {
        var icons = new Dictionary<string, IconSpecDto>();
        foreach (var icon in p.FindAll<IconForAttribute>())
            icons[icon.Value] = new IconSpecDto(icon.Icon, BlankToNull(icon.Tone), BlankToNull(icon.Label));
        return icons.Count == 0 ? null : icons;
    }

    /// <summary>[ToneWhen] rules of a row property or the row class, in declaration order; blank
    /// expressions/tones dropped, none = null (Java's ListingSummarySpec.toneRulesOf +
    /// GridColumnMapper.mapToneRules).</summary>
    internal static IReadOnlyList<ToneRuleDto>? ToneRulesOf(MemberInfo element)
    {
        var rules = element.FindAll<ToneWhenAttribute>()
            .Where(r => BlankToNull(r.Expr) is not null && BlankToNull(r.Tone) is not null)
            .Select(r => new ToneRuleDto(r.Expr.Trim(), r.Tone.Trim()))
            .ToList();
        return rules.Count == 0 ? null : rules;
    }

    private static string? BlankToNull(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    // — of a column the caller may read: a listing is not grouped by a column that is not theirs,
    // and its metadata does not name it
    private static GroupByAttribute? GroupByAttributeOf(Type row) =>
        EditableProperties(row).FirstOrDefault(p => p.Find<GroupByAttribute>() is not null) is { } group
        && ReadableValues.MayRead(group)
            ? group.Find<GroupByAttribute>()
            : null;

    /// <summary>"span" for a [GroupBy(Display = Span)] row class, else null (Java's CrudlMapper).</summary>
    internal static string? GroupDisplayOf(Type row) =>
        GroupByAttributeOf(row)?.Display == GroupDisplay.Span ? "span" : null;

    /// <summary>The parent's columns of a span grouping: the declared ones, else the group column
    /// alone; null without span (Java's CrudlMapper.groupColumnsOf).</summary>
    internal static IReadOnlyList<string>? GroupColumnsOf(Type row)
    {
        var groupBy = GroupByAttributeOf(row);
        if (groupBy?.Display != GroupDisplay.Span) return null;
        var hidden = EditableProperties(row).Where(p => !ReadableValues.MayRead(p))
            .SelectMany(p => new[] { p.Name, Naming.CamelCase(p.Name) }).ToHashSet();
        if (groupBy.Columns?.Where(c => !hidden.Contains(c)).ToArray() is { Length: > 0 } declared) return declared;
        return GroupByOf(row) is { } key ? [key] : [];
    }

    /// <summary>"bottom" when the row class's [Summary] band goes under the rows, else null.</summary>
    /// <summary>The layouts a listing (or crud) lets the user switch between: its
    /// <c>GridLayouts()</c> (Listing / Crud bases, or any view declaring one), empty when none.</summary>
    internal static IReadOnlyList<string> GridLayoutsOf(Type viewType, object? instance) =>
        viewType.GetMethod("GridLayouts", Type.EmptyTypes)?.Invoke(instance, []) is IEnumerable<string> layouts
            ? layouts.ToList()
            : [];

    internal static string? SummaryPositionOf(Type row) =>
        row.Find<SummaryAttribute>()?.Position == SummaryPosition.Bottom ? "bottom" : null;

    internal static string? GroupByOf(Type row) =>
        EditableProperties(row).FirstOrDefault(p => p.Find<GroupByAttribute>() != null) is { } group
        && ReadableValues.MayRead(group)
            ? Naming.CamelCase(group.Name)
            : null;

    /// <summary>The [RowStatus] property of a row class (camelCase field id) — its value tones the
    /// row; first declared wins, null when none (mirrors ListingSummarySpec.rowStatusFieldOf).</summary>
    internal static string? RowStatusFieldOf(Type row) =>
        EditableProperties(row).FirstOrDefault(p => p.Find<RowStatusAttribute>() != null) is { } status
            ? Naming.CamelCase(status.Name)
            : null;

    /// <summary>The columns of a crud export: the listing's visible entity properties with their
    /// column labels (mirrors Java's ExportActionRunner.buildExportColumns).</summary>
    internal List<(PropertyInfo Property, string Label)> ExportColumns(Type element) =>
        EditableProperties(element)
            .Where(p => Visible(p) && !HiddenInList(p))
            .Select(p => (p, p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name)))
            .ToList();

    /// <summary>The smart search bar's filters for a Crud entity (mirrors the Java AutoCrud
    /// semantics): every basic property and every enum becomes a filter — enums upgrade to
    /// multi-selects (IN) with their constants as options, temporals to from–to date ranges,
    /// [RangeFilter] numerics to min–max ranges.</summary>
    // a filter named like a path parameter of the route's chain (or an island's scope) is fixed by
    // where the listing is mounted, not chosen by the user (Java's CrudlMapper.routeScope)
    private List<FormFieldMetadataDto> MapCrudFilters(Type element)
    {
        var scope = RoutedTabs.RouteScope();
        var filters = MapCrudFiltersUnscoped(element);
        return scope.Count == 0 ? filters : filters.Select(f => scope.Contains(f.FieldId) ? f with { ReadOnly = true } : f).ToList();
    }

    private List<FormFieldMetadataDto> MapCrudFiltersUnscoped(Type element) => WithMainFilters(element,
        EditableProperties(element)
            // a field the caller may not read ([EyesOnly]) is no filter either: its label, options
            // and the matching rows would tell what the hidden column holds (Java's FieldAccess)
            .Where(ReadableValues.MayRead)
            .Select(p => (Property: p, Type: Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType))
            .Where(x => x.Type.IsEnum || x.Type == typeof(string) || x.Type == typeof(bool)
                        || IsNumeric(x.Type) || IsTemporal(x.Type))
            .Select(x =>
            {
                var label = x.Property.Find<LabelAttribute>()?.Value
                            ?? Naming.Humanize(x.Property.Name);
                var stereotype =
                    x.Type.IsEnum ? "multiSelect"
                    : IsTemporal(x.Type) ? "dateRange"
                    : IsNumeric(x.Type) && x.Property.Find<RangeFilterAttribute>() != null ? "numberRange"
                    : "regular";
                var options = x.Type.IsEnum
                    ? Enum.GetNames(x.Type).Select(n => new OptionDto(n, T(EnumLabel(x.Type, n)))).ToList()
                    : new List<OptionDto>();
                return new FormFieldMetadataDto(
                    Naming.CamelCase(x.Property.Name), InferDataType(x.Type, x.Property), label)
                {
                    Stereotype = stereotype,
                    Options = options,
                    // a filter lays out no options grid: Java sends no optionsColumns for one
                    OptionsColumns = 0,
                };
            })
            .ToList());

    /// <summary>The in-place editor widget for an [InlineEditing] column (mirrors Java's
    /// GridColumnBuilder.getEditorType): enums edit as a select, [Money] as a number, the rest by
    /// data type.</summary>
    private static string EditorTypeOf(PropertyInfo p)
    {
        var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
        if (p.Find<LookupAttribute>() != null) return "lookup";
        if (t.IsEnum) return "select";
        if (p.Find<MoneyAttribute>() != null) return "number";
        if (t == typeof(bool)) return "boolean";
        if (t == typeof(byte) || t == typeof(short) || t == typeof(int) || t == typeof(long)) return "integer";
        if (IsNumeric(t)) return "number";
        if (t == typeof(DateOnly)) return "date";
        if (t == typeof(DateTime)) return "datetime";
        return "text";
    }

    /// <summary>What an enum member is called on screen: its [Label], else its name humanized
    /// (CHECK_OUT / CheckOut → "Check out"). Same rule as Java's FieldMetadataExtractor.enumLabel.</summary>
    internal static string EnumLabel(Type enumType, string name) =>
        enumType.GetField(name)?.GetCustomAttribute<LabelAttribute>()?.Value is { Length: > 0 } label
            ? label
            : Naming.HumanizeConstant(name);

    /// <summary>An enum column's cell labels (member name → EnumLabel), null for any other type —
    /// display only, the rows keep the raw name (Java: GridColumnBuilder.getValueLabels).</summary>
    private Dictionary<string, string>? ValueLabelsOf(PropertyInfo p)
    {
        var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
        return t.IsEnum ? Enum.GetNames(t).ToDictionary(n => n, n => T(EnumLabel(t, n))) : null;
    }

    private List<OptionDto>? EditorOptionsOf(PropertyInfo p)
    {
        var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
        return t.IsEnum
            ? Enum.GetNames(t).Select(n => new OptionDto(n, T(EnumLabel(t, n)))).ToList()
            : null;
    }

    internal static bool IsNumeric(Type t) =>
        t == typeof(byte) || t == typeof(short) || t == typeof(int) || t == typeof(long)
        || t == typeof(float) || t == typeof(double) || t == typeof(decimal);

    internal static bool IsTemporal(Type t) => t == typeof(DateOnly) || t == typeof(DateTime);

    /// <summary>The row type of a grid (list-of-complex-rows) property; null when the property is
    /// not a grid field (scalars, strings, enums, options-backed lists…).</summary>
    internal static Type? GridRowType(PropertyInfo p)
    {
        var t = p.PropertyType;
        if (!t.IsGenericType || !typeof(System.Collections.IEnumerable).IsAssignableFrom(t)) return null;
        var arg = t.GetGenericArguments().FirstOrDefault();
        // a list of lists has no rows with cells: its indexer read as one failed
        return arg is { IsClass: true } && !typeof(System.Collections.IEnumerable).IsAssignableFrom(arg) ? arg : null;
    }

    /// <summary>A list-of-rows property → a grid FormField (dataType "array", stereotype "grid",
    /// one GridColumn per row property, rows identified by position). Mirrors Java's
    /// GridColumnBuilder.getFormFieldForArray.</summary>
    private ClientSideComponentDto MapGridField(PropertyInfo p, Type rowType, object instance, bool readOnly)
    {
        var fieldId = PrefixedFieldId(p);
        // Cells edit in place — declared ([InlineEditing]) or, with nothing declared, because the row
        // is small (RowEditing): commits accumulate in the form state (the frontend's
        // renderEditableCell form-grid path) and save with the form.
        var inline = !readOnly && RowEditing.InPlace(p);
        var columns = EditableProperties(rowType)
            .Where(c => Visible(c) && !HiddenInList(c)
                        // an unconditional [Hidden] column is not a column at all (as in Java and Python)
                        && !(c.Find<HiddenAttribute>() is { } hidden && string.IsNullOrEmpty(hidden.Value)))
            .Select(c =>
            {
                var editable = inline && c.Find<ReadOnlyAttribute>() == null && c.Find<HiddenInEditorAttribute>() == null
                               && c.Find<GeneratedValueAttribute>() == null && !RowButtons.Is(c);
                // The form instance's IOptionsSupplier can feed an editable cell's select options
                // (Java parity: the grid inline-editor machinery consults the form's
                // OptionsSupplier — e.g. the import wizard's targetField cell).
                var supplied = editable && instance is IOptionsSupplier supplier
                    ? SuppliedOptions(supplier, c.Name)
                    : null;
                return new GridColumnDto(new GridColumnMetaDto(
                    Naming.CamelCase(c.Name),
                    c.Find<LabelAttribute>()?.Value ?? Naming.Humanize(c.Name))
                {
                    // a list of rows inside a record reads like any listing: numbers to the end, dates
                    // in the UI's locale, icons, tones and totals (Java's GridColumnBuilder)
                    DataType = c.PropertyType == typeof(ColumnAction) ? "action"
                        : c.PropertyType == typeof(ColumnActionGroup) ? "actionGroup" : ListingColumnDataType(c),
                    Aggregate = AggregateOf(c),
                    Icons = IconsOf(c),
                    ToneWhen = ToneRulesOf(c),
                    Stereotype = ColumnStereotypeOf(c) ?? "regular",
                    Align = ColumnStereotypeOf(c) == "money" || ListingColumnDataType(c) is "integer" or "number" ? "end"
                        : ListingColumnDataType(c) == "bool" ? "center" : null,
                    AutoWidth = true,
                    Editable = editable,
                    EditorType = editable
                        ? supplied is { Count: > 0 } ? "select" : EditorTypeOf(c)
                        : null,
                    EditorOptions = editable
                        ? supplied is { Count: > 0 } ? supplied.Select(MapOption).ToList() : EditorOptionsOf(c)
                        : null,
                    ValueLabels = ValueLabelsOf(c),
                });
            })
            .Select(c => WithFieldType(c, rowType))
            .ToList();
        // The per-row "Edit" button opens the row detail form (the <field>_select action of the
        // grid-field crud); inline editing replaces it (Java: GridColumnBuilder).
        if (!readOnly && !inline)
            columns.Add(new GridColumnDto(new GridColumnMetaDto("_select", "")
            {
                DataType = "string",
                Stereotype = "button",
                Text = T("Edit"),
                ActionId = fieldId + "_select",
                Width = "3rem",
            }));
        var onRow = p.Find<OnRowSelectedAttribute>();
        var detailForm = p.Find<DetailFormAttribute>();
        var detailPath = rowType.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .FirstOrDefault(r => r.GetCustomAttribute<DetailsAttribute>() is not null) is { } details
            ? Naming.CamelCase(details.Name)
            : null;
        const string gridStyle = "min-width: 10rem; width: 100%;";
        // The rows ride in the component state (initialData), not as a per-field initialValue —
        // the field-crud actions rewrite that state list.
        var meta = new FormFieldMetadataDto(fieldId, "array", T(
            p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name)))
        {
            Stereotype = "grid",
            ReadOnly = readOnly,
            Columns = columns,
            ItemIdPath = "_rowNumber",
            InlineEditing = inline,
            RowsNotCreatable = !readOnly && p.Find<NotCreatableAttribute>() != null,
            RowsNotDeletable = !readOnly && p.Find<NotDeletableAttribute>() != null,
            // the cells' constraints, their conditions read on the row (Java's GridColumnBuilder)
            Attributes = inline && RowValidations(rowType) is { Count: > 0 } checks
                ? [new PairDto(RowEditing.ValidationsAttribute, checks)]
                : [],
            OnItemSelectionActionId = onRow is not null
                // inside a nested object the row click runs the nested object's method
                ? FieldPrefix.Length > 0
                    ? NestedFormActionPrefix + FieldPrefix + Naming.CamelCase(onRow.Value)
                    : Naming.CamelCase(onRow.Value)
                // without [OnRowSelected] an editable grid keeps the legacy detail-edit binding
                : readOnly ? null : fieldId + "_selected",
            RowSelectionShortcut = onRow is { Shortcut.Length: > 0 } ? onRow.Shortcut : null,
            FieldActions = FieldActionIds.ButtonsOf(p, FieldPrefix, T),
            // the grid's bulk bar: the form's [Button(ForGrid = <this grid>)] methods
            BulkActions = BulkActionsOf(p, instance),
            Colspan = p.Find<ColspanAttribute>()?.Value ?? 1,
            Style = gridStyle,
            // [DetailForm] customises the row editor (Java's @DetailFormCustomisation + @MasterDetail)
            FormPosition = detailForm?.Position ?? "right",
            FormColumns = detailForm is { Columns: > 0 } ? detailForm.Columns : FormColumns(rowType),
            FormStyle = detailForm?.Style,
            FormTheme = detailForm?.Theme,
            MinHeightWhenDetailVisible = detailForm?.MinHeightWhenDetailVisible ?? "16rem",
            // the row type's [Details] property opens under the row, behind a button
            DetailPath = detailPath,
            UseButtonForDetail = detailPath is not null,
            SliderMax = 0,
        };
        return Client(meta, fieldId, []) with { Style = gridStyle };
    }

    /// <summary>The row-editing actions of every LIST property of a view, in this order per list:
    /// _create, _create-and-stay, _add, _select, _selected, _prev, _next, _save, _remove, _move-up,
    /// _move-down, _cancel (the grid-field crud the SyncHandler answers). The three that persist a
    /// row require validation of the row's constrained fields only.</summary>
    internal static readonly string[] ListActionSuffixes =
    [
        "_create", "_create-and-stay", "_add", "_select", "_selected", "_prev", "_next", "_save",
        "_remove", "_move-up", "_move-down", "_cancel",
    ];

    /// <summary>Whether a list property offers the row action of this suffix ([NotCreatable] /
    /// [NotDeletable], Java's RowsOfField).</summary>
    internal static bool RowsAllow(PropertyInfo p, string suffix) => suffix switch
    {
        "_add" or "_create" or "_create-and-stay" => p.Find<NotCreatableAttribute>() == null,
        "_remove" => p.Find<NotDeletableAttribute>() == null,
        _ => true,
    };

    /// <summary>The actions a view's PROPERTIES declare, in Java's FieldActionCollector order: list
    /// row editing, [OnRowSelected], [FieldAction], [Lookup] search.</summary>
    internal static List<ActionDto> FieldActions(Type type) => FieldActions(EditableProperties(type));

    /// <summary>The same, over a subset of properties (a wizard's current step).</summary>
    internal static List<ActionDto> FieldActions(IEnumerable<PropertyInfo> properties)
    {
        var actions = new List<ActionDto>();
        var props = properties.ToList();
        // a list of components (List<Badge>…) is display, never rows to edit (Java: isComponentList)
        foreach (var p in props.Where(p => ListElementType(p.PropertyType) is { } element
                                           && !typeof(IComponent).IsAssignableFrom(element)))
        {
            var fieldId = Naming.CamelCase(p.Name);
            var constrained = ConstrainedFieldNames(ListElementType(p.PropertyType)!);
            foreach (var suffix in ListActionSuffixes.Where(suffix => RowsAllow(p, suffix)))
            {
                var validates = suffix is "_create" or "_create-and-stay" or "_save";
                actions.Add(new ActionDto(fieldId + suffix, ValidationRequired: validates)
                {
                    FieldsToValidate = validates ? constrained : null,
                });
            }
        }
        foreach (var onRow in props.Select(p => p.Find<OnRowSelectedAttribute>()).OfType<OnRowSelectedAttribute>())
        {
            var id = Naming.CamelCase(onRow.Value);
            if (actions.All(a => a.Id != id)) actions.Add(new ActionDto(id, ValidationRequired: false));
        }
        // a field's own actions ([FieldAction]): the buttons drawn with it
        foreach (var p in props)
            foreach (var fieldAction in FieldActionIds.Of(p))
            {
                var id = FieldActionIds.IdOf(p, fieldAction);
                if (actions.All(x => x.Id != id)) actions.Add(new ActionDto(id, ValidationRequired: false));
            }
        // a multilingual field's machine translation, while a translator is registered (a read)
        if (MultilingualSupport.Current.Translator is not null)
            foreach (var p in props.Where(p => p.Find<MultilingualAttribute>() is { Translatable: true }))
                actions.Add(new ActionDto(MultilingualSupport.ActionPrefix + Naming.CamelCase(p.Name),
                    ValidationRequired: false) { Idempotent = true });
        actions.AddRange(LookupActions(props, ""));
        return actions;
    }

    /// <summary>The element type of a list-typed property (List&lt;T&gt;, IList&lt;T&gt;,
    /// IReadOnlyList&lt;T&gt;, ICollection&lt;T&gt;, T[]), or null.</summary>
    internal static Type? ListElementType(Type t)
    {
        if (t == typeof(string)) return null;
        if (t.IsArray) return t.GetElementType();
        if (!t.IsGenericType) return null;
        var def = t.GetGenericTypeDefinition();
        return def == typeof(List<>) || def == typeof(IList<>) || def == typeof(IReadOnlyList<>)
               || def == typeof(ICollection<>) || def == typeof(IReadOnlyCollection<>)
            ? t.GetGenericArguments()[0]
            : null;
    }

    /// <summary>The row type's fields carrying a validation constraint, comma-separated (Java's
    /// getConstrainedFieldNames), or null.</summary>
    private static string? ConstrainedFieldNames(Type rowType)
    {
        if (rowType == typeof(string) || rowType.IsPrimitive || rowType.IsEnum) return null;
        var names = rowType.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.GetCustomAttributes(typeof(ValidationAttribute), true).Length > 0)
            .Select(p => Naming.CamelCase(p.Name))
            .ToList();
        return names.Count == 0 ? null : string.Join(",", names);
    }

    /// <summary>The coarse data type of a grid-field column (Java: ColumnTypeMapper — booleans keep
    /// their checkbox, everything else is shown as text).</summary>
    /// <summary>[HiddenInList], or [Hidden] with or without a condition: no column (Java's ListingColumnBuilder).</summary>
    private static bool HiddenColumn(PropertyInfo p) => HiddenInList(p) || p.Find<HiddenAttribute>() is not null;

    private static string? ListingDataType(PropertyInfo c)
    {
        var t = Nullable.GetUnderlyingType(c.PropertyType) ?? c.PropertyType;
        if (t == typeof(int) || t == typeof(long) || t == typeof(short) || t == typeof(System.Numerics.BigInteger)) return "integer";
        if (t == typeof(double) || t == typeof(float) || t == typeof(decimal)) return "number";
        return null;
    }

    /// <summary>A LISTING column's data type, as Java sends it (ColumnTypeMapper
    /// .getDataTypeForListingColumn): booleans "bool", whole numbers "integer", decimals "number",
    /// DateOnly "date", DateTime/DateTimeOffset "dateTime", TimeOnly "time" (so the renderers write
    /// them in the UI's locale), everything else — text, enums — "string".</summary>
    internal static string ListingColumnDataType(PropertyInfo c)
    {
        var t = Nullable.GetUnderlyingType(c.PropertyType) ?? c.PropertyType;
        if (t == typeof(bool)) return "bool";
        if (t == typeof(DateOnly)) return "date";
        if (t == typeof(DateTime) || t == typeof(DateTimeOffset)) return "dateTime";
        if (t == typeof(TimeOnly)) return "time";
        // a [Status] cell travels as a chip: a "string" column wrote it as [object Object]
        if (c.Find<StatusAttribute>() is not null) return "status";
        // a Bar is drawn as a block on its scale (Java's ColumnTypeMapper)
        if (t == typeof(Bar)) return "bar";
        return ListingDataType(c) ?? "string";
    }

    /// <summary>The style of the listing box (Java's PageListingBuilder.LISTING_BOX_STYLE): never
    /// narrower than 30rem, but never wider than its container either.</summary>
    internal const string ListingBoxStyle = "min-width: min(30rem, 100%); display: block;";

    /// <summary>The style of a crud's ServerSide wrapper and of its page (Java's crud mediator).</summary>
    internal const string CrudFullWidthStyle = "width: 100%;";

    /// <summary>The preload search of a listing: an OnLoad trigger that fires once (Java's
    /// TriggerMapper OnLoad → search, times 1).</summary>
    internal static TriggerDto PreloadSearch() => new("OnLoad", "search") { Times = 1 };

    /// <summary>A listing's triggers: the preload search (unless it starts empty) and the listing
    /// class's own [Trigger]s / [SubscribeTo]s — a dialog of the app closing with the listing's
    /// event makes it search again (Java's CrudTriggersBuilder).</summary>
    private static List<object> ListingTriggers(Type viewType, bool preload)
    {
        var triggers = new List<object>();
        // The browser reads a [RestListing]'s rows by itself: a search would put none in their place (Java's TriggerMapper).
        if (preload && viewType.Find<SearchFirstAttribute>() is null && RestListingOf(viewType) is null) triggers.Add(PreloadSearch());
        triggers.AddRange(EventsOf(viewType).Triggers);
        return triggers;
    }

    /// <summary>A listing column finished the way Java's ListingColumnBuilder + GridColumnMapper
    /// finish theirs: stereotype "regular" unless one is declared, resizable, sized to its content
    /// unless a width is fixed, numbers aligned at the end and booleans centred, and the
    /// display-width weight of its type (WeightEstimator.base).</summary>
    private static GridColumnDto AsListingColumn(GridColumnDto column, Type row)
    {
        var m = column.Metadata;
        var p = row.GetProperties().FirstOrDefault(x => Naming.CamelCase(x.Name) == m.Id);
        var stereotype = m.Stereotype ?? "regular";
        var align = m.Align;
        if (align is null)
        {
            if (m.DataType is "integer" or "number" or "money" || stereotype == "money") align = "end";
            else if (m.DataType == "bool") align = "center";
        }
        // the reflected column options (Java's ListingColumnBuilder.getColumn): [Priority],
        // [ColumnWidth] (a fixed width that does not grow, its own text read on hover, its weight
        // parsed from a px width), [Line], [Style], [Frozen]
        var priority = p?.Find<PriorityAttribute>();
        var columnWidth = p?.Find<ColumnWidthAttribute>()?.Value;
        var style = p?.Find<Mateu.Uidl.StyleAttribute>()?.Value;
        // [Frozen]: the column stays in view at its edge while the table scrolls sideways (3.4)
        var frozen = p?.Find<FrozenAttribute>()?.Edge;
        return column with
        {
            Style = style ?? column.Style,
            Metadata = m with
            {
                Stereotype = stereotype,
                Resizable = true,
                // the header sorts (the sort reaches the search) unless the rows are grouped
                Sortable = p is not null && IsSortableType(p.PropertyType)
                    && !row.GetProperties().Any(x => x.Find<GroupByAttribute>() != null),
                AutoWidth = columnWidth is null && (m.AutoWidth || m.Width is null),
                Width = columnWidth ?? m.Width,
                FlexGrow = columnWidth is not null ? "0" : m.FlexGrow,
                TooltipPath = m.TooltipPath ?? (columnWidth is not null ? m.Id : null),
                Priority = priority?.Value ?? m.Priority,
                Identifier = m.Identifier || priority?.Identifier == true,
                Line = p?.Find<LineAttribute>()?.Value ?? m.Line,
                Style = style ?? m.Style,
                Align = align,
                Frozen = m.Frozen || frozen == FrozenEdge.Start,
                FrozenToEnd = m.FrozenToEnd || frozen == FrozenEdge.End,
                Weight = m.Weight ?? (columnWidth is not null ? ParsePx(columnWidth)
                    : p is null ? 3.0 : WeightOf(p, stereotype)),
            },
        };
    }

    /// <summary>Java's WeightEstimator.parsePx: a px width over the 76px unit; 3.0 for anything that
    /// is not a px number (a rem width, "auto"...).</summary>
    private static double ParsePx(string value)
    {
        var s = value.Trim().ToLowerInvariant().Replace("px", "").Trim();
        return double.TryParse(s, System.Globalization.NumberStyles.Float,
            System.Globalization.CultureInfo.InvariantCulture, out var px) ? px / 76.0 : 3.0;
    }

    /// <summary>Whether a column of this type sorts from its header (Java's
    /// ListingColumnBuilder.isSortable): text, numbers, booleans, enums, dates and times.</summary>
    private static bool IsSortableType(Type type)
    {
        var t = Nullable.GetUnderlyingType(type) ?? type;
        return t.IsPrimitive || t.IsEnum || t == typeof(string) || t == typeof(decimal)
            || t == typeof(System.Numerics.BigInteger) || t == typeof(DateOnly) || t == typeof(DateTime)
            || t == typeof(DateTimeOffset) || t == typeof(TimeOnly);
    }

    /// <summary>Java's WeightEstimator.base: the stereotype first, then the field's FINE type.</summary>
    private static double WeightOf(PropertyInfo p, string? stereotype)
    {
        switch (stereotype)
        {
            case "icon": return 1.0;
            case "combobox" or "select": return 2.0;
            case "link": return 2.5;
            case "image": return 4.0;
            case "html" or "richText" or "markdown" or "textarea": return 5.0;
        }
        var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
        if (t == typeof(bool)) return 1.0;
        if (t == typeof(int) || t == typeof(long) || t == typeof(short) || t == typeof(byte)
            || t == typeof(System.Numerics.BigInteger)) return 1.5;
        if (t == typeof(double) || t == typeof(float) || t == typeof(decimal) || t == typeof(DateOnly)) return 2.0;
        if (t == typeof(DateTime) || t == typeof(DateTimeOffset)) return 2.5;
        return 3.0;
    }

    /// <summary>A grid property's rows as wire dicts (camelCase keys), also used for the wizard
    /// state so list fields round-trip as row lists instead of ToString() husks.</summary>
    private static List<Dictionary<string, object?>> GridRows(PropertyInfo p, Type rowType, object instance)
    {
        var rows = new List<Dictionary<string, object?>>();
        if (p.GetValue(instance) is System.Collections.IEnumerable items)
            foreach (var item in items) rows.Add(GridRow(rowType, item, ReadableValues.OfForm));
        // in a list that keeps something from the caller, or has rows of a subclass, each row says the place
        // it has, so that it is known again when it comes back
        if (SyncHandler.Keeps(p, instance) || SyncHandler.OfOtherClass(p.PropertyType, p.GetValue(instance)))
            for (var i = 0; i < rows.Count; i++) rows[i]["_rowNumber"] = i;
        return rows;
    }

    internal static Dictionary<string, object?> GridRow(Type rowType, object item, Func<object?, Type, object?>? read = null)
    {
        var row = new Dictionary<string, object?>();
        // a cell the caller may not read is not in the row, and a nested object in a cell
        // leaves out what it may not read either (GA review 2, D3)
        foreach (var c in EditableProperties(rowType).Where(c => ReadableValues.MayReadIn(item.GetType(), c)))
            row[Naming.CamelCase(c.Name)] = CellValueOf(read is null ? ReadableValues.Of(c.GetValue(item)) : read(c.GetValue(item), c.PropertyType));
        return row;
    }

    private static object? CellValueOf(object? value) => value switch
    {
        null => null,
        DateOnly d => d.ToString("yyyy-MM-dd"),
        // a date-time cell travels whole, as Java's Jackson writes a LocalDateTime
        DateTime dt => dt.ToString("yyyy-MM-ddTHH:mm:ss", System.Globalization.CultureInfo.InvariantCulture),
        Enum e => e.ToString(),
        System.Collections.IEnumerable constants when ElementEnum(value.GetType()) is not null => NamesOf(constants),
        _ => value,
    };
}
