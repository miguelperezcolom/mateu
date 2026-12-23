using System.ComponentModel.DataAnnotations;
using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// Page metadata: banners, badges, KPIs, FABs, header extras, width/type (Java: PageMetadataExtractor, PageWidthResolver, PageTypeResolver).
internal sealed partial class ReflectionMapper
{
    /// <summary>Client-side field validations from the bean-validation constraints (mirrors Java's
    /// ConstraintValidationMapper condition for condition and message for message), per field in
    /// Java's order: the length bounds ([StringLength] / [MinLength] / [MaxLength] = Java's @Size, one
    /// entry per declared bound, "Size must be between MIN and MAX"), [Range] (= @Min/@Max, "Must be
    /// at least/at most N"), [RegularExpression] (= @Pattern, "Invalid format"), then [Required]
    /// ("Cannot be empty"). An absent value satisfies every bound but the required one (Bean
    /// Validation's reading). A [Hidden("expr")] field's constraints are relaxed while it is hidden,
    /// as Java's ValidationMapper does. Emitted in field-declaration order.</summary>
    private List<ValidationDto> MapValidations(Type type, IReadOnlyCollection<PropertyInfo>? only = null)
    {
        var validations = new List<ValidationDto>();
        AddValidations(type, only, "", validations, 0);
        // the class's cross-field [FormValidation]s after the field constraints (Java's
        // ValidationMapper: field-level, then the class @Validation annotations)
        validations.AddRange(type.GetCustomAttributes<FormValidationAttribute>(inherit: true)
            .Select(v => new ValidationDto(v.Condition, v.FieldId, T(v.Message))));
        return validations;
    }

    /// <summary>The constraints of a grid row edited in place (RowEditing), one per cell the user can
    /// fill in: <c>fieldId</c> is the column, <c>state</c> in the condition is the row.</summary>
    internal List<ValidationDto> RowValidations(Type rowType)
    {
        var validations = new List<ValidationDto>();
        AddValidations(rowType, RowCells(rowType).ToList(), "", validations, 0);
        return validations;
    }

    private static IEnumerable<PropertyInfo> RowCells(Type rowType) =>
        EditableProperties(rowType).Where(p => p.Find<HiddenAttribute>() is null && !HiddenInList(p));

    /// <summary>"Lines 2 · Concept: Cannot be empty" for every broken cell of the grids edited in
    /// place: their rows are this form's input (a row with a form of its own is checked when that
    /// form is sent).</summary>
    private IEnumerable<string> RowViolations(Type type, object instance, int depth = 0)
    {
        foreach (var p in EditableProperties(type).Where(p => p.CanRead && IsEditable(type, p)))
        {
            if (p.Find<HiddenAttribute>()?.Value is { } hidden && !string.IsNullOrWhiteSpace(hidden)) continue;
            if (IsInlineNestedForm(p))
            {
                if (depth < 8 && p.GetValue(instance) is { } nested)
                    foreach (var broken in RowViolations(nested.GetType(), nested, depth + 1)) yield return broken;
                continue;
            }
            if (!RowEditing.InPlace(p) || p.GetValue(instance) is not System.Collections.IEnumerable rows) continue;
            var number = 0;
            foreach (var row in rows)
            {
                number++;
                if (row is null) continue;
                foreach (var (cell, message) in BrokenConstraints(row.GetType(), row, RowCells(row.GetType()).Contains))
                    yield return $"{LabelOf(p)} {number} · {LabelOf(cell)}: {T(message)}";
            }
        }
    }

