using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// Nested data objects in a form (Java: ReflectionFormFieldMapper's nested-form branch, the @Inline
// expansion in FormLayoutBuilder, SectionFormRenderer's inline triggers, FormViewSerializer's
// flattened state and RunMethodActionRunner's nested-form-action-<field>-<method> dispatch).
//
// A property holding a plain data object (a POCO: not a basic value, enum, collection, component,
// routed view or adapted type) is a NESTED FORM: its fields render with the ids prefixed by
// "<field>-". With [Inline] they expand straight into the host section (a full-row CustomField
// holding their form layout); without it they render as a sub-form (an outlined Card holding a
// level+1 Page titled after the field). The nested object's [Toolbar]/[Button] methods dispatch
// "nested-form-action-<field>-<method>" and run ON the (hydrated) nested object.
internal sealed partial class ReflectionMapper
{
    /// <summary>The action-id prefix of a nested object's method (Java's
    /// <c>nested-form-action-</c>).</summary>
    public const string NestedFormActionPrefix = "nested-form-action-";

    /// <summary>The field-id prefix of the nested form being mapped ("" at the top level, else
    /// "supplier-", "supplier-address-"…). AsyncLocal because the mapper is shared across requests;
    /// set and restored around each nested mapping.</summary>
    private static readonly AsyncLocal<string?> FieldPrefixLocal = new();

    /// <summary>The page level of the nested sub-form being mapped (0 at the top).</summary>
    private static readonly AsyncLocal<int> NestedLevelLocal = new();

    private static string FieldPrefix => FieldPrefixLocal.Value ?? "";

    private static readonly HashSet<Assembly> MateuAssemblies =
        [typeof(ButtonAttribute).Assembly, typeof(ReflectionMapper).Assembly, typeof(ActionDto).Assembly];

    /// <summary>Whether values of <paramref name="t"/> are plain data objects that render as a
    /// nested form: a concrete class with a public parameterless constructor, outside the BCL and
    /// Mateu, that is no collection, component, delegate or routed view.</summary>
    internal static bool IsNestedFormType(Type t)
    {
        if (!t.IsClass || t.IsAbstract || t.IsArray || t == typeof(string) || t.ContainsGenericParameters) return false;
        if (typeof(System.Collections.IEnumerable).IsAssignableFrom(t)) return false;
        if (typeof(IComponent).IsAssignableFrom(t) || typeof(Delegate).IsAssignableFrom(t)) return false;
        if (MateuAssemblies.Contains(t.Assembly)) return false;
        var ns = t.Namespace ?? "";
        if (ns == "System" || ns.StartsWith("System.") || ns == "Microsoft" || ns.StartsWith("Microsoft.")) return false;
        if (t.GetCustomAttribute<UIAttribute>() is not null) return false;
        // a listing / crud is an island (or a [Subresource]), never a nested form
        if (IsOrchestratorType(t)) return false;
        return t.GetConstructor(Type.EmptyTypes) is not null;
    }

    /// <summary>A property that renders as a nested form (a data object that is no island).</summary>
    internal bool IsNestedFormProperty(PropertyInfo p) =>
        GridRowType(p) is null && !IsIslandProperty(p) && IsNestedFormType(p.PropertyType);

    /// <summary>The same, without the adapter registry (state binding, column inference).</summary>
    internal static bool IsNestedFormPropertyType(PropertyInfo p) =>
        GridRowType(p) is null && IsNestedFormType(p.PropertyType);

    /// <summary>A nested form marked [Inline]: its fields expand into the host section.</summary>
    internal static bool IsInlineNestedForm(PropertyInfo p) =>
        p.Find<InlineAttribute>() is not null && IsNestedFormPropertyType(p);

    /// <summary>The wire id of a field at the current nesting (the prefix plus its camelCase name).</summary>
    private static string PrefixedFieldId(PropertyInfo p) => FieldPrefix + Naming.CamelCase(p.Name);

    /// <summary>A <c>${state…}</c> reference to a state key: the dotted form for an identifier,
    /// the bracket form otherwise (Java's ReflectionFormFieldMapper.stateExpression).</summary>
    private static string StateExpression(string key) =>
        System.Text.RegularExpressions.Regex.IsMatch(key, "^[A-Za-z_$][A-Za-z0-9_$]*$")
            ? "${state." + key + "}"
            : "${state['" + key + "']}";

