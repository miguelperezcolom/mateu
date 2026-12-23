using System.Collections.Concurrent;
using System.Reflection;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;

namespace Mateu.Core;

/// <summary>Can THIS user edit THIS property of THIS page, as the server draws it?
/// <para>What a page says of a property its user cannot edit is the server's to say. The rule is written the
/// safe way round: a property is the user's only when the answer is yes; every other one, of a kind known here
/// or not, keeps the server's value. A lock nobody can answer for (its code fails) is a lock. The shared table is
/// <c>conformance/lists-in-tabs/editable-now.json</c>.</para></summary>
internal static class EditableNow
{
    /// <summary>The stereotypes every renderer draws as a value, never as an input.</summary>
    internal static readonly string[] Shown = ["plainText", "badge", "bulletedList"];

    /// <summary>Whether what is DECLARED of the property, for this caller, leaves it without an input.</summary>
    private static bool Declared(Type type, PropertyInfo p) =>
        !ReflectionMapper.IsEditable(type, p)
        || p.Find<DisabledAttribute>() is not null
        // always: one hidden while an expression holds is an input when it does not
        || p.Find<HiddenAttribute>() is { Value: "" }
        // drawn as a value, or not at all
        || p.Find<BulletedListAttribute>() is not null || p.Find<NoticeAttribute>() is not null
        || p.Find<StatusAttribute>() is not null || p.Find<TextAttribute>() is not null || p.Find<VersionAttribute>() is not null
        || IsShown(p.Find<StereotypeAttribute>()?.Value?.ToString())
        || !ActionGuard.Authorized(p.Find<EyesOnlyAttribute>()) || !ReflectionMapper.IsField(p);

    private static bool IsShown(string? stereotype) => stereotype is not null && Shown.Contains(stereotype, StringComparer.OrdinalIgnoreCase);

    private static bool Supplies(Type type) =>
        typeof(IReadOnlySupplier).IsAssignableFrom(type) || typeof(IVisibilitySupplier).IsAssignableFrom(type)
        || typeof(IDisabledSupplier).IsAssignableFrom(type) || typeof(IStereotypeSupplier).IsAssignableFrom(type);

    private static readonly ConcurrentDictionary<Type, bool> Deciding = new(); // of the type alone: the same for every caller

    /// <summary>Whether code of <paramref name="type"/>, or of a section it nests, decides what can be
    /// edited.</summary>
    internal static bool ByCode(Type type) => Deciding.GetOrAdd(type, t => Decides(t, []));

    private static bool Decides(Type type, Type[] within) => Supplies(type) || ReflectionMapper.EditableProperties(type).Any(p =>
        IsSection(p) && p.PropertyType != type && !within.Contains(p.PropertyType) && Decides(p.PropertyType, [.. within, type]));

    private static bool ByItsCode(Type type, object? page, string name)
    {
        if (!Supplies(type)) return false;
        if (page is null) return true; // nobody to ask
        try
        {
            return page is IReadOnlySupplier locked && locked.IsReadOnly(name)
                || page is IVisibilitySupplier hidden && hidden.IsHidden(name)
                || page is IDisabledSupplier disabled && disabled.IsDisabled(name)
                || page is IStereotypeSupplier drawn && IsShown(drawn.Stereotype(name));
        }
        catch (Exception e)
        {
            Warn($"{type.FullName} failed to say whether '{name}' can be edited, and it counts as locked: {e.Message}");
            return true; // whoever cannot say does not unlock
        }
    }

    internal static void Warn(string message) => MateuLogging.For("Mateu.PageValues").LogWarning("{Message}", message);

    private static bool IsSection(PropertyInfo p) => !PageValues.IsList(p) && ReflectionMapper.IsNestedFormPropertyType(p);

    /// <summary>Whether the property <paramref name="p"/> of <paramref name="page"/> that holds a section locks
    /// what it holds.</summary>
    internal static bool Shuts(object page, PropertyInfo p) => Declared(page.GetType(), p) || ByItsCode(page.GetType(), page, p.Name);

