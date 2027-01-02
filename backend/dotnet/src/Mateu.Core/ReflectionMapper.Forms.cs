using System.ComponentModel.DataAnnotations;
using System.Reflection;
using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

// Forms: sections, zones, tabs, folded layouts, fields and buttons (Java: SectionFormRenderer, FormLayoutBuilder, ReflectionFormFieldMapper, FieldTypeMapper).
internal sealed partial class ReflectionMapper
{
    /// <summary>A [FoldedLayout] section column: grows, and wraps below the previous one under 20rem.</summary>
    internal const string FoldedColumnStyle = "flex: 1 1 20rem; min-width: min(20rem, 100%);";

    /// <summary>Detail/edit/new form for a single CRUD entity, with a mode-specific toolbar.</summary>
    public ServerSideComponentDto MapEntityForm(Type crudType, Type element, object entity, string mode, string route,
        ICrudAffordances? drawerOf = null, string? reloadLabel = null)
    {
        // a creation form starts with what the server generates for its [GeneratedValue] fields
        // (Java's GeneratedValueInitializer)
        if (mode == "new") GenerateValues(element, entity);
        // The page is named after the RECORD, as Java's CrudFormComponentBuilder does (getTitle(entity)):
        // the entity's [Title], else its own ToString(), else its class name — never the crud's title.
        var title = TitleOf(element, entity);
        // The toolbar exactly as Java's CrudFormComponentBuilder / ViewToolbarBuilder draw it: the way
        // back (Cancel / Back to list) is a tertiary button, the view page offers "Edit" (no "Add
        // another": that belongs to the create flow — the toast confirming a create offers it), and
        // an EDIT form saves through "save" ("create" is the creation form's).
        var toolbar = (mode switch
        {
            "view" => new List<ButtonDto>
            {
                new("Back to list", "cancel-view") { ButtonStyle = "tertiary" }, new("Edit", "edit"),
            },
            // an edit-in-place record page (Crud.EditInPlace): its Cancel reloads the record
            "edit" => [new(reloadLabel is null ? "Cancel" : T(reloadLabel), "cancel-edit") { ButtonStyle = "tertiary" },
                new("Save", "save") { ButtonStyle = "primary" }],
            _ /* new */ => [new("Cancel", "cancel-new") { ButtonStyle = "tertiary" }, new("Save", "create") { ButtonStyle = "primary" }],
        });
        // The crud's [ViewToolbarButton] methods lead the view page's toolbar (Java's ViewToolbarBuilder)
        if (mode == "view") toolbar.InsertRange(0, ViewToolbarButtons(crudType));
        // [SplitCrud]: the list stays beside the record — no Back to list on its view page and no
        // Cancel on its creation form (Java's ViewToolbarBuilder / CrudFormComponentBuilder)
        if (crudType.IsDefined(typeof(SplitCrudAttribute), true))
            toolbar.RemoveAll(b => b.ActionId is "cancel-view" or "cancel-new");
        // The edit drawer's "Save and next" (CrudDisplay.SaveAndNext, the Redwood
        // spPrimaryActionAndNext): saves and moves the drawer on to the next row — beside Save
        // (mirrors Java's CrudFormComponentBuilder).
        if (mode == "edit" && drawerOf is { } affordances && affordances.Display.SaveAndNext.Shown())
            toolbar.Insert(toolbar.Count - 1, new ButtonDto(T(affordances.SaveAndNextLabel), "save-and-next")
            {
                Disabled = !affordances.Display.SaveAndNext.Enabled(),
            });
        // Java's form Page carries the title only (no pageTitle) and the record-form style.
        var page = Client(new PageMetadataDto(title, null, null, toolbar, [])
            {
                TitleIsText = TitledByData(element, entity) ? true : null,
                // the record's own [Toc] / [PageWidth], else the crud's: [Toc(false)] on a record
                // opened from a row turns its index off (Java's DeclaredPageMetadata, 3.0.22)
                Toc = DeclaredToc(element, crudType),
                PageWidth = DeclaredPageWidth(element, crudType),
            }, null,
            InCrudForm(mode, () => DetailContent(entity, mode) ?? FormCards(element, entity, readOnly: mode == "view", recordView: mode == "view")))
            with { Style = "max-width:900px;margin: auto;" };
        // The entity's field values ARE the form state: seed them into initialData (and, via
        // FragmentResponse, the fragment state) so a view/edit form arrives prefilled — the values
        // no longer ride as per-field initialValue (Java parity).
        return new ServerSideComponentDto(
            Guid.NewGuid().ToString(), crudType.FullName!, route, [page],
            InitialDataOf(element, entity),
            // The toolbar's actions, advertised: this port answers them in place (there is no
            // mediator above the form for them to bubble to, as in Java), and the web client only
            // SENDS what the component advertises — unadvertised, Save/Edit/Cancel did nothing.
            // Saving validates the form on the client first.
            // the entity's nested data objects' actions (nested-form-action-<field>-<method>) lead,
            // as Java's ActionMapper advertises them on the entity's record form
            [.. NestedFormActions(element, entity), .. FieldActions(element), .. toolbar.Where(b => !b.ActionId!.StartsWith(ActionOnViewPrefix))
                .Select(b => new ActionDto(b.ActionId!, ValidationRequired: b.ActionId is "create" or "save")),
                .. mode == "view" ? ViewToolbarActions(crudType) : []],
            [], "width: 100%;", null, null)
        {
            // [Hidden]/[Disabled] on entity fields rule the detail form too.
            Rules = MapRules(element, entity),
            // the entity's constraints, checked on the client before Save like on any form (Python
            // parity; without them a required field only failed on the server, with no field marked)
            Validations = mode == "view" ? []
                : MapValidations(element, EditableProperties(element).Where(p => !HiddenInForm(p, mode)).ToList(), entity),
            // A create/edit form IS a form page (Java's crud forms answer pageType "form") and
            // guards its unsaved changes, like Java's (automatic there): leaving it half-typed asked nothing.
            // A record's view is a detail page (Java's crud view answers "detail"); the crud's own
            // type (collection) describes its listing, not its records.
            PageType = mode == "view" ? "detail" : "form",
            ConfirmOnNavigationIfDirty = mode != "view" || element.Find<ConfirmOnNavigationIfDirtyAttribute>() != null,
        };
    }

    /// <summary>The record page's own content (Java's ViewRouteResolver + DetailContent): what an
    /// <see cref="IDetailContentSupplier"/> record returns, on the VIEW page only — the edit and
    /// create forms of the same class keep their forms. <c>null</c> = the read-only form.</summary>
    private static List<ComponentDto>? DetailContent(object entity, string mode) =>
        mode == "view" && entity is IDetailContentSupplier supplier && supplier.DetailContent() is { } content
            ? new List<ComponentDto> { ComponentMapper.Map(content) }
            : null;

    /// <summary>The detail form of a grid row: a ServerSide component of the row type whose page
    /// carries the row's fields, the editor buttons at its foot and (when editing) the Prev/Next
    /// toolbar. It advertises NO actions, so its buttons bubble to the hosting form, which owns the
    /// list (Java: CrudFieldHandlerHelper.buildDetailForm).</summary>
    internal ServerSideComponentDto MapRowEditor(Type rowType, string title, Dictionary<string, object?> data,
        ComponentDto? header, IReadOnlyList<ButtonDto> toolbar, IReadOnlyList<ButtonDto> buttons, string route)
    {
        var simple = rowType == typeof(string) || rowType.IsPrimitive || rowType.IsAbstract;
        var instance = simple ? new object() : Activator.CreateInstance(rowType)!;
        var columns = FormColumns(rowType);
        var content = new List<ComponentDto>();
        if (header is not null) content.Add(header);
        if (!simple)
            content.Add(Client(new FormLayoutMetadataDto { MaxColumns = columns }, null,
                FormRows(MapFields(EditableProperties(rowType).Where(Visible), instance), columns)));
        var page = Client(new PageMetadataDto(T(title), T(title), null, toolbar, buttons) { Level = 1 }, null, content);
        return new ServerSideComponentDto(
            Guid.NewGuid().ToString(), rowType.FullName!, route, [page], data, [], [], "width: 100%;", null, null)
        {
            Rules = simple ? [] : MapRules(rowType, instance),
            Validations = simple ? [] : MapValidations(rowType),
        };
    }

