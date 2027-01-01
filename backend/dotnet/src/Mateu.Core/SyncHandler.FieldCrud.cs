using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// The grid-field crud: the row editing actions of a LIST property — add / create / select / save /
// remove / move / prev / next / cancel — answered on the form's own state (Java: FieldCrudActionRunner,
// CrudFieldActionDispatcher and the crudfieldhandlers package).
internal sealed partial class SyncHandler
{
    private static readonly JsonSerializerOptions RowJson = new(JsonSerializerDefaults.Web);

    /// <summary>The list property and suffix an action id addresses (<c>guests_add</c> → Guests,
    /// "_add"), or null when the id is not a row-editing action of a list property of
    /// <paramref name="type"/>.</summary>
    private static (PropertyInfo Property, string FieldId, string Suffix)? FieldCrudTarget(Type type, string? actionId)
    {
        if (string.IsNullOrEmpty(actionId)) return null;
        var underscore = actionId.IndexOf('_');
        if (underscore <= 0) return null;
        var fieldId = actionId[..underscore];
        var suffix = actionId[underscore..];
        if (!ReflectionMapper.ListActionSuffixes.Contains(suffix)) return null;
        var property = ReflectionMapper.EditableProperties(type).FirstOrDefault(p =>
            Naming.CamelCase(p.Name) == fieldId && ReflectionMapper.ListElementType(p.PropertyType) is not null);
        return property is null ? null : (property, fieldId, suffix);
    }