    /// <summary>Runs <paramref name="map"/> with the field prefix extended by
    /// <paramref name="p"/>'s name (and, for a sub-form, the page level raised to
    /// <paramref name="level"/>).</summary>
    private static T WithinNested<T>(PropertyInfo p, int? level, Func<T> map)
    {
        var previousPrefix = FieldPrefixLocal.Value;
        var previousLevel = NestedLevelLocal.Value;
        FieldPrefixLocal.Value = FieldPrefix + Naming.CamelCase(p.Name) + "-";
        if (level is { } l) NestedLevelLocal.Value = l;
        try { return map(); }
        finally
        {
            FieldPrefixLocal.Value = previousPrefix;
            NestedLevelLocal.Value = previousLevel;
        }
    }

    /// <summary>The classes of the forms that hold the one being walked, set and restored around each.</summary>
    private static readonly AsyncLocal<IReadOnlyList<Type>?> HoldersLocal = new();

    /// <summary>Whether <paramref name="p"/> of an <paramref name="owner"/> would be a form inside one of
    /// its own class: a note that holds the note it answers, two classes that hold each other. It is
    /// not drawn nor validated (an empty one is drawn as a new object, that holds an empty one too:
    /// there was no end); its value still travels in the state (Java's HeldForms).</summary>
    private static bool RepeatsAHolder(PropertyInfo p, Type owner, object? value)
    {
        var held = value?.GetType() ?? p.PropertyType;
        return held == owner || HoldersLocal.Value?.Contains(held) == true;
    }

    /// <summary>What <paramref name="walk"/> does with a form that an <paramref name="owner"/> holds.</summary>
    private static T HeldBy<T>(Type owner, Func<T> walk)
    {
        var before = HoldersLocal.Value;
        HoldersLocal.Value = [.. before ?? [], owner];
        try { return walk(); }
        finally { HoldersLocal.Value = before; }
    }

    private static void HeldBy(Type owner, Action walk) => HeldBy(owner, () => { walk(); return 0; });

    /// <summary>The nested object a property holds, or a fresh one when it holds none.</summary>
    private static object NestedValue(PropertyInfo p, object instance) =>
        p.GetValue(instance) ?? Activator.CreateInstance(p.PropertyType)!;

    /// <summary>A nested-form property as its form component: the [Inline] expansion or the
    /// sub-form card (see the file summary).</summary>
    private ClientSideComponentDto MapNestedFormField(PropertyInfo p, object instance, bool readOnly, int columns) =>
        HeldBy(instance.GetType(), () => NestedFormField(p, instance, readOnly, columns));

