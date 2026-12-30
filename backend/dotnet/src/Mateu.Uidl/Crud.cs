namespace Mateu.Uidl;

/// <summary>
/// Base for a CRUD view of <typeparamref name="T"/>. The framework renders a searchable listing and
/// detail/edit/new forms, calling these methods. (C# analogue of Java's AutoCrud&lt;T&gt;.)
/// In the capability model a Crud is simply a listing with ALL the capabilities declared —
/// searchable, filterable (by the entity's own fields), navigable, editable, creatable and
/// deletable; override the <see cref="CanView"/>/<see cref="CanEdit"/>/<see cref="CanCreate"/>/
/// <see cref="CanDelete"/> hooks for per-crud restrictions (mirrors Java's Crud capability
/// switches).
/// </summary>
public abstract class Crud<T> :
    IListing<T>, ISearchable, IFilterable<T>,
    INavigable<T, string>, IEditable<T, string>, ICreatable<T, string>, IDeletable<string>, ICrudExports,
    ICrudAffordances
    where T : class, new()
{
    /// <summary>This crud's built-in affordances (the Redwood collection-container /
    /// create-edit-drawer displayOptions): New and Delete (On/Off/Disabled, on top of
    /// <see cref="CanCreate"/>/<see cref="CanDelete"/>), the edit drawer's "Save and next" (default
    /// Off) and its error banner (default On). (Java's Crud.display().)</summary>
    public virtual CrudDisplay Display => CrudDisplay.Defaults;

    /// <summary>The edit drawer's "Save and next" label.</summary>
    public virtual string SaveAndNextLabel => "Save and next";

    /// <summary>The layouts the USER may switch the results between — "table", "list", "cards",
    /// "masterDetail" — the first one being the default; empty (the default) or a single layout =
    /// no view switcher. (Java's Crud.gridLayouts.)</summary>
    public virtual IReadOnlyList<string> GridLayouts() => [];

    /// <summary>The id of the row that follows <paramref name="currentId"/> in the listing, for the
    /// edit drawer's "Save and next" — or null when it was the last one (the drawer then closes as
    /// after a plain save). The default walks the first 1000 rows of an unfiltered search in the
    /// listing's own order; override it to follow the user's filters/sort or a large table.
    /// (Java's Crud.nextIdAfter.)</summary>
    public virtual string? NextIdAfter(string currentId)
    {
        var rows = Search(new SearchRequest("", null, null, new Pageable(0, 1000, []))).Content;
        var found = false;
        foreach (var row in rows)
        {
            var id = IdOf(row);
            if (found) return id;
            found = id == currentId;
        }
        return null;
    }

    /// <summary>Rows to show, optionally filtered by the search box text.</summary>
    public abstract IEnumerable<T> Fetch(string? search);

    /// <summary>Database pushdown: override to run the search+filter+sort+paginate as ONE query
    /// (count + page inside) and return the page with its real total — the framework then skips
    /// its in-memory pipeline entirely. Filters arrive as the raw component state (camelCase
    /// keys; range bounds as &lt;field&gt;_from/&lt;field&gt;_to, multi-selects as value lists).
    /// Default null = keep the in-memory Fetch pipeline. (C# analogue of Java's
    /// CrudRepository.find.)</summary>
    public virtual PageResult<T>? Find(
        string? searchText, IReadOnlyDictionary<string, object?> filters, Pageable pageable) => null;

    /// <summary>The same database pushdown, with the smart search bar's range / multi-select
    /// conditions already TYPED: a temporal or [RangeFilter] numeric's bounds as
    /// <see cref="FilterOperator.Between"/>/<see cref="FilterOperator.Gte"/>/<see cref="FilterOperator.Lte"/>,
    /// an enum's picked values as <see cref="FilterOperator.In"/> — values coerced to the property's
    /// type, keyed by its camelCase name. This is the overload the framework calls; the default
    /// delegates to the three-argument <see cref="Find(string?, IReadOnlyDictionary{string, object?}, Pageable)"/>,
    /// so an existing override keeps working. (C# analogue of Java's
    /// <c>CrudStore.find(searchText, filters, criteria, pageable)</c>.)</summary>
    public virtual PageResult<T>? Find(
        string? searchText, IReadOnlyDictionary<string, object?> filters,
        IReadOnlyList<FilterCriterion> criteria, Pageable pageable) => Find(searchText, filters, pageable);

    /// <summary>Loads one entity by id (default: linear scan of <see cref="Fetch"/>).</summary>
    public virtual T? Get(string id) => Fetch(null).FirstOrDefault(e => IdOf(e) == id);

    /// <summary>Persists a created/edited entity. Override to store it: the default REFUSES with a
    /// user-facing "Not implemented" error naming this override (it used to do nothing, so a crud
    /// that only implemented <see cref="Fetch"/> answered "Saved" and discarded every write — Java's
    /// AutoCrud.store() is abstract for the same reason). A crud that must not write should
    /// narrow <see cref="CanCreate"/>/<see cref="CanEdit"/> instead.</summary>
    public virtual void Save(T entity) => throw NotImplemented("Save(" + typeof(T).Name + ")");

    /// <summary>Removes an entity by id. Override to delete it from your store: the default
    /// REFUSES with a user-facing "Not implemented" error naming this override. A crud that must
    /// not delete should narrow <see cref="CanDelete"/> instead.</summary>
    public virtual void Delete(string id) => throw NotImplemented("Delete(string)");

    private UserFacingException NotImplemented(string member) =>
        new("Not implemented",
            $"{GetType().Name} cannot store changes yet: override {member} in {GetType().Name}.");

    /// <summary>The entity's id as a string: its <see cref="IdAttribute">[Id]</see> property, else
    /// its <c>Id</c> property (<see cref="EntityIds"/>); throws when the entity declares neither.</summary>
    public static string? IdOf(T entity) => EntityIds.Require(typeof(T)).GetValue(entity)?.ToString();

    /// <summary>When true, New and row clicks open the create/edit form in a Drawer sliding over
    /// the listing (the Redwood "Create and Edit - Drawer" template) instead of navigating to the
    /// /new — /{id}/edit routes; saving persists, closes the drawer and re-runs the listing's
    /// search in place. (C# analogue of Java's Crud.editInDrawer.)</summary>
    public virtual bool EditInDrawer => GetType().IsDefined(typeof(SplitCrudAttribute), true);

    /// <summary>When true the record's own route answers its EDITOR (Save, and Reload discarding the
    /// unsaved changes) instead of a read-only view with Edit. Default: the class's
    /// <see cref="RecordPageAttribute.EditInPlace"/>. (C# analogue of Java's Crud.editInPlace.)</summary>
    public virtual bool EditInPlace =>
        GetType().GetCustomAttributes(typeof(RecordPageAttribute), true) is [RecordPageAttribute { EditInPlace: true }, ..];

    /// <summary>The label of an edit-in-place record page's Reload button (its <c>cancel-edit</c>).</summary>
    public virtual string ReloadLabel => "Reload";

    /// <summary>Width of the create/edit drawer when <see cref="EditInDrawer"/> is on.</summary>
    public virtual string EditDrawerWidth => "36rem";

    /// <summary>When true the listing toolbar offers "Export CSV" (action export-csv), which
    /// downloads the WHOLE filtered result set (search text + smart-search-bar filters) as a CSV
    /// file, one column per visible entity property. (C# analogue of Java's
    /// Listing.csvExportable on an AutoCrud.)</summary>
    public virtual bool CsvExportable => false;

    /// <summary>When true the listing toolbar offers "Export Excel" (action export-excel): the same
    /// rows as an .xlsx workbook, written by the app's IListingExporter for ExportFormat.Excel —
    /// Mateu ships no spreadsheet engine, so without one the button is not shown.
    /// (Java's Listing.excelExportable.)</summary>
    public virtual bool ExcelExportable => false;

    /// <summary>When true the listing toolbar offers "Export PDF" (action export-pdf): the same rows
    /// as a PDF, written by the app's IListingExporter for ExportFormat.Pdf — Mateu ships no PDF
    /// engine, so without one the button is not shown. (Java's Listing.pdfExportable.)</summary>
    public virtual bool PdfExportable => false;

    // ── The capability model over the classic Crud surface ─────────────────────
    // A Crud declares every capability; these hooks narrow them per crud (consulted by the
    // framework when building the listing's buttons/columns — mirrors Java's Crud.canView & co).

    public virtual bool CanView => true;
    public virtual bool CanEdit => true;
    public virtual bool CanCreate => true;
    public virtual bool CanDelete => true;

    /// <summary>The capability-listing search: an overridden <c>Find</c> (database
    /// pushdown) answers the ready page — it receives the request's raw
    /// <see cref="SearchRequest.FilterState"/>, the same filters the classic crud search hands it —
    /// else the whole in-memory <see cref="Fetch"/> result is
    /// handed to the engine to sort + paginate.</summary>
    public virtual ListingData<T> Search(SearchRequest request) =>
        Find(request.SearchText, request.FilterState, request.Criteria, request.Pageable) is { } page
            ? new ListingData<T>(page.Content, page.TotalElements)
            : ListingData<T>.From(Fetch(request.SearchText));

    public virtual T View(string id) => Get(id) ?? new T();

    public virtual T Edit(string id) => Get(id) ?? new T();

    string IEditable<T, string>.Save(T editor)
    {
        Save(editor);
        return IdOf(editor) ?? "";
    }

    public virtual T CreationForm() => new();

    string ICreatable<T, string>.Create(T form)
    {
        Save(form);
        return IdOf(form) ?? "";
    }

    public virtual void DeleteAllById(IReadOnlyList<string> selectedIds)
    {
        foreach (var id in selectedIds) Delete(id);
    }
}

