namespace Mateu.Uidl;

/// <summary>A button of a row in a list of a form (Java's ColumnAction): a settable property of the row's class,
/// drawn as a column. <see cref="MethodNameInCrud"/> names the form's method (<c>MoveLine</c> or
/// <c>moveLine</c>), which gets the clicked row. It is the server's: never read from the browser.</summary>
public sealed record ColumnAction(
    string MethodNameInCrud,
    string Label,
    string? Icon = null,
    bool Disabled = false,
    string? DisabledReason = null,
    string? Confirm = null)
{
    private readonly string _method = MethodNameInCrud;

    public string MethodNameInCrud
    {
        get => _method.Length > 0 ? char.ToLowerInvariant(_method[0]) + _method[1..] : _method;
        init => _method = value;
    }

    public string? Section { get; init; }
    public bool SeparatorBefore { get; init; }
    public IReadOnlyList<ColumnAction> Children { get; init; } = [];
    public int? Count { get; init; }
    public bool Populated { get; init; }
}

/// <summary>The actions of a row in a menu (Java's ColumnActionGroup).</summary>
public sealed record ColumnActionGroup(IReadOnlyList<ColumnAction> Actions);