    private ClientSideComponentDto NestedFormField(PropertyInfo p, object instance, bool readOnly, int columns)
    {
        // a lock on the section is one on all it holds
        readOnly = readOnly || EditableNow.Shuts(instance, p);
        var value = NestedValue(p, instance);
        var nestedType = value.GetType();
        readOnly = readOnly || nestedType.Find<ReadOnlyAttribute>() is not null;
        var fieldId = PrefixedFieldId(p);
        if (p.Find<InlineAttribute>() is not null)
        {
            var fields = WithinNested(p, null, () => MapFields(NestedFormProperties(nestedType, readOnly), value, readOnly, columns));
            var layout = Client(new FormLayoutMetadataDto { MaxColumns = columns }, null, FormRows(fields, columns));
            var body = Client(new VerticalLayoutMetadataDto(), null, [layout]) with { Style = "width: 100%;" };
            return Client(new CustomFieldMetadataDto("", body, columns), fieldId, []) with { Style = "width: 100%;" };
        }
        var level = NestedLevelLocal.Value + 1;
        var actionPrefix = NestedFormActionPrefix + fieldId + "-";
        var (toolbarMethods, buttonMethods) = NestedTriggerMethods(nestedType);
        var toolbar = toolbarMethods.Select(m => MapToolbarButton(m) with { ActionId = actionPrefix + Naming.CamelCase(m.Name) }).ToList();
        var buttons = buttonMethods.Select(m => MapButton(m) with { ActionId = actionPrefix + Naming.CamelCase(m.Name) }).ToList();
        // the sub-form's own sub-forms are level 1 again: Java builds a nested form's view afresh
        // (NestedFormFieldBuilder → getView), so its pages never go deeper than the first one
        var content = WithinNested(p, 0, () => FormCards(nestedType, value, readOnly));
        var page = Client(new PageMetadataDto(T(p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name)), null, null,
            toolbar, buttons)
        {
            Level = level,
            Badges = Badges(nestedType, value),
        }, null, content);
        return Client(new CardMetadataDto(page), fieldId, []) with { Style = "width: 100%;" };
    }

    /// <summary>The fields a nested form renders (the same filter as a top-level form).</summary>
    private List<PropertyInfo> NestedFormProperties(Type nestedType, bool readOnly) =>
        EditableProperties(nestedType).Where(Visible)
            .Where(p => readOnly || p.Find<VersionAttribute>() is null).ToList();

    /// <summary>A nested type's [Toolbar] methods and its [Button] methods that are no toolbar
    /// ones, each offered to the caller.</summary>
    private (List<MethodInfo> Toolbar, List<MethodInfo> Buttons) NestedTriggerMethods(Type nestedType)
    {
        var methods = nestedType.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).InDeclarationOrder()
            .Where(m => ForCurrentAudience(m) && Authorized(m.Find<EyesOnlyAttribute>())).ToList();
        return (methods.Where(m => m.Find<ToolbarAttribute>() != null).ToList(),
            // a bulk-bar button ([Button(ForGrid)]) is drawn above its grid, not with the form's
            methods.Where(m => m.Find<ButtonAttribute>() != null && m.Find<ToolbarAttribute>() == null
                               && ForGridOf(m) is null).ToList());
    }

    /// <summary>A section's inline nested objects' triggers as small buttons: the [Toolbar] ones
    /// for the title row, the [Button] ones for the row under the content (Java's
    /// SectionFormRenderer inline triggers, multi-section path only).</summary>
    private (List<ComponentDto> Toolbar, List<ComponentDto> Buttons) InlineTriggers(IReadOnlyList<PropertyInfo>? props)
    {
        var toolbar = new List<ComponentDto>();
        var buttons = new List<ComponentDto>();
        foreach (var p in (props ?? []).Where(p => IsInlineNestedForm(p) && IsNestedFormProperty(p)))
        {
            var actionPrefix = NestedFormActionPrefix + PrefixedFieldId(p) + "-";
            var (toolbarMethods, buttonMethods) = NestedTriggerMethods(p.PropertyType);
            toolbar.AddRange(toolbarMethods.Select(m => TriggerButton(MapToolbarButton(m), actionPrefix + Naming.CamelCase(m.Name))));
            buttons.AddRange(buttonMethods.Select(m => TriggerButton(MapButton(m), actionPrefix + Naming.CamelCase(m.Name))));
        }
        return (toolbar, buttons);
    }

    private static ComponentDto TriggerButton(ButtonDto button, string actionId) =>
        Client(new ButtonMetadataDto(button.Label!, actionId)
        {
            Color = "normal",
            Shortcut = button.Shortcut,
            Size = "small",
            Disabled = button.Disabled,
        }, null, []);

    /// <summary>The actions of every nested-form property of <paramref name="type"/> (one level),
    /// prefixed <c>nested-form-action-&lt;field&gt;-</c>, in Java's FieldActionCollector order over
    /// the nested class: [Action] methods (not validated, with their shortcut/options), the nested
    /// class's field actions, the [Button]/[Toolbar] methods with no [Action] (validated), the
    /// [Fab]s.</summary>
    internal List<ActionDto> NestedFormActions(Type type, object? instance = null) =>
        [.. NestedFormActions(type, 0, [type]), .. NestedLookupActions(type, instance)];

    /// <summary>The searches of the [Lookup] and [Searchable] fields drawn in the nested forms, under
    /// their whole ids (<c>search-supplier-address-city</c>): what the fields send. Of
    /// the properties in <paramref name="only"/> (a wizard's current step) when given.</summary>
    internal List<ActionDto> NestedLookupActions(Type type, object? instance, IEnumerable<PropertyInfo>? only = null)
    {
        var actions = new List<ActionDto>();
        void Walk(IEnumerable<PropertyInfo> properties, object? holder, string prefix, List<Type> holders)
        {
            var shown = properties.Where(p => IsDrawn(p, holder)).ToList();
            if (prefix.Length > 0) actions.AddRange(LookupActions(shown, prefix));
            foreach (var p in shown)
                if (FormHeld(p, holder, holders) is { } form)
                    Walk(EditableProperties(form), holder is null ? null : p.GetValue(holder),
                        prefix + Naming.CamelCase(p.Name) + "-", [.. holders, form]);
        }
        Walk(only ?? EditableProperties(type), instance, "", [type]);
        return actions;
    }

    /// <summary>Each [Lookup] drawn in the nested forms <paramref name="instance"/> holds, by its whole id, with the object holding it.</summary>
    internal List<(string FieldId, object Owner, PropertyInfo Property)> NestedLookupValues(Type type, object instance)
    {
        var found = new List<(string, object, PropertyInfo)>();
        void Walk(Type form, object holder, string prefix, List<Type> holders)
        {
            foreach (var p in EditableProperties(form).Where(p => ReadableValues.MayRead(p) && IsDrawn(p, holder)))
            {
                var fieldId = prefix + Naming.CamelCase(p.Name);
                if (prefix.Length > 0 && p.Find<LookupAttribute>() is not null) found.Add((fieldId, holder, p));
                if (FormHeld(p, holder, holders) is { } inner && p.GetValue(holder) is { } value)
                    Walk(inner, value, fieldId + "-", [.. holders, inner]);
            }
        }
        Walk(type, instance, "", [type]);
        return found;
    }

    /// <summary>The searches of <paramref name="properties"/>' lookups and selectors.</summary>
    private static IEnumerable<ActionDto> LookupActions(IReadOnlyCollection<PropertyInfo> properties, string prefix) =>
        properties.Where(p => p.Find<LookupAttribute>() is not null).Select(p => "search-" + prefix + Naming.CamelCase(p.Name))
            .Concat(properties.Where(p => p.Find<SearchableAttribute>() is not null).Select(p => "code-" + prefix + Naming.CamelCase(p.Name)))
            .Concat(properties.Where(p => p.Find<SearchableAttribute>() is not null).Select(p => "codesearch-" + prefix + Naming.CamelCase(p.Name)))
            .Select(id => new ActionDto(id, ValidationRequired: false));

    /// <summary>The property <paramref name="fieldId"/> names in the nested forms of <paramref name="form"/>
    /// and the object holding it; null when no such field is drawn for the caller.</summary>
    internal (object Owner, PropertyInfo Property)? FindNestedLookup(object form, string fieldId, IEnumerable<PropertyInfo>? only)
    {
        var owner = form;
        var properties = only ?? EditableProperties(form.GetType());
        List<Type> holders = [form.GetType()];
        var path = fieldId.Split('-');
        for (var i = 0; i < path.Length; i++)
        {
            var property = properties.FirstOrDefault(p => Naming.CamelCase(p.Name) == path[i]);
            if (property is null || !IsDrawn(property, owner)) return null;
            if (i == path.Length - 1) return (owner, property);
            if (FormHeld(property, owner, holders) is not { } type) return null;
            owner = NestedValue(property, owner);
            holders.Add(type);
            properties = EditableProperties(type);
        }
        return null;
    }

    private bool IsDrawn(PropertyInfo p, object? holder) =>
        Visible(p)
        && !(p.Find<HiddenAttribute>() is { } hidden && string.IsNullOrWhiteSpace(hidden.Value))
        && !(holder is IVisibilitySupplier visibility && visibility.IsHidden(p.Name));

    /// <summary>The class of the form <paramref name="p"/> holds; null when one of that class already holds it.</summary>
    private Type? FormHeld(PropertyInfo p, object? holder, List<Type> holders)
    {
        if (!IsNestedFormProperty(p) || holders.Count > MaxNestedFormDepth + 1) return null;
        var type = (holder is null ? null : p.GetValue(holder))?.GetType() ?? p.PropertyType;
        return holders.Contains(type) ? null : type;
    }

    /// <summary>How deep nested forms are walked for their actions (a cycle stops sooner; Java's
    /// ActionMapper.MAX_NESTED_FORM_DEPTH).</summary>
    private const int MaxNestedFormDepth = 6;

    /// <summary>The same, at any depth: a nested form's own nested forms' actions follow its own,
    /// under the path of fields (<c>nested-form-action-conditions-prices-applyRate</c>).</summary>
    private List<ActionDto> NestedFormActions(Type type, int depth, HashSet<Type> visiting)
    {
        var actions = new List<ActionDto>();
        void Add(ActionDto a)
        {
            if (actions.All(x => x.Id != a.Id)) actions.Add(a);
        }
        foreach (var p in EditableProperties(type).Where(p => IsNestedFormProperty(p) && Visible(p)))
        {
            var prefix = NestedFormActionPrefix + Naming.CamelCase(p.Name) + "-";
            var nestedType = p.PropertyType;
            var methods = nestedType.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).InDeclarationOrder()
                .Where(m => !m.IsSpecialName && ForCurrentAudience(m) && Authorized(m.Find<EyesOnlyAttribute>())).ToList();
            ActionDto Of(MethodInfo m, bool validates)
            {
                var a = new ActionDto(prefix + Naming.CamelCase(m.Name), ValidationRequired: validates)
                {
                    Shortcut = m.Find<ShortcutAttribute>()?.Keys,
                };
                if (m.ReturnType == typeof(LongTaskRun)) a = a with { Sse = true };
                return m.Find<ActionOptionsAttribute>() is { } options ? ActionOptionsOf(a, options) : a;
            }
            foreach (var m in methods.Where(m => m.Find<ActionAttribute>() != null)) Add(Of(m, false));
            foreach (var a in FieldActions(nestedType)) Add(a with { Id = prefix + a.Id });
            foreach (var m in methods.Where(m => m.Find<ActionAttribute>() == null
                                                 && (m.Find<ButtonAttribute>() != null || m.Find<ToolbarAttribute>() != null)))
                // a bulk-bar action works on its grid's selected rows: no submit of the form
                Add(Of(m, !IsBulkBarOnly(m)));
            foreach (var m in methods.Where(m => m.Find<FabAttribute>() != null)) Add(Of(m, false));
            // the nested form's own nested forms, at any depth: a sub-tab's action bar is
            // advertised like a first-level one
            if (depth < MaxNestedFormDepth && visiting.Add(nestedType))
            {
                try
                {
                    foreach (var a in NestedFormActions(nestedType, depth + 1, visiting))
                        Add(a with { Id = prefix + a.Id[NestedFormActionPrefix.Length..] });
                }
                finally { visiting.Remove(nestedType); }
            }
        }
        return actions;
    }

    /// <summary>A nested object's state: a nested map of its own field values, nulls dropped,
    /// nested objects recursively (Java's FormViewSerializer). The fragment state also carries it
    /// flattened under the prefixed ids (<see cref="NestedFormState.Flatten"/>).</summary>
    private NestedFormState NestedStateOf(object value)
    {
        var state = new NestedFormState();
        foreach (var kv in InitialDataOf(value.GetType(), value))
            if (kv.Value is not null) state[kv.Key] = kv.Value;
        return state;
    }
}

