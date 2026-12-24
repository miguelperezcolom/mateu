using System.Reflection;
using Mateu.Uidl;

namespace Mateu.Core;

// [HiddenInList] / [HiddenInView] / [HiddenInEditor] / [HiddenInCreate] (Java's FormFieldFilter
// hiddenInView/hiddenInEditor + ListingColumnBuilder/GridColumnBuilder/ExportActionRunner for the list).
internal sealed partial class ReflectionMapper
{
    /// <summary>The crud form being mapped right now ("view" | "edit" | "new"), or the form of a row of a list
    /// ("row-edit" | "row-new"); null outside one, where
    /// none of the per-form attributes applies.</summary>
    private static readonly AsyncLocal<string?> CrudFormMode = new();

    /// <summary>The crud form being mapped, or asked about.</summary>
    internal static string? FormMode => CrudFormMode.Value;

    /// <summary>Runs <paramref name="build"/> with the per-form visibility of <paramref name="mode"/>.</summary>
    internal static T InCrudForm<T>(string mode, Func<T> build)
    {
        var previous = CrudFormMode.Value;
        CrudFormMode.Value = mode;
        try { return build(); }
        finally { CrudFormMode.Value = previous; }
    }

    /// <summary>An [EditableOnlyWhenCreating] property outside a creation form: read-only (Java's
    /// PageFormBuilder: <c>!forCreationForm &amp;&amp; EditableOnlyWhenCreating</c>) — and the
    /// record's TECHNICAL id on a crud's edit form: shown, never an input (an edit saves the record it
    /// loaded; an editable id only let the user clear it — Java's
    /// <c>TechnicalId.isLockedOnTheEditForm</c>).</summary>
    internal static bool LockedOutsideCreation(MemberInfo member) =>
        (member.Find<EditableOnlyWhenCreatingAttribute>() is not null && CrudFormMode.Value is not ("new" or "row-new"))
        || (CrudFormMode.Value == "edit" && IsTechnicalId(member));

    /// <summary>Hidden on the crud form being mapped.</summary>
    internal static bool HiddenInCurrentForm(MemberInfo member) => HiddenInForm(member, CrudFormMode.Value);

    internal static bool HiddenInForm(MemberInfo member, string? mode) => mode switch
    {
        "view" => member.Find<HiddenInViewAttribute>() is not null,
        "edit" or "row-edit" => member.Find<HiddenInEditorAttribute>() is not null,
        "new" => member.Find<HiddenInCreateAttribute>() is not null || IsTechnicalId(member),
        "row-new" => member.Find<HiddenInCreateAttribute>() is not null,
        _ => false,
    };

    /// <summary>A crud entity's TECHNICAL id: its declared id (<c>[Id]</c>, else <c>Id</c>) when the
    /// entity does not let the user choose it — no <c>[EditableOnlyWhenCreating]</c> (the user types
    /// it on the creation form) and no <c>[GeneratedValue]</c> (the server fills it into the form).
    /// The store assigns it, so a creation form draws no input for it and a create never takes it
    /// from the client: typing an existing id overwrote that record (Java's <c>TechnicalId</c>,
    /// Python's <c>is_technical_id</c>).</summary>
    internal static bool IsTechnicalId(MemberInfo member) =>
        member is PropertyInfo property
        && property.ReflectedType is { } owner
        && EntityIds.PropertyOf(owner)?.Name == property.Name
        && property.Find<EditableOnlyWhenCreatingAttribute>() is null
        && property.Find<GeneratedValueAttribute>() is null;

    /// <summary>Whether a column of an [InlineEditing] listing may be an editor. A row edited in
    /// place is an EDIT of a stored record, so what an edit never takes from the client stays plain
    /// text: [ReadOnly], [EditableOnlyWhenCreating] (the cell accepted typing the update-row save
    /// then dropped — the edit was silently lost), the record's id ([Id], else <c>Id</c>),
    /// [GeneratedValue] and the optimistic-lock [Version] (Java's
    /// <c>ListingColumnBuilder.isEditableInARow</c>, Python's <c>editable_in_a_row</c>).</summary>
    internal static bool EditableInARow(PropertyInfo property, Type element) =>
        property.Find<ReadOnlyAttribute>() is null
        && property.Find<EditableOnlyWhenCreatingAttribute>() is null
        && property.Find<GeneratedValueAttribute>() is null
        && property.Find<VersionAttribute>() is null
        && EntityIds.PropertyOf(element)?.Name != property.Name;

    /// <summary>Not a column of a listing, a grid field or an export.</summary>
    internal static bool HiddenInList(MemberInfo member) => member.Find<HiddenInListAttribute>() is not null;

    /// <summary>Whether no form lets anybody write the property of a record, a row or an object inside one: a read-only
    /// one, one hidden with no condition, one the form of an existing object (or of a new one: <paramref name="isNew"/>)
    /// doesn't have. The [Version] stays the client's (the save compares it), and so does what the server generated for a
    /// new object. Without <paramref name="byForm"/>, not what [HiddenInCreate] and [HiddenInEditor] say.</summary>
    internal static bool Fixed(PropertyInfo p, Type type, bool isNew, bool byForm = true)
    {
        if (p.Find<VersionAttribute>() is not null || (isNew && p.Find<GeneratedValueAttribute>() is not null)) return false;
        return p.Find<ReadOnlyAttribute>() is not null || type.Find<ReadOnlyAttribute>() is not null
               || (p.Find<HiddenAttribute>() is { } hidden && string.IsNullOrWhiteSpace(hidden.Value))
               || (isNew ? byForm && p.Find<HiddenInCreateAttribute>() is not null
                   : (byForm && p.Find<HiddenInEditorAttribute>() is not null) || p.Find<GeneratedValueAttribute>() is not null
                     || p.Find<EditableOnlyWhenCreatingAttribute>() is not null);
    }

    /// <summary>The componentState a crud save may bind: without the properties its form did not
    /// render or rendered read-only ([ReadOnly] on the property or the record class), which keep the
    /// server's value (Java's ClientWritableFields). The [Version] stays: the save compares it.</summary>
    internal static Dictionary<string, object?> WritableOnSave(Type element,
        Dictionary<string, object?> state, bool creating)
    {
        var mode = creating ? "new" : "edit";
        var serverOwned = EditableProperties(element)
            .Where(p => HiddenInForm(p, mode) || Fixed(p, element, creating))
            .Select(p => Naming.CamelCase(p.Name)).ToHashSet();
        // a nested record also arrives flattened, as <field>-<key>
        return serverOwned.Count == 0
            ? state
            : state.Where(e => !serverOwned.Contains(e.Key.Split('-', 2)[0])).ToDictionary(e => e.Key, e => e.Value);
    }

    /// <summary>[MainFilter] filters marked on the wire (Java's PageListingBuilder: mainFilter = true).</summary>
    private static List<Mateu.Dtos.FormFieldMetadataDto> WithMainFilters(Type filters, List<Mateu.Dtos.FormFieldMetadataDto> fields)
    {
        var main = EditableProperties(filters).Where(p => p.Find<MainFilterAttribute>() is not null)
            .ToDictionary(p => Naming.CamelCase(p.Name), p => p.Find<MainFilterAttribute>()!.FoldsToChip);
        return main.Count == 0 ? fields : fields.Select(f => main.TryGetValue(f.FieldId, out var folds)
            ? f with { MainFilter = true, FoldsToChip = folds } : f).ToList();
    }
}
