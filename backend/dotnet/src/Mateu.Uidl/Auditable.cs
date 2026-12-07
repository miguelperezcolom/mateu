namespace Mateu.Uidl;

/// <summary>Declared by a view (a <see cref="Crud{T}"/>, a listing, a form) that exposes an audit
/// trail. Mateu adds the History action — a button on a listing's toolbar — which opens a dialog
/// listing what <see cref="History"/> answers: searchable, filterable by <see cref="AuditFilters"/>,
/// paged and grouped by save moment. (C# mirror of io.mateu.uidl.interfaces.Auditable; Python's
/// <c>Auditable</c>.)</summary>
public interface IAuditable
{
    /// <summary>The action the History button dispatches.</summary>
    public const string HistoryAction = "history";

    /// <summary>The history dialog island's state marker: its <c>search</c> is the history's.</summary>
    public const string IslandMarker = "_mateuAuditHistory";

    /// <summary>The History button's label (Java's <c>Crud.historyLabel()</c>).</summary>
    string HistoryLabel => "History";

    /// <summary>The audit entries matching the dialog's search text, filters and page.</summary>
    ListingData<AuditEntry> History(string searchText, AuditFilters filters, Pageable pageable);
}

/// <summary>One field-level change of an audited record. The history listing groups the entries by
/// <see cref="When"/> (every save writes its field changes with the same timestamp), so each group
/// reads as ONE VERSION of the record — a version-by-version diff. (C# mirror of
/// io.mateu.uidl.data.AuditEntry.)</summary>
public sealed class AuditEntry
{
    public AuditEntry() { }

    public AuditEntry(DateTime? when, string? who, string? action, string? field, string? oldValue, string? newValue)
    {
        When = when;
        Who = who;
        Action = action;
        Field = field;
        OldValue = oldValue;
        NewValue = newValue;
    }

    [GroupBy]
    public DateTime? When { get; set; }
    public string? Who { get; set; }
    public string? Action { get; set; }
    public string? Field { get; set; }
    public string? OldValue { get; set; }
    public string? NewValue { get; set; }
}

/// <summary>The history dialog's filters. (C# mirror of io.mateu.uidl.data.AuditFilters.)</summary>
public sealed class AuditFilters
{
    public DateOnly? DateFrom { get; set; }
    public DateOnly? DateTo { get; set; }
    public string? Action { get; set; }
    public string? Field { get; set; }
    public string? Value { get; set; }
}