    private string LabelOf(PropertyInfo p) => T(p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name));

    /// <summary>The constraints of <paramref name="type"/>'s fields under <paramref name="prefix"/>,
    /// in declaration order; an [Inline] nested object's fields are the page's and are added in place
    /// under the prefixed ids, recursively (Java's ValidationMapper.addFieldValidations). A
    /// non-inline nested object is not descended.</summary>
    private void AddValidations(Type type, IReadOnlyCollection<PropertyInfo>? only, string prefix,
        List<ValidationDto> validations, int depth)
    {
        foreach (var p in EditableProperties(type).Where(p => p is { CanRead: true, CanWrite: true }
                     && (only is null || only.Contains(p)) && IsEditable(type, p)))
        {
            if (IsInlineNestedForm(p))
            {
                if (depth < 8)
                    AddValidations(p.PropertyType, null, prefix + Naming.CamelCase(p.Name) + "-", validations, depth + 1);
                continue;
            }
            var fieldId = prefix + Naming.CamelCase(p.Name);
            var reference = $"state['{fieldId}']";
            var field = new List<ValidationDto>();
            // An absent value satisfies a bound (Bean Validation's reading — requiring it is
            // [Required]'s job), so an optional ranged field left empty passes.
            var absent = $"{reference} == null || {reference} === ''";
            // a length bound HOLDS when the value is valid; an absent value and one with no length
            // (a number) pass — Java's ConstraintValidationMapper.sized, character for character
            var sized = $"{reference} == null || {reference} === '' || {reference}.length === undefined || {reference}.length";
            foreach (var bound in LengthBounds(p))
            {
                if (bound.Min > 0)
                    field.Add(new ValidationDto($"{sized} >= {bound.Min}", fieldId, bound.Message));
                if (bound.Max is { } maxLength)
                    field.Add(new ValidationDto($"{sized} <= {maxLength}", fieldId, bound.Message));
            }
            if (p.GetCustomAttributes(inherit: true)
                    .OfType<System.ComponentModel.DataAnnotations.RangeAttribute>().FirstOrDefault() is { } range)
            {
                // The bounds go into a client EXPRESSION, so they are written invariantly: on a
                // server whose culture uses a decimal comma, [Range(0, double.MaxValue)] became
                // "<= 1,7976931348623157E+308" — not an expression — and Save never left the browser.
                // An open bound (±MaxValue, ±∞) constrains nothing and is not sent.
                if (Bound(range.Minimum) is { } min)
                    field.Add(new ValidationDto(
                        $"{absent} || {reference} >= {min}", fieldId, $"Must be at least {min}"));
                if (Bound(range.Maximum) is { } max)
                    field.Add(new ValidationDto(
                        $"{absent} || {reference} <= {max}", fieldId, $"Must be at most {max}"));
            }
            if (PatternOf(p) is { } pattern)
                field.Add(new ValidationDto(
                    $"{absent} || /{pattern.Regexp}/.test({reference})", fieldId, pattern.Message));
            // a field rule by scope wins over [Required], both ways: an override-required field gets
            // the same check, an override-optional one none
            var rules = FieldRuleOverrides.Of(type, p.Name);
            if (rules.Required ?? p.GetCustomAttributes(inherit: true)
                    .Any(a => a is System.ComponentModel.DataAnnotations.RequiredAttribute))
                field.Add(new ValidationDto(
                    p.Find<MultilingualAttribute>() != null
                        ? MainLanguageCondition(reference, MultilingualSupport.Current.LanguagesOf(p)[0])
                        : RequiredCondition(reference),
                    fieldId, "Cannot be empty"));
            // ...and a field it SHOWS is no longer relaxed by its [Hidden("expression")]
            if (!rules.Shown && p.Find<HiddenAttribute>()?.Value is { } hidden && !string.IsNullOrWhiteSpace(hidden))
                field = field.Select(v => v with { Condition = $"({hidden}) || ({v.Condition})" }).ToList();
            validations.AddRange(field.Select(v => v with { Message = T(v.Message) }));
        }
    }

    /// <summary>Whether the user can EDIT <paramref name="p"/> of a <paramref name="type"/> view (Java's
    /// <c>PageFormBuilder.isEditable</c>): not [ReadOnly] / [PlainText] (on the property, or on the
    /// view class), not locked by a [ReadOnlyUnless] (property or class) or a [DisabledUnless] the
    /// caller does not satisfy. Only these fields carry their constraints — to the client and in the
    /// server's re-check: a constraint the user cannot fix would block the submit for ever
    /// (conformance cases <c>validation-locked</c>, <c>validation-unless</c>,
    /// <c>validation-read-only-view</c>). The server never WRITES the locked ones either
    /// (<see cref="ActionGuard.MayWrite"/>).</summary>
    /// <para>A field rule by scope (IFieldOverrideStore) that hides the field or makes it read-only
    /// takes it out (a hidden field has no input to fix a constraint in); one that makes it editable
    /// lifts its [ReadOnly] — nothing else.</para>
    internal static bool IsEditable(Type type, PropertyInfo p) =>
        FieldRuleOverrides.Of(type, p.Name) is var rules
        && !rules.Hidden
        && !rules.Locked
        && (rules.Unlocked || p.Find<ReadOnlyAttribute>() is null)
        && p.Find<GeneratedValueAttribute>() is null
        && !LockedOutsideCreation(p)
        && p.Find<PlainTextAttribute>() is null
        && type.Find<ReadOnlyAttribute>() is null
        && type.Find<PlainTextAttribute>() is null
        && p.DeclaringType?.Find<PlainTextAttribute>() is null
        && ActionGuard.Authorized(p.Find<ReadOnlyUnlessAttribute>())
        && ActionGuard.Authorized(type.Find<ReadOnlyUnlessAttribute>())
        && (p.DeclaringType is not { } owner || ActionGuard.Authorized(owner.Find<ReadOnlyUnlessAttribute>()))
        && ActionGuard.Authorized(p.Find<DisabledUnlessAttribute>());

    /// <summary>Java's <c>Integer.MAX_VALUE</c>: what an open maximum reads as in a length message
    /// ("Size must be between 3 and 2147483647"), so the three servers say the same.</summary>
    private const int OpenLength = int.MaxValue;

    /// <summary>A declared length bound: [StringLength(max, MinimumLength = min)], [MinLength(min)],
    /// [MaxLength(max)] — Java's @Size(min, max). <c>Max</c> is null for an open maximum.</summary>
    private sealed record LengthBound(int Min, int? Max, string Message);

    private static List<LengthBound> LengthBounds(PropertyInfo p)
    {
        var bounds = new List<LengthBound>();
        foreach (var a in p.GetCustomAttributes(inherit: true))
        {
            int min;
            int? max;
            switch (a)
            {
                case StringLengthAttribute s:
                    (min, max) = (s.MinimumLength, s.MaximumLength);
                    break;
                case MinLengthAttribute m:
                    (min, max) = (m.Length, null);
                    break;
                // [MaxLength] without a length (-1) is the database's "as long as it gets": no bound
                case MaxLengthAttribute m:
                    (min, max) = (0, m.Length < 0 ? null : m.Length);
                    break;
                default:
                    continue;
            }
            min = Math.Max(min, 0);
            if (max is OpenLength) max = null;
            if (min == 0 && max is null) continue;
            bounds.Add(new LengthBound(min, max,
                MessageOf((ValidationAttribute)a, p, $"Size must be between {min} and {max ?? OpenLength}")));
        }
        return bounds;
    }

    /// <summary>A declared [RegularExpression] (Java's @Pattern): the regexp as written — the
    /// browser evaluates it with RegExp.test too, so it must be JavaScript-compatible — and its
    /// message ("Invalid format" by default).</summary>
    private sealed record PatternConstraint(string Regexp, string Message);

    private static PatternConstraint? PatternOf(PropertyInfo p) =>
        p.GetCustomAttributes(inherit: true).OfType<RegularExpressionAttribute>().FirstOrDefault() is { } r
            ? new PatternConstraint(r.Pattern, MessageOf(r, p, "Invalid format"))
            : null;

    /// <summary>A constraint's message: its ErrorMessage when declared (formatted the .NET way,
    /// <c>{0}</c> = the field's label), else Java's default text.</summary>
    private static string MessageOf(ValidationAttribute attribute, PropertyInfo p, string fallback)
    {
        if (string.IsNullOrEmpty(attribute.ErrorMessage)) return fallback;
        try
        {
            return attribute.FormatErrorMessage(p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name));
        }
        catch (FormatException)
        {
            return attribute.ErrorMessage;
        }
    }

    /// <summary>A required field holds a value: not null, not a cleared input, not an empty list —
    /// while 0 and false ARE values (a bare <c>state['x']</c> rejected both). Java's
    /// ConstraintValidationMapper.required, character for character.</summary>
    /// <summary>A required multilingual field: a text in its MAIN language (Java's requiredOf).</summary>
    internal static string MainLanguageCondition(string reference, string main)
    {
        var text = $"{reference}['{main.Replace("'", "")}']";
        return $"{reference} != null && {text} != null && /\\S/.test({text})";
    }

    internal static string RequiredCondition(string reference) =>
        $"{reference} != null && {reference} !== '' && ({reference}.length === undefined || {reference}.length > 0)";

    /// <summary>The title the client gives its own validation toast (Java's ServerConstraintCheck.TITLE).</summary>
    public const string ValidationTitle = "There are validation errors";

    /// <summary>The server's own check of the constraints <see cref="MapValidations"/> sends the
    /// client — same properties, same messages: "• Label: message" per broken one, empty when the
    /// instance is valid. Run before a [Button] action (advertised validationRequired), because the
    /// browser is not to be trusted, nor the only client.</summary>
    internal List<string> Violations(Type type, object instance) =>
        BrokenConstraints(type, instance)
            .Select(b => $"• {T(b.Property.Find<LabelAttribute>()?.Value ?? Naming.Humanize(b.Property.Name))}: {T(b.Message)}")
            .Concat(RowViolations(type, instance).Select(b => $"• {b}"))
            .ToList();

    /// <summary>"Label: message" for every length / range / pattern constraint a CRUD record breaks,
    /// over the properties its form renders (<paramref name="mode"/> "new" | "edit": a
    /// [HiddenInCreate] / [HiddenInEditor] field sent no validation, so it is not checked) — the
    /// server-side leg of a crud save and of an inline-edited row (Java's FilteredAutoCrud.save /
    /// updateRow → ServerConstraintCheck). [Required] is reported separately by the caller.</summary>
    internal List<string> CrudConstraintViolations(Type element, object entity, string mode) =>
        InCrudForm(mode, () => BrokenConstraints(element, entity, p => !HiddenInForm(p, mode), includeRequired: false))
            .Select(b => $"{T(b.Property.Find<LabelAttribute>()?.Value ?? Naming.Humanize(b.Property.Name))}: {T(b.Message)}")
            .Concat(RowViolations(element, entity))
            .ToList();

    /// <summary>The constraints the instance breaks, in Java's ServerConstraintCheck order per field
    /// (required, length, range, pattern). A [Hidden("expr")] field is the browser's to judge and is
    /// skipped; an absent optional value (null, or a blank input) satisfies every bound.</summary>
    private static List<(PropertyInfo Property, string Message)> BrokenConstraints(Type type, object instance,
        Func<PropertyInfo, bool>? include = null, bool includeRequired = true)
    {
        var broken = new List<(PropertyInfo, string)>();
        AddViolations(type, instance, broken, 0, include, includeRequired);
        return broken;
    }

    /// <summary>The broken constraints of <paramref name="instance"/>, an [Inline] nested object's
    /// fields checked with the page (with their own labels; a fresh object when the field is null),
    /// recursively (Java's ServerConstraintCheck.check).</summary>
    private static void AddViolations(Type type, object instance, List<(PropertyInfo, string)> broken, int depth,
        Func<PropertyInfo, bool>? include, bool includeRequired)
    {
        var invariant = System.Globalization.CultureInfo.InvariantCulture;
        foreach (var p in EditableProperties(type).Where(p => p is { CanRead: true, CanWrite: true }))
        {
            if (include is not null && !include(p)) continue;
            // a field the user cannot edit carries no constraint (the client got none for it)
            if (!IsEditable(type, p)) continue;
            // a field rule by scope: what the client was told, checked the same
            var rules = FieldRuleOverrides.Of(type, p.Name);
            if (!rules.Shown && p.Find<HiddenAttribute>()?.Value is { } hidden && !string.IsNullOrWhiteSpace(hidden)) continue;
            if (IsInlineNestedForm(p))
            {
                if (depth < 8)
                {
                    var nested = p.GetValue(instance) ?? Activator.CreateInstance(p.PropertyType)!;
                    AddViolations(nested.GetType(), nested, broken, depth + 1, include, includeRequired);
                }
                continue;
            }
            var value = p.GetValue(instance);
            var absent = value is null || value is string { Length: 0 }
                         || (value is System.Collections.ICollection { Count: 0 });
            // a multilingual field is absent while its MAIN language has no text
            if (p.Find<MultilingualAttribute>() != null)
                absent = value is not System.Collections.IDictionary texts
                         || string.IsNullOrWhiteSpace(texts[MultilingualSupport.Current.LanguagesOf(p)[0]]?.ToString());
            if (includeRequired && absent && (rules.Required ?? p.GetCustomAttributes(inherit: true)
                    .Any(a => a is RequiredAttribute)))
                broken.Add((p, "Cannot be empty"));
            // what the client calls absent: null or a cleared input (an empty list still has a length)
            if (value is null || value is string { Length: 0 }) continue;
            var length = value switch
            {
                string text => text.Length,
                Array array => array.Length,
                System.Collections.ICollection collection => collection.Count,
                _ => -1,
            };
            if (length >= 0)
                foreach (var bound in LengthBounds(p))
                    if ((bound.Min > 0 && length < bound.Min) || (bound.Max is { } maxLength && length > maxLength))
                        broken.Add((p, bound.Message));
            if (!absent && value is IConvertible
                && p.GetCustomAttributes(inherit: true).OfType<RangeAttribute>().FirstOrDefault() is { } range)
            {
                var number = Convert.ToDouble(value, invariant);
                // the same literals the client got (Bound): an open bound constrains nothing
                if (Bound(range.Minimum) is { } min && number < double.Parse(min, invariant))
                    broken.Add((p, $"Must be at least {min}"));
                if (Bound(range.Maximum) is { } max && number > double.Parse(max, invariant))
                    broken.Add((p, $"Must be at most {max}"));
            }
            // a FIND, not a full match: the client tests the same regexp with JS RegExp.test (Java's
            // ServerConstraintCheck uses Matcher.find for the same reason); a regexp that runs away
            // counts as not matching rather than holding the request
            if (value is string text2 && PatternOf(p) is { } pattern)
            {
                bool matches;
                try
                {
                    matches = System.Text.RegularExpressions.Regex.IsMatch(text2, pattern.Regexp,
                        System.Text.RegularExpressions.RegexOptions.None, TimeSpan.FromSeconds(1));
                }
                catch (System.Text.RegularExpressions.RegexMatchTimeoutException)
                {
                    matches = false;
                }
                if (!matches) broken.Add((p, pattern.Message));
            }
        }
    }

    /// <summary>A [Range] bound as an invariant number literal, or null for an open bound.</summary>
    private static string? Bound(object? value)
    {
        if (value is null) return null;
        var d = System.Convert.ToDouble(value, System.Globalization.CultureInfo.InvariantCulture);
        if (double.IsInfinity(d) || double.IsNaN(d) || d >= double.MaxValue || d <= double.MinValue
            || d >= int.MaxValue && value is int || d <= int.MinValue && value is int)
            return null;
        return d.ToString("R", System.Globalization.CultureInfo.InvariantCulture);
    }

    /// <summary>Client-side rules of a view (mirrors Java's RuleMapper.createRules): [Disabled]
    /// fields disable unconditionally, [Hidden(expr)] fields hide while the expression is truthy,
    /// and an IRuleSupplier contributes programmatic rules.</summary>
    internal List<RuleDto> MapRules(Type type, object? instance)
    {
        // the class's own [Rule]s first, in declaration order (Java: getAnnotationsByType(Rule))
        var rules = type.GetCustomAttributes<RuleAttribute>(inherit: true).Select(r => new RuleDto(
            r.Filter, r.Action, r.FieldName, r.FieldAttribute, string.IsNullOrEmpty(r.Value) ? null : r.Value,
            r.Expression, r.Result, string.IsNullOrEmpty(r.ActionId) ? null : r.ActionId)).ToList();
        foreach (var p in EditableProperties(type))
        {
            var fieldId = Naming.CamelCase(p.Name);
            if (p.Find<DisabledAttribute>() != null
                || !Authorized(p.Find<DisabledUnlessAttribute>()))
                rules.Add(new RuleDto("true", "SetDataValue", fieldId, "disabled", null, "true", "Continue", null));
            // an unconditional [Hidden] gives way to a field rule by scope that decides the field's
            // visibility (shown: it is an input now; hidden: it is not rendered at all)
            if (p.Find<HiddenAttribute>() is { } hidden
                && !(string.IsNullOrWhiteSpace(hidden.Value) && FieldRuleOverrides.Of(type, p.Name).Visible is not null))
                rules.Add(new RuleDto("true", "SetDataValue", fieldId, "hidden", null,
                    string.IsNullOrWhiteSpace(hidden.Value) ? "true" : hidden.Value, "Continue", null));
        }
        // fields the form disables for this request, after the declared ones (Java's RuleMapper:
        // DisabledSupplier → a disabled rule)
        if (instance is IDisabledSupplier disabledSupplier)
            foreach (var p in EditableProperties(type).Where(p => disabledSupplier.IsDisabled(p.Name)))
                rules.Add(new RuleDto("true", "SetDataValue", Naming.CamelCase(p.Name), "disabled", null, "true", "Continue", null));
        if (instance is IRuleSupplier supplier)
            rules.AddRange(supplier.Rules().Select(r => new RuleDto(
                r.Filter, r.Action, r.FieldName, r.FieldAttribute, r.Value, r.Expression, r.Result, r.ActionId)));
        PinFieldRuleOverrides(type, rules);
        return rules;
    }

    /// <summary>A field rule by scope (IFieldOverrideStore) wins over the view's own client rules:
    /// when one of them also drives the <c>required</c> or <c>hidden</c> of an overridden field, a
    /// rule pinning the override is appended LAST, so the dynamic rule cannot flip it back in the
    /// browser. With no competing rule nothing is added (Java's RuleMapper.pinFieldRuleOverrides).</summary>
    internal static void PinFieldRuleOverrides(Type type, List<RuleDto> rules)
    {
        if (rules.Count == 0) return;
        var overrides = FieldRuleOverrides.ForView(type);
        if (overrides.Count == 0) return;
        var pins = new List<RuleDto>();
        foreach (var (fieldId, rule) in overrides)
        {
            if (rule.Required is { } required && Drives(rules, fieldId, "required"))
                pins.Add(Pin(fieldId, "required", required));
            if (rule.Visible is { } visible && Drives(rules, fieldId, "hidden"))
                pins.Add(Pin(fieldId, "hidden", !visible));
        }
        rules.AddRange(pins);

        static bool Drives(List<RuleDto> rules, string fieldId, string attribute) =>
            rules.Any(r => string.Equals(r.FieldAttribute, attribute, StringComparison.Ordinal)
                           && r.FieldName is { } names
                           && names.Split(',').Any(n => n.Trim() == fieldId));

        static RuleDto Pin(string fieldId, string attribute, bool value) =>
            new("true", "SetDataValue", fieldId, attribute, null, value ? "true" : "false", "Continue", null);
    }

    private static List<BannerDto> Banners(Type type, object instance) =>
        // the banners the page supplies in code win over its [Banner] methods (Java's
        // PageMetadataExtractor.getBanners)
        instance is IBannerSupplier supplier
            ? (supplier.Banners() ?? []).Select(SyncHandler.BannerOf).ToList()
            : type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).InDeclarationOrder()
            .Where(m => m.Find<BannerAttribute>() != null)
            .Select(m =>
            {
                var a = m.Find<BannerAttribute>()!;
                var desc = m.ReturnType == typeof(string) ? m.Invoke(instance, [])?.ToString() : null;
                return new BannerDto(a.Theme.ToString().ToUpperInvariant(), a.Title, desc)
                {
                    HasCloseButton = a.Closeable, TimeoutSeconds = a.TimeoutSeconds,
                };
            })
            .ToList();

    private static List<BadgeDto> Badges(Type type, object instance) =>
        // the badges the page supplies in code win over [HeaderBadge] properties; a blank one is
        // skipped (Java's PageMetadataExtractor.getBadges)
        instance is IHeaderBadgesSupplier supplier
            ? (supplier.HeaderBadges() ?? []).Where(b => b is not null && !string.IsNullOrWhiteSpace(b.Text))
                .Select(b => new BadgeDto(b.Text, b.Color ?? "normal") { Primary = b.Primary, Small = b.Small, Pill = b.Pill })
                .ToList()
            : EditableProperties(type)
            // a property the caller may not read says nothing in the header either: its badge, KPI
            // and timestamp are its value (Java's PageMetadataExtractor)
            .Where(p => p.Find<HeaderBadgeAttribute>() != null && ReadableValues.MayRead(p))
            .Select(p => (text: HeaderBadgeText(p, instance), color: p.Find<HeaderBadgeAttribute>()!.Color))
            .Where(x => !string.IsNullOrWhiteSpace(x.text))
            .Select(x => new BadgeDto(x.text!, x.color))
            .ToList();

    /// <summary>A [HeaderBadge] chip's text (Java's @BadgeInHeader): a bool shows its label while
    /// true and nothing while false; anything else shows its value.</summary>
    private static string? HeaderBadgeText(PropertyInfo p, object instance)
    {
        var value = p.GetValue(instance);
        if ((Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType) != typeof(bool))
            return value?.ToString();
        if (value is not true) return null;
        var label = p.Find<HeaderBadgeAttribute>()!.Label;
        return string.IsNullOrWhiteSpace(label)
            ? p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name)
            : label;
    }

    /// <summary>KPI cards for the page header (mirrors Java's PageMetadataExtractor.getKpis): from
    /// [Kpi] methods (the title is the attribute, the value is the call result) AND from [Kpi]
    /// properties (the property value is the text; the property is hoisted out of the form body).</summary>
    private static List<KpiDto> Kpis(Type type, object instance)
    {
        var fromFields = EditableProperties(type)
            .Where(p => ReadableValues.MayRead(p))
            .SelectMany(p => p.FindAll<KpiAttribute>()
                .Select(k => KeyFigure(k.Title, p.GetValue(instance), p.Find<MoneyAttribute>() is not null, ToneOf(instance, p.Name))));
        var fromMethods = type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).InDeclarationOrder()
            .Where(m => m.GetParameters().Length == 0)
            .SelectMany(m =>
            {
                var kpis = m.FindAll<KpiAttribute>();
                if (kpis.Count == 0) return [];
                var value = m.Invoke(instance, []);
                return kpis.Select(k => KeyFigure(k.Title, value, false, ToneOf(instance, m.Name)));
            });
        return fromFields.Concat(fromMethods).ToList();
    }

    /// <summary>A key figure on the wire: a date, a time and an amount of money travel as plain text
    /// (ISO, invariant) with their type, so the client writes them in the UI's locale; anything else
    /// as its text (Java's KeyFigures).</summary>
    private static KpiDto KeyFigure(string title, object? value, bool money, string? tone)
    {
        var invariant = System.Globalization.CultureInfo.InvariantCulture;
        var (text, type) = value switch
        {
            null => ("", (string?)null),
            DateOnly date => (date.ToString("yyyy-MM-dd", invariant), "date"),
            DateTime at => (at.ToString("yyyy-MM-ddTHH:mm:ss", invariant), "dateTime"),
            DateTimeOffset at => (at.ToString("yyyy-MM-ddTHH:mm:sszzz", invariant), "dateTime"),
            TimeOnly time => (time.ToString("HH:mm:ss", invariant), "time"),
            IFormattable number when money => (number.ToString(null, invariant), "money"),
            _ => (value.ToString() ?? "", null),
        };
        return new KpiDto(title, text) { Tone = tone, DataType = type };
    }

    /// <summary>The tone the page gives to a key figure or a tab (IToneSupplier), as the wire says it;
    /// null for none.</summary>
    private static string? ToneOf(object? page, string name) =>
        page is IToneSupplier supplier && supplier.ToneOf(name) is { } tone && tone != StatusType.None
            ? tone.ToString().ToLowerInvariant()
            : null;

    /// <summary>Floating action buttons from [Fab] methods (the method name is the action id).</summary>
    private List<FabDto> Fabs(Type type) =>
        type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).InDeclarationOrder()
            .Where(m => m.Find<FabAttribute>() != null && Authorized(m.Find<EyesOnlyAttribute>()))
            // sorted by order, which does not travel (Java's FabDto has no order member)
            .OrderBy(m => m.Find<FabAttribute>()!.Order)
            .Select(m =>
            {
                var a = m.Find<FabAttribute>()!;
                return new FabDto(a.Icon, Naming.CamelCase(m.Name))
                {
                    Label = a.Label ?? m.Find<LabelAttribute>()?.Value ?? Naming.Humanize(m.Name),
                    ButtonStyle = a.ButtonStyle,
                };
            })
            .ToList();

    /// <summary>The view's [WelcomeBanner], when declared. Inherited from a base class (the Java
    /// annotation is @Inherited), so the lookup walks the base-type chain like PageTypeOf does.</summary>
    private static WelcomeBannerAttribute? WelcomeBannerOf(Type type)
    {
        for (var t = type; t is not null; t = t.BaseType)
            if (t.Find<WelcomeBannerAttribute>() is { } banner) return banner;
        return null;
    }

    /// <summary>The view's declared page width as its wire name (fixed|fullWidth|edgeToEdge — the
    /// lowercase-camel Java enum names), or null when neither [PageWidth] on the class nor the
    /// IPageWidthSupplier hook says anything (the renderer then infers the width from the page
    /// content). The attribute on the concrete view wins over the hook (mirrors Java's
    /// PageWidthResolver).</summary>
    /// <summary>Previous/next peer-object arrows from an IPeerNavigationSupplier, as the wire DTO;
    /// null when the page supplies none (mirrors Java's PageMetadataExtractor.getPeerNav).</summary>
    /// <summary>The breadcrumb trail the page declares: an IBreadcrumbsSupplier wins over its
    /// [Breadcrumb] attributes; null when it declares none (mirrors Java's
    /// PageSectionExtractor.getBreadcrumbs → PageMapper).</summary>
    internal static IReadOnlyList<BreadcrumbDto>? BreadcrumbsOf(Type type, object? instance)
    {
        if (instance is IBreadcrumbsSupplier supplier)
            return supplier.Breadcrumbs()?.Select(b => new BreadcrumbDto(b.Text, b.Link)).ToList();
        var declared = type.GetCustomAttributes<BreadcrumbAttribute>().ToList();
        return declared.Count > 0 ? declared.Select(b => new BreadcrumbDto(b.Label, b.Url)).ToList() : null;
    }

    internal static PeerNavDto? PeerNavOf(object? instance)
    {
        if ((instance as IPeerNavigationSupplier)?.Peers() is { } p)
            return new PeerNavDto(p.PrevLabel, p.PrevRoute, p.NextLabel, p.NextRoute);
        return null;
    }

    /// <summary>The header's record/context switcher from an IRecordSwitcherSupplier, as the wire
    /// DTO; null when the page supplies none (mirrors Java's PageMapper.mapSwitcher).</summary>
    internal static RecordSwitcherDto? SwitcherOf(object? instance)
    {
        if ((instance as IRecordSwitcherSupplier)?.Switcher() is not { } s) return null;
        return new RecordSwitcherDto(
            (s.Options ?? []).Select(MapOption).ToList(), s.Value,
            s.Type == SwitcherType.Context ? "context" : "object",
            s.Label, s.Searchable, s.Disabled, IRecordSwitcherSupplier.ActionId);
    }

    /// <summary>The page's "last updated" timestamp from the first [Timestamp] property (an
    /// optional label prefix + the value's ToString()); null when there is no such property or its
    /// value is null (mirrors Java's PageMetadataExtractor.getTimestamp).</summary>
    internal static string? TimestampOf(Type type, object? instance)
    {
        foreach (var p in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            if (p.Find<Mateu.Uidl.TimestampAttribute>() is not { } attr) continue;
            if (!ReadableValues.MayRead(p)) return null;
            var value = p.GetValue(instance);
            if (value is null) return null;
            return string.IsNullOrWhiteSpace(attr.Label) ? value.ToString() : $"{attr.Label} {value}";
        }
        return null;
    }

    /// <summary>The first [Toc] declared among <paramref name="types"/> (null = the renderer's auto
    /// rule): what a record page built by hand carries (Java's DeclaredPageMetadata.toc).</summary>
    internal static bool? DeclaredToc(params Type[] types) =>
        types.Select(t => t.Find<TocAttribute>()?.Value).FirstOrDefault(v => v is not null);

    /// <summary>The first [PageWidth] declared among <paramref name="types"/>, as its wire name.</summary>
    internal static string? DeclaredPageWidth(params Type[] types) =>
        types.Select(t => PageWidthOf(t, null)).FirstOrDefault(v => v is not null);

    internal static string? PageWidthOf(Type type, object? instance)
    {
        var style = type.Find<PageWidthAttribute>()?.Value
                    ?? (instance as IPageWidthSupplier)?.PageWidth();
        return PageWidthWireName(style);
    }

    /// <summary>The wire sizing string for a view's [Size] (coherence-plan #8): "hug" | "fill" |
    /// "fixed:&lt;len&gt;", or null when absent.</summary>
    internal static string? SizingOf(Type type)
    {
        var size = type.Find<SizeAttribute>();
        return size?.Value switch
        {
            SizeMode.Hug => "hug",
            SizeMode.Fill => "fill",
            SizeMode.Fixed => "fixed:" + size!.Length,
            _ => null,
        };
    }

    /// <summary>The view's coarse page type (the Redwood page-template families) as its wire name
    /// (landing|collection|detail|form|process|dashboard — the lowercase Java enum names). Never
    /// null: every page gets a type. The explicit [PageTemplate] on the view class (inherited from
    /// a base class) wins; otherwise the type is inferred from the ModelView's shape — archetypes
    /// map to their family, a Crud/Listing is a collection page, a view with MetricCard fields is
    /// a dashboard, and a plain reflected form is a form page. (Mirrors Java's
    /// PageTypeResolver.)</summary>
    internal static string PageTypeOf(Type type)
    {
        for (var t = type; t is not null; t = t.BaseType)
            if (t.Find<PageTemplateAttribute>() is { } template)
                return template.Value.ToString().ToLowerInvariant();
        if (typeof(Dashboard).IsAssignableFrom(type)) return "dashboard";
        if (typeof(Welcome).IsAssignableFrom(type)) return "landing";
        if (DerivesFrom(type, typeof(HeroSearch<>))) return "landing";
        if (DerivesFrom(type, typeof(HeroSearch<,>))) return "landing";
        if (DerivesFrom(type, typeof(SmartSearchPage<,>))) return "collection";
        if (DerivesFrom(type, typeof(TodoList<>))) return "collection";
        if (typeof(CalendarPage).IsAssignableFrom(type)) return "collection";
        if (DerivesFrom(type, typeof(CollectionDetail<>))) return "collection";
        if (typeof(Wizard).IsAssignableFrom(type)) return "process";
        if (typeof(Foldout).IsAssignableFrom(type)) return "detail";
        if (typeof(GanttPage).IsAssignableFrom(type)) return "detail";
        if (typeof(DataManagement).IsAssignableFrom(type)) return "collection";
        if (typeof(ItemOverview).IsAssignableFrom(type)) return "detail";
        if (DerivesFrom(type, typeof(GeneralOverview<>))) return "detail";
        if (CrudElementType(type) is not null) return "collection";
        if (ListingTypes(type) is not null) return "collection";
        // A capability listing (IListing + declared capabilities) is a collection page too.
        if (type.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IListing<>)))
            return "collection";
        if (type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Any(p => p.PropertyType == typeof(MetricCard))) return "dashboard";
        // Page-level inference renders this class as the Welcome landing ([AutoPage]).
        if (PageInference.ComposesWelcome(type)) return "landing";
        return "form";
    }

    /// <summary>Whether <paramref name="type"/> derives from the generic base class
    /// <paramref name="genericBase"/> (an open generic type definition like Crud&lt;&gt;).</summary>
    private static bool DerivesFrom(Type type, Type genericBase)
    {
        for (var t = type; t is not null; t = t.BaseType)
            if (t.IsGenericType && t.GetGenericTypeDefinition() == genericBase)
                return true;
        return false;
    }
}