    /// <summary>Dispatches a row-editing action. The rows travel in the component state as
    /// <c>state[fieldId]</c>; the detail form's own values arrive as <c>parameters.initiatorState</c>
    /// (its buttons bubble to this form). Visibility of the detail panel rides in
    /// <c>_show_detail[fieldId]</c> / <c>_editing[fieldId]</c>, which the grid renderer reads.</summary>
    private UIIncrementDto HandleFieldCrud(PropertyInfo property, string fieldId, string suffix, RunActionRqDto rq)
    {
        if (!ReflectionMapper.RowsAllow(property, suffix)) return Error("The rows of this list are fixed.");
        var rowType = ReflectionMapper.ListElementType(property.PropertyType)!;
        var showDetail = MapOf(GetState(rq.ComponentState, "_show_detail"));
        var editing = MapOf(GetState(rq.ComponentState, "_editing"));
        // what holds the list draws it, so its state names it: a state that doesn't is another's (a client that sent the
        // edited row in its place), and an answer built on it would empty the list
        if (suffix is not ("_selected" or "_cancel") && rq.ComponentState?.ContainsKey(fieldId) != true)
        {
            MateuLogging.For("Mateu.Sync").LogWarning("A list action came without its list ({Field}): nothing was changed", fieldId);
            return Error("The list did not come with the request, so nothing was changed. Reload the page and try again.");
        }
        var rows = RowsOf(GetState(rq.ComponentState, fieldId));

        UIIncrementDto Stated(Dictionary<string, object?> state, params UIFragmentDto[] more) =>
            UIIncrementDto.Of(fragments: [new UIFragmentDto(Target(rq), null, state, null, "Replace", null), .. more]);

        Dictionary<string, object?> NewState()
        {
            var state = new Dictionary<string, object?>(rq.ComponentState)
            {
                ["_show_detail"] = showDetail,
                ["_editing"] = editing,
                [fieldId + ReflectionMapper.RowClass] = rowType.FullName,
            };
            return state;
        }

        switch (suffix)
        {
            case "_create":
            case "_create-and-stay":
            {
                var andStay = suffix == "_create-and-stay";
                showDetail[fieldId] = andStay;
                editing[fieldId] = !andStay;
                var item = RowFrom(rowType, InitiatorState(rq));
                EnsureRowNumbers(rows);
                item.TryAdd("_rowNumber", Guid.NewGuid().ToString());
                rows.Add(item);
                var state = NewState();
                state[fieldId] = rows;
                return andStay
                    ? Stated(state, DetailForm(property, fieldId, rowType, "New", NewRow(rowType), null,
                        RowEditorButtons(fieldId, "_create", another: true), [], rq))
                    : Stated(state);
            }
            case "_add":
            {
                // Grids edited in place render no detail form: "+" appends an empty row, edited in
                // place (Java: AddActionHandler, RowEditing).
                if (RowEditing.InPlace(property))
                {
                    showDetail[fieldId] = false;
                    editing[fieldId] = false;
                    // the row as the grid's own rows travel (an enum by its name, not its number)
                    rows.Add(RowEditing.NewRow(rowType.GetConstructor(Type.EmptyTypes) is null
                        ? []
                        : ReflectionMapper.GridRow(rowType, Activator.CreateInstance(rowType)!)));
                    var inlineState = NewState();
                    inlineState[fieldId] = rows;
                    return Stated(inlineState);
                }
                showDetail[fieldId] = true;
                editing[fieldId] = false;
                return Stated(NewState(), DetailForm(property, fieldId, rowType, "New", NewRow(rowType), null,
                    RowEditorButtons(fieldId, "_create", another: true), [], rq));
            }
            case "_select":
            {
                showDetail[fieldId] = true;
                editing[fieldId] = true;
                var rowNumber = StateString(GetState(rq.Parameters, "_rowNumber"));
                var position = rows.FindIndex(r => StateString(r.GetValueOrDefault("_rowNumber")) == rowNumber);
                var data = position >= 0 ? new Dictionary<string, object?>(rows[position]) : NewRow(rowType);
                data["_position"] = $"{position + 1}/{rows.Count}";
                foreach (var (input, value) in InputsOf(rowType, data)) data.TryAdd(input, value);
                return Stated(NewState(), DetailForm(property, fieldId, rowType, "Edit", data,
                    new Text("${state['_position']}"), RowEditorButtons(fieldId, "_save", another: false),
                    [new ButtonDto("Prev", fieldId + "_prev"), new ButtonDto("Next", fieldId + "_next")], rq));
            }
            case "_selected":
            {
                // only what it adds: the rows as they were at the click would undo what was typed in a cell since then
                var state = new Dictionary<string, object?>();
                if (RowsOf(GetState(rq.ComponentState, fieldId + "_selected_items")).FirstOrDefault() is { } values)
                {
                    foreach (var (key, value) in values) state[fieldId + "-" + key] = value;
                    var position = rows.FindIndex(r => SameRowNumber(r, values));
                    state[fieldId + "_position"] = $"{position + 1}/{rows.Count}";
                }
                return state.Count == 0 ? UIIncrementDto.Of() : Stated(state);
            }
            case "_prev":
            case "_next":
            {
                var rowNumber = StateString(InitiatorState(rq).GetValueOrDefault("_rowNumber"));
                var current = rows.FindIndex(r => StateString(r.GetValueOrDefault("_rowNumber")) == rowNumber);
                var direction = suffix == "_next" ? 1 : -1;
                if (direction < 0 && current <= 0) return Error("This is the first item. No previous item to select.");
                if (direction > 0 && (current < 0 || current >= rows.Count - 1)) return Error("No more items");
                var next = current + direction;
                var data = new Dictionary<string, object?>(rows[next])
                {
                    ["_position"] = $"{next + 1}/{rows.Count}",
                };
                foreach (var (input, value) in InputsOf(rowType, data)) data.TryAdd(input, value);
                return UIIncrementDto.Of(fragments:
                    [new UIFragmentDto(fieldId + "-container", null, data, null, "Replace", null)]);
            }
            case "_save":
            {
                showDetail[fieldId] = false;
                editing[fieldId] = false;
                var edited = InitiatorState(rq);
                var row = rows.FirstOrDefault(r => SameRowNumber(r, edited));
                if (row is not null)
                    foreach (var (key, value) in FromInputs(rowType, edited, row)) row[key] = value;
                var state = NewState();
                state[fieldId] = rows;
                return Stated(state);
            }
            case "_remove":
            {
                showDetail[fieldId] = false;
                var state = NewState();
                if (GetState(rq.ComponentState, fieldId + "_selected_items") is { } selectedRaw)
                {
                    var selected = RowsOf(selectedRaw);
                    state[fieldId] = rows.Where(r => !selected.Any(s => SameRow(s, r))).ToList();
                }
                return Stated(state);
            }
            case "_move-up":
            case "_move-down":
            {
                showDetail[fieldId] = false;
                var state = NewState();
                if (GetState(rq.ComponentState, fieldId + "_selected_items") is { } selectedRaw)
                {
                    var selected = RowsOf(selectedRaw);
                    bool IsSelected(Dictionary<string, object?> r) => selected.Any(s => SameRow(s, r));
                    if (suffix == "_move-up")
                    {
                        // bubble upward; a group of selected rows moves together
                        for (var i = 1; i < rows.Count; i++)
                            if (IsSelected(rows[i]) && !IsSelected(rows[i - 1]))
                                (rows[i - 1], rows[i]) = (rows[i], rows[i - 1]);
                    }
                    else
                    {
                        for (var i = rows.Count - 2; i >= 0; i--)
                            if (IsSelected(rows[i]) && !IsSelected(rows[i + 1]))
                                (rows[i + 1], rows[i]) = (rows[i], rows[i + 1]);
                    }
                    state[fieldId] = rows;
                }
                return Stated(state);
            }
            default: // _cancel
                showDetail[fieldId] = false;
                editing[fieldId] = false;
                return Stated(NewState());
        }
    }