    // Groups fields by [Section] into cards (one plain card when there are no sections), or into a
    // TabLayout when any field carries [Tab]. Under [AutoLayout] the inference decision table
    // (LayoutInference, ported from the Java reference) may regroup them: a heavy unstructured
    // editable form folds its optional fields into a "More options" accordion, and a heavy
    // read-only view with many sections is presented as adaptable tabs.
    private List<ComponentDto> FormCards(Type type, object instance, bool readOnly = false, bool recordView = false)
    {
        // The optimistic-lock [Version] is plumbing, not an input: it rides in the state (the save
        // compares it) but an editable form never shows it — it was an editable number, so a user
        // could type their way past the conflict check (Java's FormFieldFilter.hiddenInEditor).
        var props = EditableProperties(type).Where(Visible).Where(p => !RowButtons.Is(p))
            // hidden by the form for this request: out of the layout, its value kept in the state
            // (Java's VisibilitySupplier)
            .Where(p => instance is not IVisibilitySupplier visibility || !visibility.IsHidden(p.Name))
            .Where(p => readOnly || p.Find<VersionAttribute>() is null).ToList();
        // A tabbed form WITHOUT sections is wrapped in an (untitled) mateu-section Card just like a
        // plain one — the TabLayout is the card's body (Java parity: Card → Div → VerticalLayout →
        // TabLayout). With sections, a [Tab] groups the fields of ITS section only (below).
        if (!props.Any(p => p.Find<SectionAttribute>() != null) && props.Any(p => p.Find<TabAttribute>() != null || p.Find<SubresourceAttribute>() != null))
            return [SectionCardOfBody(TabbedBody(type, props, instance, readOnly))];

        var sections = new List<(string? Title, List<PropertyInfo> Props)>();
        var sectionZones = new List<string>();
        var sectionAttrs = new List<SectionAttribute?>();
        string? current = null;
        var currentZone = "";
        SectionAttribute? currentAttr = null;
        foreach (var p in props)
        {
            // A new section starts when the [Section] declaration actually changes — comparing
            // EVERY attribute, not just the caption: two consecutive untitled sections pointing
            // at different zones (or with different PropertyList/Frameless flags) are distinct.
            var sec = p.Find<SectionAttribute>();
            var startsNew = sections.Count == 0
                || (sec != null && (currentAttr == null || !SameSection(sec, currentAttr)));
            if (sec != null)
            {
                current = sec.Caption;
                currentZone = sec.Zone;
                currentAttr = sec;
            }
            if (startsNew)
            {
                sections.Add((current, new List<PropertyInfo>()));
                sectionZones.Add(currentZone);
                sectionAttrs.Add(currentAttr);
            }
            sections[^1].Props.Add(p);
        }

        // [Zone] columns on the class: sections lay out side by side (zones win over inference).
        var zones = type.GetCustomAttributes<ZoneAttribute>().ToList();
        if (zones.Count > 0 && sections.Count > 1)
            return [BuildZones(type, zones, sections, sectionZones, sectionAttrs, instance, readOnly)];

        // [FoldoutDetail]: the record shown read-only (a crud's view page, an editable view in view
        // mode) as an overview plus one foldout panel per remaining section (zones win; editing and
        // creating keep the regular form) — Java's SectionFormRenderer → FoldoutDetailRenderer
        if (recordView && sections.Count > 1 && type.Find<FoldoutDetailAttribute>() is { } foldout
            && FoldoutDetail(foldout, type, sections, sectionAttrs, instance) is { } drawn)
            return [drawn];

        // [FoldedLayout]: the section cards side by side in one horizontal row (zones win). The
        // row wraps and each column has a basis and a floor, so at phone width the sections stack
        // instead of the second one being cut off at the screen edge (mirrors Java's
        // FOLDED_COLUMN_STYLE).
        if (type.Find<FoldedLayoutAttribute>() != null && sections.Count > 1)
            return [new ClientSideComponentDto(
                new HorizontalLayoutMetadataDto { Spacing = true, Wrap = true }, null,
                sections.Select((s, i) => (ComponentDto)new ClientSideComponentDto(
                    new DivMetadataDto(), null,
                    [SectionCard(
                        s.Title, MapFields(s.Props, instance, readOnly, SectionColumns(sectionAttrs[i], type)),
                        sectionAttrs[i], type, s.Props, titled: true)],
                    FoldedColumnStyle, null, null)).ToList(),
                null, null, null)];

        // Read-only view with many substantial sections: present the sections as adaptable tabs.
        if (sections.Count > 1 && LayoutInference.PreferTabs(type, sections, readOnly))
            return [TabsFromSections(type, sections, instance, readOnly)];

        // Heavy unstructured editable form: required fields stay visible, optionals fold away.
        if (sections.Count == 1
            && LayoutInference.BuildFoldPlan(type, sections[0].Title, sections[0].Props, readOnly) is { } plan)
            return [FoldedCard(type, plan, instance)];

        // Several stacked sections carry their titles (each an <h3> inside its Card) and sit in a
        // full-width VerticalLayout; a single section is untitled (Java parity).
        var titled = sections.Count > 1;
        var cards = sections.Select((s, i) => (ComponentDto)SectionCard(
            s.Title, MapFields(s.Props, instance, readOnly, SectionColumns(sectionAttrs[i], type)),
            sectionAttrs[i], type, s.Props, titled,
            bodyOverride: TabbedSectionBody(type, s.Props, instance, readOnly))).ToList();
        if (titled)
            return [new ClientSideComponentDto(
                new VerticalLayoutMetadataDto { Spacing = true }, null, cards, "width: 100%;", null, null)];
        return cards;
    }

    /// <summary>Lays out the sections of a [Zone] form (mirrors Java's
    /// SectionFormRenderer.renderZones): a section with NO zone is a full-width band, stacked in
    /// declaration order; a maximal run of zoned sections collapses into one side-by-side row at its
    /// position. With no band at all the single row is the whole answer (unchanged wire shape);
    /// otherwise the bands and rows stack in a VerticalLayout.</summary>
    private ComponentDto BuildZones(
        Type type,
        List<ZoneAttribute> zones,
        List<(string? Title, List<PropertyInfo> Props)> sections,
        List<string> sectionZones,
        List<SectionAttribute?> sectionAttrs,
        object instance,
        bool readOnly)
    {
        ComponentDto CardOf(int i) =>
            SectionCard(sections[i].Title,
                MapFields(sections[i].Props, instance, readOnly, SectionColumns(sectionAttrs[i], type)),
                sectionAttrs[i], type, sections[i].Props, titled: true,
                bodyOverride: TabbedSectionBody(type, sections[i].Props, instance, readOnly));

        var blocks = new List<ComponentDto>();
        var pending = new List<int>();
        void Flush()
        {
            if (pending.Count == 0) return;
            blocks.Add(ZonedRow(zones, pending.ToList(), sectionZones, CardOf));
            pending.Clear();
        }
        for (var i = 0; i < sections.Count; i++)
        {
            if (string.IsNullOrWhiteSpace(sectionZones[i]))
            {
                Flush();
                blocks.Add(CardOf(i));
            }
            else pending.Add(i);
        }
        Flush();

        if (blocks.Count == 1) return blocks[0];
        return new ClientSideComponentDto(
            new VerticalLayoutMetadataDto { Spacing = true }, null, blocks, "width: 100%;", null, null);
    }

    /// <summary>One run of zoned sections as a row of columns — each zone a VerticalLayout stacking
    /// its section cards, its width from Zone.Width; sections with an unrecognised zone fall into a
    /// trailing flexible column (mirrors Java's SectionFormRenderer.flushZonedRow).</summary>
    private static ComponentDto ZonedRow(
        List<ZoneAttribute> zones,
        List<int> indices,
        List<string> sectionZones,
        Func<int, ComponentDto> CardOf)
    {
        // Consolidated onto the one responsive grid (coherence-plan #9): each zone is a grid track
        // sized from its width, so the column is a bare VerticalLayout (mirrors Java's zoneColumn).
        ComponentDto Column(IEnumerable<ComponentDto> cards) =>
            new ClientSideComponentDto(
                new VerticalLayoutMetadataDto { Spacing = true }, null, cards.ToList(),
                "min-width: 0;", null, null);

        var columns = new List<ComponentDto>();
        var tracks = new List<string>();
        var remaining = indices;
        foreach (var zone in zones)
        {
            var mine = remaining.Where(i => sectionZones[i] == zone.Name).ToList();
            if (mine.Count == 0) continue;
            remaining.RemoveAll(mine.Contains);
            columns.Add(Column(mine.Select(CardOf)));
            tracks.Add(zone.Width.Length > 0 ? zone.Width : "1fr");
        }
        if (remaining.Count > 0)
        {
            columns.Add(Column(remaining.Select(CardOf)));
            tracks.Add("1fr");
        }

        // Zone widths become grid tracks; stackBelow collapses the row to one column on narrow
        // containers (mirrors Java's flushZonedRow — the old flex-wrap point was ~20rem/column).
        return new ClientSideComponentDto(
            new ResponsiveGridMetadataDto(string.Join(" ", ProportionalZoneTracks(tracks)), ZoneGap, null, "40rem"), null, columns,
            "width: 100%; align-items: start;", null, null);
    }

    /// <summary>The gutter between the columns of a zoned row: their property rows run label-left /
    /// value-right, so with a narrow gap one column's value ran into the next one's label (mirrors
    /// Java's SectionFormRenderer.ZONE_GAP).</summary>
    internal const string ZoneGap = "2rem";

    private static readonly System.Text.RegularExpressions.Regex PercentageTrack =
        new(@"^\d*\.?\d+%$");

    /// <summary>A row whose zones are ALL percentages ("62% 38%") is a ratio: the tracks become
    /// "62fr 38fr", sharing what the column gap leaves — as percentages they added up to 100% PLUS
    /// the gap and the last column was clipped. Any other row keeps its tracks (mirrors Java's
    /// SectionFormRenderer.proportional).</summary>
    internal static List<string> ProportionalZoneTracks(List<string> tracks) =>
        tracks.Count > 0 && tracks.All(t => PercentageTrack.IsMatch(t))
            ? tracks.Select(t => t[..^1] + "fr").ToList()
            : tracks;

    // Groups consecutive fields sharing the same [Tab] name into the tabs of a single TabLayout.
    // Developer-declared tabs always carry the alternative group semantics; they are adaptable
    // (renderers may degrade them to an accordion) only when the class opted into [AutoLayout].
    /// <summary>A tabbed form's body: the properties declared BEFORE the first [Tab] in a form layout
    /// of their own above the tab strip, then the tabs (Java's FormTabArranger noTabFields +
    /// FormLayoutBuilder).</summary>
    /// <summary>The body of a section whose properties carry [Tab]s (Java's SectionFormRenderer →
    /// FormLayoutBuilder per section): its untabbed fields and its tab strip; null for a plain
    /// section.</summary>
    private ClientSideComponentDto? TabbedSectionBody(Type type, List<PropertyInfo> props, object instance, bool readOnly)
    {
        if (!props.Any(p => p.Find<TabAttribute>() != null || p.Find<SubresourceAttribute>() != null)) return null;
        var parts = TabbedBody(type, props, instance, readOnly);
        return parts.Count == 1 && parts[0] is ClientSideComponentDto only
            ? only
            : Client(new VerticalLayoutMetadataDto(), null, parts) with { Style = "width: 100%;" };
    }

    private List<ComponentDto> TabbedBody(Type type, List<PropertyInfo> props, object instance, bool readOnly)
    {
        // every [Subresource] that opens no [Tab] of its own moves into the tab it names (Java's
        // Subresources.place)
        var movable = props.Where(p => p.Find<SubresourceAttribute>() is not null && p.Find<TabAttribute>() is null).ToList();
        var rest = props.Where(p => !movable.Contains(p)).ToList();
        var first = rest.FindIndex(p => p.Find<TabAttribute>() is not null);
        if (first < 0) first = rest.Count;
        var body = new List<ComponentDto>();
        if (first > 0)
        {
            var columns = FormColumns(type);
            body.Add(Client(new FormLayoutMetadataDto { MaxColumns = columns }, null,
                FormRows(MapFields(rest.Take(first).ToList(), instance, readOnly), columns)));
        }
        var groups = TabGroups(rest.Skip(first));
        PlaceSubresources(groups, movable);
        if (groups.Count > 0) body.Add(TabLayout(type, groups, instance, readOnly));
        return body;
    }

    /// <summary>A tab of a tabbed form: its label, [Tab] flags and properties.</summary>
    private sealed record TabGroup(string Name, bool Open, string? Key, string? Show, List<PropertyInfo> Props, string? Shortcut = null);

    /// <summary>Consecutive properties sharing a [Tab] name.</summary>
    private static List<TabGroup> TabGroups(IEnumerable<PropertyInfo> props)
    {
        var groups = new List<TabGroup>();
        var current = "Tab";
        foreach (var p in props)
        {
            var attr = p.Find<TabAttribute>();
            if (attr?.Name is { } n) current = n;
            if (groups.Count == 0 || groups[^1].Name != current)
                // The field that opens a group carries its [Tab(Open=...)] flag (mirrors the Java
                // pair.first().open() rule); fields before any [Tab] fall into the default group.
                groups.Add(new TabGroup(current, attr?.Open ?? false, attr?.Key, attr?.Show, [], attr?.Shortcut));
            groups[^1].Props.Add(p);
        }
        return groups;
    }