/// <summary>The state of a nested data object as it rides in initialData: a nested map. The
/// fragment state carries it again flattened, each entry under <c>&lt;field&gt;-&lt;key&gt;</c>,
/// recursively — what the nested fields bind to.</summary>
internal sealed class NestedFormState : Dictionary<string, object?>
{
    /// <summary><paramref name="state"/> plus every nested-form map flattened under its prefixed
    /// keys; the same dictionary when there is none.</summary>
    internal static IReadOnlyDictionary<string, object?> Flatten(IReadOnlyDictionary<string, object?> state)
    {
        if (!state.Values.Any(v => v is NestedFormState)) return state;
        var flat = new Dictionary<string, object?>(state);
        foreach (var (key, value) in state)
            if (value is NestedFormState nested)
            {
                flat[key] = Level(nested);
                AddFlattened(flat, key + "-", nested);
            }
        return flat;
    }

    private static void AddFlattened(Dictionary<string, object?> into, string prefix, NestedFormState nested)
    {
        foreach (var (key, value) in nested)
        {
            into[prefix + key] = value is NestedFormState level ? Level(level) : value;
            if (value is NestedFormState deeper) AddFlattened(into, prefix + key + "-", deeper);
        }
    }

    /// <summary>A level's map in the fragment state also carries its own nested forms flattened
    /// (<c>conditions</c> holds <c>prices-season</c>), as Java's state does at every level; the
    /// initialData keeps the plain nested map.</summary>
    private static NestedFormState Level(NestedFormState nested)
    {
        if (!nested.Values.Any(v => v is NestedFormState)) return nested;
        var level = new NestedFormState();
        foreach (var (key, value) in nested) level[key] = value;
        foreach (var (key, value) in nested)
            if (value is NestedFormState deeper)
            {
                level[key] = Level(deeper);
                AddFlattened(level, key + "-", deeper);
            }
        return level;
    }
}
