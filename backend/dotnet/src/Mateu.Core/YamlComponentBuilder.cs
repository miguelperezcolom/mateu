using Microsoft.Extensions.Logging;
using Mateu.Uidl;
using YamlDotNet.Serialization;

namespace Mateu.Core;

/// <summary>
/// Builds a fluent component tree from YAML page text — the visual-builder live preview (mirrors
/// Java's YamlUidlLoader.parseText). The YAML uses a `type` discriminator; this dispatches on it and
/// reads the YAML keys into the fluent components (handling the name differences: a FormField's
/// `id` → FieldId, a Text's `text` → Content). Envelope-aware: unwraps a `layout:` key. The tree is
/// then mapped to the wire by the normal <see cref="ComponentMapper"/>.
/// </summary>
/// <remarks>
/// A <c>type: Partial</c> node is resolved here, against a <see cref="PartialRegistry"/>, and never
/// reaches the built tree — so nothing downstream, and no renderer, has to know partials exist.
/// </remarks>
internal static class YamlComponentBuilder
{
    /// <summary>A partial chain longer than this is a bug, not a design.</summary>
    private const int MaxDepth = 20;

    // an unquoted scalar keeps its YAML type (2 is a number, true a boolean, as Java's Jackson reads
    // it): an initialValue, a chart option or an option value travels as what was written
    private static readonly IDeserializer Yaml = new DeserializerBuilder().WithAttemptingUnquotedStringTypeDeserialization().Build();

    /// <summary>Raw YAML → nodes, throwing what is wrong with it.</summary>
    internal static object? Read(string yaml) => Yaml.Read<object>(yaml);

    /// <summary>Raw YAML → nodes, for callers that splice before building (the partial registry).</summary>
    public static object? Deserialize(string yaml)
    {
        try { return Yaml.Read<object>(yaml); }
        catch (Exception e)
        {
            MateuLogging.For("Mateu.Yaml").LogWarning("Invalid YAML ignored: {Error}", e.Message);
            return null;
        }
    }

    /// <summary>An already-deserialised YAML node as a component (components.yaml entries).</summary>
    internal static IComponent? FromNode(object? node, FieldTypeRegistry? types = null) =>
        Single(node, new Ctx(PartialRegistry.Default, types ?? FieldTypeRegistry.None), []);

    public static IComponent? Parse(string yaml, PartialRegistry? partials = null, FieldTypeRegistry? types = null)
    {
        if (string.IsNullOrWhiteSpace(yaml)) return null;
        var root = Deserialize(yaml);
        if (root is null) return null;
        // Page envelope: render the layout; a bare component tree renders as-is.
        var node = root is IDictionary<object, object> map && map.TryGetValue("layout", out var layout)
            ? layout
            : root;
        return Single(node, new Ctx(partials ?? PartialRegistry.Default, types ?? FieldTypeRegistry.None), []);
    }

    /// <summary><see cref="Parse"/>, keeping WHY a definition could not be read (mirrors Java's
    /// YamlUidlLoader.parseTextReporting): the problem is null when there is a component, the text is
    /// blank, or it builds nothing without failing.</summary>
    public static (IComponent? Component, string? Problem) ParseReporting(
        string? yaml, PartialRegistry? partials = null, FieldTypeRegistry? types = null)
    {
        if (string.IsNullOrWhiteSpace(yaml)) return (null, null);
        object? root;
        try
        {
            root = Yaml.Read<object>(yaml);
        }
        catch (Exception e)
        {
            var problem = ProblemOf(e);
            MateuLogging.For("Mateu.Yaml").LogWarning("Failed to parse YAML preview: {Problem}", problem);
            return (null, problem);
        }
        if (root is null) return (null, null);
        // the text limit says nothing about what its aliases ask the builder to walk
        if (ExpandsPast(root, Authoring.UidlValidator.MaxNodes)) return (null, TooManyNodes);
        try
        {
            var node = root is IDictionary<object, object> map && map.TryGetValue("layout", out var layout) ? layout : root;
            return (Single(node, new Ctx(partials ?? PartialRegistry.Default, types ?? FieldTypeRegistry.None), []), null);
        }
        catch (Exception e)
        {
            var problem = ProblemOf(e);
            MateuLogging.For("Mateu.Yaml").LogWarning("Failed to build YAML preview: {Problem}", problem);
            return (null, problem);
        }
    }

    private const string TooManyNodes = "the YAML expands to too many nodes to preview";

    /// <summary>Whether walking the parsed definition the way the builder does — once per reference,
    /// so an alias counts every time it is used — meets more than <paramref name="budget"/> nodes.
    /// Children are counted before they are queued, so neither an alias bomb nor a cycle can grow
    /// the walk past the budget.</summary>
    internal static bool ExpandsPast(object root, int budget)
    {
        var seen = 1;
        var pending = new Stack<object?>();
        pending.Push(root);
        while (pending.Count > 0)
        {
            ICollection<object>? children = pending.Pop() switch
            {
                IDictionary<object, object> map => map.Values,
                IList<object> list => list,
                _ => null,
            };
            if (children is null) continue;
            seen += children.Count;
            if (seen > budget) return true;
            foreach (var child in children) pending.Push(child);
        }
        return false;
    }

    /// <summary>An exception as one line: YamlDotNet's "(Line: 2, Col: 9, …) - (…): what" becomes
    /// "line 2, column 9: what".</summary>
    private static string ProblemOf(Exception e)
    {
        if (e is YamlDotNet.Core.YamlException y)
        {
            var message = y.Message;
            var cut = message.IndexOf("): ", StringComparison.Ordinal);
            if (message.StartsWith('(') && cut >= 0) message = message[(cut + 3)..];
            if (y.InnerException is { } inner && message.Contains("Exception during deserialization", StringComparison.Ordinal))
                message = inner.Message;
            return $"line {y.Start.Line}, column {y.Start.Column}: {message.Trim()}";
        }
        return e.Message;
    }

    /// <summary>
    /// Parse a page spec (a file under specs/ui): the declared ModelView class name (or null for a
    /// bare, unbound layout) plus the layout component. Envelope-aware — a `layout:` key holds the
    /// tree and a `viewModel:` key names the logic class the tooling binds it to.
    /// </summary>
    public static (string? ModelView, IComponent? Layout) ParseSpec(
        string yaml, PartialRegistry? partials = null, FieldTypeRegistry? types = null)
    {
        var (modelView, layout, _) = ParsePage(yaml, partials, types);
        return (modelView, layout);
    }

    /// <summary>
    /// Parse a page spec with its <c>layoutDelta:</c>: the ModelView class name (the canonical
    /// <c>viewModel:</c> key), the explicit layout (a SNAPSHOT —
    /// null for a delta-only page) and the delta (empty when none; mirrors Java's
    /// YamlUidlLoader.deltaOf).
    /// </summary>
    public static (string? ModelView, IComponent? Layout, LayoutDelta Delta) ParsePage(
        string yaml, PartialRegistry? partials = null, FieldTypeRegistry? types = null)
    {
        if (string.IsNullOrWhiteSpace(yaml)) return (null, null, LayoutDelta.Empty);
        return ParsePageNode(Deserialize(yaml), partials, types);
    }