    private ComponentDto TabLayout(Type type, List<TabGroup> groups, object instance, bool readOnly)
    {
        // Only a tab explicitly marked [Tab(Open=true)] carries active on the wire; with none opened
        // the renderer defaults to the first tab (Java parity: the corpus emits no active by default).
        // a tab whose Show flag is off is not offered at all, its fields with it (Java's
        // FormLayoutBuilder + FeatureFlagGate); the tab the URL names (its Key after the keys of the
        // tabs holding this form, TabPaths) is the open one
        groups = groups.Where(g => RoutedTabs.Shows(g.Show)).ToList();
        var routedKey = RoutedTabs.RoutedTabKey(groups.Select(g => g.Key));
        var columns = FormColumns(type);
        var tabComps = groups.Select(g =>
        {
            var label = T(g.Name);
            var count = g.Props.Count(p => p.Find<SubresourceAttribute>() is not null);
            // [Tab(Load = OnOpen)]: the tab's nested levels travel as islands loaded when shown, its
            // plain fields are drawn as usual (Java's LazyTabs)
            var lazy = LazyTabs.IsLazy(g.Props);
            var levels = lazy ? g.Props.Where(IsLazyLevel).ToList() : [];
            var plain = g.Props.Where(p => !levels.Contains(p)).ToList();
            // the strips inside this tab name it as their ancestor (a nested tab path in the URL)
            var fields = TabPaths.Within(g.Key, () =>
            {
                var mapped = new List<ClientSideComponentDto>();
                foreach (var p in plain)
                {
                    if (p.Find<SubresourceAttribute>() is not null || (IsOrchestratorType(p.PropertyType) && !IsEmbeddedView(p.PropertyType)))
                        mapped.Add(MapOrchestratorField(p, instance, columns, (label, count, g.Props.Count)));
                    else
                        // MapFields: a [SeparatorBefore] inside a tab paints its divider too
                        mapped.AddRange(MapFields([p], instance, readOnly));
                }
                return mapped;
            });
            // a grid opening the tab and named like it would repeat the tab's title
            fields = RepeatedGridLabel.Dropped(fields, label);
            var content = new List<ComponentDto>();
            if (plain.Count > 0 || levels.Count == 0)
                content.Add(Client(new FormLayoutMetadataDto
                {
                    MaxColumns = columns,
                    LabelsAside = LabelsAsideInference.LabelsAside(
                        plain.Where(p => p.Find<SubresourceAttribute>() is null).ToList(), columns, type, T),
                }, null, FormRows(fields, columns)));
            content.AddRange(levels.Select(p => LazyLevel(p, instance)));
            return (ComponentDto)Client(
                new TabMetadataDto(label)
                {
                    Active = routedKey is not null ? routedKey == g.Key : g.Open,
                    RouteKey = string.IsNullOrWhiteSpace(g.Key) ? null : g.Key,
                    Badge = SubresourceBadge(g.Props, instance),
                    Shortcut = string.IsNullOrWhiteSpace(g.Shortcut) ? null : g.Shortcut,
                    Lazy = lazy,
                    Tone = (string.IsNullOrWhiteSpace(g.Key) ? null : ToneOf(instance, g.Key)) ?? ToneOf(instance, label),
                }, null,
                content.Count == 1
                    ? content
                    : [Client(new VerticalLayoutMetadataDto(), null, content) with { Style = "width: 100%;" }]);
        }).ToList();
        var meta = new TabLayoutMetadataDto
        {
            GroupRelationship = "alternative",
            Adaptable = LayoutInference.Enabled(type),
        };
        return Client(meta, "_tabs", tabComps) with { Style = "width: 100%;" };
    }

    /// <summary>The sections-to-tabs inference presentation: one tab per section, labeled with the
    /// section title. The tab layout carries the group semantics and is marked adaptable so
    /// renderers may degrade it to an accordion on narrow viewports.</summary>
    private ComponentDto TabsFromSections(
        Type type,
        List<(string? Title, List<PropertyInfo> Props)> sections, object instance, bool readOnly)
    {
        var columns = FormColumns(type);
        var tabs = sections.Select((s, i) => (ComponentDto)Client(
            new TabMetadataDto(T(s.Title ?? "")) { Active = i == 0 }, null,
            [Client(new FormLayoutMetadataDto
            {
                MaxColumns = columns,
                LabelsAside = LabelsAsideInference.LabelsAside(s.Props, columns, type, T),
            }, null,
                FormRows(RepeatedGridLabel.Dropped(MapFields(s.Props, instance, readOnly), T(s.Title ?? "")), columns))])).ToList();
        var meta = new TabLayoutMetadataDto { GroupRelationship = "alternative", Adaptable = true };
        return Client(meta, "_tabs", tabs);
    }

    /// <summary>The fold-optionals inference presentation: the required fields' form layout stays
    /// visible and the optional fields collapse into a single "More options" accordion panel
    /// underneath, inside the usual untitled section card.</summary>
    private ClientSideComponentDto FoldedCard(Type type, LayoutInference.FoldPlan plan, object instance)
    {
        var columns = FormColumns(type);
        var main = Client(new FormLayoutMetadataDto
        {
            MaxColumns = columns,
            LabelsAside = LabelsAsideInference.LabelsAside(plan.Main, columns, type, T),
        }, null,
            FormRows(MapFields(plan.Main, instance), columns));
        var folded = Client(new FormLayoutMetadataDto
        {
            MaxColumns = columns,
            LabelsAside = LabelsAsideInference.LabelsAside(plan.Folded, columns, type, T),
        }, null,
            FormRows(MapFields(plan.Folded, instance), columns));
        var panel = Client(new AccordionPanelMetadataDto(LayoutInference.MoreOptionsLabel), null, [folded]);
        var accordion = Client(new AccordionLayoutMetadataDto(), null, [panel]);
        var vlayout = Client(new VerticalLayoutMetadataDto(), null, [main, accordion]);
        var div = Client(new DivMetadataDto(), "fieldId", [vlayout]);
        return Client(new CardMetadataDto(div), "fieldId", []);
    }

    /// <summary>The form's column count: [FormLayout(Columns = …)] when declared, 2 for a zoned
    /// form, else inferred from the form's size — 1 column up to 6 visible fields, 2 from 7 on
    /// (mirrors Java's PageFormBuilder.getFormColumns; see <see cref="FormColumnsInference"/>).</summary>
    internal static int FormColumns(Type? type) => FormColumnsInference.FormColumns(type);

    /// <summary>A dense header's columns when [Section(Columns)] leaves them unset (Java's
    /// SectionFormRenderer.DENSE_COLUMNS).</summary>
    internal const int DenseColumns = 4;

    /// <summary>A section's column count: its [Section(Columns)] when set, else the form's.</summary>
    private static int SectionColumns(SectionAttribute? section, Type? formType) =>
        section?.Columns >= 1 ? section.Columns : FormColumns(formType);

    private ClientSideComponentDto SectionCard(
        string? title, List<ClientSideComponentDto> fields, SectionAttribute? section = null,
        Type? formType = null, IReadOnlyList<PropertyInfo>? props = null, bool titled = false,
        int? columnsOverride = null, ClientSideComponentDto? bodyOverride = null)
    {
        // a grid opening a titled section and named like it would repeat the heading
        if (titled && !string.IsNullOrWhiteSpace(title)) fields = RepeatedGridLabel.Dropped(fields, T(title!));
        // [Section(Columns = n)] wins over the form's count (Java's SectionFormRenderer.sectionColumns)
        var columns = columnsOverride ?? (section?.Columns >= 1 ? section.Columns : FormColumns(formType));
        // [Section(PropertyList = true)]: every data field becomes a read-only property row
        // (label left / value right, divider between rows), stacked full-width — so the body is a
        // plain vertical layout instead of the responsive form layout (mirrors Java's
        // SectionFormRenderer.asPropertyList).
        // [Section(Dense = true)]: the form layout keeps its columns (4 unless declared), labels
        // never aside, and every data field becomes a read-only property CELL — label above the
        // plain-text value (mirrors Java's SectionFormRenderer.asPropertyGrid). Wins over PropertyList.
        if (section?.Dense == true)
        {
            columns = columnsOverride ?? (section.Columns >= 1 ? section.Columns : DenseColumns);
            fields = fields.Select(f => f.Metadata is FormFieldMetadataDto ff
                                        && ff.Stereotype != "grid" && ff.DataType != "component"
                ? f with { Metadata = ff with { PropertyCell = true, ReadOnly = true } }
                : f).ToList();
        }
        var body = bodyOverride ?? (section?.Dense == true
            ? Client(new FormLayoutMetadataDto
            {
                MaxColumns = columns,
                ColumnWidth = formType?.Find<CompactAttribute>() != null ? "7em" : null,
            }, null, FormRows(fields, columns))
            : section?.PropertyList == true
            ? Client(new VerticalLayoutMetadataDto { HorizontalAlignment = "STRETCH" }, null,
                fields.Select(f => f.Metadata is FormFieldMetadataDto ff && ff.Stereotype != "grid"
                    ? f with { Metadata = ff with { PropertyRow = true, ReadOnly = true, Colspan = 1 } }
                    : (ComponentDto)f).ToList()) with { Style = "width: 100%;" }
            : Client(new FormLayoutMetadataDto
            {
                MaxColumns = columns,
                LabelsAside = LabelsAsideInference.LabelsAside(props ?? [], columns, formType, T),
                // [Compact] tightens the responsive minimum column width so more columns fit
                // (mirrors Java's PageFormBuilder compact columnWidth).
                ColumnWidth = formType?.Find<CompactAttribute>() != null ? "7em" : null,
            }, null, FormRows(fields, columns)));
        // [Section(EditAction/AddAction/ViewMoreAction)]: "Add"/"Edit" on the title row, "View
        // more" under the content — plain buttons composed server-side (mirrors Java's
        // SectionAffordances). A section declaring none is untouched.
        var titleButtons = SectionTitleButtons(section);
        if (SectionViewMoreButton(section) is { } viewMore)
            body = Client(new VerticalLayoutMetadataDto(), null,
            [
                body,
                Client(new HorizontalLayoutMetadataDto(), null, [viewMore]) with
                {
                    Style = "justify-content: flex-end; width: 100%;",
                },
            ]) with { Style = "width: 100%;" };
        var hasTitleRow = titleButtons.Count > 0;
        if (hasTitleRow && !(titled && !string.IsNullOrWhiteSpace(title) && section?.Frameless != true))
            // the untitled / frameless paths draw no heading of their own: the affordances bring
            // their title row (the caption, possibly blank, plus the buttons)
            body = Client(new VerticalLayoutMetadataDto(), null,
                [SectionTitleRow(title, titleButtons), body]) with { Style = "width: 100%;" };
        // [Section(Frameless = true)]: no card wrapper, no padding — the content sits bare
        // (mirrors Java's @Section(frameless=true)).
        if (section?.Frameless == true)
            return Client(new DivMetadataDto(), null, [body]) with
            {
                Style = "flex: 1; min-width: 0; width:100%;" + section.Style,
            };
        // A titled section (one of several stacked or zoned sections) carries its title as an <h3>
        // Text inside the Card, and the Card takes the flex style (mirrors Java's SectionFormRenderer
        // when the section has a heading).
        if (titled && !string.IsNullOrWhiteSpace(title))
        {
            // the [Inline] nested objects' triggers: [Toolbar] on the title row, [Button] below
            // (Java's SectionFormRenderer.buildTitleRow + the button row; multi-section path only)
            var (inlineToolbar, inlineButtons) = InlineTriggers(props);
            var heading = inlineToolbar.Count > 0
                ? SectionTitleRow(title, [.. titleButtons, .. inlineToolbar]) with
                {
                    Metadata = new HorizontalLayoutMetadataDto { Spacing = true },
                }
                : hasTitleRow
                ? SectionTitleRow(title, titleButtons)
                : Client(new TextMetadataDto(T(title!)) { Container = "h3" }, null, []) with
                {
                    Style = " flex: 1; margin: 0;",
                };
            var inner = Client(new VerticalLayoutMetadataDto(), null, [body]) with
            {
                Style = "width: 100%;",
            };
            var contentChildren = new List<ComponentDto> { heading, inner };
            if (inlineButtons.Count > 0)
                contentChildren.Add(Client(new HorizontalLayoutMetadataDto { Spacing = false }, null, inlineButtons) with
                {
                    Style = "justify-content: flex-end; width: 100%;",
                });
            var content = Client(new VerticalLayoutMetadataDto(), null, contentChildren) with
            {
                Style = string.IsNullOrEmpty(section?.Style) ? null : section.Style,
            };
            return Client(new CardMetadataDto(content), null, []) with
            {
                CssClasses = SectionCssClasses(section),
                Style = "flex: 1; min-width: 0; width:100%;" + StickyStyle(section),
            };
        }
        // A single untitled section maps to an outlined Card carrying the "mateu-section" marker
        // class; its body nests under metadata.content as Div → VerticalLayout → body (mirrors Java's
        // SectionFormRenderer / CardMapper). The section TITLE does not travel as a FormSection — the
        // golden simple sections carry no title member on the Card.
        return section?.Sticky == true
            ? SectionCardOfBody(body) with { CssClasses = SectionCssClasses(section), Style = StickyStyle(section) }
            : SectionCardOfBody(body);
    }