    /// <summary>The row detail form: a ServerSide component of the ROW type (its buttons carry no
    /// action of the row, so they bubble to the hosting form, which claims them and receives the
    /// row's values as initiatorState) rendered into the grid's <c>&lt;field&gt;-container</c>
    /// (Java: CrudFieldHandlerHelper.buildDetailForm + RunActionUseCase.wrap).</summary>
    private UIFragmentDto DetailForm(PropertyInfo property, string fieldId, Type rowType, string verb,
        Dictionary<string, object?> data, IComponent? header, IReadOnlyList<ButtonDto> buttons,
        IReadOnlyList<ButtonDto> toolbar, RunActionRqDto rq)
    {
        var container = fieldId + "-container";
        // a row to add or one that is there: what each form lets write is what a save takes
        var form = ReflectionMapper.InCrudForm(verb == "New" ? "row-new" : "row-edit", () => _mapper.MapRowEditor(rowType, DetailTitle(verb, rowType), data,
            header is null ? null : ComponentMapper.Map(header), toolbar, buttons, rq.Route ?? ""));
        return new UIFragmentDto(container, form, data, null, "Replace", container);
    }

    /// <summary>A row editor's actions, at the foot of its form: Save first and primary, "Save and
    /// add another" when creating, Cancel last and tertiary (Java: rowEditorButtons).</summary>
    private static List<ButtonDto> RowEditorButtons(string fieldId, string saveSuffix, bool another)
    {
        var buttons = new List<ButtonDto> { new("Save", fieldId + saveSuffix) { ButtonStyle = "primary" } };
        if (another) buttons.Add(new ButtonDto("Save and add another", fieldId + "_create-and-stay"));
        buttons.Add(new ButtonDto("Cancel", fieldId + "_cancel") { ButtonStyle = "tertiary" });
        return buttons;
    }

    /// <summary>"New room" / "Edit room": the verb and the row's name as a person says it, a
    /// [Title] on the row class winning (Java: CrudFieldHandlerHelper.detailTitle).</summary>
    internal static string DetailTitle(string verb, Type rowType)
    {
        if (rowType.Find<TitleAttribute>()?.Value is { Length: > 0 } title) return $"{verb} {title}";
        var name = System.Text.RegularExpressions.Regex.Replace(rowType.Name, "(ViewModel|View|Dto|DTO|Form|Row)$", "");
        if (name.Length == 0) name = rowType.Name;
        name = System.Text.RegularExpressions.Regex.Replace(name, "([a-z0-9])([A-Z])", "$1 $2");
        name = System.Text.RegularExpressions.Regex.Replace(name, "([A-Z])([A-Z][a-z])", "$1 $2");
        return $"{verb} {name.ToLowerInvariant()}";
    }

    private static Dictionary<string, object?> InitiatorState(RunActionRqDto rq) =>
        MapOf(GetState(rq.Parameters, "initiatorState"));