    /// <summary>The page type a definition DECLARES (<c>pageType:</c> beside <c>layout:</c>) as its wire
    /// name, or null when it declares none — the YAML twin of [PageTemplate]: a declared type wins
    /// over the shape inference. Matched without regard to case; an unknown value is ignored, so a
    /// typo never costs the page (mirrors Java's YamlUidlLoader.pageTypeOf).</summary>
    public static string? PageTypeOf(object? root)
    {
        if (root is not IDictionary<object, object> map || !map.TryGetValue("pageType", out var raw)) return null;
        var declared = Scalar(raw)?.Trim();
        if (string.IsNullOrEmpty(declared)) return null;
        foreach (var type in Enum.GetValues<Mateu.Uidl.PageType>())
            if (string.Equals(type.ToString(), declared, StringComparison.OrdinalIgnoreCase))
                return type.ToString().ToLowerInvariant();
        MateuLogging.For("Mateu.Yaml").LogWarning(
            "Unknown pageType '{PageType}' ignored (expected landing, collection, detail, form, process or dashboard) — the page type is inferred instead",
            declared);
        return null;
    }

    /// <summary><see cref="ParsePage(string, PartialRegistry?, FieldTypeRegistry?)"/> over an already-deserialised tree —
    /// what a per-request personalised spec (access keys applied, <c>${i18n.…}</c> resolved) is
    /// re-built from.</summary>
    public static (string? ModelView, IComponent? Layout, LayoutDelta Delta) ParsePageNode(
        object? root, PartialRegistry? partials = null, FieldTypeRegistry? types = null)
    {
        if (root is null) return (null, null, LayoutDelta.Empty);
        var registry = new Ctx(partials ?? PartialRegistry.Default, types ?? FieldTypeRegistry.None);
        if (root is not IDictionary<object, object> map) return (null, Single(root, registry, []), LayoutDelta.Empty);
        var modelView = map.TryGetValue("viewModel", out var vm) ? vm?.ToString() : null;
        var delta = DeltaOf(map);
        // A page that carries a `layoutDelta:` and no `layout:` has NO explicit layout on purpose —
        // that is the whole point of a delta: the view model's INFERRED layout renders and the delta
        // is re-applied on top. Falling back to "the whole document is the tree" here would render
        // the envelope itself as a component.
        if (!map.ContainsKey("layout") && map.ContainsKey("layoutDelta"))
            return (modelView, null, delta);
        var layoutNode = map.TryGetValue("layout", out var layout) ? layout : root;
        return (modelView, Single(layoutNode, registry, []), delta);
    }

    /// <summary>The <c>layoutDelta:</c> of a page — order, hidden, per-field overrides
    /// (label/colspan/section) — or <see cref="LayoutDelta.Empty"/>.</summary>
    private static LayoutDelta DeltaOf(IDictionary<object, object> root)
    {
        if (!root.TryGetValue("layoutDelta", out var node) || node is not IDictionary<object, object> delta)
            return LayoutDelta.Empty;
        static List<string> Strings(IDictionary<object, object> map, string key) =>
            map.TryGetValue(key, out var v) && v is IEnumerable<object> list
                ? list.Where(i => i is not null).Select(i => Scalar(i)!).ToList()
                : [];
        var overrides = new Dictionary<string, LayoutDelta.FieldOverride>();
        if (delta.TryGetValue("overrides", out var o) && o is IDictionary<object, object> map)
            foreach (var (key, value) in map)
            {
                if (key?.ToString() is not { } fieldId) continue;
                var spec = value as IDictionary<object, object>;
                string? Str(string k) => spec is not null && spec.TryGetValue(k, out var s) ? Scalar(s) : null;
                overrides[fieldId] = new LayoutDelta.FieldOverride(
                    Str("label"),
                    int.TryParse(Str("colspan"), out var colspan) ? colspan : null,
                    Str("section"));
            }
        return new LayoutDelta(Strings(delta, "order"), Strings(delta, "hidden"), overrides);
    }

    /// <summary>What a node becomes in a slot that holds exactly one component.</summary>
    /// <summary>What a build carries down the tree: the partials to splice and the field types to
    /// resolve (a <c>fieldType:</c> reference is resolved on each node before it is built, partial
    /// nodes included).</summary>
    private sealed record Ctx(PartialRegistry Partials, FieldTypeRegistry Types);

    private static IComponent? Single(object? node, Ctx partials, List<string> chain)
    {
        var expanded = InList(node, partials, chain);
        return expanded.Count switch
        {
            0 => null,
            1 => expanded[0],
            // Nowhere to splice into: stacking beats dropping all but the first.
            _ => new VerticalLayout { Content = expanded },
        };
    }

    /// <summary>What a node becomes in a content list — where a partial may contribute several.</summary>
    private static List<IComponent> InList(object? node, Ctx partials, List<string> chain)
    {
        if (node is IDictionary<object, object> map && Str(map, "type") == "Partial")
        {
            var reference = Str(map, "ref") ?? "";
            var key = partials.Partials.Key(reference);
            if (chain.Contains(key) || chain.Count >= MaxDepth) return [];
            chain.Add(key);
            try
            {
                // a ref naming a class contributes its components (Java: PartialRegistry.fromClass)
                if (partials.Partials.FromClass(reference) is { } fromClass) return fromClass.ToList();
                return partials.Partials.Resolve(reference)
                    .SelectMany(child => InList(child, partials, chain))
                    .ToList();
            }
            finally
            {
                chain.RemoveAt(chain.Count - 1);
            }
        }
        var built = Build(node, partials, chain);
        return built is null ? [] : [built];
    }