    /// <summary>The marker class every section card carries, plus the sticky one (Java's
    /// SectionFormRenderer.sectionCssClasses).</summary>
    private static string SectionCssClasses(SectionAttribute? section) =>
        "mateu-section" + (section?.Sticky == true ? " mateu-section--sticky" : "");

    /// <summary>A [Section(Sticky = true)] card is pinned while the rest scrolls (Java's stickyStyle).</summary>
    private static string StickyStyle(SectionAttribute? section) =>
        section?.Sticky == true ? "position: sticky; top: var(--mateu-sticky-top, 0.5rem); z-index: 2;" : "";

    /// <summary>Wraps an arbitrary body component in an untitled mateu-section Card
    /// (Card → Div → VerticalLayout → body) — the shape a plain form section AND a tabbed form use.</summary>
    private static ClientSideComponentDto SectionCardOfBody(ClientSideComponentDto body) =>
        SectionCardOfBody([body]);

    private static ClientSideComponentDto SectionCardOfBody(IReadOnlyList<ComponentDto> body)
    {
        var vlayout = Client(new VerticalLayoutMetadataDto(), null, body) with
        {
            Style = "width: 100%;",
        };
        var div = Client(new DivMetadataDto(), null, [vlayout]) with
        {
            Style = "flex: 1; min-width: 0; width:100%;",
        };
        return Client(new CardMetadataDto(div), null, []) with { CssClasses = "mateu-section" };
    }

    /// <summary>The options of a field, asked by its name on the wire and, when that answers nothing, by the
    /// property's own name (<c>nameof(Country)</c>).</summary>
    private static IReadOnlyList<Option>? SuppliedOptions(IOptionsSupplier supplier, string property) =>
        supplier.Options(Naming.CamelCase(property)) is { Count: > 0 } byWireName
            ? byWireName
            : supplier.Options(property);

    private ClientSideComponentDto MapField(PropertyInfo p, object instance, bool readOnly = false)
    {
        // inside a nested form the id carries the nested fields' prefix ("supplier-name")
        var fieldId = PrefixedFieldId(p);
        // [ContentSlot]: a hole for managed content — the property's value is irrelevant, the slot
        // is resolved by the server against the content remote (Java: the @ContentSlot branch of
        // ReflectionFormFieldMapper; see MicroFrontendServerResolver)
        if (p.Find<ContentSlotAttribute>() is { } slot)
            return ComponentMapper.Map(new ContentSlot(slot.Key)
            {
                Fallback = string.IsNullOrWhiteSpace(slot.Fallback) ? null : slot.Fallback,
                TimeoutMs = slot.TimeoutMs > 0 ? slot.TimeoutMs : null,
                Description = string.IsNullOrWhiteSpace(slot.Description) ? null : slot.Description,
                DegradeToClient = slot.DegradeToClient,
                Style = "width: 100%;",
            });
        // a [ReadOnly] grid property is display-only like any [ReadOnly] field (Java's @ReadOnly on the list field)
        if (GridRowType(p) is { } rowType) return MapGridField(p, rowType, instance, readOnly || p.Find<ReadOnlyAttribute>() != null);
        // [Text]: the value shown as a text block bound to the state (Java: the @Text branch of
        // ReflectionFormFieldMapper).
        if (p.Find<TextAttribute>() is { } text)
            return Client(new TextMetadataDto(StateExpression(fieldId))
            {
                Container = text.Container,
                Size = text.Size,
                NoMargins = text.NoMargins,
            }, fieldId, []);
        // [Notice] on a string property: its VALUE is an inline notice's text, bound to the state
        // (Java: the @Notice branch of ReflectionFormFieldMapper)
        if (p.Find<NoticeAttribute>() is { } notice)
            return ComponentMapper.Map(new Notice(StateExpression(fieldId))
            {
                Theme = notice.Theme,
                Icon = string.IsNullOrEmpty(notice.Icon) ? null : notice.Icon,
                Slim = notice.Slim,
                FullWidth = notice.FullWidth,
                ActionLabel = string.IsNullOrEmpty(notice.ActionLabel) ? null : T(notice.ActionLabel),
                ActionId = string.IsNullOrEmpty(notice.ActionId) ? null : notice.ActionId,
            }) with { Id = fieldId };
        // an ILabelSupplier's non-empty answer wins over [Label] (Java's FieldMetadataExtractor.getLabel)
        var label = instance is ILabelSupplier labelSupplier && labelSupplier.Label(p.Name) is { Length: > 0 } suppliedLabel
            ? suppliedLabel
            : T(p.Find<LabelAttribute>()?.Value ?? Naming.Humanize(p.Name));
        var required = p.Find<RequiredAttribute>() != null
                       || (instance is IRequiredSupplier requiredSupplier && requiredSupplier.IsRequired(p.Name));
        var t = Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType;
        // an IOptionsSupplier view wins (its options may carry Children → tree selects);
        // enums keep contributing their constants
        var options = instance is IOptionsSupplier supplier
                      && SuppliedOptions(supplier, p.Name) is { Count: > 0 } supplied
            ? supplied.Select(MapOption).ToList()
            : (t.IsEnum ? t : ElementEnum(t)) is { } choices
                // value = the constant name; label = its [Label], else the name humanized
                // (Java: FieldMetadataExtractor.enumLabel) — a List<Enum> offers its constants too
                ? Enum.GetNames(choices).Select(n => new OptionDto(n, T(EnumLabel(choices, n)))).ToList()
                : new List<OptionDto>();
        // A [PlainText] field — or any field of a [PlainText] class — renders as read-only text.
        var plainText = p.Find<PlainTextAttribute>() != null
                        || p.DeclaringType?.Find<PlainTextAttribute>() != null;
        var multiline = p.Find<MultilineAttribute>() != null;
        // an IStereotypeSupplier's answer wins over the field's own (Java's FieldTypeMapper.getStereotype)
        var stereotype = instance is IStereotypeSupplier stereotypeSupplier
                         && stereotypeSupplier.Stereotype(p.Name) is { Length: > 0 } suppliedStereotype
            ? suppliedStereotype
            : StereotypeOf(p, plainText, multiline);
        // an IDescriptionSupplier's / IStyleSupplier's / IColspanSupplier's answer wins over
        // [Help] / [Style] / [Colspan] (Java's FieldMetadataExtractor)
        var suppliedDescription = (instance as IDescriptionSupplier)?.Description(p.Name);
        var style = (instance as IStyleSupplier)?.Style(p.Name) is { Length: > 0 } suppliedStyle
            ? suppliedStyle : p.Find<Mateu.Uidl.StyleAttribute>()?.Value;
        var colspan = (instance as IColspanSupplier)?.Colspan(p.Name) is > 0 and var suppliedColspan
            ? suppliedColspan : p.Find<ColspanAttribute>()?.Value ?? 1;

        // [ReadOnly] on the property locks it (Java's field-level @ReadOnly → readOnly on the wire);
        // [ReadOnlyUnless] (field or class level): read-only unless the caller is authorized.
        var readOnlyByPermission =
            !ActionGuard.LeavesOpen(p) || ActionGuard.LockedByAFile(p);
        var meta = new FormFieldMetadataDto(fieldId, InferDataType(t, p, plainText), label)
        {
            Stereotype = stereotype,
            Required = required,
            // A plain-text field carries the "plainText" stereotype, not a readOnly flag — Java does
            // not set readOnly on it (the money-field golden's plainText total has no readOnly).
            ReadOnly = readOnly || p.Find<ReadOnlyAttribute>() != null || readOnlyByPermission
                       // locked for this request (Java's ReadOnlySupplier)
                       || (instance is IReadOnlySupplier readOnlySupplier && readOnlySupplier.IsReadOnly(p.Name))
                       // generated by the server; editable on the creation form only (Java's
                       // PageFormBuilder.isReadOnly)
                       || p.Find<GeneratedValueAttribute>() != null || LockedOutsideCreation(p),
            Multiline = multiline,
            Options = options,
            TreeLeavesOnly = p.Find<TreeSelectAttribute>()?.LeavesOnly ?? false,
            AllowCustomValue = p.Find<AllowCustomValueAttribute>() != null,
            // An integer field shows the +/- step buttons; a textarea spans both columns (Java
            // parity). initialValue is NOT emitted per field — the values ride in initialData/state.
            StepButtonsVisible = t == typeof(byte) || t == typeof(short) || t == typeof(int) || t == typeof(long),
            // [Colspan(n)] wins; otherwise 1 — an intrinsically wide widget (textarea, rich text…)
            // is widened to the full row by FormRows, which knows the section's column count.
            Colspan = colspan,
            // [Help]: the field's help text (Java's @Help → FormFieldDto.description)
            Description = suppliedDescription is { Length: > 0 }
                ? suppliedDescription
                : p.Find<HelpAttribute>() is { } help ? T(help.Value) : null,
            SliderMin = p.Find<SliderMinAttribute>()?.Value ?? 0,
            SliderMax = p.Find<SliderMaxAttribute>()?.Value ?? 100,
            Link = LinkOf(p, instance),
            // [Lookup]: the combo box loads its options remotely through the field's
            // search-<fieldId> action (answered from the view's IOptionsSupplier).
            RemoteCoordinates = p.Find<LookupAttribute>() != null
                ? new RemoteCoordinatesDto("search-" + fieldId)
                : null,
            // [RestOptions]: options fetched client-side from an arbitrary REST endpoint.
            OptionsSource = RestOptionsOf(p),
            // [FileUpload(Accept = ".csv")]: the file input's accept filter travels in the
            // field's generic attributes list — no dedicated wire field (Java parity).
            Attributes = FieldAttributes(p),
            // [OptionsLayout(Columns)]: the options laid out in columns (Java's getOptionsColumns)
            OptionsColumns = p.Find<OptionsLayoutAttribute>()?.Columns ?? 1,
            // [Style]: the field's own style, on the field and its wrapper (Java's FieldMapper)
            Style = style,
            // [FieldAction]: the buttons drawn with the field (Java's FieldActionsReader.buttonsOf)
            FieldActions = FieldActionIds.ButtonsOf(p, FieldPrefix, T),
        };
        // a page drawn inline (ModelViewComponent) has no state of its own: its values ride on the fields
        if (_inlineValues) meta = meta with { InitialValue = InitialValueOf(ReadableValues.OfForm(p.GetValue(instance), p.PropertyType)) };
        // a READ-ONLY [Status] property reads as its badge, in the tones its mappings give each value
        // (Java's StandardFormFieldBuilder + StatusTones); an editable one stays the select it is
        if (meta.ReadOnly && p.Find<StatusAttribute>() is { } statusAttr)
            meta = meta with { DataType = "status", Tones = StatusTonesOf(p, t, statusAttr) };
        // [Autocomplete]: the input's purpose (WCAG 1.3.5); an editable email field infers "email"
        meta = meta with { Autocomplete = InputPurpose.Of(p.Find<AutocompleteAttribute>()?.Value, meta.Stereotype, meta.ReadOnly) };
        // an upload field of a registered IFileStorage, editable: where and how it uploads
        if (stereotype == "fileUpload")
            meta = meta with { Attributes = [.. meta.Attributes, .. UploadAttributes(p, fieldId, meta.ReadOnly || plainText)] };
        if (stereotype == "multilingual")
            meta = meta with { Attributes = MultilingualAttributes(p, fieldId, meta.Attributes, meta.ReadOnly) };
        return Client(meta, fieldId, []) with { Style = style };
    }