    /// <summary>A row instance built from wire values (camelCase keys), as a wire dict — so the
    /// row keeps its declared defaults for whatever the editor did not send.</summary>
    private static Dictionary<string, object?> RowFrom(Type rowType, Dictionary<string, object?> values)
    {
        if (rowType == typeof(string) || rowType.IsPrimitive) return new Dictionary<string, object?>(values);
        var instance = Activator.CreateInstance(rowType)!;
        var state = values.ToDictionary(kv => kv.Key, kv => (object?)JsonSerializer.SerializeToElement(kv.Value));
        BindState(instance, state, record: true);
        var row = AsSeen(rowType, instance);
        if (values.TryGetValue("_rowNumber", out var rowNumber)) row["_rowNumber"] = rowNumber;
        return row;
    }

    private static Dictionary<string, object?> NewRow(Type rowType) =>
        rowType == typeof(string) || rowType.IsPrimitive || rowType.IsAbstract
            ? new Dictionary<string, object?>()
            : AsSeen(rowType, Activator.CreateInstance(rowType)!);

    /// <summary>A row of the class's own making as the caller may see it: what a new row starts with in a field hidden
    /// from them isn't told either.</summary>
    private static Dictionary<string, object?> AsSeen(Type rowType, object instance)
    {
        var row = MapOf(JsonSerializer.SerializeToNode(instance, RowJson));
        foreach (var p in rowType.GetProperties(BindingFlags.Public | BindingFlags.Instance))
        {
            var name = Naming.CamelCase(p.Name);
            if (!ReadableValues.MayRead(p) || !ReflectionMapper.ForCurrentAudience(p)) row.Remove(name);
            // and what an object inside it hides
            else if (row.ContainsKey(name) && p.GetIndexParameters().Length == 0 && p.GetValue(instance) is { } value
                     && ReadableValues.OfForm(value, p.PropertyType) is var seen && !ReferenceEquals(seen, value))
                row[name] = JsonSerializer.SerializeToNode(seen, RowJson);
        }
        return row;
    }

    /// <summary>What the inputs of the objects in a row are drawn with, each by its flattened name (<c>address-city</c>).
    /// One with no value is said to have none, as the form may be showing another row's
    /// (Java: FlattenedNames.inputs).</summary>
    private static Dictionary<string, object?> InputsOf(Type rowType, IReadOnlyDictionary<string, object?> row)
    {
        var inputs = new Dictionary<string, object?>();
        void Add(Type type, Func<string, object?> valueOf, string prefix, Type[] within)
        {
            foreach (var p in ObjectsIn(type))
            {
                var value = valueOf(Naming.CamelCase(p.Name));
                if (value is not null and not JsonObject) continue;
                var one = value as JsonObject;
                // a class that has itself inside has no end where there is no object
                if (one is null && within.Contains(p.PropertyType)) continue;
                var name = prefix + Naming.CamelCase(p.Name) + "-";
                foreach (var each in ReflectionMapper.EditableProperties(p.PropertyType))
                {
                    var key = Naming.CamelCase(each.Name);
                    if (one is not null && one.TryGetPropertyValue(key, out var said))
                        inputs[name + key] = EnumName(each.PropertyType, said) ?? said?.DeepClone();
                    else if (ReadableValues.MayRead(each) && ReflectionMapper.ForCurrentAudience(each))
                        inputs[name + key] = null;
                }
                Add(p.PropertyType, key => one?[key], name, [.. within, p.PropertyType]);
            }
        }
        Add(rowType, key => row.GetValueOrDefault(key), "", [rowType]);
        return inputs;
    }

    private static IEnumerable<PropertyInfo> ObjectsIn(Type type) =>
        type == typeof(string) || type.IsPrimitive ? [] : ReflectionMapper.EditableProperties(type).Where(ReflectionMapper.IsNestedFormPropertyType);

    /// <summary>An enum that travelled by its number, by the name its input knows it by.</summary>
    private static string? EnumName(Type type, JsonNode? value) =>
        (Nullable.GetUnderlyingType(type) ?? type) is { IsEnum: true } of && value is JsonValue one && one.TryGetValue(out long number)
            ? Enum.ToObject(of, number).ToString() : null;