/// <summary>The non-generic face of a <see cref="Crud{T}"/>'s display options, so the framework can
/// read them without reflection over the entity type.</summary>
public interface ICrudAffordances
{
    CrudDisplay Display { get; }
    string SaveAndNextLabel { get; }
    string? NextIdAfter(string currentId);
}

/// <summary>The hero header of a <see cref="HeroSearch{T}"/> page (non-generic view of it).</summary>
public interface IHeroSearch
{
    string? HeroTitle();
    string? HeroSubtitle();
    string? HeroImage();
}

/// <summary>
/// A search-first page: a centered hero header (title, subtitle, background image) over the
/// standard crud listing, results as cards. Starts empty — the user searches. (C# analogue of
/// Java's HeroSearch archetype.)
/// </summary>
public abstract class HeroSearch<T> : Crud<T>, IHeroSearch where T : class, new()
{
    public virtual string? HeroTitle() => null;
    public virtual string? HeroSubtitle() => null;
    /// <summary>Background image URL, rendered with a dark overlay.</summary>
    public virtual string? HeroImage() => null;
}

/// <summary>A from/to date interval for TYPED filter fields on declarative listings: declare a
/// DateRange property in the Filters class and the smart search bar renders a from–to date
/// widget; on search the &lt;field&gt;_from/&lt;field&gt;_to state keys are assembled back into a
/// DateRange, so Search(...) receives it ready to apply. Either bound may be null (open-ended).
/// (C# analogue of io.mateu.uidl.data.DateRange.)</summary>
public sealed record DateRange(DateOnly? From = null, DateOnly? To = null)
{
    public bool IsEmpty => From is null && To is null;