    /// <summary>The tones of a [Status] property as the wire says them: for an enum every constant in
    /// the default tone, then each [StatusMapping]'s. (Java's StatusTones.)</summary>
    private static Dictionary<string, string> StatusTonesOf(PropertyInfo p, Type t, StatusAttribute status)
    {
        static string Tone(StatusType type) => type switch
        {
            StatusType.Success => "success",
            StatusType.Warning => "warning",
            StatusType.Danger => "danger",
            StatusType.Info => "info",
            _ => "neutral",
        };
        var tones = new Dictionary<string, string>();
        if (t.IsEnum)
            foreach (var name in Enum.GetNames(t)) tones[name] = Tone(status.DefaultStatus);
        foreach (var mapping in p.FindAll<StatusMappingAttribute>()) tones[mapping.From] = Tone(mapping.To);
        return tones;
    }

    /// <summary>The upload options of a fileUpload field (design/uploads/file-uploads-contract.md §1):
    /// the declared <c>maxBytes</c> / <c>multiple</c> / <c>storage</c>, and — only when a matching
    /// <see cref="IFileStorage"/> is registered and the field is editable — <c>uploadUrl</c>, the signed
    /// <c>uploadTicket</c> and <c>uploadDirect</c>. No ticket → the client keeps the data-URI fallback.</summary>
    private static List<PairDto> UploadAttributes(PropertyInfo p, string fieldId, bool readOnly)
    {
        var declared = p.Find<FileUploadAttribute>();
        var attributes = new List<PairDto>();
        var multiple = (declared?.Multiple ?? false) || IsStringList(p.PropertyType);
        if (declared is { MaxBytes: > 0 })
            attributes.Add(new PairDto("maxBytes", declared.MaxBytes.ToString(System.Globalization.CultureInfo.InvariantCulture)));
        if (multiple) attributes.Add(new PairDto("multiple", "true"));
        if (!string.IsNullOrWhiteSpace(declared?.Storage)) attributes.Add(new PairDto("storage", declared.Storage));
        // the reserved "inline" storage never uses a store: the value stays a data URI
        if (readOnly || declared?.Storage == FileUploadAttribute.Inline
            || FileUploads.Current is not { } uploads || uploads.Find(declared?.Storage) is not { } store)
            return attributes;
        var maxBytes = declared is { MaxBytes: > 0 } ? declared.MaxBytes : FileUploads.DefaultMaxBytes;
        attributes.Add(new PairDto("uploadUrl", FileUploads.UploadPath));
        attributes.Add(new PairDto("uploadTicket", uploads.Issue(store.Name, fieldId, maxBytes,
            declared?.Accept ?? "", multiple, uploads.Caller())));
        if (store.DirectUploads) attributes.Add(new PairDto("uploadDirect", "true"));
        return attributes;
    }

    /// <summary>A multilingual field's per-request attributes (Java's MultilingualAttributes): its
    /// <c>languages</c> — the declared ones, else the app's — and, for an editable field of the view
    /// itself with more than one language while a translator is registered, <c>translateActionId</c>.</summary>
    private static List<PairDto> MultilingualAttributes(PropertyInfo p, string fieldId, IEnumerable<PairDto> declared,
        bool readOnly)
    {
        var attributes = declared.ToList();
        var support = MultilingualSupport.Current;
        var languages = support.LanguagesOf(p);
        var joined = string.Join(",", languages);
        var index = attributes.FindIndex(a => a.Key == "languages");
        if (index >= 0) attributes[index] = new PairDto("languages", joined);
        else attributes.Add(new PairDto("languages", joined));
        if (support.Translator is not null && !readOnly && languages.Count > 1
            && p.Find<MultilingualAttribute>() is { Translatable: true } && !fieldId.Contains('-'))
            attributes.Add(new PairDto("translateActionId", MultilingualSupport.ActionPrefix + fieldId));
        return attributes;
    }

    /// <summary>A collection of strings (List&lt;string&gt;, string[], IEnumerable&lt;string&gt;…): several files.</summary>
    private static bool IsStringList(Type t) =>
        t != typeof(string) && (t == typeof(string[])
            || (t.IsGenericType && t.GetGenericArguments() is [var arg] && arg == typeof(string)
                && typeof(System.Collections.IEnumerable).IsAssignableFrom(t)));

    /// <summary>Fills every [GeneratedValue] property of a fresh record with its generator's value
    /// (the generator is created with its parameterless constructor — the port's idiom for every
    /// class the mapper instantiates).</summary>
    internal static void GenerateValues(Type element, object entity)
    {
        foreach (var p in EditableProperties(element))
        {
            if (p.Find<GeneratedValueAttribute>() is not { } generated) continue;
            if (Activator.CreateInstance(generated.Generator) is not IValueGenerator generator) continue;
            var value = generator.Generate();
            try { p.SetValue(entity, value is null ? null : SyncHandler.ConvertValue(value, p.PropertyType)); }
            catch (ArgumentException) { /* a generator of another type: the field keeps its value */ }
        }
    }

    /// <summary>The field's generic attributes (Java's FieldMetadataExtractor.getAttributes):
    /// [DivStyle] as <c>divStyle</c>, [FileUpload(Accept)] as <c>accept</c>.</summary>
    private static List<PairDto> FieldAttributes(PropertyInfo p)
    {
        var attributes = new List<PairDto>();
        if (p.Find<DivStyleAttribute>() is { } divStyle) attributes.Add(new PairDto("divStyle", divStyle.Value));
        if (p.Find<FileUploadAttribute>() is { Accept.Length: > 0 } fileUpload)
            attributes.Add(new PairDto("accept", fileUpload.Accept));
        // [Multilingual]: its own languages and how it is drawn (the app's languages and the
        // translate action are added per request, MultilingualAttributes)
        if (p.Find<MultilingualAttribute>() is { } multilingual)
        {
            if (multilingual.Languages.Length > 0)
                attributes.Add(new PairDto("languages", string.Join(",", multilingual.Languages)));
            if (multilingual.Multiline) attributes.Add(new PairDto("multiline", "true"));
            if (multilingual.AutoTranslate) attributes.Add(new PairDto("autoTranslate", "true"));
            if (!multilingual.Translatable) attributes.Add(new PairDto("translatable", "false"));
        }
        return attributes;
    }

    /// <summary>The field's nav link: an <see cref="ILinkSupplier"/> on the view wins; when it
    /// returns null the [LinkTo] attribute applies; no link → null. Href/title travel verbatim —
    /// ${...} templates are interpolated client-side, never on the server.</summary>
    private static NavLinkDto? LinkOf(PropertyInfo p, object instance)
    {
        if ((instance as ILinkSupplier)?.Link(p.Name) is { } supplied)
            return new NavLinkDto(supplied.Href, supplied.Icon, supplied.Title, supplied.Target);
        if (p.Find<LinkToAttribute>() is { } linkTo)
            return new NavLinkDto(linkTo.Href, linkTo.Icon, linkTo.Title, linkTo.Target);
        return null;
    }