    private static IComponent? Build(object? node, Ctx partials, List<string> chain)
    {
        if (node is not IDictionary<object, object> declared) return null;
        var map = partials.Types.Resolve(declared);
        return Str(map, "type") switch
        {
            "VerticalLayout" => new VerticalLayout
            {
                Id = Str(map, "id"), Style = VerticalStyle(map), CssClasses = Str(map, "cssClasses"),
                Spacing = Bool(map, "spacing"), Content = Children(map, partials, chain),
                Padding = Bool(map, "padding"), Margin = Bool(map, "margin"), SpacingVariant = Str(map, "spacingVariant"),
                Justification = Str(map, "justification"), HorizontalAlignment = Str(map, "horizontalAlignment"),
                Wrap = Bool(map, "wrap"), FullWidth = Bool(map, "fullWidth"), FlexGrows = Ints(map, "flexGrows"),
            },
            "HorizontalLayout" => new HorizontalLayout
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                Spacing = Bool(map, "spacing", true), Content = Children(map, partials, chain),
                Padding = Bool(map, "padding"), Margin = Bool(map, "margin"), SpacingVariant = Str(map, "spacingVariant"),
                Justification = Str(map, "justification"), VerticalAlignment = Str(map, "verticalAlignment"),
                Wrap = Bool(map, "wrap"), FullWidth = Bool(map, "fullWidth"), FlexGrows = Ints(map, "flexGrows"),
            },
            // Java's FormLayout: up to maxColumns (absent = auto, 100 on the wire)
            "FormLayout" => new FormLayout
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                MaxColumns = int.TryParse(Str(map, "maxColumns"), out var maxColumns) ? maxColumns : 0,
                Content = Children(map, partials, chain),
                AutoResponsive = Bool(map, "autoResponsive"), LabelsAside = Bool(map, "labelsAside"),
                ColumnWidth = Str(map, "columnWidth"), ExpandColumns = Bool(map, "expandColumns"),
                ExpandFields = Bool(map, "expandFields"), ItemLabelWidth = Str(map, "itemLabelWidth"),
                ColumnSpacing = Str(map, "columnSpacing"), ItemRowSpacing = Str(map, "itemRowSpacing"),
                ItemLabelSpacing = Str(map, "itemLabelSpacing"),
            },
            "FormField" => new FormField
            {
                Id = Str(map, "fieldId"),
                FieldId = Str(map, "id") ?? "",
                Autofocus = Bool(map, "autofocus"),
                InitialValue = map.TryGetValue("initialValue", out var initialValue) ? Plain(initialValue) : null,
                Step = double.TryParse(Str(map, "step"), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var step) ? step : 0,
                StepButtonsVisible = Bool(map, "stepButtonsVisible"),
                Colspan = int.TryParse(Str(map, "colspan"), out var colspan) ? colspan : 0,
                Attributes = StringMap(map, "attributes"),
                Link = map.TryGetValue("link", out var l) && l is IDictionary<object, object> link
                    ? new FieldLink(Str(link, "href") ?? "") { Icon = Str(link, "icon"), Title = Str(link, "title"), Target = Str(link, "target") }
                    : null,
                FieldActions = map.ContainsKey("fieldActions")
                    ? Maps(map, "fieldActions").Select(a => new FieldButton(Str(a, "actionId") ?? "", Str(a, "label") ?? "") { Icon = Str(a, "icon") }).ToList()
                    : null,
                Columns = map.ContainsKey("columns")
                    ? Maps(map, "columns").Select(c => Generic("GridColumn", partials.Types.Resolve(c), partials, chain)).OfType<GridColumn>().ToList()
                    : null,
                DataType = Str(map, "dataType") ?? "string",
                Label = Str(map, "label"),
                Stereotype = Str(map, "stereotype") ?? "regular",
                Required = Bool(map, "required"),
                ReadOnly = Bool(map, "readOnly"),
                PropertyRow = Bool(map, "propertyRow"),
                Placeholder = Str(map, "placeholder"),
                Description = Str(map, "description"),
                Autocomplete = Str(map, "autocomplete"),
                // Java's YAML FormField: no slider bounds unless declared
                SliderMin = int.TryParse(Str(map, "sliderMin"), out var sliderMin) ? sliderMin : 0,
                SliderMax = int.TryParse(Str(map, "sliderMax"), out var sliderMax) ? sliderMax : 0,
                OptionsColumns = int.TryParse(Str(map, "optionsColumns"), out var optionsColumns) ? optionsColumns : 0,
                Options = RichOptions(map),
                OptionsSource = SourceOf(map, "optionsSource"),
                Style = Str(map, "style"),
                CssClasses = Str(map, "cssClasses"),
                // a status field's tones (its field type's, Java's FormField.tones)
                Tones = map.TryGetValue("tones", out var tonesNode) && tonesNode is IDictionary<object, object> tonesMap
                    ? tonesMap.ToDictionary(kv => kv.Key.ToString()!, kv => kv.Value?.ToString() ?? "")
                    : null,
            },
            "Button" => ContentYamlButton(map),
            // a group: a dropdown, or a SPLIT button when it has a `primary:` (Java's ButtonGroup)
            "ButtonGroup" => GroupOf(map, ContentYamlButton),
            // A listing authored as data: rows from a REST source, fetched client-side (the yaml
            // starter's products page). Before 2026-10-17 it rendered "Unsupported component".
            "Listing" => BuildListing(map, partials, chain),
            // container/size/noMargins as Java's Text record reads them (a `container: p` paragraph
            // stayed a div before the message page's golden caught it)
            "Text" => new Text(Str(map, "text") ?? "")
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                Container = Str(map, "container"),
                Size = Str(map, "size"),
                NoMargins = Bool(map, "noMargins"),
                Variants = Strings(map, "variants"),
                Attributes = StringMap(map, "attributes"),
            },
            // Java's YAML KPI is a Stat: its title the label, its text the value
            "KPI" => new Stat { Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"), Label = Str(map, "title"), Value = Str(map, "text") },
            "Card" => new Card
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                TitleContent = Slot(map, "title", partials, chain), Subtitle = Slot(map, "subtitle", partials, chain),
                Content = Slot(map, "content", partials, chain), Media = Slot(map, "media", partials, chain),
                Header = Slot(map, "header", partials, chain), HeaderPrefix = Slot(map, "headerPrefix", partials, chain),
                HeaderSuffix = Slot(map, "headerSuffix", partials, chain), Footer = Slot(map, "footer", partials, chain),
                // a definition's card has the variants it declares, none by default (Java's record)
                Variants = Strings(map, "variants") ?? [],
            },
            "AccordionLayout" => new AccordionLayout
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                Variant = Str(map, "variant"),
                Panels = Maps(map, "panels").Select(p => AccordionPanelOf(p, partials, chain)).ToList(),
            },
            "AccordionPanel" => AccordionPanelOf(map, partials, chain),
            "FormSection" => new FormSection
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                Title = Str(map, "title"), Content = Children(map, partials, chain),
            },
            "Div" => new Div
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                Content = Str(map, "content"),
                Children = map.TryGetValue("children", out var dc) && dc is IEnumerable<object> divChildren
                    ? divChildren.SelectMany(child => InList(child, partials, chain)).ToList()
                    : [],
            },
            // an IconKey constant (User, ArrowLeft…) is the vaadin icon it names (Java's IconKey)
            "Icon" => new Icon(IconName(Str(map, "icon") ?? Str(map, "name")))
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
            },
            "Breadcrumbs" => new Breadcrumbs(Str(map, "currentItemText") ?? "")
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                Items = Maps(map, "breadcrumbs").Select(b => new Breadcrumb(Str(b, "text") ?? "", Str(b, "link")!)).ToList(),
            },
            "TabLayout" => new TabLayout
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                Orientation = Str(map, "orientation"), Variant = Str(map, "variant"),
                GroupRelationship = Enum.TryParse<GroupRelationship>(Str(map, "groupRelationship"), true, out var gr) ? gr : null,
                Adaptable = Bool(map, "adaptable"),
                Tabs = Maps(map, "tabs").Select(t => new TabPanel(Str(t, "label") ?? "", TabContent(t, partials, chain)!)
                {
                    Active = Bool(t, "active"), Badge = Str(t, "badge"), Lazy = Bool(t, "lazy"), Shortcut = Str(t, "shortcut"),
                }).ToList(),
            },
            "SplitLayout" => new SplitLayout(Slot(map, "master", partials, chain)!, Slot(map, "detail", partials, chain)!)
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                Orientation = Enum.TryParse<Orientation>(Str(map, "orientation"), true, out var so) ? so : null,
                Variant = Enum.TryParse<SplitLayoutVariant>(Str(map, "variant"), true, out var sv) ? sv : null,
                FullWidth = Bool(map, "fullWidth"), MasterWidth = Str(map, "masterWidth"), MasterLabel = Str(map, "masterLabel"),
            },
            // a C# member cannot share its record's name: the `markdown` key is MarkdownText
            // a C# member cannot share its record's name: the `code` key is CodeText
            "Code" => new Code
            {
                CodeText = Str(map, "code") ?? "", Language = Str(map, "language"), FileName = Str(map, "fileName"),
                Before = Str(map, "before"), LineNumbers = Bool(map, "lineNumbers"), WrapLines = Bool(map, "wrapLines"),
                FirstLine = int.TryParse(Str(map, "firstLine"), out var first) ? first : 0,
                LineActionId = Str(map, "lineActionId"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                SideBySide = Bool(map, "sideBySide"),
                Notes = Maps(map, "notes").Select(n => new CodeNote
                {
                    Line = int.TryParse(Str(n, "line"), out var line) ? line : 0,
                    EndLine = int.TryParse(Str(n, "endLine"), out var end) ? end : 0,
                    Side = Str(n, "side"), Content = Slot(n, "content", partials, chain),
                }).ToList(),
            },
            "MessageList" => new MessageList
            {
                Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
                EmptyText = Str(map, "emptyText"),
                Input = map.TryGetValue("input", out var box) && box is IDictionary<object, object> input
                    ? MessageBox(input) : null,
                Items = Maps(map, "items").Select(i => new MessageListItem(Str(i, "text"), Str(i, "userName"))
                {
                    Time = Str(i, "time"), UserImg = Str(i, "userImg"), UserAbbr = Str(i, "userAbbr"),
                    UserColorIndex = int.TryParse(Str(i, "userColorIndex"), out var colour) ? colour : null,
                    Id = Str(i, "id"), Mine = Bool(i, "mine"), Writing = Bool(i, "writing"),
                    Content = Drawn(i, "content", partials, chain), Actions = Drawn(i, "actions", partials, chain),
                }).ToList(),
            },
            "MessageInput" => MessageBox(map),
            "Markdown" => new Markdown { MarkdownText = Str(map, "markdown") ?? "", Style = Str(map, "style"), CssClasses = Str(map, "cssClasses") },
            "Form" => BuildForm(map, partials, chain),
            // A reference to a named business component (components.yaml / [BusinessComponent]).
            "ComponentRef" => new ComponentRef(Str(map, "ref") ?? "") { ReadOnly = Bool(map, "readOnly") },
            // a panel whose author said neither open: nor autoOpen: did not decide — the renderer opens
            // it while it fits (Java's YamlUidlMapperFactory default: autoOpen true, open false)
            // a YAML panel's spans are unset (0) unless declared, as in Java's record
            "DashboardPanel" when !map.ContainsKey("colSpan") || !map.ContainsKey("rowSpan") =>
                Generic("DashboardPanel", new Dictionary<object, object>(map)
                {
                    ["colSpan"] = map.TryGetValue("colSpan", out var cs) ? cs : 0,
                    ["rowSpan"] = map.TryGetValue("rowSpan", out var rs) ? rs : 0,
                }, partials, chain) ?? new Text("Unsupported component: DashboardPanel"),
            "FoldoutPanel" when !map.ContainsKey("open") && !map.ContainsKey("autoOpen") =>
                Generic("FoldoutPanel", new Dictionary<object, object>(map) { ["autoOpen"] = true, ["open"] = false }, partials, chain)
                ?? new Text("Unsupported component: FoldoutPanel"),
            // the wire type Directory is the C# DirectoryMenu (System.IO.Directory is in every implicit using)
            "Directory" => Generic(nameof(DirectoryMenu), WithMenus(map, "menu"), partials, chain),
            "ContextMenu" => Generic("ContextMenu", WithMenus(map, "menu"), partials, chain) ?? new Text("Unsupported component: ContextMenu"),
            "MenuBar" => Generic("MenuBar", WithMenus(map, "options"), partials, chain) ?? new Text("Unsupported component: MenuBar"),
            // a definition's record defaults where they differ from the code API's (Java's records):
            // no progress maximum, no close button on the header, no master-detail orientation, no
            // skeleton count unless declared
            "ProgressBar" => Generic("ProgressBar", WithDefaults(map, ("max", 0)), partials, chain) ?? new Text("Unsupported component: ProgressBar"),
            "Dialog" => Generic("Dialog", WithDefaults(map, ("closeButtonOnHeader", false)), partials, chain) ?? new Text("Unsupported component: Dialog"),
            "Skeleton" => Generic("Skeleton", WithDefaults(map, ("count", 0)), partials, chain) ?? new Text("Unsupported component: Skeleton"),
            "MasterDetailLayout" when !map.ContainsKey("orientation") =>
                Generic("MasterDetailLayout", map, partials, chain) is MasterDetailLayout md ? md with { Orientation = null }
                : new Text("Unsupported component: MasterDetailLayout"),
            var other => Generic(other, map, partials, chain) ?? new Text($"Unsupported component: {other}"),
        };
    }

    // ── Every other component, read generically off its fluent record ─────────────────────────
    // The YAML keys ARE the Java record's components (camelCase), the .NET record's properties
    // their PascalCase: a node of any type the fluent API has is built property by property —
    // nested components, lists of them, nested value records, enums, dates. Before this every
    // display component (Card, MetricCard, Notice, Calendar, Kanban…) authored in YAML rendered
    // "Unsupported component" on the .NET server.

    private static readonly Lazy<Dictionary<string, Type>> ComponentTypes = new(() =>
        typeof(IComponent).Assembly.GetTypes()
            .Where(t => !t.IsAbstract && typeof(IComponent).IsAssignableFrom(t))
            .GroupBy(t => t.Name)
            .ToDictionary(g => g.Key, g => g.First()));

    private static MessageInput MessageBox(IDictionary<object, object> map) => new(Str(map, "actionId"))
    {
        Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
        Placeholder = Str(map, "placeholder"), Attachments = Bool(map, "attachments"), Busy = Bool(map, "busy"),
        StopActionId = Str(map, "stopActionId"), Text = Str(map, "text"),
    };

    private static IReadOnlyList<IComponent> Drawn(
        IDictionary<object, object> map, string key, Ctx partials, List<string> chain) =>
        Maps(map, key).Select(m => Build(m, partials, chain)).OfType<IComponent>().ToList();

    private static IComponent? Generic(string? kind, IDictionary<object, object> map, Ctx partials, List<string> chain)
    {
        if (kind is null || !ComponentTypes.Value.TryGetValue(kind, out var type)) return null;
        try { return ObjectOf(type, map, partials, chain) as IComponent; }
        catch { return null; } // a value the record refuses: say so, as for an unknown type
    }

    private static object? ObjectOf(Type type, IDictionary<object, object> map, Ctx partials, List<string> chain)
    {
        var byKey = map.Where(e => e.Key is string).ToDictionary(e => ((string)e.Key).ToLowerInvariant(), e => e.Value);
        object? ValueFor(string name, Type target) =>
            byKey.TryGetValue(name.ToLowerInvariant(), out var raw) ? Convert(target, raw, partials, chain) : null;
        var ctor = type.GetConstructors().OrderBy(c => c.GetParameters().Length).First();
        var args = ctor.GetParameters().Select(p => ValueFor(p.Name ?? "", p.ParameterType)
            ?? (p.HasDefaultValue ? p.DefaultValue : DefaultOf(p.ParameterType))).ToArray();
        var instance = ctor.Invoke(args);
        var fromCtor = ctor.GetParameters().Select(p => (p.Name ?? "").ToLowerInvariant()).ToHashSet();
        foreach (var prop in type.GetProperties().Where(p => p.CanWrite && !fromCtor.Contains(p.Name.ToLowerInvariant())))
        {
            if (!byKey.ContainsKey(prop.Name.ToLowerInvariant())) continue;
            var value = ValueFor(prop.Name, prop.PropertyType);
            if (value is not null) prop.SetValue(instance, value);
        }
        return instance;
    }

    private static object? DefaultOf(Type t) =>
        t == typeof(string) ? "" : t.IsValueType ? Activator.CreateInstance(t) : null;

    private static object? Convert(Type target, object? raw, Ctx partials, List<string> chain)
    {
        if (raw is null) return null;
        var t = Nullable.GetUnderlyingType(target) ?? target;
        if (typeof(IComponent).IsAssignableFrom(t)) return Single(raw, partials, chain);
        if (t == typeof(string)) return Scalar(raw);
        if (t == typeof(object)) return Plain(raw);
        // the scalar's text in the INVARIANT culture: raw is typed (0.4 is a double), and its plain
        // ToString() is "0,4" on a server in Spanish, which no longer parses
        var text = Scalar(raw)!;
        if (t == typeof(bool)) return bool.TryParse(text, out var b) && b;
        if (t == typeof(int)) return int.TryParse(text, out var i) ? i : 0;
        if (t == typeof(long)) return long.TryParse(text, out var l) ? l : 0L;
        if (t == typeof(double)) return double.TryParse(text, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var d) ? d : 0d;
        if (t == typeof(decimal)) return decimal.TryParse(text, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var m) ? m : 0m;
        if (t == typeof(DateOnly)) return DateOnly.Parse(text, System.Globalization.CultureInfo.InvariantCulture);
        if (t == typeof(TimeOnly)) return TimeOnly.Parse(text, System.Globalization.CultureInfo.InvariantCulture);
        if (t == typeof(DateTime)) return DateTime.Parse(text, System.Globalization.CultureInfo.InvariantCulture);
        if (t.IsEnum) return Enum.TryParse(t, text, true, out var e) ? e : null;
        if (raw is IDictionary<object, object> dict)
        {
            if (t.IsGenericType && t.GetGenericArguments().Length == 2)
            {
                // a map of the declared VALUE type: an Element's attributes/on are string → string,
                // and a Dictionary<string, object?> handed to them made the whole record unbindable
                // ("Unsupported component: Element")
                var valueType = t.GetGenericArguments()[1];
                if (valueType == typeof(object))
                    return dict.Where(x => x.Key is string).ToDictionary(x => (string)x.Key, x => (object?)x.Value);
                var typed = (System.Collections.IDictionary)Activator.CreateInstance(
                    typeof(Dictionary<,>).MakeGenericType(typeof(string), valueType))!;
                foreach (var x in dict.Where(x => x.Key is string))
                    if (Convert(valueType, x.Value, partials, chain) is { } v) typed[(string)x.Key] = v;
                return typed;
            }
            return t.IsClass ? ObjectOf(t, dict, partials, chain) : null;
        }
        var elem = t.IsArray ? t.GetElementType()
            : t.IsGenericType && t.GetGenericArguments().Length == 1 ? t.GetGenericArguments()[0] : null;
        if (elem is not null && raw is IEnumerable<object> items)
        {
            var list = (System.Collections.IList)Activator.CreateInstance(typeof(List<>).MakeGenericType(elem))!;
            foreach (var item in items)
            {
                if (typeof(IComponent).IsAssignableFrom(elem))
                    foreach (var c in InList(item, partials, chain)) list.Add(c);
                else if (Convert(elem, item, partials, chain) is { } v) list.Add(v);
            }
            return list;
        }
        return null;
    }

    /// <summary>A <c>type: Form</c> node: a page with a declared header (title, subtitle,
    /// overline, titlePlaceholder, timestamp, badges, kpis, peerNav, recordSwitcher, banners, fabs)
    /// over its content (mirrors Java's fluent Form as YamlUidlLoader reads it). Every header key is
    /// optional; an absent one leaves its wire field null / empty.</summary>
    private static Form BuildForm(IDictionary<object, object> map, Ctx partials, List<string> chain) => new()
    {
        Id = Str(map, "id"),
        Style = Str(map, "style"),
        CssClasses = Str(map, "cssClasses"),
        Title = Str(map, "title"),
        Subtitle = Str(map, "subtitle"),
        NoHeader = Bool(map, "noHeader"),
        Content = Children(map, partials, chain),
        Template = TemplateOf(map, partials, chain),
        Header = Maps(map, "header").SelectMany(c => InList(c, partials, chain)).ToList(),
        Footer = Maps(map, "footer").SelectMany(c => InList(c, partials, chain)).ToList(),
        Avatar = Slot(map, "avatar", partials, chain),
        Toolbar = Maps(map, "toolbar").Select(FormButton).ToList(),
        Buttons = Maps(map, "buttons").Select(FormButton).ToList(),
        Overline = Str(map, "overline"),
        TitlePlaceholder = Str(map, "titlePlaceholder"),
        Timestamp = Str(map, "timestamp"),
        Badges = Maps(map, "badges").Select(b => new Chip { Label = Str(b, "label"), Color = Str(b, "color") }).ToList(),
        Kpis = Maps(map, "kpis").Select(k => new Fact { Label = Str(k, "label"), Value = Str(k, "value") }).ToList(),
        PeerNav = map.TryGetValue("peerNav", out var pn) && pn is IDictionary<object, object> peer
            ? new PeerNav(Str(peer, "prevLabel"), Str(peer, "prevRoute"), Str(peer, "nextLabel"), Str(peer, "nextRoute"))
            : null,
        RecordSwitcher = map.TryGetValue("recordSwitcher", out var rs) && rs is IDictionary<object, object> sw
            ? new RecordSwitcher(
                OptionsOf(sw),
                Str(sw, "value"),
                string.Equals(Str(sw, "type"), "context", StringComparison.OrdinalIgnoreCase)
                    ? SwitcherType.Context : SwitcherType.Object,
                Str(sw, "label"),
                Bool(sw, "searchable"),
                Bool(sw, "disabled"))
            {
                OptionsSource = SourceOf(sw, "optionsSource"),
                Route = Str(sw, "route"),
                ActionId = Str(sw, "actionId"),
            }
            : null,
        Banners = Maps(map, "banners").Select(b => new PageBanner(ThemeOf(Str(b, "theme")), Str(b, "title"), Str(b, "description"))
        {
            Closeable = Bool(b, "closeable"),
            TimeoutSeconds = int.TryParse(Str(b, "timeoutSeconds"), out var t) ? t : 0,
        }).ToList(),
        Fabs = Maps(map, "fabs").Select(f => new PageFab
        {
            Icon = Str(f, "icon"),
            Label = Str(f, "label"),
            ActionId = Str(f, "actionId") ?? "",
            Order = int.TryParse(Str(f, "order"), out var o) ? o : 0,
            ButtonStyle = Str(f, "buttonStyle"),
        }).ToList(),
    };

    private static Button FormButton(IDictionary<object, object> b) =>
        Str(b, "type") == "ButtonGroup" ? GroupOf(b, FormButton) : TreeMembers(new(Str(b, "label") ?? "", ActionIdOf(b))
        {
            ButtonStyle = ButtonStyleOf(b),
            Disabled = Bool(b, "disabled"),
            Route = RouteLinkOf(b),
            IconOnLeft = Str(b, "iconOnLeft"),
            IconOnRight = Str(b, "iconOnRight"),
            Color = Str(b, "color"),
        }, b);

    /// <summary>A button's declared style; <c>none</c> = not set (Java's WireEnums.toWire).</summary>
    private static string? ButtonStyleOf(IDictionary<object, object> button) =>
        Str(button, "buttonStyle") is { } style and not "none" ? style : null;

    private static Button ContentYamlButton(IDictionary<object, object> map) =>
        Str(map, "type") == "ButtonGroup" ? GroupOf(map, ContentYamlButton) : TreeMembers(new(Str(map, "label") ?? "", ActionIdOf(map))
        {
            Primary = Str(map, "buttonStyle") == "primary", ButtonStyle = ButtonStyleOf(map),
            Id = Str(map, "id"), Style = Str(map, "style"), CssClasses = Str(map, "cssClasses"),
            Disabled = Bool(map, "disabled"),
            Route = RouteLinkOf(map),
            IconOnLeft = Str(map, "iconOnLeft"),
            IconOnRight = Str(map, "iconOnRight"),
            Color = Str(map, "color"),
        }, map);

    /// <summary>The hierarchical-action keys of a YAML button or group (design §B contract):
    /// <c>section</c>, <c>separatorBefore</c>, <c>enabledWhen</c>, <c>visibleWhen</c>,
    /// <c>disabledReason</c>, <c>confirm</c>.</summary>
    private static Button TreeMembers(Button b, IDictionary<object, object> map) => b with
    {
        Section = Str(map, "section") ?? b.Section,
        SeparatorBefore = Bool(map, "separatorBefore") || b.SeparatorBefore,
        EnabledWhen = Str(map, "enabledWhen"),
        VisibleWhen = Str(map, "visibleWhen"),
        DisabledReason = Str(map, "disabledReason"),
        Confirm = Str(map, "confirm"),
    };

    /// <summary>A YAML <c>type: ButtonGroup</c>: its <c>buttons:</c> then its <c>items:</c> (Button |
    /// ButtonGroup | ActionSection | MenuSeparator), behind a dropdown labelled <c>label</c>, or — with
    /// a <c>primary:</c> — a SPLIT button (that button, the rest behind ▾).</summary>
    private static Button GroupOf(IDictionary<object, object> map, Func<IDictionary<object, object>, Button> button)
    {
        var members = Maps(map, "buttons").Select(m => (IActionItem)button(m))
            .Concat(Maps(map, "items").Select(i => ItemOf(i, button))).ToArray();
        var group = map.TryGetValue("primary", out var p) && p is IDictionary<object, object> primary
            ? Button.Split(button(primary), members)
            : Button.Group(Str(map, "label") ?? "", members);
        return group with
        {
            IconOnLeft = Str(map, "iconOnLeft") ?? group.IconOnLeft,
            IconOnRight = Str(map, "iconOnRight") ?? group.IconOnRight,
            // a dropdown with nothing behind it is still a group: no colour
            Color = members.Length == 0 && !map.ContainsKey("primary") ? "" : group.Color,
            Section = Str(map, "section"),
            SeparatorBefore = Bool(map, "separatorBefore") || group.SeparatorBefore,
            VisibleWhen = Str(map, "visibleWhen") ?? group.VisibleWhen,
            EnabledWhen = Str(map, "enabledWhen") ?? group.EnabledWhen,
            DisabledReason = Str(map, "disabledReason") ?? group.DisabledReason,
        };
    }

    private static IActionItem ItemOf(IDictionary<object, object> item, Func<IDictionary<object, object>, Button> button) =>
        Str(item, "type") switch
        {
            "MenuSeparator" => Button.Separator(),
            "ActionSection" => new ActionSection(Str(item, "label") ?? "",
                Maps(item, "items").Select(i => ItemOf(i, button)).ToArray()),
            "ButtonGroup" => GroupOf(item, button),
            _ => button(item),
        };

    // ── page templates ─────────────────────────────────────────────────────────────────────

    private static readonly Lazy<Dictionary<string, Type>> TemplateTypes = new(() =>
        typeof(IFormTemplate).Assembly.GetTypes()
            .Where(t => !t.IsAbstract && typeof(IFormTemplate).IsAssignableFrom(t))
            .ToDictionary(t => t.Name));

    /// <summary>The <c>template:</c> of a <c>type: Form</c>: the page template it fills, read off the
    /// template record named by its <c>type:</c> (the YAML type IS the record's name, as in Java's
    /// schema); its slots are component lists. An unknown type leaves a free page, and says so.</summary>
    private static IFormTemplate? TemplateOf(IDictionary<object, object> form, Ctx partials, List<string> chain)
    {
        if (!form.TryGetValue("template", out var raw) || raw is not IDictionary<object, object> template) return null;
        var kind = Str(template, "type");
        if (kind is null || !TemplateTypes.Value.TryGetValue(kind, out var type))
        {
            MateuLogging.For("Mateu.Yaml").LogWarning(
                "Unknown page template '{Template}' ignored — the page renders as a free page (known: {Known})",
                kind, string.Join(", ", TemplateTypes.Value.Keys.Order()));
            return null;
        }
        return ObjectOf(type, template, partials, chain) as IFormTemplate;
    }

    /// <summary>The action a YAML button dispatches: its <c>actionId</c>; a button that declares
    /// neither one nor an <c>actionable:</c> is INERT and carries none (Java's
    /// YamlUidlMapperFactory.InertButton — the label's echo was dispatched and refused with a 403);
    /// a route button keeps the one derived from its label ("Save draft" → <c>saveDraft</c>, Java's
    /// Button.resolvedActionId).</summary>
    private static string ActionIdOf(IDictionary<object, object> button) =>
        Str(button, "actionId") is { Length: > 0 } declared ? declared
        : button.TryGetValue("actionable", out var actionable) && actionable is not null
            ? Camelcasize(Str(button, "label"))
            : "";

    /// <summary>Java's Button.camelcasize: words split at case changes and non-letters, lower-cased,
    /// joined in camelCase.</summary>
    internal static string Camelcasize(string? label)
    {
        if (string.IsNullOrEmpty(label)) return "";
        var s = label.Replace('.', ' ');
        var c = System.Text.RegularExpressions.Regex.Replace(s,
            "(?<=[A-Z])(?=[A-Z][a-z])|(?<=[^A-Z])(?=[A-Z])|(?<=[A-Za-z])(?=[^A-Za-z])", " ").ToLowerInvariant();
        c = System.Text.RegularExpressions.Regex.Replace(c, "[ ]+", " ");
        if (c.Length <= 1) return c;
        var sb = new System.Text.StringBuilder();
        var pos = 0;
        foreach (var z in c.Split(' '))
        {
            if (pos++ > 0 && z.Length > 0) sb.Append(char.ToUpperInvariant(z[0])).Append(z[1..]);
            else sb.Append(z);
        }
        return sb.ToString();
    }

    /// <summary>The route of a button whose <c>actionable:</c> is a <c>RouteLink</c> (Java's
    /// ButtonMapper.routeOf): the button navigates instead of running an action. Null otherwise.</summary>
    private static string? RouteLinkOf(IDictionary<object, object> button) =>
        button.TryGetValue("actionable", out var a) && a is IDictionary<object, object> actionable
        && Str(actionable, "type") == "RouteLink"
            ? Str(actionable, "route")
            : null;

    /// <summary>A <c>type: Listing</c> node (Java's fluent Listing as YamlUidlLoader reads it):
    /// title, the smart search bar (<c>searchable</c>, <c>filters</c>), the <c>columns</c>
    /// (<c>type: GridColumn</c> nodes, field types already resolved) and the <c>rowsSource</c> — a
    /// catalogue <c>ref</c> or an inline endpoint — the renderer fetches the rows from.</summary>
    private static ListingComponent BuildListing(IDictionary<object, object> map, Ctx partials, List<string> chain) => new()
    {
        Id = Str(map, "id"),
        Style = Str(map, "style"),
        CssClasses = Str(map, "cssClasses"),
        Title = Str(map, "title"),
        Subtitle = Str(map, "subtitle"),
        Searchable = Bool(map, "searchable"),
        PageSize = int.TryParse(Str(map, "pageSize"), out var size) ? size : 0,
        GridLayout = Str(map, "gridLayout"),
        GridLayouts = Strings(map, "gridLayouts") ?? [],
        Compact = Bool(map, "compact"),
        EmptyStateMessage = Str(map, "emptyStateMessage"),
        Columns = Maps(map, "columns").Select(c => partials.Types.Resolve(c)).Select(c => new ListingColumn(Str(c, "id") ?? "", Str(c, "label") ?? Str(c, "id") ?? "")
        {
            DataType = Str(c, "dataType"),
            Stereotype = Str(c, "stereotype"),
            Sortable = Bool(c, "sortable"),
            Identifier = Bool(c, "identifier"),
            Width = Str(c, "width"),
            Align = Str(c, "align"),
            Tones = TonesOf(c),
            Icons = IconsOf(c),
            ToneWhen = ToneRulesOf(c, "toneWhen"),
            Frozen = Bool(c, "frozen"),
            ValueLabels = StringMap(c, "valueLabels"),
        }).ToList(),
        Filters = Maps(map, "filters").Select(f => Build(f, partials, chain)).OfType<FormField>().ToList(),
        RowsSource = SourceOf(map, "rowsSource"),
        RowRoute = Str(map, "rowRoute") is { } rowRoute && !string.IsNullOrWhiteSpace(rowRoute) ? rowRoute.Trim() : null,
        RowStripes = Bool(map, "rowStripes"),
        ColumnBorders = Bool(map, "columnBorders"),
        WrapCellContent = Bool(map, "wrapCellContent"),
        AllRowsVisible = Bool(map, "allRowsVisible"),
        NoBorder = Bool(map, "noBorder"),
        NoRowBorder = Bool(map, "noRowBorder"),
        ColumnReorderingAllowed = Bool(map, "columnReorderingAllowed"),
        InfiniteScrolling = Bool(map, "infiniteScrolling"),
        LazyLoading = Bool(map, "lazyLoading"),
        MultipleRowSelectionEnabled = Bool(map, "multipleRowSelectionEnabled"),
        OnRowSelectionChangedActionId = Str(map, "onRowSelectionChangedActionId"),
        GridStyle = Str(map, "gridStyle"),
        ContentHeight = Str(map, "contentHeight"),
        ListingType = Str(map, "listingType"),
        Size = int.TryParse(Str(map, "size"), out var rows) ? rows : 0,
        InitialPage = int.TryParse(Str(map, "initialPage"), out var first) ? first : 0,
        Header = Maps(map, "header").Select(c => Build(c, partials, chain)).OfType<IComponent>().ToList(),
        Footer = Maps(map, "footer").Select(c => Build(c, partials, chain)).OfType<IComponent>().ToList(),
        PreSearch = Maps(map, "preSearch").Select(c => Build(c, partials, chain)).OfType<IComponent>().ToList(),
        DetailPath = Str(map, "detailPath"),
        UseButtonForDetail = Bool(map, "useButtonForDetail"),
        LazyColumnRendering = Bool(map, "lazyColumnRendering"),
        VaadinGridCellBackground = Str(map, "vaadinGridCellBackground"),
        VaadinGridCellPadding = Str(map, "vaadinGridCellPadding"),
        // Java's fluent Listing: both default on when the YAML says nothing
        SearchOnEnter = Bool(map, "searchOnEnter", true),
        AutoFocusOnSearchText = Bool(map, "autoFocusOnSearchText", true),
        FiltersLayout = Str(map, "filtersLayout"),
        GroupBy = Str(map, "groupBy"),
        RowToneWhen = ToneRulesOf(map, "rowToneWhen"),
        GroupDisplay = string.Equals(Str(map, "groupDisplay")?.Trim(), "span", StringComparison.OrdinalIgnoreCase)
            ? Mateu.Uidl.GroupDisplay.Span : null,
        GroupColumns = map.TryGetValue("groupColumns", out var gc) && gc is IEnumerable<object> groupColumns
            ? groupColumns.Select(x => Scalar(x) ?? "").Where(x => x.Length > 0).ToList() : null,
        SummaryPosition = string.Equals(Str(map, "summaryPosition")?.Trim(), "bottom", StringComparison.OrdinalIgnoreCase)
            ? Mateu.Uidl.SummaryPosition.Bottom : null,
        RowStatusField = Str(map, "rowStatusField"),
        DragType = Str(map, "dragType"),
        RowsSelectionEnabled = Bool(map, "rowsSelectionEnabled"),
    };

    private static IEnumerable<IDictionary<object, object>> Maps(IDictionary<object, object> map, string key) =>
        map.TryGetValue(key, out var v) && v is IEnumerable<object> seq
            ? seq.OfType<IDictionary<object, object>>()
            : [];

    private static List<Option> OptionsOf(IDictionary<object, object> map) =>
        map.TryGetValue("options", out var o) && o is IEnumerable<object> options
            ? options.Select(opt => opt is IDictionary<object, object> m
                    ? new Option(Str(m, "value") ?? "", Str(m, "label") ?? Str(m, "value") ?? "") { TypedValue = Typed(m, "value") }
                    : new Option(Scalar(opt) ?? "", Scalar(opt) ?? "") { TypedValue = opt is string ? null : opt })
                .ToList()
            : [];

    /// <summary>A column's <c>icons:</c> map (value → {icon, tone, label}), or null.</summary>
    private static IReadOnlyDictionary<string, IconSpec>? IconsOf(IDictionary<object, object> column) =>
        column.TryGetValue("icons", out var i) && i is IDictionary<object, object> icons
            ? icons.Where(e => e.Key is string && e.Value is IDictionary<object, object> spec && Str(spec, "icon") is not null)
                .ToDictionary(e => (string)e.Key, e =>
                {
                    var spec = (IDictionary<object, object>)e.Value;
                    return new IconSpec(Str(spec, "icon")!, Str(spec, "tone"), Str(spec, "label"));
                })
            : null;

    /// <summary>A list of <c>{expression, tone}</c> tone rules, or null.</summary>
    private static IReadOnlyList<ToneRule>? ToneRulesOf(IDictionary<object, object> map, string key) =>
        map.ContainsKey(key)
            ? Maps(map, key).Select(r => new ToneRule(Str(r, "expression") ?? "", Str(r, "tone") ?? "")).ToList()
            : null;

    /// <summary>A status column's <c>tones:</c> map (value → tone), or null.</summary>
    private static IReadOnlyDictionary<string, string>? TonesOf(IDictionary<object, object> column) =>
        column.TryGetValue("tones", out var t) && t is IDictionary<object, object> tones
            ? tones.Where(e => e.Key is string && e.Value is not null)
                .ToDictionary(e => (string)e.Key, e => Scalar(e.Value)!)
            : null;

    /// <summary>A <c>{ref, url, itemsPath, valuePath, labelPath, …}</c> node (or a bare name, the
    /// ref shorthand) as a RestDataSource.</summary>
    private static RestDataSource? SourceOf(IDictionary<object, object> map, string key)
    {
        if (!map.TryGetValue(key, out var raw)) return null;
        return raw switch
        {
            string s when !string.IsNullOrWhiteSpace(s) => RestDataSource.OfRef(s),
            IDictionary<object, object> m => new RestDataSource
            {
                Ref = Str(m, "ref")?.Trim() ?? "",
                Url = Str(m, "url"),
                Method = Str(m, "method"),
                // the server's copy keeps them (a proxied call injects ${secret.X} into them); a
                // proxied source's headers never travel (RestDataSourceDto's wire members)
                Headers = m.TryGetValue("headers", out var h) && h is IDictionary<object, object> hm
                    ? hm.ToDictionary(kv => kv.Key.ToString()!, kv => Scalar(kv.Value) ?? "")
                    : null,
                Body = Str(m, "body"),
                ItemsPath = Str(m, "itemsPath"),
                ValuePath = Str(m, "valuePath"),
                LabelPath = Str(m, "labelPath"),
                Proxy = Bool(m, "proxy"),
            },
            _ => null,
        };
    }

    private static BannerTheme ThemeOf(string? theme) =>
        Enum.TryParse<BannerTheme>(theme, ignoreCase: true, out var t) ? t : BannerTheme.Info;

    private static IReadOnlyList<IComponent> Children(
        IDictionary<object, object> map, Ctx partials, List<string> chain)
    {
        if (!map.TryGetValue("content", out var content) || content is not IEnumerable<object> seq)
            return [];
        // SelectMany, not Select: a partial standing for several components splices into the
        // parent's content rather than nesting, or a form grid would put them all in one cell.
        return seq.SelectMany(child => InList(child, partials, chain)).ToList();
    }

    private static string? Str(IDictionary<object, object> map, string key)
        => map.TryGetValue(key, out var v) ? Scalar(v) : null;

    /// <summary>A VerticalLayout's style, <c>overflow: hidden</c> added when it declares
    /// <c>hiddenOverflow</c> (Java's VerticalLayoutMapper.styleOf: the flag has no member of its own
    /// on the wire).</summary>
    private static string? VerticalStyle(IDictionary<object, object> map)
    {
        var style = Str(map, "style");
        if (!Bool(map, "hiddenOverflow")) return style;
        var own = style?.Trim() ?? "";
        return own.Length == 0 ? "overflow: hidden;" : own + (own.EndsWith(';') ? " " : "; ") + "overflow: hidden;";
    }

    /// <summary>A scalar as the text written: a YAML boolean is <c>true</c>/<c>false</c>, a number
    /// in invariant culture (Java's Jackson reading a scalar into a String).</summary>
    internal static string? Scalar(object? v) => v switch
    {
        null => null,
        string s => s,
        bool b => b ? "true" : "false",
        IFormattable f => f.ToString(null, System.Globalization.CultureInfo.InvariantCulture),
        _ => v.ToString(),
    };

    private static IReadOnlyList<string>? Strings(IDictionary<object, object> map, string key) =>
        map.TryGetValue(key, out var v) && v is IEnumerable<object> seq
            ? seq.Select(Scalar).OfType<string>().ToList()
            : null;

    private static IReadOnlyList<int>? Ints(IDictionary<object, object> map, string key) =>
        map.TryGetValue(key, out var v) && v is IEnumerable<object> seq
            ? seq.Select(x => int.TryParse(Scalar(x), out var i) ? i : 0).ToList()
            : null;

    private static IReadOnlyDictionary<string, string>? StringMap(IDictionary<object, object> map, string key) =>
        map.TryGetValue(key, out var v) && v is IDictionary<object, object> m
            ? m.Where(e => e.Key is not null && e.Value is not null).ToDictionary(e => Scalar(e.Key)!, e => Scalar(e.Value)!)
            : null;

    /// <summary>A raw YAML value as plain data: maps keyed by text, lists, typed scalars.</summary>
    private static object? Plain(object? raw) => raw switch
    {
        IDictionary<object, object> m => m.Where(e => e.Key is not null)
            .ToDictionary(e => Scalar(e.Key)!, e => Plain(e.Value)),
        IEnumerable<object> seq => seq.Select(Plain).ToList(),
        _ => raw,
    };

    /// <summary>A scalar that is not text (a number, a boolean) as authored; null for text.</summary>
    private static object? Typed(IDictionary<object, object> map, string key) =>
        map.TryGetValue(key, out var v) && v is not (null or string) && v is not IDictionary<object, object> && v is not IEnumerable<object> ? v : null;

    /// <summary>The one component of a slot key, or null.</summary>
    private static IComponent? Slot(IDictionary<object, object> map, string key, Ctx partials, List<string> chain) =>
        map.TryGetValue(key, out var v) ? Single(v, partials, chain) : null;

    /// <summary>A tab's content: its <c>content:</c> (one component, or a list stacked), or null.</summary>
    private static IComponent? TabContent(IDictionary<object, object> tab, Ctx partials, List<string> chain)
    {
        if (!tab.TryGetValue("content", out var content) || content is null) return null;
        if (content is IEnumerable<object> seq and not IDictionary<object, object>)
        {
            var children = seq.SelectMany(child => InList(child, partials, chain)).ToList();
            return children.Count switch { 0 => null, 1 => children[0], _ => new VerticalLayout { Content = children } };
        }
        return Single(content, partials, chain);
    }

    private static AccordionPanel AccordionPanelOf(IDictionary<object, object> p, Ctx partials, List<string> chain) => new()
    {
        Id = Str(p, "id"), Style = Str(p, "style"), CssClasses = Str(p, "cssClasses"),
        Label = Str(p, "label") ?? "", Active = Bool(p, "active"), Disabled = Bool(p, "disabled"),
        Content = TabContent(p, partials, chain),
    };

    /// <summary>The node with these keys set when the definition leaves them out.</summary>
    private static IDictionary<object, object> WithDefaults(IDictionary<object, object> map, params (string Key, object Value)[] defaults)
    {
        var copy = new Dictionary<object, object>(map);
        foreach (var (key, value) in defaults) copy.TryAdd(key, value);
        return copy;
    }

    /// <summary>A menu's entries as the fluent MenuOption reads them: a <c>MenuSeparator</c> is a
    /// separator, a <c>Menu</c>'s <c>submenu</c> its entries (Java's RouteLink / Menu / MenuSeparator).</summary>
    private static IDictionary<object, object> WithMenus(IDictionary<object, object> map, string key)
    {
        if (!map.TryGetValue(key, out var v) || v is not IEnumerable<object> seq) return map;
        return new Dictionary<object, object>(map) { [key] = MenuEntries(seq) };
    }

    private static List<object> MenuEntries(IEnumerable<object> entries) =>
        entries.Select(e => e is IDictionary<object, object> entry
            ? Str(entry, "type") == "MenuSeparator"
                ? new Dictionary<object, object> { ["label"] = "", ["separator"] = true }
                : entry.TryGetValue("submenu", out var sub) && sub is IEnumerable<object> subs
                    ? new Dictionary<object, object>(entry) { ["submenu"] = MenuEntries(subs) }
                    : (object)entry
            : e).ToList();

    /// <summary>A field's options: plain values, or rich ones (description, image, icon, children).</summary>
    private static List<Option> RichOptions(IDictionary<object, object> map) =>
        map.TryGetValue("options", out var o) && o is IEnumerable<object> options
            ? options.OfType<IDictionary<object, object>>().Select(RichOption).ToList()
            : [];

    private static Option RichOption(IDictionary<object, object> opt) =>
        new(Str(opt, "value") ?? "", Str(opt, "label") ?? Str(opt, "value") ?? "",
            opt.ContainsKey("children") ? RichOptions(new Dictionary<object, object> { ["options"] = opt["children"] }) : null)
        {
            TypedValue = Typed(opt, "value"),
            Description = Str(opt, "description"), Image = Str(opt, "image"),
            ImageStyle = Str(opt, "imageStyle"), Icon = Str(opt, "icon"),
        };

    /// <summary>Java's IconKey: a constant (<c>User</c>, <c>ArrowLeft</c>…) is <c>vaadin:</c> and
    /// its name in kebab case; <c>None</c> no icon; anything else (<c>vaadin:cog</c>) as written.</summary>
    internal static string IconName(string? key)
    {
        var text = (key ?? "").Trim();
        if (text == "None") return "";
        if (!System.Text.RegularExpressions.Regex.IsMatch(text, "^[A-Z][A-Za-z0-9]*$")) return text;
        var kebab = System.Text.RegularExpressions.Regex.Replace(text,
            "(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-z])(?=[0-9])", "-");
        return "vaadin:" + kebab.ToLowerInvariant();
    }

    private static bool Bool(IDictionary<object, object> map, string key, bool def = false)
    {
        var s = Str(map, key);
        return s is null ? def : s.Equals("true", StringComparison.OrdinalIgnoreCase);
    }
}