    /// <summary>True when <paramref name="date"/> falls inside the interval (null bounds open).</summary>
    public bool Contains(DateOnly date) =>
        (From is null || date >= From) && (To is null || date <= To);
}

/// <summary>A min/max numeric interval for TYPED filter fields on declarative listings (the
/// numeric counterpart of <see cref="DateRange"/>).</summary>
public sealed record NumberRange(decimal? From = null, decimal? To = null)
{
    public bool IsEmpty => From is null && To is null;

    public bool Contains(decimal value) =>
        (From is null || value >= From) && (To is null || value <= To);
}

/// <summary>
/// A declarative read-only listing: a Filters class (its properties become the smart search bar,
/// with DateRange/NumberRange/ISet&lt;TEnum&gt; properties rendering range and multi-select
/// widgets) and a Row class (its properties become the columns). Implement
/// <see cref="Search(SearchRequest)"/> — the request carries the free text and the hydrated typed
/// filters (<c>request.Filters&lt;TFilters&gt;()</c>); return <c>ListingData.From(rows)</c> and
/// the framework sorts and paginates them. In the capability model this base class is just
/// IListing + ISearchable + IFilterable, pre-declared. (C# analogue of Java's Listing +
/// Searchable + Filterable.)
/// </summary>
public abstract class Listing<TFilters, TRow> : IListing<TRow>, ISearchable, IFilterable<TFilters>, ICrudExports
    where TFilters : class, new() where TRow : class
{
    /// <summary>Export buttons on the listing toolbar (Java's Listing.csvExportable /
    /// excelExportable / pdfExportable): each exports the whole filtered result set — the listing's
    /// Search with an unpaged request. A capability IListing opts in by implementing ICrudExports.</summary>
    public virtual bool CsvExportable => false;

    public virtual bool ExcelExportable => false;

    public virtual bool PdfExportable => false;

    /// <summary>Rows matching the free-text search and the applied filters.</summary>
    public abstract ListingData<TRow> Search(SearchRequest request);

    /// <summary>The grid layout the renderer uses: "auto" (renderer decides), "table", "list",
    /// "cards", "masterDetail" or "tree" — tree shows hierarchical rows whose row type carries a
    /// self-referential children list, and is never auto-selected.
    /// (C# analogue of ListingBackend.gridLayout.)</summary>
    public virtual string GridLayout() => "auto";

    /// <summary>The layouts the USER may switch the results between — "table", "list", "cards",
    /// "masterDetail": the renderer draws a compact view switcher in the listing's toolbar, re-draws
    /// the rows already fetched in the chosen layout and remembers the choice per listing. The
    /// default is <see cref="GridLayout"/> when declared, else the first one listed. Empty (the
    /// default), a single layout or a "tree" listing = no switcher. (Java's Listing.gridLayouts.)</summary>
    public virtual IReadOnlyList<string> GridLayouts() => [];
}