    /// <summary>Maps a uidl Option including its children, so hierarchical option sets survive.</summary>
    internal static OptionDto MapOption(Option option) => new(option.TypedValue ?? option.Value, option.Label)
    {
        Children = (option.Children ?? []).Select(MapOption).ToList(),
    };

    /// <summary>The field stereotype: explicit [Stereotype] wins, else [Multiline]/[Password]/[Money]
    /// map to their names, else plain-text context yields "plainText", else enums render as a
    /// dropdown ("select") — or as "radio" when [UseRadioButtons] or the small-enum inference rule
    /// applies — else "regular".</summary>
    private static string StereotypeOf(PropertyInfo p, bool plainText, bool multiline)
    {
        if (p.Find<StereotypeAttribute>()?.Value is { } s) return s;
        if (p.Find<BulletedListAttribute>() != null) return "bulletedList";
        if (p.Find<MultilingualAttribute>() != null) return "multilingual";
        if (p.Find<SignatureAttribute>() != null) return "signature";
        if (p.Find<PhotoCaptureAttribute>() != null) return "camera";
        if (p.Find<FileUploadAttribute>() != null) return "fileUpload";
        if (p.Find<TreeSelectAttribute>() != null) return "treeSelect";
        if (p.Find<PasswordAttribute>() != null) return "password";
        if (p.Find<MoneyAttribute>() != null) return plainText ? "plainText" : "money";
        // [RestOptions]: options fetched client-side from an arbitrary REST endpoint → a select.
        if (p.Find<RestOptionsAttribute>() != null) return "select";
        if (p.Find<LookupAttribute>() != null) return "combobox";
        if (p.Find<SearchableAttribute>() != null) return "searchable";
        // a List/Set of enum constants with no stereotype: pick several (Java's ChoiceCollections;
        // owner, 2026-10-12)
        if (ElementEnum(p.PropertyType) is not null) return "multiSelect";
        // slider bounds make it a slider (Java's FieldTypeMapper)
        if (p.Find<SliderMinAttribute>() != null || p.Find<SliderMaxAttribute>() != null) return "slider";
        if (plainText) return "plainText";
        if ((Nullable.GetUnderlyingType(p.PropertyType) ?? p.PropertyType).IsEnum)
            return p.Find<UseRadioButtonsAttribute>() != null || LayoutInference.PreferRadio(p)
                ? "radio"
                : "select";
        if (multiline) return "textarea";
        return "regular";
    }

    /// <summary>The stereotype a field renders with, including its plain-text context — the weight
    /// unit LayoutInference measures thresholds in.</summary>
    internal static string EffectiveStereotype(PropertyInfo p)
    {
        var plainText = p.Find<PlainTextAttribute>() != null
                        || p.DeclaringType?.Find<PlainTextAttribute>() != null;
        return StereotypeOf(p, plainText, p.Find<MultilineAttribute>() != null);
    }

    private static string? FormatValue(object? value) => value switch
    {
        null => null,
        DateOnly d => d.ToString("yyyy-MM-dd"),
        _ => TemporalWire.Format(value) as string ?? value.ToString(),
    };

    /// <summary>A form's field values as the initialData/state map (fieldId → value): a grid property
    /// travels as its list of row dicts, everything else as its typed value. Java emits these on the
    /// component's initialData and the fragment state, instead of a per-field initialValue.</summary>
    /// <summary>An entity's field values as wire state (what a form's initialData carries).</summary>
    internal Dictionary<string, object?> EntityState(Type type, object instance) => InitialDataOf(type, instance);

    /// <summary>What the name of a list has after it in the key that says the class of its rows. The state of whatever
    /// holds a list has one for each: the web client knows by it that the list's own actions are its holder's, and sends
    /// that state.</summary>
    internal const string RowClass = "_rowClass";

    private Dictionary<string, object?> InitialDataOf(Type type, object instance)
    {
        var data = new Dictionary<string, object?>();
        foreach (var p in EditableProperties(type))
        {
            // Fields hidden from the caller ([EyesOnly] / [Audience] projection) must not leak their
            // value into the state either. Header-hoisted fields ([Kpi]/[Timestamp]) DO carry state.
            if (!ReadableValues.MayRead(p) || !ForCurrentAudience(p)
                || p.Find<Mateu.Uidl.AsideAttribute>() != null)
                continue;
            // an island (adapted value / embedded view) keeps its own state, not the host's
            if (IsIslandProperty(p)) continue;
            // a nested data object travels as a nested map (and, in the fragment state, flattened)
            if (IsNestedFormProperty(p))
            {
                data[Naming.CamelCase(p.Name)] = p.GetValue(instance) is { } nested ? NestedStateOf(nested) : null;
                continue;
            }
            data[Naming.CamelCase(p.Name)] = GridRowType(p) is { } rowType
                ? GridRows(p, rowType, instance)
                : InitialValueOf(ReadableValues.OfForm(p.GetValue(instance), p.PropertyType));
        }
        return data;
    }

    /// <summary>The value as it rides in initialData/state: native JSON types are preserved (a bool
    /// stays a bool, an int stays an int) so the wire matches Java; dates serialize ISO and enums as
    /// their constant name; a list (grid rows, [BulletedList]) travels as-is. Java emits the typed
    /// value here, NOT a stringified one.</summary>
    private static object? InitialValueOf(object? value) => value switch
    {
        null => null,
        DateOnly d => d.ToString("yyyy-MM-dd"),
        Enum e => e.ToString(),
        System.Collections.IEnumerable constants when ElementEnum(value.GetType()) is not null => NamesOf(constants),
        _ => TemporalWire.Format(value),
    };

    /// <summary>Whether an action returning <paramref name="type"/> streams its answers.</summary>
    private static bool Streams(Type type) =>
        type == typeof(LongTaskRun)
        || (type.IsGenericType && type.GetGenericTypeDefinition() == typeof(IAsyncEnumerable<>));

    /// <summary>A list or set of enum constants as the wire says them: by name, as its options do.</summary>
    private static List<string?> NamesOf(System.Collections.IEnumerable constants) =>
        constants.Cast<object?>().Select(c => c?.ToString()).ToList();

    /// <summary>
    /// Copies the method's [ActionOptions] onto the action heading to the client. The action id is
    /// the camel-cased method name, so the declaring method is found by matching that back.
    /// Without a declaration the safe defaults ride: the client's own timeout, and no self-retry.
    /// </summary>
    private static ActionDto WithActionOptions(ActionDto action, Type type, string actionId)
    {
        var method = type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .FirstOrDefault(m => Naming.CamelCase(m.Name) == actionId);
        // a method answering a LongTask streams its progress: the client calls it over SSE
        // and so does one answering a stream of its own (Java's Flux)
        if (method is not null && Streams(method.ReturnType)) action = action with { Sse = true };
        var options = method?.Find<ActionOptionsAttribute>();
        if (options is null) return action;
        return ActionOptionsOf(action, options);
    }

    /// <summary>A [Toolbar] method as a header toolbar button (Java's @Toolbar).</summary>
    private ButtonDto MapToolbarButton(MethodInfo m)
    {
        var toolbar = m.Find<ToolbarAttribute>()!;
        var label = toolbar.Label ?? m.Find<LabelAttribute>()?.Value ?? Naming.Humanize(m.Name);
        return ActionEnablement.Dressed(new ButtonDto(T(label), Naming.CamelCase(m.Name))
        {
            ButtonStyle = Unset(toolbar.ButtonStyle),
            Color = Unset(toolbar.ButtonColor),
            Size = Unset(toolbar.ButtonSize),
            SeparatorBefore = toolbar.SeparatorBefore,
            Shortcut = m.Find<ShortcutAttribute>()?.Keys,
            Disabled = !Authorized(m.Find<DisabledUnlessAttribute>()),
        }, m);
    }

    /// <summary>The [Toolbar] methods (already in order) as the header toolbar, grouped as Java's
    /// PageButtonsBuilder does: methods sharing a non-blank <c>Group</c> collapse into ONE entry
    /// at the first one's place — a dropdown labelled with the group name, or, when a member is
    /// <c>GroupPrimary</c>, a SPLIT button (that member with the others as children). A <c>/</c> in
    /// the group nests (<c>"Documents/Print"</c>: the submenu "Print" inside "Documents"), the same
    /// rule applied at every level.</summary>
    private List<ButtonDto> GroupedToolbar(List<MethodInfo> methods) =>
        GroupLevel(methods.Select(m => (m, PathOf(m.Find<ToolbarAttribute>()!.Group))).ToList(), 0, top: true,
            MapToolbarButton, m => m.Find<ToolbarAttribute>()!.GroupPrimary,
            m => m.Find<ToolbarAttribute>()!.SeparatorBefore);

    /// <summary>The [Button] methods (no [Toolbar]) as a button row, ordered by their
    /// <c>Order</c> (stable) and grouped by their <c>Group</c> like the toolbar (Java's
    /// PageButtonsBuilder.groupRawButtons); <paramref name="actionPrefix"/> is put before every
    /// action id (a nested form's <c>nested-form-action-&lt;path&gt;-</c>).</summary>
    private List<ButtonDto> GroupedButtons(IEnumerable<MethodInfo> methods, string actionPrefix = "") =>
        GroupLevel(methods.OrderBy(m => m.Find<ButtonAttribute>()?.Order ?? 0)
                .Select(m => (m, PathOf(m.Find<ButtonAttribute>()?.Group))).ToList(), 0, top: true,
            m => actionPrefix.Length == 0 ? MapButton(m) : MapButton(m) with { ActionId = actionPrefix + Naming.CamelCase(m.Name) },
            _ => false, _ => false);

    /// <summary>The grid a [Button(ForGrid)] method acts on (its bulk bar); null for any other.</summary>
    internal static string? ForGridOf(MethodInfo m) =>
        m.Find<ButtonAttribute>()?.ForGrid is { } g && !string.IsNullOrWhiteSpace(g) ? g.Trim() : null;

    /// <summary>A bulk-bar action not also on the toolbar: advertised and run without validation
    /// (Java's FieldActionCollector.isBulkBarAction / RunMethodActionRunner.validationRequired).</summary>
    internal static bool IsBulkBarOnly(MethodInfo m) => ForGridOf(m) is not null && m.Find<ToolbarAttribute>() is null;