    /// <summary>Every property of <paramref name="type"/> a request may write, and of the sections it nests: its
    /// key (<c>section-field</c>), and whether this caller cannot edit it. <paramref name="page"/>: the page as
    /// the server builds it, that its suppliers are asked on; without one only what is declared counts.</summary>
    internal static Dictionary<string, bool> Locks(Type type, object? page = null)
    {
        var locks = new Dictionary<string, bool>();
        Walk(type, page, page is not null, "", false, [], locks);
        return locks;
    }

    private static void Walk(Type type, object? page, bool asks, string prefix, bool withinALock, Type[] within, Dictionary<string, bool> locks)
    {
        var (shown, results) = (ShownSections(type), ResultStep(type, page));
        foreach (var p in ReflectionMapper.EditableProperties(type))
        {
            if (PageValues.IsList(p) || ReflectionMapper.IsEmbeddedView(p.PropertyType) || typeof(IComponent).IsAssignableFrom(p.PropertyType)) continue;
            var locked = withinALock || shown.Contains(p.Name) || results.Contains(p.Name) || Declared(type, p) || (asks && ByItsCode(type, page, p.Name));
            var key = prefix + Naming.CamelCase(p.Name);
            if (!IsSection(p)) locks[key] = locked;
            else if (p.PropertyType != type && !within.Contains(p.PropertyType))
                Walk(p.PropertyType, page is null ? null : PageValues.ValueOf(p, page), asks, key + "-", locked, [.. within, type], locks);
        }
    }

    /// <summary>The properties of the sections drawn as a list of properties, or dense: no inputs — but in one
    /// that holds tabs or a list, which is drawn as any other; and a grid or a form of its own in one stays as it
    /// is.</summary>
    private static HashSet<string> ShownSections(Type type)
    {
        var groups = new List<(SectionAttribute? Section, List<PropertyInfo> Properties)> { (null, []) };
        foreach (var p in ReflectionMapper.EditableProperties(type))
        {
            if (p.Find<SectionAttribute>() is { } section && (groups[^1].Section is not { } before || !ReflectionMapper.SameSection(section, before)))
                groups.Add((section, []));
            groups[^1].Properties.Add(p);
        }
        return groups.Where(g => g.Section is { } s && (s.PropertyList || s.Dense)
                && !g.Properties.Any(p => p.Find<TabAttribute>() is not null || p.Find<SubresourceAttribute>() is not null))
            .SelectMany(g => g.Properties.Where(p => !IsSection(p) && ReflectionMapper.GridRowType(p) is null).Select(p => p.Name)).ToHashSet();
    }

    /// <summary>The properties of the step a wizard shows what it did in: nobody edits those.</summary>
    private static HashSet<string> ResultStep(Type type, object? page)
    {
        if (!typeof(Wizard).IsAssignableFrom(type)) return [];
        try
        {
            if ((page as Wizard ?? (Wizard)Activator.CreateInstance(type)!).CompletionActionLabel is null) return [];
        }
        catch (Exception)
        {
            // it cannot say: its last step counts as one
        }
        var steps = ReflectionMapper.EditableProperties(type).Select(p => (p.Name, Step: p.Find<StepAttribute>()?.Step ?? 1)).ToList();
        var last = steps.Count == 0 ? 1 : steps.Max(s => s.Step);
        return last > 1 ? steps.Where(s => s.Step == last).Select(s => s.Name).ToHashSet() : [];
    }

    /// <summary>The keys of what the caller may not even see of <paramref name="type"/>: no text for them carries
    /// it.</summary>
    internal static IEnumerable<string> Unseen(Type type, string prefix = "", Type[]? within = null)
    {
        foreach (var p in ReflectionMapper.EditableProperties(type))
        {
            var key = prefix + Naming.CamelCase(p.Name);
            if (!ActionGuard.Authorized(p.Find<EyesOnlyAttribute>())) yield return key;
            else if (IsSection(p) && p.PropertyType != type && within?.Contains(p.PropertyType) != true)
                foreach (var inner in Unseen(p.PropertyType, key + "-", [.. within ?? [], type])) yield return inner;
        }
    }
}