/// <summary>A search-first READ-ONLY page over a declarative listing with its own filters type (the
/// shape of Java's <c>HeroSearch&lt;Filters, Row&gt;</c>): a centered hero header over the listing,
/// the <typeparamref name="TFilters"/> properties as the facet bar, results as cards (override
/// <see cref="GridLayout"/>), starting EMPTY — the user searches. Implement
/// <see cref="Listing{TFilters,TRow}.Search"/> as on any listing. For a hero page over a WRITABLE
/// entity crud use <see cref="HeroSearch{T}"/>. (C# analogue of Java's HeroSearch archetype.)</summary>
public abstract class HeroSearch<TFilters, TRow> : Listing<TFilters, TRow>, IHeroSearch
    where TFilters : class, new() where TRow : class
{
    public virtual string? HeroTitle() => null;
    public virtual string? HeroSubtitle() => null;
    /// <summary>Background image URL, rendered with a dark overlay.</summary>
    public virtual string? HeroImage() => null;
    /// <summary>Results as cards by default (Java's HeroSearch.gridLayout).</summary>
    public override string GridLayout() => "cards";
}

/// <summary>The intro line of a <see cref="SmartSearchPage{TFilters,TRow}"/> page (non-generic
/// view of it).</summary>
public interface ISmartSearchPage
{
    string? PageSubtitle();

    /// <summary>What the page shows BEFORE the first search (the Redwood smart-filter-search
    /// dashboard slot) — travels on the listing as CrudMetadataDto.PreSearch. Null = none.</summary>
    IComponent? PreSearchContent() => null;
}

/// <summary>Smart search page (the Oracle Redwood "Smart Search" template): a standalone,
/// search-first page — an optional intro line under the page title, the smart search bar (typed
/// filter facets and chips) and the results collection. Read-only and starts EMPTY (the user
/// searches): no OnLoad→search preload trigger. (C# analogue of Java's SmartSearchPage
/// archetype.)</summary>
public abstract class SmartSearchPage<TFilters, TRow> : Listing<TFilters, TRow>, ISmartSearchPage
    where TFilters : class, new() where TRow : class
{
    /// <summary>Optional intro line rendered under the page title, above the smart search bar.</summary>
    public virtual string? PageSubtitle() => null;

    /// <summary>What the page shows BEFORE the first search (the Redwood smart-filter-search
    /// dashboard slot): a dashboard, recent items, tips… — replaced by the results as soon as the
    /// user searches. Null (default) = the usual empty listing. (Java's
    /// SmartSearchPage.preSearchContent.)</summary>
    public virtual IComponent? PreSearchContent() => null;
}

/// <summary>The item a <see cref="ISelector{TRow}"/> reports as chosen: its id (stored as the
/// field value) and its human label (shown next to it). (C# analogue of
/// io.mateu.uidl.interfaces.SelectedItem.)</summary>
public sealed record SelectedItem(object? Id, string Label);

/// <summary>Implemented by a Listing that acts as a [Searchable] field's selector dialog: the
/// listing opens in a modal, every row shows a Select button, and Selected maps the clicked row
/// to the (id, label) pair written back into the field. (C# analogue of Java's Selector.)</summary>
public interface ISelector<in TRow>
{
    SelectedItem Selected(TRow row);
}

/// <summary>A selector that reads the checked rows of «Add selected» itself (a multi-valued [Searchable]
/// field). Without it, each checked row goes through <see cref="ISelector{TRow}.Selected"/>.</summary>
public interface ISelectedItemsSupplier<TRow> : ISelector<TRow>
{
    IEnumerable<SelectedItem> SelectedItems(IReadOnlyList<TRow> rows);
}

/// <summary>One sort criterion of a listing request.</summary>
public sealed record SortSpec(string Field, bool Descending);

/// <summary>The page a listing request asks for (0-based page, page size, sort criteria).</summary>
public sealed record Pageable(int Page, int Size, IReadOnlyList<SortSpec> Sort);

/// <summary>One page of results plus the total count — what a database-backed
/// <c>Crud&lt;T&gt;.Find</c> returns (run the count + page queries inside).</summary>
public sealed record PageResult<T>(IReadOnlyList<T> Content, long TotalElements);