    /// <summary>The BULK BAR of the grid property <paramref name="grid"/> (design/backoffice-components.md
    /// §4): the [Button(ForGrid)] methods of the form naming it, as wire buttons grouped like a button
    /// row; null when it has none. Inside a nested form the actions run through the
    /// <c>nested-form-action-</c> scheme, like the grid's row selection.</summary>
    private List<ButtonDto>? BulkActionsOf(PropertyInfo grid, object? instance)
    {
        if (instance is null) return null;
        var name = Naming.CamelCase(grid.Name);
        var methods = instance.GetType().GetMethods(BindingFlags.Public | BindingFlags.Instance).InDeclarationOrder()
            .Where(m => !m.IsSpecialName && ForGridOf(m) is { } g && (g == name || g == grid.Name)
                        && ForCurrentAudience(m) && Authorized(m.Find<EyesOnlyAttribute>())
                        && !(instance is IVisibilitySupplier visibility && visibility.IsHidden(m.Name)))
            .ToList();
        if (methods.Count == 0) return null;
        var prefix = FieldPrefix.Length > 0 ? NestedFormActionPrefix + FieldPrefix : "";
        var buttons = GroupedButtons(methods, prefix);
        if (instance is IDisabledSupplier disabledSupplier)
            buttons = DisabledButtons(buttons, methods.Where(m => disabledSupplier.IsDisabled(m.Name))
                .Select(m => prefix + Naming.CamelCase(m.Name)).ToHashSet());
        return buttons;
    }