    /// <summary>What was edited of a row, each value in the object whose input it was. An input that says what it was drawn
    /// with says nothing, so an object nobody touched stays as it is (Java: FlattenedNames.edited).</summary>
    private static Dictionary<string, object?> FromInputs(Type rowType, Dictionary<string, object?> edited, Dictionary<string, object?> row)
    {
        var drawn = InputsOf(rowType, row);
        var result = new Dictionary<string, object?>(edited);
        foreach (var p in ObjectsIn(rowType))
        {
            var key = Naming.CamelCase(p.Name);
            var typed = edited.Where(e => e.Key.StartsWith(key + "-", StringComparison.Ordinal))
                .ToDictionary(e => e.Key[(key.Length + 1)..], e => e.Value);
            foreach (var name in typed.Keys) result.Remove($"{key}-{name}");
            var changed = typed.Where(e => PageScope.Canonical(e.Value) != PageScope.Canonical(drawn.GetValueOrDefault($"{key}-{e.Key}"))).ToDictionary();
            var had = row.GetValueOrDefault(key) as JsonObject;
            var sent = edited.TryGetValue(key, out var came) ? came as JsonObject : had;
            // taken away: what was typed of it went with it
            if (changed.Count == 0 || (sent is null && had is not null)) continue;
            if (sent is null && changed.Values.All(SaysNoObject)) continue;
            result[key] = WithTyped(p, sent, had, changed);
        }
        return result;
    }

    /// <summary>What the form of an object that is not there may send untouched: an empty text, check or list.</summary>
    private static bool SaysNoObject(object? value)
    {
        static bool Nothing(JsonElement one) => one.ValueKind switch
        {
            JsonValueKind.Null or JsonValueKind.Undefined or JsonValueKind.False => true,
            JsonValueKind.String => one.GetString() == "",
            JsonValueKind.Array => one.GetArrayLength() == 0,
            JsonValueKind.Object => one.EnumerateObject().All(e => Nothing(e.Value)),
            _ => false,
        };
        return value is null || Nothing(JsonSerializer.SerializeToElement(value));
    }

    /// <summary>A value that was typed, as an object of the class writes it: a page reads its rows whole, and one that is not
    /// of its property's type (an enum's name, a number that was cleared) would keep all of them from being read.</summary>
    private static JsonNode? AsItTravels(Type? type, object? value)
    {
        var node = value is null ? null : JsonSerializer.SerializeToNode(value);
        if (type is null || type == typeof(string) || !IsPlain(type)) return node;
        var read = PageScope.Canonical(value) != "" ? ConvertValue(JsonSerializer.SerializeToElement(node), type)
            : type.IsValueType && Nullable.GetUnderlyingType(type) is null ? Activator.CreateInstance(type) : null;
        if (read is null) return PageScope.Canonical(value) == "" ? null : node;
        // the wire names a member of an enum
        return read is Enum member && Enum.IsDefined(member.GetType(), member) ? member.ToString() : JsonSerializer.SerializeToNode(read, read.GetType(), RowJson);
    }

    /// <summary>The rows a page reads whole, with the enums that were typed in the objects inside them, which travel by their
    /// name, as the reader of a whole list knows them. A name that is of no member is left as it came.</summary>
    private static object WithEnumsAsStored(object raw, Type rowType)
    {
        if (raw is not JsonElement { ValueKind: JsonValueKind.Array } sent || !ObjectsIn(rowType).Any()
            || sent.EnumerateArray().Any(one => one.ValueKind != JsonValueKind.Object)) return raw;
        var rows = RowsOf(raw);
        var any = false;
        void Read(Type type, JsonObject one)
        {
            foreach (var p in ReflectionMapper.EditableProperties(type))
            {
                var key = Naming.CamelCase(p.Name);
                if ((Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType) is { IsEnum: true } of && one[key] is JsonValue text
                    && text.TryGetValue(out string? _) && ConvertValue(JsonSerializer.SerializeToElement(text), of) is { } member)
                {
                    one[key] = JsonSerializer.SerializeToNode(member, of, RowJson);
                    any = true;
                }
                else if (one[key] is JsonObject inner && ReflectionMapper.IsNestedFormPropertyType(p)) Read(p.PropertyType, inner);
            }
        }
        foreach (var row in rows)
            foreach (var p in ObjectsIn(rowType))
                if (row.GetValueOrDefault(Naming.CamelCase(p.Name)) is JsonObject one) Read(p.PropertyType, one);
        return any ? JsonSerializer.SerializeToElement(rows) : raw;
    }

    /// <summary>The object of <paramref name="p"/> with what was <paramref name="typed"/> in its inputs, at any depth.</summary>
    private static JsonObject WithTyped(PropertyInfo p, JsonObject? sent, JsonObject? had, Dictionary<string, object?> typed)
    {
        var one = sent?.DeepClone().AsObject() ?? [];
        if (EntityIds.PropertyOf(p.PropertyType) is { } id && Naming.CamelCase(id.Name) is var its && typed.TryGetValue(its, out var said)
            && !Blank(IdText(id, had?[its])))
        {
            // the same rules as in the form of a record (Another, BindNested)
            var kept = Holds(p.PropertyType, [], FromThem);
            if (Blank(IdText(id, said)) || IdText(id, said) == IdText(id, had?[its]))
            {
                if (kept || IsARecord(p, id) || !Blank(IdText(id, said))) typed.Remove(its);
            }
            else if (IsARecord(p, id))
                throw new UserFacingException($"{ReflectionMapper.NameFor(p)} can't be changed by its id alone: what the form shows of it is of another one.");
            else if (kept) throw Half(p);
        }
        // the whole of an inner object first, then what is inside it
        foreach (var (name, value) in typed.Where(e => !e.Key.Contains('-')))
            one[name] = AsItTravels(ReflectionMapper.EditableProperties(p.PropertyType).FirstOrDefault(x => Naming.CamelCase(x.Name) == name)?.PropertyType, value);
        foreach (var inner in ObjectsIn(p.PropertyType))
        {
            var key = Naming.CamelCase(inner.Name);
            var within = typed.Where(e => e.Key.StartsWith(key + "-", StringComparison.Ordinal)).ToDictionary(e => e.Key[(key.Length + 1)..], e => e.Value);
            if (one[key] is null && within.Values.All(SaysNoObject)) continue;
            if (within.Count > 0) one[key] = WithTyped(inner, one[key] as JsonObject, had?[key] as JsonObject, within);
        }
        return one;
    }

    private static void EnsureRowNumbers(List<Dictionary<string, object?>> rows)
    {
        // the row at its place gets the number of its place, as the clients number it; only an added one is told by another
        for (var i = 0; i < rows.Count; i++)
            if (!rows[i].ContainsKey("_rowNumber")) rows[i]["_rowNumber"] = i;
    }

    private static bool SameRowNumber(Dictionary<string, object?> a, Dictionary<string, object?> b) =>
        a.TryGetValue("_rowNumber", out var x) && b.TryGetValue("_rowNumber", out var y)
        && StateString(x) == StateString(y);

    /// <summary>Selected-row identity: the row number when both carry one, else value equality.</summary>
    private static bool SameRow(Dictionary<string, object?> a, Dictionary<string, object?> b) =>
        a.ContainsKey("_rowNumber") && b.ContainsKey("_rowNumber")
            ? SameRowNumber(a, b)
            : JsonNode.DeepEquals(JsonSerializer.SerializeToNode(a), JsonSerializer.SerializeToNode(b));

    /// <summary>A wire object (JsonElement, JsonNode or dictionary) as a mutable dictionary.</summary>
    private static Dictionary<string, object?> MapOf(object? raw)
    {
        var node = raw switch
        {
            null => null,
            JsonNode n => n,
            JsonElement el => JsonNode.Parse(el.GetRawText()),
            _ => JsonSerializer.SerializeToNode(raw),
        };
        var map = new Dictionary<string, object?>();
        if (node is JsonObject obj)
            foreach (var (key, value) in obj) map[key] = value?.DeepClone();
        return map;
    }

    /// <summary>A wire list of row objects as mutable dictionaries (non-object items are skipped).</summary>
    private static List<Dictionary<string, object?>> RowsOf(object? raw)
    {
        var node = raw switch
        {
            null => null,
            JsonNode n => n,
            JsonElement el => JsonNode.Parse(el.GetRawText()),
            _ => JsonSerializer.SerializeToNode(raw),
        };
        return node is JsonArray array
            ? array.OfType<JsonObject>().Select(o => MapOf(o)).ToList()
            : [];
    }
}