    private static string[] PathOf(string? group) =>
        (group ?? "").Split('/', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private List<ButtonDto> GroupLevel(List<(MethodInfo Method, string[] Path)> members, int depth, bool top,
        Func<MethodInfo, ButtonDto> map, Func<MethodInfo, bool> isPrimary, Func<MethodInfo, bool> separatorBefore)
    {
        var order = new List<string>();
        var groups = new Dictionary<string, List<(MethodInfo Method, string[] Path)>>();
        foreach (var member in members)
        {
            var key = member.Path.Length <= depth ? "__solo__" + member.Method.Name : member.Path[depth];
            if (!groups.TryGetValue(key, out var list)) { groups[key] = list = []; order.Add(key); }
            list.Add(member);
        }
        var output = new List<ButtonDto>();
        foreach (var key in order)
        {
            var list = groups[key];
            var first = list[0].Method;
            if (list[0].Path.Length <= depth)
            {
                var solo = map(list[0].Method);
                output.Add(top ? solo : solo with { SeparatorBefore = false });
                continue;
            }
            // the members directly in THIS group: the first GroupPrimary makes it a split button
            var primary = list.FirstOrDefault(x => x.Path.Length == depth + 1
                                                   && isPrimary(x.Method)).Method;
            var rest = GroupLevel(list.Where(x => x.Method != primary).ToList(), depth + 1, top: false,
                map, isPrimary, separatorBefore);
            var separator = top && separatorBefore(first);
            output.Add(primary is not null
                ? map(primary) with { Children = rest, Split = true, SeparatorBefore = separator }
                : new ButtonDto(Naming.HumanizeConstant(key), "") { Children = rest, SeparatorBefore = separator });
        }
        return output;
    }

    /// <summary>A [Toolbar] appearance member: blank or "none" means unset, so the renderer keeps
    /// its default (Java's ToolbarButtons.styleOf/colorOf/sizeOf).</summary>
    private static string? Unset(string? value) =>
        string.IsNullOrWhiteSpace(value) || value == "none" ? null : value;

    /// <summary>The [ListToolbarButton] methods of <paramref name="type"/> as listing toolbar
    /// buttons and their advertised actions (Java's ToolbarButtons.listToolbarButton /
    /// toolbarAction): dressed by a [Toolbar] on the same method (style, colour, size, separator),
    /// ordered by its Order (stable), behaving as an [ActionOptions] on it declares —
    /// confirmation texts, transport knobs — with the placement's confirmation/selection flags
    /// OR-ed in. Methods the caller may not see are left out (refused on invocation anyway).</summary>
    /// <para>An unlabelled button reads as words.</para>
    private (List<ButtonDto> Buttons, List<ActionDto> Actions) BulkToolbar(Type type, string prefix)
    {
        var buttons = new List<ButtonDto>();
        var actions = new List<ActionDto>();
        foreach (var m in type.GetMethods(BindingFlags.Public | BindingFlags.Instance).InDeclarationOrder()
                     .Where(m => !m.IsSpecialName && m.Find<ListToolbarButtonAttribute>() != null
                                 && Authorized(m.Find<EyesOnlyAttribute>()))
                     .OrderBy(m => m.Find<ToolbarAttribute>()?.Order ?? 0))
        {
            var bulk = m.Find<ListToolbarButtonAttribute>()!;
            var look = m.Find<ToolbarAttribute>();
            var actionId = prefix + Naming.CamelCase(m.Name);
            var declared = m.Find<LabelAttribute>()?.Value;
            var label = T(declared ?? Naming.Humanize(m.Name));
            var button = ActionEnablement.Dressed(new ButtonDto(label, actionId)
            {
                ButtonStyle = Unset(look?.ButtonStyle),
                Color = Unset(look?.ButtonColor),
                Size = Unset(look?.ButtonSize),
                SeparatorBefore = look?.SeparatorBefore ?? false,
                RowsSelectedRequired = bulk.RowsSelectedRequired,
            }, m);
            buttons.Add(button);
            var action = new ActionDto(actionId, ValidationRequired: false,
                ConfirmationRequired: bulk.ConfirmationRequired,
                RowsSelectedRequired: button.RowsSelectedRequired)
                { Shortcut = m.Find<ShortcutAttribute>()?.Keys };
            if (action.Shortcut is not null) button = button with { Shortcut = action.Shortcut };
            actions.Add(AsksWhatItWrites(m.Find<ActionOptionsAttribute>() is { } options
                ? ActionOptionsOf(action, options) : action));
        }
        return (buttons, actions);
    }

    /// <summary>A toolbar button asks before running if its flag is set or its question is written
    /// (Java's ToolbarButtons.toolbarAction).</summary>
    private static ActionDto AsksWhatItWrites(ActionDto action) =>
        action.ConfirmationTexts is null ? action : action with { ConfirmationRequired = true };

    private ButtonDto MapButton(MethodInfo m)
    {
        var label = m.Find<ButtonAttribute>()?.Label
                    ?? m.Find<LabelAttribute>()?.Value
                    ?? Naming.Humanize(m.Name);
        var id = Naming.CamelCase(m.Name);
        return ActionEnablement.Dressed(new ButtonDto(T(label), id)
        {
            // a bulk-bar button takes its style from its id like any wire button (Java's
            // FormMapper.mapToButtonDto: a cancel is tertiary)
            ButtonStyle = ForGridOf(m) is not null ? ComponentMapper.ToolbarStyleOf(id) : null,
            Shortcut = m.Find<ShortcutAttribute>()?.Keys,
            Disabled = !Authorized(m.Find<DisabledUnlessAttribute>()),
        }, m);
    }

    // Group fields into FormRow components of at most `maxColumns` (here 2).
    /// <summary>Whether two [Section] declarations describe the same section (every attribute equal).</summary>
    /// <summary>[FoldoutDetail]: the record as a FoldoutLayout — the overview (the sections it
    /// names, else the first one with something to show, each a property list headed by its title
    /// when there are several) plus one panel per remaining section with content. Empty fields and
    /// the sections they leave empty are left out. Null when no section has content (the caller
    /// draws the regular form). Mirrors Java's FoldoutDetailRenderer.</summary>
    private ClientSideComponentDto? FoldoutDetail(
        FoldoutDetailAttribute foldout, Type type, List<(string? Title, List<PropertyInfo> Props)> sections,
        List<SectionAttribute?> sectionAttrs, object instance)
    {
        var shown = new List<(int Index, string? Title, List<PropertyInfo> Props)>();
        for (var i = 0; i < sections.Count; i++)
        {
            var kept = sections[i].Props.Where(p => !FoldoutEmpty(p, instance)).ToList();
            if (kept.Count > 0) shown.Add((i, sections[i].Title, kept));
        }
        if (shown.Count == 0) return null;
        var overview = foldout.Overview.Length > 0
            ? foldout.Overview.SelectMany(t => shown.Where(s => s.Title == t)).ToList()
            : [shown[0]];
        var overviewChildren = new List<ComponentDto>();
        foreach (var (_, title, props) in overview)
        {
            if (overview.Count > 1 && !string.IsNullOrWhiteSpace(title))
                overviewChildren.Add(Client(new TextMetadataDto(T(title)) { Container = "h5" }, null, [])
                    with { Style = "margin: 0.5rem 0 0 0;" });
            var rows = MapFields(props, instance, readOnly: true).Select(f =>
                f.Metadata is FormFieldMetadataDto ff && ff.Stereotype != "grid"
                    ? f with { Metadata = ff with { PropertyRow = true, ReadOnly = true, Colspan = 1 } }
                    : (ComponentDto)f).ToList();
            overviewChildren.Add(Client(new VerticalLayoutMetadataDto(), null,
            [
                Client(new VerticalLayoutMetadataDto { HorizontalAlignment = "STRETCH" }, null, rows)
                    with { Style = "width: 100%;" },
            ]) with { Style = "width: 100%;" });
        }
        var overviewIds = overview.Select(o => o.Index).ToHashSet();
        var children = new List<ComponentDto> { SingleOrStack(overviewChildren) with { Slot = "overview" } };
        var infos = new List<FoldoutPanelInfoDto>();
        foreach (var (i, title, props) in shown)
        {
            if (overviewIds.Contains(i)) continue;
            var columns = SectionColumns(sectionAttrs[i], type);
            var (toolbar, buttons) = InlineTriggers(props);
            var body = Client(new VerticalLayoutMetadataDto(), null,
            [
                Client(new FormLayoutMetadataDto { MaxColumns = columns }, null,
                    FormRows(MapFields(props, instance, readOnly: true), columns)),
            ]) with { Style = "width: 100%;" };
            var content = new List<ComponentDto>();
            if (toolbar.Count > 0) content.Add(RightRow(toolbar));
            content.Add(body);
            if (buttons.Count > 0) content.Add(RightRow(buttons));
            children.Add(SingleOrStack(content) with { Slot = $"panel-{infos.Count}" });
            infos.Add(new FoldoutPanelInfoDto(title is null ? null : T(title), null, null,
                !foldout.Folded.Contains(title), PanelWidthOf(sectionAttrs[i], props)));
        }
        return new ClientSideComponentDto(
            new FoldoutLayoutMetadataDto(infos) { Orientation = foldout.Orientation },
            "_foldout", children, null, null, null);

        ClientSideComponentDto SingleOrStack(List<ComponentDto> items) =>
            items.Count == 1 && items[0] is ClientSideComponentDto single
                ? single
                : Client(new VerticalLayoutMetadataDto(), null, items) with { Style = "width: 100%;" };

        ClientSideComponentDto RightRow(List<ComponentDto> items) =>
            Client(new HorizontalLayoutMetadataDto { Spacing = true }, null, items)
                with { Style = "justify-content: flex-end; width: 100%;" };
    }

    /// <summary>A [FoldoutDetail] panel's width: the section's PanelWidth when it fixes one;
    /// otherwise wide for a collection or a component, narrow for up to four fields, medium for
    /// more (Java's FoldoutDetailRenderer: 20rem / 28rem / 44rem).</summary>
    internal static string PanelWidthOf(SectionAttribute? section, IReadOnlyList<PropertyInfo> props)
    {
        switch (section?.PanelWidth ?? PanelWidth.Auto)
        {
            case PanelWidth.Narrow: return "20rem";
            case PanelWidth.Medium: return "28rem";
            case PanelWidth.Wide: return "44rem";
        }
        foreach (var p in props)
        {
            var t = p.PropertyType;
            if (t != typeof(string) && (typeof(System.Collections.IEnumerable).IsAssignableFrom(t)
                || typeof(Delegate).IsAssignableFrom(t) || typeof(IComponent).IsAssignableFrom(t)))
                return "44rem";
        }
        return props.Count <= 4 ? "20rem" : "28rem";
    }

    /// <summary>Whether a property has nothing to show in a foldout: null, a blank string or an
    /// empty collection. A value that cannot be read counts as something to show.</summary>
    private static bool FoldoutEmpty(PropertyInfo p, object instance)
    {
        object? value;
        try { value = p.GetValue(instance); }
        catch (Exception) { return false; }
        return value switch
        {
            null => true,
            string text => string.IsNullOrWhiteSpace(text),
            System.Collections.ICollection c => c.Count == 0,
            _ => false,
        };
    }

    internal static bool SameSection(SectionAttribute a, SectionAttribute b) =>
        a.Caption == b.Caption && a.Zone == b.Zone
        && a.PropertyList == b.PropertyList && a.Dense == b.Dense && a.Frameless == b.Frameless
        && a.EditAction == b.EditAction && a.AddAction == b.AddAction
        && a.ViewMoreAction == b.ViewMoreAction
        && a.Sticky == b.Sticky && a.Columns == b.Columns && a.Style == b.Style
        && a.PanelWidth == b.PanelWidth;

    // ── Section affordances ([Section(EditAction/AddAction/ViewMoreAction)], Java's
    // SectionAffordances): the named methods' wire ids are their camelCase names.

    /// <summary>Every action id the form's section affordances dispatch (advertised on the view).</summary>
    internal static IEnumerable<string> SectionActionIds(Type type) =>
        type.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Select(p => p.Find<SectionAttribute>())
            .Where(s => s is not null)
            .SelectMany(s => new[] { s!.AddAction, s.EditAction, s.ViewMoreAction })
            .Where(a => !string.IsNullOrWhiteSpace(a))
            .Select(a => Naming.CamelCase(a))
            .Distinct();

    private ClientSideComponentDto SectionAffordance(string kind, string action, string label)
    {
        var actionId = Naming.CamelCase(action);
        return Client(new ButtonMetadataDto(T(label), actionId) { ButtonStyle = "tertiary" },
            $"section-{kind}-{actionId}", []);
    }

    /// <summary>"Add" and "Edit" — the title-row affordances, in that order.</summary>
    private List<ComponentDto> SectionTitleButtons(SectionAttribute? section)
    {
        var buttons = new List<ComponentDto>();
        if (section is null) return buttons;
        if (!string.IsNullOrWhiteSpace(section.AddAction))
            buttons.Add(SectionAffordance("add", section.AddAction, "Add"));
        if (!string.IsNullOrWhiteSpace(section.EditAction))
            buttons.Add(SectionAffordance("edit", section.EditAction, "Edit"));
        return buttons;
    }

    /// <summary>"View more" — under the section's content.</summary>
    private ClientSideComponentDto? SectionViewMoreButton(SectionAttribute? section) =>
        section is not null && !string.IsNullOrWhiteSpace(section.ViewMoreAction)
            ? SectionAffordance("view-more", section.ViewMoreAction, "View more")
            : null;

    /// <summary>The section title (an h3, possibly blank) with the affordance buttons beside it.</summary>
    private ClientSideComponentDto SectionTitleRow(string? title, List<ComponentDto> buttons)
    {
        var heading = Client(new TextMetadataDto(T(title ?? "")) { Container = "h3" }, null, []) with
        {
            Style = " flex: 1; margin: 0;",
        };
        return Client(new HorizontalLayoutMetadataDto(), null, [heading, .. buttons]) with
        {
            Style = "align-items: center; flex-wrap: wrap; width: 100%;",
        };
    }

    /// <summary>Maps the section's properties to field DTOs, inserting a full-width separator
    /// above any [SeparatorBefore] property (mirrors Java's FormLayoutBuilder).</summary>
    private List<ClientSideComponentDto> MapFields(
        IEnumerable<PropertyInfo> props, object instance, bool readOnly = false, int? columns = null)
    {
        var fields = new List<ClientSideComponentDto>();
        foreach (var p in props)
        {
            if (IsNestedFormProperty(p) && RepeatsAHolder(p, instance.GetType(), p.GetValue(instance))) continue;
            if (p.Find<SeparatorBeforeAttribute>() != null)
                fields.Add(Client(new SeparatorMetadataDto(
                    new Dictionary<string, string> { ["data-colspan"] = "2" }), null, []));
            // a property holding a fluent component with nothing in it renders nothing (never a field)
            if (IsComponentProperty(p) && p.GetValue(instance) is null) continue;
            // a data object: a nested form, spanning the section's row
            if (IsNestedFormProperty(p))
            {
                fields.Add(MapNestedFormField(p, instance, readOnly, columns ?? FormColumns(p.DeclaringType)));
                continue;
            }
            fields.Add(IsIslandProperty(p)
                ? MapIslandField(p, instance, FormColumns(p.DeclaringType)) ?? MapField(p, instance, readOnly)
                : MapField(p, instance, readOnly));
        }
        return fields;
    }

    /// <summary>Stereotypes that render an intrinsically wide component: squeezed into one cell of a
    /// multi-column section is never what the developer meant (mirrors Java's
    /// FormLayoutBuilder.WIDE_STEREOTYPES).</summary>
    private static readonly HashSet<string> WideStereotypes = ["grid", "textarea", "richText", "html", "markdown"];

    /// <summary>An intrinsically wide field spans the full row of a multi-column section; an explicit
    /// [Colspan] greater than 1 always wins (Java: FormLayoutBuilder.widenIfIntrinsicallyWide).</summary>
    private static ClientSideComponentDto WidenIfIntrinsicallyWide(ClientSideComponentDto field, int columns) =>
        columns > 1 && field.Metadata is FormFieldMetadataDto { Colspan: <= 1 } ff
                    && ff.Stereotype is { } s && WideStereotypes.Contains(s)
            ? field with { Metadata = ff with { Colspan = columns } }
            : field;

    private static List<ComponentDto> FormRows(List<ClientSideComponentDto> fields, int maxColumns = 2)
    {
        var rows = new List<ComponentDto>();
        var pending = new List<ComponentDto>();
        var used = 0; // columns consumed by the pending row (fields carry a colspan)
        foreach (var declared in fields)
        {
            var field = WidenIfIntrinsicallyWide(declared, maxColumns);
            // A separator always takes a full row of its own (its data-colspan spans the columns).
            if (field.Metadata is SeparatorMetadataDto separator)
            {
                field = field with
                {
                    Metadata = separator with
                    {
                        Attributes = new Dictionary<string, string> { ["data-colspan"] = maxColumns.ToString() },
                    },
                };
                if (pending.Count > 0)
                {
                    rows.Add(Client(new FormRowMetadataDto(), null, pending));
                    pending = new List<ComponentDto>();
                    used = 0;
                }
                rows.Add(Client(new FormRowMetadataDto(), null, [field]));
                continue;
            }
            var span = field.Metadata switch
            {
                FormFieldMetadataDto ff => Math.Max(1, ff.Colspan),
                CustomFieldMetadataDto cf => Math.Max(1, cf.Colspan),
                _ => 1,
            };
            // A field that would overflow the row's remaining columns starts a new row (a colspan=2
            // field — e.g. a textarea — thus always lands on its own row). Mirrors Java's
            // FormLayoutBuilder.buildRows.
            if (pending.Count > 0 && used + span > maxColumns)
            {
                rows.Add(Client(new FormRowMetadataDto(), null, pending));
                pending = new List<ComponentDto>();
                used = 0;
            }
            pending.Add(field);
            used += span;
            if (used >= maxColumns)
            {
                rows.Add(Client(new FormRowMetadataDto(), null, pending));
                pending = new List<ComponentDto>();
                used = 0;
            }
        }
        if (pending.Count > 0)
            rows.Add(Client(new FormRowMetadataDto(), null, pending));
        return rows;
    }

    private static string InferDataType(Type t, PropertyInfo? p = null, bool plainText = false)
    {
        // a multilingual text (a dictionary language → text) is one text field (Java: a Map is "string")
        if (p?.Find<MultilingualAttribute>() != null) return "string";
        // several ids picked in a selector: an array, a C# array included
        if (p is not null && SearchableSelection.IsMultiValued(p)) return "array";
        // A list-of-values field (e.g. [BulletedList]) is an array on the wire (Java parity).
        if (t.IsGenericType && typeof(System.Collections.IEnumerable).IsAssignableFrom(t) && t != typeof(string))
            return "array";
        if (t.IsEnum) return "string";
        if (t == typeof(bool)) return "bool";
        if (t == typeof(byte) || t == typeof(short) || t == typeof(int) || t == typeof(long)
            || t == typeof(System.Numerics.BigInteger)) return "integer";
        if (t == typeof(float) || t == typeof(double) || t == typeof(decimal))
            // A money field in a plain-text context upgrades its dataType to "money" so the renderer
            // formats it as currency (Java's FieldTypeMapper money branch).
            return p?.Find<MoneyAttribute>() != null && plainText ? "money" : "number";
        if (t == typeof(DateOnly)) return "date";
        // a DateTime carries a time (Java's LocalDateTime): mapped as a date, the time was dropped
        // on the first round trip
        if (t == typeof(DateTime) || t == typeof(DateTimeOffset)) return "dateTime";
        if (t == typeof(TimeOnly)) return "time";
        return "string";
    }

    /// <summary>The enum of a List/Set/array of enum constants, else null.</summary>
    internal static Type? ElementEnum(Type t)
    {
        if (t.IsArray) return t.GetElementType() is { IsEnum: true } e ? e : null;
        if (t == typeof(string) || !t.IsGenericType || !typeof(System.Collections.IEnumerable).IsAssignableFrom(t)) return null;
        var args = t.GetGenericArguments();
        return args.Length == 1 && args[0].IsEnum ? args[0] : null;
    }
}
