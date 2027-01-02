using Mateu.Dtos;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>Maps fluent components (Mateu.Uidl.IComponent trees) to wire ClientSideComponentDtos —
/// the C# analogue of the Java fragment-mapper mappers (MetricCardMapper, FoldoutLayoutMapper…).
/// The JSON shape (type discriminators, field names, slots) matches the Java backend exactly.</summary>
internal static class ComponentMapper
{
    public static ClientSideComponentDto Map(IComponent component) => component switch
    {
        MetricCard m => Dto(m, new MetricCardMetadataDto(
            m.Title, m.Value, m.Unit, LowerName(m.Trend), m.TrendLabel, m.Icon, m.Description, m.ActionId, m.Timeframe,
            m.LowerIsBetter ? true : null)),

        Scoreboard s => Dto(s, new ScoreboardMetadataDto(), s.Metrics.Select(Map)),

        DashboardPanel p => Dto(p,
            new DashboardPanelMetadataDto(p.Title, p.Subtitle, p.ColSpan, p.RowSpan),
            p.Content is null ? null : new ComponentDto[] { Map(p.Content) }),

        DashboardLayout d => Dto(d, new DashboardLayoutMetadataDto(d.Columns), d.Items.Select(Map)),

        ResponsiveGrid g => Dto(g,
            new ResponsiveGridMetadataDto(g.GridTemplateColumns(), g.Gap, g.ColSpans, g.StackBelow, g.GridTemplateAreas, g.StickyAreas, g.Reorderable),
            g.Content.Select(Map)),

        Slotted sl => Map(sl.SlotContent) with { Slot = sl.Slot },

        FoldoutLayout f => MapFoldout(f),

        HeroSection h => Dto(h,
            new HeroSectionMetadataDto(h.Title, h.Subtitle, h.Image, h.Height, h.Centered)
            {
                // Auto = the default look: nothing on the wire (Java's HeroSectionMapper)
                Tone = h.Tone == HeroTone.Auto ? null : LowerName(h.Tone),
                Overline = string.IsNullOrWhiteSpace(h.Overline) ? null : h.Overline,
            },
            h.Content.Select(Map)),

        EmptyState e => Dto(e, new EmptyStateMetadataDto(e.Icon, e.Title, e.Description, e.ActionId, e.ActionLabel)),

        Skeleton s => Dto(s, new SkeletonMetadataDto(LowerName(s.Variant)!, s.Count)),

        Gantt g => Dto(g, new GanttMetadataDto(g.Tasks.Select(t => new GanttTaskDto(
            t.Id, t.Title, Iso(t.Start), Iso(t.End), t.Progress, t.Color)).ToList())
        {
            OnTaskSelectionActionId = g.OnTaskSelectionActionId,
        }),

        PlanningBoard pb => Dto(pb, new PlanningBoardMetadataDto(
            pb.Resources.Select(r => new PlanningResourceDto(
                r.Id, r.Label, r.Group, r.Attributes ?? [], r.Icon)).ToList(),
            pb.Blocks.Select(b => new PlanningBlockDto(
                b.Id, b.ResourceId, Moment(b.Start, b.StartTime),
                Moment(b.End ?? (b.EndTime is null ? null : b.Start), b.EndTime), b.Label, b.Color, b.Status,
                b.Icon, b.Summary)).ToList(),
            Iso(pb.From), Iso(pb.To), pb.MoveActionId, pb.SelectActionId,
            pb.AttributeColumns ?? [], pb.ResizeActionId, pb.OpenActionId, pb.RangeSelectActionId)
        {
            SlotMinutes = pb.SlotMinutes, DayStart = Hour(pb.DayStart), DayEnd = Hour(pb.DayEnd),
        }),

        Kanban k => Dto(k, new KanbanMetadataDto(k.Columns.Select(col => new KanbanColumnDto(
            col.Id, col.Title, col.Color, col.Cards.Select(c => new KanbanCardDto(
                c.Id, c.Title, c.Description, c.Badge, c.Color, c.ActionId)).ToList()) { Limit = col.Limit }).ToList())
        {
            MoveActionId = k.MoveActionId,
            RowsSource = k.RowsSource is null ? null : MateuCatalogs.ToDto(k.RowsSource),
            ColumnField = k.ColumnField,
            Card = k.Card is null ? null : new KanbanCardDto(k.Card.Id, k.Card.Title, k.Card.Description, k.Card.Badge, k.Card.Color, k.Card.ActionId),
            CardColors = k.CardColors,
            CardRoute = k.CardRoute,
            OrderField = k.OrderField,
        }),

        Timeline tl => Dto(tl, new TimelineMetadataDto(tl.Items.Select(it => new TimelineItemDto(
            it.Id, it.Title, it.Description, it.Timestamp, it.Icon, it.Color, it.ActionId)).ToList())),

        FormField ff => Dto(ff, new FormFieldMetadataDto(ff.FieldId, ff.DataType, ff.Label ?? "")
        {
            Stereotype = ff.Stereotype,
            Required = ff.Required,
            ReadOnly = ff.ReadOnly || MateuCatalogs.DrawnReadOnly,
            InitialValue = ReadableValues.Of(ff.InitialValue),
            Options = ff.Options.Select(OptionOf).ToList(),
            Placeholder = ff.Placeholder,
            Description = ff.Description,
            Autofocus = ff.Autofocus,
            SliderMin = ff.SliderMin,
            SliderMax = ff.SliderMax,
            Step = ff.Step,
            OptionsColumns = ff.OptionsColumns,
            OptionsSource = ff.OptionsSource is null ? null : MateuCatalogs.ToDto(ff.OptionsSource),
            PropertyRow = ff.PropertyRow,
            Autocomplete = InputPurpose.Of(ff.Autocomplete, ff.Stereotype, ff.ReadOnly || MateuCatalogs.DrawnReadOnly),
            Colspan = ff.Colspan > 0 ? ff.Colspan : 1,
            StepButtonsVisible = ff.StepButtonsVisible,
            Style = ff.Style,
            CssClasses = ff.CssClasses,
            Tones = ff.Tones is { Count: > 0 } tones ? tones : null,
            Attributes = FieldAttributes(ff),
            Link = ff.Link is { } link ? new NavLinkDto(link.Href, link.Icon, link.Title, link.Target) : null,
            FieldActions = ff.FieldActions is { Count: > 0 } actions
                ? actions.Select(a => new FieldActionDto(a.ActionId, a.Label) { Icon = a.Icon }).ToList()
                : null,
            Columns = ff.Columns is { Count: > 0 } columns
                ? columns.Select(c => new GridColumnDto(MoreComponentMapper.ColumnMetaOf(c))).ToList()
                : null,
        }) with { Id = ff.Id ?? ff.FieldId },

        ProgressSteps ps => Dto(ps, new ProgressStepsMetadataDto(ps.Steps.Select(st => new StepDto(
            st.Id, st.Title, st.Description, st.Status)).ToList(), ps.Vertical) { ResultTitle = ps.ResultTitle }),

        Stat st => Dto(st, new StatMetadataDto(
            st.Label, st.Value, st.Unit, st.Delta, st.Trend, st.Spark, st.ActionId,
            st.LowerIsBetter ? true : null)),

        Calendar cal => Dto(cal, new CalendarMetadataDto(Iso(cal.Month), cal.Events.Select(e =>
                new CalendarEventDto(e.Id, e.Title, Iso(e.Date), Iso(e.EndDate), e.StartTime, e.EndTime,
                    e.Color, e.ActionId)).ToList(),
            CalendarViewName(cal.View ?? CalendarView.Month),
            cal.Views.Select(CalendarViewName).ToList(),
            cal.Days.Select(d => new CalendarDayDto(Iso(d.Date), d.Label, d.Tone)).ToList(),
            cal.DayActionId, cal.RollingDays, cal.PastDays, cal.ViewActionId)),

        PricingTable pt => Dto(pt, new PricingTableMetadataDto(pt.Plans.Select(p => new PricingPlanDto(
            p.Id, p.Name, p.Price, p.Period, p.Featured, p.Features, p.CtaLabel, p.ActionId)).ToList())),

        OrgChart oc => Dto(oc, new OrgChartMetadataDto(MapOrgNode(oc.Root), LowerName(oc.Display), oc.Focus)),

        Heatmap hm => Dto(hm, new HeatmapMetadataDto(hm.Cells.Select(cl =>
            new HeatCellDto(Iso(cl.Date), cl.Value, cl.Label)).ToList())),

        Funnel fn => Dto(fn, new FunnelMetadataDto(fn.Stages.Select(s =>
            new FunnelStageDto(s.Label, s.Value, s.Color)).ToList())),

        TrendChart tc => Dto(tc, new TrendChartMetadataDto(tc.Title, tc.Values, tc.Labels, tc.Color, tc.Area)),

        FeatureGrid fg => Dto(fg, new FeatureGridMetadataDto(fg.Features.Select(f =>
            new FeatureDto(f.Icon, f.Title, f.Description, f.ActionId)).ToList(), fg.Columns)),

        Testimonials ts => Dto(ts, new TestimonialsMetadataDto(ts.Items.Select(t =>
            new TestimonialDto(t.Quote, t.Author, t.Role, t.Avatar, t.Rating)).ToList())),

        Faq fq => Dto(fq, new FaqMetadataDto(fq.Items.Select(i =>
            new FaqItemDto(i.Question, i.Answer, i.Open)).ToList())),

        CalloutCard cc => Dto(cc, new CalloutCardMetadataDto(cc.Title, cc.Description, cc.Icon, cc.CtaLabel, cc.ActionId, cc.Theme)),

        CommentThread ct => Dto(ct, new CommentThreadMetadataDto(ct.Comments.Select(MapComment).ToList())),

        FileList fl => Dto(fl, new FileListMetadataDto(fl.Files.Select(f =>
            new FileItemDto(f.Name, f.Size, f.Type, f.Url, f.ActionId)).ToList())),

        Checklist ch => Dto(ch, new ChecklistMetadataDto(ch.Title, ch.Items.Select(i =>
            new ChecklistItemDto(i.Id, i.Label, i.Done, i.ActionId)).ToList())),
        ComparisonCard cc => Dto(cc, new ComparisonCardMetadataDto(cc.Title, cc.LeftLabel,
            cc.LeftValue, cc.RightLabel, cc.RightValue, cc.Delta, cc.Trend) { LowerIsBetter = cc.LowerIsBetter }),

        // Front-office UX components.
        EntityHeader eh => Dto(eh, new EntityHeaderMetadataDto(
            eh.Title, eh.Badges.Select(MapChip).ToList(), eh.Subtitle,
            eh.Facts.Select(MapFact).ToList(),
            eh.MetricLabel, eh.MetricValue, eh.MetricCaption)),

        Meter mt => Dto(mt, new MeterMetadataDto(
            mt.Label, mt.Value, mt.Max, mt.Unit, mt.Caption, mt.WarnAt, mt.DangerAt)),

        TaskProgress tp => Dto(tp, new TaskProgressMetadataDto(
            tp.Label, tp.Total, tp.Done, tp.ActionLabel, tp.ActionId)),

        StatusList sl => Dto(sl, new StatusListMetadataDto(sl.Items.Select(i => new StatusItemDto(
            i.Id, i.Icon, i.Avatar, i.Title, i.Description, i.Status, i.StatusColor, i.ActionLabel, i.ActionId)).ToList(), sl.Compact, sl.Frameless, sl.RowActionId)),

        BulletedList bl => Dto(bl, new BulletedListMetadataDto(bl.Items.ToList())),

        RecordMerge rm => Dto(rm, MapRecordMerge(rm)),

        ActionPanel ap => Dto(ap, new ActionPanelMetadataDto(
            ap.Inline ? (string.IsNullOrWhiteSpace(ap.Label) ? null : ap.Label)
                : string.IsNullOrWhiteSpace(ap.Label) ? "I want to…" : ap.Label,
            ap.Inline ? null : ap.Shortcut,
            ap.Categories.Select(c => new ActionPanelCategoryDto(c.Title, c.Actions.Select(i =>
                new ActionPanelItemDto(i.Label, i.ActionId, i.Parameters, i.Count,
                    i.Populated || i.Count is > 0, i.Disabled)).ToList())).ToList(),
            ap.MaxPerCategory > 0 ? ap.MaxPerCategory : 10,
            ap.HideUnpopulatedToggle,
            ap.Inline,
            ap.Inline ? (ap.Columns > 0 ? ap.Columns : 3) : 0)),

        MatrixGrid mg => Dto(mg, MapMatrixGrid(mg)),

        // the ClientSide id defaults to "map" (mirrors Java's MapComponentMapper)
        Mateu.Uidl.Map m => Dto(m with { Id = m.Id ?? "map" }, new MapMetadataDto(
            m.Position,
            m.Zoom,
            // a marker with no id gets a stable one from its position (Java's
            // MapComponentMapper.markersOf): the renderer keys its features by id
            (m.Markers ?? []).Select((k, i) => new MapMarkerDto(
                string.IsNullOrWhiteSpace(k.Id) ? $"marker-{i}" : k.Id,
                k.Latitude, k.Longitude, k.Label, k.Description, k.Color)).ToList(),
            m.MarkerActionId,
            m.TileUrl,
            m.Attribution)),

        DropZone dz => Dto(dz, new DropZoneMetadataDto(dz.Accept, dz.ActionId, dz.Parameters, dz.Title, dz.Subtitle),
            dz.Content.Select(Map)),
        Notice n => Dto(n, new NoticeMetadataDto(n.Text, n.Theme, n.Icon, n.ActionLabel, n.ActionId, n.Slim, n.FullWidth, n.NoIcon, n.Status, n.InlineContent), n.Content.Select(Map)),
        CustomComponent cc => Dto(cc, new CustomComponentMetadataDto(cc.Name, ReadableValues.Within(cc.Props)), cc.Content.Select(Map)),

        TaskQueue tq => Dto(tq, new TaskQueueMetadataDto(tq.ActionId, tq.Groups.Select(g =>
            new QueueGroupDto(g.Label, g.Items.Select(i => new QueueItemDto(
                i.Id, i.Title, i.Caption, i.Badges.Select(MapChip).ToList(), i.Selected, i.ActionLabel, i.ActionId)).ToList())).ToList())),

        ResourceGrid rg => Dto(rg, new ResourceGridMetadataDto(
            rg.ActionId, rg.Columns, rg.RecommendedLabel, rg.Items.Select(i => new ResourceItemDto(
                i.Id, i.Title, i.Subtitle, i.StatusLabel, i.StatusColor, i.Note, i.NoteColor,
                i.Disabled, i.Recommended, i.Selected)).ToList())),

        OfferCard ofc => Dto(ofc, new OfferCardMetadataDto(
            ofc.Tag, ofc.Title, ofc.Subtitle, ofc.Image, ofc.Features, ofc.PriceLabel,
            ofc.ActionLabel, ofc.ActionId, ofc.Current, ofc.CurrentLabel, ofc.Added,
            ofc.AddedLabel)),

        AddOnPicker aop => Dto(aop, new AddOnPickerMetadataDto(
            aop.TotalLabel, aop.Currency, aop.ActionId, aop.Items.Select(a => new AddOnDto(
                a.Id, a.Icon, a.Title, a.Description, a.Price, a.Unit, a.IncludedLabel, a.Added)).ToList())),

        Ledger ld => Dto(ld, new LedgerMetadataDto(ld.Currency, ld.TotalLabel, ld.Lines.Select(l =>
            new LedgerLineDto(l.Concept, l.Amount, l.Included, l.IncludedLabel)).ToList(), ld.Total)),

        PaymentPicker pay => Dto(pay, new PaymentPickerMetadataDto(
            pay.ActionId, pay.Methods.Select(m2 => new PaymentMethodDto(m2.Id, m2.Label)).ToList(),
            pay.Selected, pay.ContextLabel, pay.ContextValue, pay.ConfirmLabel, pay.MethodActionId)),

        ProcessMonitor pmn => Dto(pmn, new ProcessMonitorMetadataDto(pmn.Items.Select(p =>
            new ProcessItemDto(p.Id, p.Name, p.Systems, p.Ok, p.Warnings, p.Errors,
                p.Status, p.ActionLabel, p.ActionId)).ToList())),

        // Generic building blocks (used by the archetypes and free composition).
        // A named business component: the catalogue entry's composition is mapped in its place.
        ComponentRef r => MateuCatalogs.MapRef(r),

        Text t => Dto(t, new TextMetadataDto(t.Content)
        {
            Size = t.Size, NoMargins = t.NoMargins, Container = t.Container ?? "div",
            Variants = t.Variants is { Count: > 0 } variants ? variants : null,
            Attributes = t.Attributes is { Count: > 0 } attributes ? attributes : null,
        }),

        Separator sep => Dto(sep, new SeparatorMetadataDto()),
        Markdown md => Dto(md, new MarkdownMetadataDto(md.MarkdownText)),
        Code code => Dto(code, new CodeMetadataDto(code.CodeText ?? "")
        {
            Language = code.Language,
            FileName = code.FileName,
            Before = code.Before,
            LineNumbers = code.LineNumbers,
            FirstLine = code.FirstLine > 1 ? code.FirstLine : null,
            WrapLines = code.WrapLines,
            LineActionId = code.LineActionId,
            SideBySide = code.SideBySide,
            Notes = code.Notes.Count == 0 ? null : code.Notes.Select(n => new CodeNoteDto(n.Line)
            {
                EndLine = n.EndLine > 0 && n.EndLine != n.Line ? n.EndLine : null,
                Side = n.Side,
                Content = n.Content is null ? null : Map(n.Content),
            }).ToList(),
        }),
        Image img => Dto(img, new ImageMetadataDto(img.Src) { Alt = img.Alt }),
        Badge bd => Dto(bd, new BadgeMetadataDto(bd.Text)
        {
            // an unset colour is "normal", as Java's Badge.color() answers (and as the header
            // badges already send — the page-suppliers corpus case)
            IconOnLeft = bd.IconOnLeft, IconOnRight = bd.IconOnRight,
            Color = string.IsNullOrWhiteSpace(bd.Color) ? "normal" : bd.Color,
            Primary = bd.Primary, Small = bd.Small, Pill = bd.Pill,
        }),
        Avatar av => Dto(av, new AvatarMetadataDto(av.Name, av.Abbreviation, av.Image)),
        AvatarGroup ag => Dto(ag, new AvatarGroupMetadataDto(
            ag.Avatars.Select(a => (ComponentMetadataDto)new AvatarMetadataDto(a.Name, a.Abbreviation, a.Image)).ToList(),
            ag.MaxItemsVisible)),
        Chart ch => Dto(ch, new ChartMetadataDto(ch.ChartType, ch.ChartData is null ? null
            : new ChartDataDto(ch.ChartData.Labels, ch.ChartData.Datasets.Select(d => new ChartDatasetDto(d.Label, d.Data)).ToList()),
            ch.ChartOptions) { ActionId = ch.ActionId }),
        Bpmn bp => Dto(bp, new BpmnMetadataDto(bp.Xml)),
        ProgressBar pb2 => Dto(pb2, new ProgressBarMetadataDto(pb2.Value)
        {
            Min = pb2.Min, Max = pb2.Max, Indeterminate = pb2.Indeterminate, ValueKey = pb2.ValueKey,
            Text = pb2.Text, Theme = pb2.Theme,
        }),
        Anchor a => Dto(a, new AnchorMetadataDto(a.Text, a.Url, a.Target)),
        Button b => Dto(b, ContentButton(b)),
        // A listing authored as data (YAML type: Listing): a client-side Crud over a REST source, the
        // shape Java's CrudlMapper emits for a definition-only listing (ft-orders golden).
        ListingComponent l => Dto(l, new CrudMetadataDto(l.Title,
            l.Columns.Select(c => new GridColumnDto(new GridColumnMetaDto(c.Id, c.Label)
            {
                DataType = c.DataType ?? "string",
                Stereotype = c.Stereotype ?? "regular",
                Sortable = c.Sortable,
                Identifier = c.Identifier,
                Width = c.Width,
                AutoWidth = string.IsNullOrEmpty(c.Width),
                Align = c.Align ?? MoreComponentMapper.DefaultAlign(c.DataType, c.Stereotype),
                Tones = c.Tones,
                Icons = MoreComponentMapper.Icons(c.Icons),
                ToneWhen = MoreComponentMapper.ToneRules(c.ToneWhen),
                Priority = c.Priority,
                ActionId = c.ActionId,
                Frozen = c.Frozen,
                ValueLabels = c.ValueLabels is { Count: > 0 } labels ? labels : null,
            })).ToList(), [])
        {
            Subtitle = l.Subtitle,
            Searchable = l.Searchable,
            PageSize = l.PageSize > 0 ? l.PageSize : 10,
            Filters = l.Filters.Select(f => Map(f).Metadata).ToList(),
            RowsSource = l.RowsSource is null ? null : MateuCatalogs.ToDto(l.RowsSource),
            GridLayout = GridLayouts.DefaultOf(l.GridLayout, l.GridLayouts),
            GridLayouts = GridLayouts.Offered(l.GridLayout, l.GridLayouts),
            Compact = l.Compact,
            EmptyStateMessage = l.EmptyStateMessage,
            RowRoute = RoutedTabs.RelativeRowRoute(l.RowRoute),
            RowStripes = l.RowStripes,
            ColumnBorders = l.ColumnBorders,
            WrapCellContent = l.WrapCellContent,
            AllRowsVisible = l.AllRowsVisible,
            NoBorder = l.NoBorder,
            NoRowBorder = l.NoRowBorder,
            ColumnReorderingAllowed = l.ColumnReorderingAllowed,
            InfiniteScrolling = l.InfiniteScrolling,
            LazyLoading = l.LazyLoading,
            MultipleRowSelectionEnabled = l.MultipleRowSelectionEnabled,
            OnRowSelectionChangedActionId = l.OnRowSelectionChangedActionId,
            GridStyle = l.GridStyle,
            ContentHeight = l.ContentHeight,
            CrudlType = l.ListingType ?? "table",
            Toolbar = l.Toolbar.Select(FormButton).ToList(),
            Size = l.Size,
            InitialPage = l.InitialPage,
            Header = l.Header.Count == 0 ? null : l.Header.Select(Map).ToList(),
            Footer = l.Footer.Count == 0 ? null : l.Footer.Select(Map).ToList(),
            PreSearch = l.PreSearch.Count == 0 ? null : l.PreSearch.Select(Map).ToList(),
            DetailPath = l.DetailPath,
            UseButtonForDetail = l.UseButtonForDetail,
            LazyColumnRendering = l.LazyColumnRendering,
            VaadinGridCellBackground = l.VaadinGridCellBackground,
            VaadinGridCellPadding = l.VaadinGridCellPadding,
            SearchOnEnter = l.SearchOnEnter,
            AutoFocusOnSearchText = l.AutoFocusOnSearchText,
            FiltersLayout = l.FiltersLayout ?? "auto",
            GroupBy = l.GroupBy,
            GroupActions = l.GroupActions.Select(FormButton).ToList(),
            RowStatusField = l.RowStatusField,
            DragType = l.DragType,
            RowsSelectionEnabled = l.RowsSelectionEnabled,
            BulkBar = l.BulkBar,

            RowToneWhen = MoreComponentMapper.ToneRules(l.RowToneWhen),
            GroupDisplay = l.GroupDisplay == Mateu.Uidl.GroupDisplay.Span ? "span" : null,
            GroupColumns = l.GroupDisplay != Mateu.Uidl.GroupDisplay.Span ? null
                : l.GroupColumns is { Count: > 0 } declared ? declared
                : l.GroupBy is { } groupBy ? [groupBy] : [],
            SummaryPosition = l.SummaryPosition == Mateu.Uidl.SummaryPosition.Bottom ? "bottom" : null,
        }) with { Id = l.Id ?? "crud", Sizing = "fill" },
        // a form that fills a page template carries its slots laid out (PageTemplateLayout)
        Form f => Dto(f, MapFormHeader(f), PageTemplateLayout.ContentOf(f, MapContent)),
        Card c => Dto(c, new CardMetadataDto(c.Content is null ? null! : Map(c.Content))
        {
            // a text title travels as the Text component Java's CardDto.title carries
            Title = c.TitleContent is { } title ? Map(title) : c.Title is { } text ? Map(new Text(text)) : null,
            Subtitle = MapOrNull(c.Subtitle),
            Media = MapOrNull(c.Media),
            Header = MapOrNull(c.Header),
            HeaderPrefix = MapOrNull(c.HeaderPrefix),
            HeaderSuffix = MapOrNull(c.HeaderSuffix),
            Footer = MapOrNull(c.Footer),
            Variants = c.Variants ?? ["outlined"],
        }),
        HorizontalLayout hl => Dto(hl, new HorizontalLayoutMetadataDto
        {
            Spacing = hl.Spacing, Wrap = hl.Wrap, Justification = hl.Justification, Padding = hl.Padding,
            Margin = hl.Margin, SpacingVariant = hl.SpacingVariant, VerticalAlignment = hl.VerticalAlignment,
            FullWidth = hl.FullWidth, FlexGrows = hl.FlexGrows is { Count: > 0 } grows ? grows : null,
        }, WithFlexGrows(hl.Content.Select(Map), hl.FlexGrows)),
        VerticalLayout vl => Dto(vl, new VerticalLayoutMetadataDto
        {
            Spacing = vl.Spacing, Wrap = vl.Wrap, Justification = vl.Justification, Padding = vl.Padding,
            Margin = vl.Margin, SpacingVariant = vl.SpacingVariant, HorizontalAlignment = vl.HorizontalAlignment,
            FullWidth = vl.FullWidth, FlexGrows = vl.FlexGrows is { Count: > 0 } grows ? grows : null,
        }, WithFlexGrows(vl.Content.Select(Map), vl.FlexGrows)),
        // Java's fluent FormLayout: no declared max = 100 (auto-responsive off, columns not expanded)
        FormLayout fl => Dto(fl, new FormLayoutMetadataDto
        {
            MaxColumns = fl.MaxColumns > 0 ? fl.MaxColumns : 100, AutoResponsive = fl.AutoResponsive,
            ExpandColumns = fl.ExpandColumns, LabelsAside = fl.LabelsAside, ColumnWidth = fl.ColumnWidth,
            ExpandFields = fl.ExpandFields, ItemLabelWidth = fl.ItemLabelWidth, ColumnSpacing = fl.ColumnSpacing,
            ItemRowSpacing = fl.ItemRowSpacing, ItemLabelSpacing = fl.ItemLabelSpacing,
        }, fl.Content.Select(Map)),
        TabLayout tl => Dto(tl,
            new TabLayoutMetadataDto
            {
                GroupRelationship = LowerName(tl.GroupRelationship), Adaptable = tl.Adaptable,
                Orientation = tl.Orientation, Variant = tl.Variant,
            },
            // The tab selected on first render is the first one flagged Active, else the first tab.
            // An empty tab keeps its panel: an empty Div (Java's Children.orEmptySlot).
            tl.Tabs.Select((tab, i) =>
                new ClientSideComponentDto(
                    new TabMetadataDto(tab.Label) { Active = i == TabActiveIndex(tl.Tabs), Badge = tab.Badge, Lazy = tab.Lazy, Shortcut = tab.Shortcut, Tone = tab.Tone },
                    null, [SlotOrEmpty(tab.Content)], null, null, null))),
        AccordionLayout al => Dto(al, new AccordionLayoutMetadataDto { Variant = al.Variant },
            al.Panels.Select(p => (ComponentDto)Dto(p, new AccordionPanelMetadataDto(p.Label)
            {
                Active = p.Active, Disabled = p.Disabled,
            }, [SlotOrEmpty(p.Content)]))),
        AccordionPanel ap => Dto(ap, new AccordionPanelMetadataDto(ap.Label) { Active = ap.Active, Disabled = ap.Disabled },
            [SlotOrEmpty(ap.Content)]),
        FormSection fs => new ClientSideComponentDto(new FormSectionMetadataDto(fs.Title ?? ""),
            FieldIdOr(fs.Id), fs.Content.Select(c => (ComponentDto)Map(c)).ToList(), fs.Style, fs.CssClasses, null),
        Div dv => Dto(dv, new DivMetadataDto { Content = string.IsNullOrEmpty(dv.Content) ? null : dv.Content }, dv.Children.Select(Map)),

        // Federation — a remote Mateu UI mounted as an island inside this page.
        MicroFrontend mf => Dto(mf, MicroFrontends.MicroFrontendMapping.Metadata(mf)),
        ContentSlot slot => MicroFrontends.MicroFrontendMapping.Slot(slot),

        // Popover: both halves travel in the metadata; the id falls back to Java's "fieldId".
        Popover po => new ClientSideComponentDto(
            new PopoverMetadataDto(
                po.Content is null ? null : MapContent(po.Content),
                po.Wrapped is null ? null : MapContent(po.Wrapped),
                LowerName(po.Trigger)),
            string.IsNullOrWhiteSpace(po.Id) ? "fieldId" : po.Id, [], po.Style, po.CssClasses, null),

        // Overlays — returned from actions; SyncHandler emits them as Add fragments.
        Drawer dr => Dto(dr, new DrawerMetadataDto(dr.Id, dr.HeaderTitle, dr.Content is null ? null : MapContent(dr.Content))
        {
            Subtitle = dr.Subtitle,
            Header = dr.Header is null ? null : Map(dr.Header),
            Footer = BoundFooter(dr.Bind, dr.Footer),
            BoundStatePath = BoundOverlays.PathOf(dr.Bind),
            Position = LowerName(dr.Position),
            Width = dr.Width,
            Size = dr.Size is null ? null : LowerName(dr.Size.Value),
            Maximizable = dr.Maximizable,
            Collapsible = dr.Collapsible,
            PeerNav = dr.PeerNav is { } p ? new PeerNavDto(p.PrevLabel, p.PrevRoute, p.NextLabel, p.NextRoute) : null,
            NoPadding = dr.NoPadding,
            Modeless = dr.Modeless,
            Layout = dr.Layout,
        }),
        Dialog dg => Dto(dg, new DialogMetadataDto(dg.Id, dg.HeaderTitle, dg.Content is null ? null : MapContent(dg.Content))
        {
            Header = dg.Header is null ? null : Map(dg.Header),
            Footer = BoundFooter(dg.Bind, dg.Footer),
            BoundStatePath = BoundOverlays.PathOf(dg.Bind),
            Width = dg.Width,
            Height = dg.Height,
            NoPadding = dg.NoPadding,
            Modeless = dg.Modeless,
            CloseButtonOnHeader = dg.CloseButtonOnHeader,
            Draggable = dg.Draggable,
            Resizable = dg.Resizable,
            Top = dg.Top,
            Left = dg.Left,
        }),

        // Generic building blocks ported from Java (M-A5) — same shapes as Java's ElementMapper,
        // TooltipMapper, ConfirmDialogMapper, DetailsMapper, SplitLayoutMapper, BreadcrumbsMapper,
        // IconMapper and NotificationMapper (whose ids default to "fieldId").
        Element el => new ClientSideComponentDto(
            new ElementMetadataDto(el.Name, el.Attributes, el.On, el.Content, el.Html),
            ElementId(el), [], el.Style, el.CssClasses, null),
        Tooltip tt => new ClientSideComponentDto(
            new TooltipMetadataDto(tt.Text, tt.Wrapped is null ? null : MapContent(tt.Wrapped)),
            FieldIdOr(tt.Id), [], tt.Style, tt.CssClasses, null),
        ConfirmDialog cd => new ClientSideComponentDto(
            new ConfirmDialogMetadataDto(cd.Header, cd.CanCancel, cd.CanReject, cd.RejectText,
                string.IsNullOrWhiteSpace(cd.ConfirmText) ? "OK" : cd.ConfirmText, cd.OpenedCondition ?? "true",
                cd.ConfirmActionId, cd.RejectActionId, cd.CancelActionId),
            FieldIdOr(cd.Id), cd.Content is null ? [] : [MapContent(cd.Content)], cd.Style, cd.CssClasses, null),
        Details dt => new ClientSideComponentDto(
            new DetailsMetadataDto(dt.Summary is null ? null : MapContent(dt.Summary),
                dt.Content is null ? null : MapContent(dt.Content), dt.Opened),
            FieldIdOr(dt.Id), [], dt.Style, dt.CssClasses, null),
        // a missing pane still travels, as an empty Div (Java's Children.orEmptySlot)
        SplitLayout sp => Dto(sp,
            new SplitLayoutMetadataDto(LowerName(sp.Orientation), LowerName(sp.Variant), sp.FullWidth)
            {
                MasterWidth = sp.MasterWidth, MasterLabel = sp.MasterLabel,
            },
            [SlotOrEmpty(sp.Master), SlotOrEmpty(sp.Detail)]),
        Breadcrumbs bc => new ClientSideComponentDto(
            new BreadcrumbsMetadataDto(bc.CurrentItemText,
                bc.Items.Select(b => new BreadcrumbDto(b.Text, b.Link)).ToList()),
            FieldIdOr(bc.Id), [], bc.Style, bc.CssClasses, null),
        Icon ic => new ClientSideComponentDto(new IconMetadataDto(ic.Name), FieldIdOr(ic.Id), [], ic.Style, ic.CssClasses, null),
        Notification nt => new ClientSideComponentDto(
            new NotificationMetadataDto(nt.Title, nt.Text), FieldIdOr(nt.Id), [], nt.Style, nt.CssClasses, null),

        ModelViewComponent { ModelView: IComponent c } => Map(c),
        // the view's page, drawn inline
        ModelViewComponent mv => ReflectionMapper.MapInlinePage(mv.ModelView),

        _ => MoreComponentMapper.MapOrNull(component)
             ?? throw new NotSupportedException($"Unmapped component type: {component.GetType().Name}"),
    };

    /// <summary>Reusable mapper for a slotted content component (drawer/dialog Content): an
    /// <see cref="EmbeddedView"/> wrapping a routed model view becomes an INDEPENDENT
    /// ServerSideComponentDto carrying the view's own serverSideType + actions (so its actions —
    /// a wizard's step navigation — route back to itself, not the host); an EmbeddedView wrapping a
    /// plain fluent component maps it directly; anything else maps as a client-side component.
    /// Mirrors Java's ComponentToFragmentDtoMapper EmbeddedView branch.</summary>
    /// <summary>An overlay's footer: a bound one gets Cancel / Apply after what was declared.</summary>
    private static ComponentDto? BoundFooter(string? bind, IComponent? footer)
    {
        var declared = footer is null ? null : Map(footer);
        return string.IsNullOrWhiteSpace(bind) ? declared : BoundOverlays.Footer(declared);
    }

    internal static ComponentDto MapContent(IComponent content) => content switch
    {
        EmbeddedView ev when ev.View is IComponent c => Map(c),
        EmbeddedView ev => ReflectionMapper.MapEmbedded(ev.View),
        // in an overlay a view is a component of its own, or its fields would come up empty (Java's overlayContent)
        ModelViewComponent { ModelView: not IComponent } mv => ReflectionMapper.MapEmbedded(mv.ModelView),
        _ => Map(content),
    };

    /// <summary>A fluent Form's header as the "Form" wire metadata — the same field names a
    /// reflected page carries on PageMetadataDto (mirrors Java's FormMapper). An element the form
    /// does not declare stays null / empty.</summary>
    private static FormMetadataDto MapFormHeader(Form f) => new()
    {
        Title = f.Title,
        Subtitle = f.Subtitle,
        // a template that draws the header itself (its banner): the form carries none, nor a toolbar
        NoHeader = f.NoHeader || PageTemplateLayout.OwnsHeader(f),
        Toolbar = PageTemplateLayout.OwnsHeader(f) ? [] : f.Toolbar.Select(FormButton).ToList(),
        Template = PageTemplateLayout.DtoOf(f.Template, f.Title),
        Buttons = f.Buttons.Select(FormButton).ToList(),
        Overline = f.Overline,
        TitlePlaceholder = f.TitlePlaceholder,
        Timestamp = f.Timestamp,
        Badges = f.Badges.Select(b => new BadgeDto(b.Label ?? "", b.Color ?? "normal") { Pill = false }).ToList(),
        Kpis = f.Kpis.Select(k => new KpiDto(k.Label ?? "", k.Value ?? "")).ToList(),
        Banners = f.Banners.Select(SyncHandler.BannerOf).ToList(),
        // Stable sort: equal orders keep their declaration order.
        Fabs = f.Fabs.OrderBy(x => x.Order).Select(x => new FabDto(x.Icon ?? "", x.ActionId)
        {
            Id = x.ActionId,
            Label = x.Label,
            Order = x.Order,
            ButtonStyle = x.ButtonStyle ?? "primary",
        }).ToList(),
        PeerNav = f.PeerNav is { } p ? new PeerNavDto(p.PrevLabel, p.PrevRoute, p.NextLabel, p.NextRoute) : null,
        Header = f.Header.Count == 0 ? null : f.Header.Select(c => (ComponentDto)Map(c)).ToList(),
        Footer = f.Footer.Count == 0 ? null : f.Footer.Select(c => (ComponentDto)Map(c)).ToList(),
        // the avatar is drawn 4rem square (Java's FormMapper: addStyle)
        Avatar = f.Avatar is null ? null : Map(f.Avatar) is var avatar
            ? avatar with { Style = (avatar.Style ?? "") + ";width: 4rem;height: 4rem;" } : null,
        Switcher = f.RecordSwitcher is { } s
            ? new RecordSwitcherDto(
                (s.Options ?? []).Select(ReflectionMapper.MapOption).ToList(), s.Value,
                s.Type == SwitcherType.Context ? "context" : "object",
                s.Label, s.Searchable, s.Disabled, s.ActionId ?? IRecordSwitcherSupplier.ActionId)
            {
                OptionsSource = s.OptionsSource is null ? null : MateuCatalogs.ToDto(s.OptionsSource),
                Route = s.Route,
            }
            : null,
    };

    /// <summary>A content button (Java's ButtonMapper): a fluent button without a colour is
    /// "normal". A group (<see cref="Button.Buttons"/>) carries them as children: with no action of
    /// its own a dropdown (its label only), else a SPLIT button — the primary itself with
    /// <c>split</c> (Java's ButtonMapper.groupToDto).</summary>
    private static ButtonMetadataDto ContentButton(Button b)
    {
        var children = b.Buttons.Count > 0 ? b.Buttons.Select(c => (ComponentMetadataDto)ContentButton(c)).ToList() : null;
        if (children is not null && string.IsNullOrEmpty(b.ActionId))
            return WithTree(new ButtonMetadataDto(b.Label, "") { Children = children, IconOnLeft = b.IconOnLeft, IconOnRight = b.IconOnRight }, b);
        // a group with nothing behind it is still a group: no colour (Java's ButtonGroup)
        if (b.Color == "") return WithTree(new ButtonMetadataDto(b.Label, b.ActionId) { IconOnLeft = b.IconOnLeft, IconOnRight = b.IconOnRight }, b);
        return WithTree(new ButtonMetadataDto(b.Label, b.ActionId)
        {
            ButtonStyle = b.ButtonStyle ?? (b.Primary ? "primary" : null), Disabled = b.Disabled, Parameters = ReadableValues.Within(b.Parameters),
            Route = b.Route,
            Color = b.Color ?? "normal",
            Children = children,
            Split = children is not null,
        }, b);
    }

    /// <summary>The hierarchical-action members of a fluent button (design §B contract).</summary>
    private static ButtonMetadataDto WithTree(ButtonMetadataDto dto, Button b) => dto with
    {
        IconOnLeft = b.IconOnLeft,
        IconOnRight = b.IconOnRight,
        SeparatorBefore = b.SeparatorBefore,
        Section = Blank(b.Section),
        EnabledWhen = Blank(b.EnabledWhen),
        VisibleWhen = Blank(b.VisibleWhen),
        DisabledReason = Blank(b.DisabledReason),
        Confirm = Blank(b.Confirm),
    };

    private static ButtonDto WithTree(ButtonDto dto, Button b) => dto with
    {
        IconOnLeft = b.IconOnLeft,
        IconOnRight = b.IconOnRight,
        SeparatorBefore = b.SeparatorBefore,
        Section = Blank(b.Section),
        EnabledWhen = Blank(b.EnabledWhen),
        VisibleWhen = Blank(b.VisibleWhen),
        DisabledReason = Blank(b.DisabledReason),
        Confirm = Blank(b.Confirm),
    };

    private static string? Blank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

    /// <summary>A header/listing toolbar button (Java's FormMapper.mapToButtonDto), a group with
    /// its buttons as children (a dropdown, or a SPLIT button when it has an action of its own).</summary>
    internal static ButtonDto FormButton(Button b)
    {
        var children = b.Buttons.Count > 0 ? b.Buttons.Select(FormButton).ToList() : null;
        if (children is not null && string.IsNullOrEmpty(b.ActionId))
            return WithTree(new ButtonDto(b.Label, "") { Children = children }, b);
        return WithTree(new ButtonDto(b.Label, b.ActionId)
        {
            Disabled = b.Disabled,
            ButtonStyle = b.ButtonStyle ?? (b.Primary ? "primary" : ToolbarStyleOf(b.ActionId)),
            // a delete is drawn as a destructive action (Java's FormMapper.resolveColor)
            Color = b.ActionId is "delete" or "delete-edit" || b.ActionId.StartsWith("delete-", StringComparison.Ordinal)
                ? "error" : null,
            Route = b.Route,
            Children = children,
            Split = children is not null,
        }, b);
    }

    /// <summary>The style a header button takes from its action id when it declares none (Java's
    /// FormMapper.resolveStyle): save/create are primary, a cancel/back is tertiary.</summary>
    internal static string? ToolbarStyleOf(string? id) => id switch
    {
        null or "" => null,
        "save" or "create" => "primary",
        _ when id.StartsWith("cancel", StringComparison.Ordinal) || id is "back" or "backToList" => "tertiary",
        _ => null,
    };

    /// <summary>Foldout: panel headers ride in the metadata; the overview travels as the child
    /// slotted "overview" and each panel's content as the child slotted "panel-N".</summary>
    private static ClientSideComponentDto MapFoldout(FoldoutLayout f)
    {
        var children = new List<ComponentDto>();
        if (f.Overview is not null)
            children.Add(Map(f.Overview) with { Slot = "overview" });
        var infos = new List<FoldoutPanelInfoDto>();
        for (var i = 0; i < f.Panels.Count; i++)
        {
            var panel = f.Panels[i];
            infos.Add(new FoldoutPanelInfoDto(panel.Title, panel.Subtitle, panel.Icon, panel.Open, panel.Width)
                { AutoOpen = panel.AutoOpen == true ? true : null });
            if (panel.Content is not null)
                children.Add(Map(panel.Content) with { Slot = $"panel-{i}" });
            // the folded strip's digest (the Redwood foldout-panel summary slot)
            if (panel.Summary is not null)
                children.Add(Map(panel.Summary) with { Slot = $"summary-{i}" });
        }
        var meta = new FoldoutLayoutMetadataDto(infos)
        {
            HeaderTitle = f.HeaderTitle,
            Badges = f.Badges,
            Orientation = f.Orientation,
            Navigation = f.Navigation is { } n
                ? new FoldoutNavigationDto(n.Title, n.ParentLabel, n.ParentActionId, n.PreviousActionId, n.NextActionId)
                : null,
            OverviewEditActionId = f.OverviewEditActionId,
        };
        return new ClientSideComponentDto(meta, f.Id, children, f.Style, f.CssClasses, null);
    }

    /// <summary>All actionIds referenced anywhere in the tree (MetricCard/EmptyState tiles, buttons),
    /// so the view's ServerSideComponent can advertise them and the renderer routes them back.</summary>
    public static IEnumerable<string> CollectActionIds(IComponent component)
    {
        var ids = new List<string>();
        Collect(component, ids);
        return ids.Distinct();
    }

    private static void Collect(IComponent c, List<string> ids)
    {
        switch (c)
        {
            case MetricCard m when !string.IsNullOrEmpty(m.ActionId): ids.Add(m.ActionId); break;
            case EmptyState e when !string.IsNullOrEmpty(e.ActionId): ids.Add(e.ActionId); break;
            case PlanningBoard pb:
                if (!string.IsNullOrEmpty(pb.MoveActionId)) ids.Add(pb.MoveActionId);
                if (!string.IsNullOrEmpty(pb.SelectActionId)) ids.Add(pb.SelectActionId);
                if (!string.IsNullOrEmpty(pb.ResizeActionId)) ids.Add(pb.ResizeActionId);
                if (!string.IsNullOrEmpty(pb.OpenActionId)) ids.Add(pb.OpenActionId);
                if (!string.IsNullOrEmpty(pb.RangeSelectActionId)) ids.Add(pb.RangeSelectActionId);
                break;
            case Mateu.Uidl.Map mp when !string.IsNullOrEmpty(mp.MarkerActionId): ids.Add(mp.MarkerActionId); break;
            case Button b:
                if (!string.IsNullOrEmpty(b.ActionId)) ids.Add(b.ActionId);
                foreach (var member in b.Buttons) Collect(member, ids);
                break;
            // an Element's `on` maps a DOM event to an action id of the view, like an ActionId
            case Element el: ids.AddRange(el.On.Values.Where(v => !string.IsNullOrWhiteSpace(v))); break;
            case EntityHeader eh:
                foreach (var f in eh.Facts.Where(f => !string.IsNullOrWhiteSpace(f.ActionId))) ids.Add(f.ActionId!);
                break;
            case RecordMerge rm when !string.IsNullOrEmpty(rm.MergeActionId): ids.Add(rm.MergeActionId); break;
            case ComponentRef r: MateuCatalogs.Within(r, resolved => { Collect(resolved, ids); return 0; }); break;
            case Scoreboard s: foreach (var m in s.Metrics) Collect(m, ids); break;
            case DashboardPanel p when p.Content is not null: Collect(p.Content, ids); break;
            case DashboardLayout d: foreach (var i in d.Items) Collect(i, ids); break;
            case ResponsiveGrid g: foreach (var i in g.Content) Collect(i, ids); break;
            case Form fm:
                foreach (var i in fm.Content) Collect(i, ids);
                foreach (var b in fm.Toolbar.Concat(fm.Buttons)) Collect(b, ids);
                foreach (var fab in fm.Fabs.Where(x => !string.IsNullOrEmpty(x.ActionId))) ids.Add(fab.ActionId);
                if (fm.RecordSwitcher is { Route: null } rs) ids.Add(rs.ActionId ?? IRecordSwitcherSupplier.ActionId);
                foreach (var i in PageTemplateLayout.SlotComponents(fm.Template)) Collect(i, ids);
                break;
            case Slotted sl when sl.SlotContent is not null: Collect(sl.SlotContent, ids); break;
            case FoldoutLayout f:
                if (f.Overview is not null) Collect(f.Overview, ids);
                foreach (var p in f.Panels.Where(p => p.Content is not null)) Collect(p.Content!, ids);
                foreach (var p in f.Panels.Where(p => p.Summary is not null)) Collect(p.Summary!, ids);
                if (f.Navigation is { } nav)
                    foreach (var a in new[] { nav.ParentActionId, nav.PreviousActionId, nav.NextActionId })
                        if (!string.IsNullOrEmpty(a)) ids.Add(a);
                if (!string.IsNullOrEmpty(f.OverviewEditActionId)) ids.Add(f.OverviewEditActionId);
                break;
            case HeroSection h: foreach (var i in h.Content) Collect(i, ids); break;
            case Card card when card.Content is not null: Collect(card.Content, ids); break;
            case HorizontalLayout hl: foreach (var i in hl.Content) Collect(i, ids); break;
            case VerticalLayout vl: foreach (var i in vl.Content) Collect(i, ids); break;
            case FormLayout fl: foreach (var i in fl.Content) Collect(i, ids); break;
            case TabLayout tl: foreach (var t in tl.Tabs) Collect(t.Content, ids); break;
            default: foreach (var child in MoreComponentMapper.ChildrenOf(c, ids)) Collect(child, ids); break;
        }
    }

    /// <summary>A RecordMerge as Java's RecordMergeMapper settles it: each row padded/cut to one
    /// value per record, Differs when the trimmed texts are not all the same (null = blank), the pick
    /// to begin with = the declared one when it names a record, else the first non-blank value; a
    /// missing field label is the field id humanized, a missing record label "Record N".</summary>
    internal static RecordMergeMetadataDto MapRecordMerge(RecordMerge merge)
    {
        var records = merge.Records ?? [];
        var ids = records.Select((r, i) => r.Id ?? "record" + i).ToList();
        static string Text(object? v) => v?.ToString()?.Trim() ?? "";
        MergeFieldDto Field(MergeField f)
        {
            var values = Enumerable.Range(0, ids.Count)
                .Select(i => i < f.Values.Count ? f.Values[i] : null).ToList();
            var texts = values.Select(Text).ToList();
            var chosen = f.Chosen;
            if (chosen is null || !ids.Contains(chosen))
            {
                var first = texts.FindIndex(t => t.Length > 0);
                chosen = ids.Count == 0 ? null : ids[first >= 0 ? first : 0];
            }
            return new MergeFieldDto(f.FieldId,
                string.IsNullOrWhiteSpace(f.Label) ? Naming.HumanizeConstant(f.FieldId ?? "") : f.Label!,
                values, chosen, f.Editable, texts.Distinct().Count() > 1);
        }
        return new RecordMergeMetadataDto(
            merge.Title,
            records.Select((r, i) => new MergeRecordDto(ids[i],
                string.IsNullOrWhiteSpace(r.Label) ? "Record " + (i + 1) : r.Label!, r.Caption)).ToList(),
            (merge.Fields ?? []).Select(Field).ToList(),
            merge.MergeActionId,
            string.IsNullOrWhiteSpace(merge.MergeLabel) ? "Merge" : merge.MergeLabel!,
            merge.Parameters,
            merge.DifferencesOnly);
    }

    private static string FieldIdOr(string? id) => string.IsNullOrWhiteSpace(id) ? "fieldId" : id;

    /// <summary>An Element's wire id: its own <c>id</c> attribute, else a stable hash of its
    /// definition, so two elements on one page never hydrate into the same container and an
    /// element keeps its container across re-renders (mirrors Java's ElementMapper.idOf).</summary>
    internal static string ElementId(Element element)
    {
        if (element.Attributes.TryGetValue("id", out var own) && !string.IsNullOrWhiteSpace(own)) return own;
        static string Sorted(IReadOnlyDictionary<string, string> map) =>
            string.Join("\u0001", map.OrderBy(kv => kv.Key, StringComparer.Ordinal).Select(kv => kv.Key + "=" + kv.Value));
        var definition = string.Join("\u0000", element.Name, Sorted(element.Attributes), Sorted(element.On), element.Content ?? "");
        // FNV-1a (32 bit) over the UTF-8 bytes: a stable, non-cryptographic fingerprint, the same
        // one the Python port computes, so both ports give one definition the same id
        var h = 0x811C9DC5u;
        foreach (var b in System.Text.Encoding.UTF8.GetBytes(definition)) h = unchecked((h ^ b) * 0x01000193u);
        return "element-" + h.ToString("x8");
    }

    // ── MatrixGrid (mirrors Java's MatrixGridMapper: defaults travel absent, one cell per column,
    // nested sub-rows padded too, attributes without nulls, an editor's type defaults to "text") ──

    private static MatrixGridMetadataDto MapMatrixGrid(MatrixGrid mg)
    {
        var columns = MatrixColumns(mg.Columns);
        var layers = MatrixLayers(mg.Layers);
        var layerIds = layers.Select(l => l.Id).ToList();
        return new MatrixGridMetadataDto(
            mg.RowHeaderLabel,
            columns,
            (mg.Sections ?? []).Where(s => s is not null).Select((s, i) => new MatrixSectionDto(
                string.IsNullOrWhiteSpace(s.Id) ? "section" + i : s.Id!,
                s.Title,
                s.Collapsed,
                (s.Rows ?? []).Where(r => r is not null).Select(r => MatrixRowOf(r, columns.Count, layerIds)).ToList())
            {
                Header = BlankToNull(s.Header),
            }).ToList(),
            mg.CellActionId,
            mg.EditActionId)
        {
            Selection = mg.Selection switch
            {
                MatrixSelectionMode.Cell => "cell",
                MatrixSelectionMode.Range => "range",
                MatrixSelectionMode.RowRange => "rowRange",
                _ => null,
            },
            SelectionActions = (mg.SelectionActions ?? []).Where(a => a is not null)
                .Select(a => new MatrixSelectionActionDto(a.ActionId, a.Label, a.Icon)
                {
                    Parameters = a.Parameters is { Count: > 0 } ? a.Parameters : null,
                    Group = BlankToNull(a.Group),
                    Confirmation = a.Confirmation is { } c
                        ? new ConfirmationTextsDto(c.Title, c.Message, c.ConfirmationText, c.DenialText)
                        : null,
                }).ToList(),
            SelectionActionId = BlankToNull(mg.SelectionActionId),
            EditMode = mg.EditMode == MatrixEditMode.Batch ? "batch" : null,
            ToneRules = (mg.ToneRules ?? []).Where(r => r is not null && !string.IsNullOrWhiteSpace(r.When))
                .Select(r => new MatrixToneRuleDto(r.When, r.Tone)).ToList(),
            Legend = (mg.Legend ?? []).Where(l => l is not null)
                .Select(l => new MatrixLegendItemDto(l.Label, l.Tone, l.Kind == MatrixLegendKind.Mark ? "mark" : "fill"))
                .ToList(),
            RowFilter = mg.RowFilter,
            AttributeColumns = MatrixColumns(mg.AttributeColumns),
            AddColumnActionId = BlankToNull(mg.AddColumnActionId),
            AddColumnLabel = BlankToNull(mg.AddColumnLabel),
            Layers = layers,
            WindowActionId = BlankToNull(mg.WindowActionId),
            WindowStart = BlankToNull(mg.WindowStart),
            WindowLabel = BlankToNull(mg.WindowLabel),
        };
    }

    /// <summary>The layers with an id, in declaration order (a repeated id keeps its first declaration).</summary>
    private static List<MatrixLayerDto> MatrixLayers(IReadOnlyList<MatrixLayer>? layers)
    {
        var seen = new HashSet<string>();
        return (layers ?? []).Where(l => l is not null && !string.IsNullOrWhiteSpace(l.Id) && seen.Add(l.Id))
            .Select(l => new MatrixLayerDto(l.Id, string.IsNullOrWhiteSpace(l.Label) ? l.Id : l.Label, l.Editable, l.Hidden,
                MatrixEditorOf(l.Editor)))
            .ToList();
    }

    private static string CellValueOf(MatrixCell cell, IReadOnlyList<string> layerIds) =>
        string.IsNullOrEmpty(cell.Value) && layerIds.Count > 0 && cell.Values is { } values
            && values.TryGetValue(layerIds[0], out var first) && first is not null
            ? first
            : cell.Value ?? "";

    /// <summary>The cell's values in the layers the grid DECLARES: a page leaves one out for who may
    /// not see it, and may still build its cells from one shared map.</summary>
    private static IReadOnlyDictionary<string, string>? MatrixValuesOf(
        IReadOnlyDictionary<string, string>? values, IReadOnlyList<string> layerIds)
    {
        if (values is null || values.Count == 0) return null;
        var map = new OrderedDictionary<string, string>();
        foreach (var (key, value) in values)
            if (key is not null && value is not null && layerIds.Contains(key)) map[key] = value;
        return map.Count == 0 ? null : map;
    }

    private static string? BlankToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

    private static List<MatrixColumnDto> MatrixColumns(IReadOnlyList<MatrixColumn>? columns) =>
        (columns ?? []).Where(c => c is not null).Select(c => new MatrixColumnDto(c.Id, c.Label, c.Group, c.Tone)
        {
            Past = c.Past,
            Editor = MatrixEditorOf(c.Editor),
        }).ToList();

    private static MatrixEditorDto? MatrixEditorOf(MatrixEditor? editor) => editor is null
        ? null
        : new MatrixEditorDto(string.IsNullOrWhiteSpace(editor.Type) ? "text" : editor.Type!, editor.Min, editor.Max, editor.Step);

    /// <summary>One cell per column, always: a short row is padded with blanks, a long one cut.</summary>
    /// <remarks>In a layered grid a cell with a blank Value carries its first layer's value as Value,
    /// so a client that knows no layers still shows the first layer.</remarks>
    private static MatrixRowDto MatrixRowOf(MatrixRow row, int columnCount, IReadOnlyList<string> layerIds)
    {
        var cells = Enumerable.Range(0, columnCount).Select(ci => row.Cells is not null && ci < row.Cells.Count && row.Cells[ci] is { } cell
            ? new MatrixCellDto(CellValueOf(cell, layerIds), cell.Tone, cell.Link)
            {
                Mark = BlankToNull(cell.Mark),
                Icon = BlankToNull(cell.Icon),
                Tooltip = BlankToNull(cell.Tooltip),
                Disabled = cell.Disabled,
                Past = cell.Past,
                Values = MatrixValuesOf(cell.Values, layerIds),
            }
            : new MatrixCellDto("", null, false)).ToList();
        var attributes = new Dictionary<string, string>();
        foreach (var (key, value) in row.Attributes ?? new Dictionary<string, string?>())
            if (key is not null && value is not null) attributes[key] = value;
        return new MatrixRowDto(row.Id, row.Label, cells, row.Editable, row.Emphasis)
        {
            Children = (row.Children ?? []).Where(c => c is not null).Select(c => MatrixRowOf(c, columnCount, layerIds)).ToList(),
            Collapsed = row.Collapsed,
            Editor = MatrixEditorOf(row.Editor),
            Attributes = attributes,
        };
    }

    /// <summary>An ActionPanel an ACTION answered with: it opens at once as a layer (no trigger).
    /// Answered by a row action (<c>action-on-row-&lt;method&gt;</c> with a <c>_clickedRow</c>),
    /// each of its actions runs as a row action of that row: <c>action-on-row-&lt;actionId&gt;</c>
    /// with the row as <c>_clickedRow</c> besides the item's own parameters (mirrors Java's
    /// ActionPanelMapper.mapOpenedActionPanelToDto).</summary>
    public static ClientSideComponentDto MapOpenedActionPanel(ActionPanel ap, string? actionId,
        IReadOnlyDictionary<string, object?>? parameters)
    {
        const string rowPrefix = "action-on-row-";
        var row = actionId is not null && actionId.StartsWith(rowPrefix)
            && parameters is not null && parameters.TryGetValue("_clickedRow", out var clicked) && clicked is not null
            ? clicked : null;
        // one that an action opens is a layer, however it is declared
        var dto = (ClientSideComponentDto)Map(ap with { Inline = false });
        var meta = (ActionPanelMetadataDto)dto.Metadata;
        var categories = row is null ? meta.Categories : meta.Categories.Select(c => c with
        {
            Actions = c.Actions.Select(i => string.IsNullOrWhiteSpace(i.ActionId) ? i : i with
            {
                ActionId = i.ActionId.StartsWith(rowPrefix) ? i.ActionId : rowPrefix + i.ActionId,
                Parameters = new Dictionary<string, object?>(i.Parameters ?? new Dictionary<string, object?>())
                {
                    ["_clickedRow"] = row,
                },
            }).ToList(),
        }).ToList();
        return dto with { Metadata = meta with { Categories = categories, Overlay = true } };
    }

    private static ClientSideComponentDto Dto(IComponent c, ComponentMetadataDto meta, IEnumerable<ComponentDto>? children = null) =>
        new(meta, c.Id, children?.ToList() ?? [], c.Style, c.CssClasses, null);

    private static ComponentDto? MapOrNull(IComponent? c) => c is null ? null : Map(c);

    /// <summary>A slot that always travels: its component, or an empty Div (Java's Children.orEmptySlot).</summary>
    internal static ComponentDto SlotOrEmpty(IComponent? c) =>
        c is null ? new ClientSideComponentDto(new DivMetadataDto(), "fieldId", [], null, null, null) : Map(c);

    /// <summary>Each child's style followed by its flex-grow (Java's HorizontalLayoutMapper.applyFlowGrows).</summary>
    private static IEnumerable<ComponentDto> WithFlexGrows(IEnumerable<ClientSideComponentDto> children, IReadOnlyList<int>? grows)
    {
        var list = children.ToList();
        for (var i = 0; grows is not null && i < grows.Count && i < list.Count; i++)
            list[i] = list[i] with { Style = (list[i].Style ?? "") + $"flex-grow: {grows[i]};" };
        return list;
    }

    /// <summary>A fluent option on the wire, with its rich extras and children.</summary>
    internal static OptionDto OptionOf(Option o) => new(o.TypedValue ?? o.Value, o.Label)
    {
        Description = o.Description, Image = o.Image, ImageStyle = o.ImageStyle, Icon = o.Icon,
        Children = (o.Children ?? []).Select(OptionOf).ToList(),
    };

    /// <summary>A fluent field's attributes as declared and, on a multilingual field, its languages
    /// — the declared ones, else the app's (Java's FieldMapper.mapAttributes + MultilingualAttributes).</summary>
    private static IReadOnlyList<PairDto> FieldAttributes(FormField ff)
    {
        var attributes = new Dictionary<string, string>(ff.Attributes ?? new Dictionary<string, string>());
        if (ff.Stereotype == "multilingual")
        {
            var declared = attributes.TryGetValue("languages", out var l) ? l.Split(',') : null;
            attributes["languages"] = string.Join(",", MultilingualSupport.Current.Resolve(declared));
        }
        return attributes.Select(kv => new PairDto(kv.Key, kv.Value)).ToList();
    }

    private static string? LowerName<T>(T? value) where T : struct, Enum =>
        value?.ToString().ToLowerInvariant();

    private static string LowerName<T>(T value) where T : struct, Enum =>
        value.ToString().ToLowerInvariant();

    private static string? Hour(TimeOnly? time) => time?.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>2027-01-04, or 2027-01-04T08:10 when the block says its time.</summary>
    private static string? Moment(DateOnly? date, TimeOnly? time) =>
        date is null || time is null ? Iso(date) : $"{Iso(date)}T{Hour(time)}";

    private static string? Iso(DateOnly? d) => d?.ToString("yyyy-MM-dd");

    /// <summary>A CalendarView's wire name: lowercase, exactly Java's enum constant names.</summary>
    internal static string CalendarViewName(CalendarView view) => view.ToString().ToLowerInvariant();

    private static OrgNodeDto? MapOrgNode(OrgNode? n) =>
        n is null ? null : new OrgNodeDto(n.Id, n.Title, n.Subtitle, n.Avatar, n.Color, n.ActionId,
            n.Children.Select(c => MapOrgNode(c)!).ToList());

    private static ChipDto MapChip(Chip c) => new(c.Label, c.Color);

    /// <summary>The icon of a fact's action button when the fact names none: a pencil.</summary>
    public const string DefaultFactActionIcon = "vaadin:pencil";

    /// <summary>A fact on the wire (mirrors Java's EntityHeaderMapper.mapFact): display-only = label
    /// + value; with an action id, its button — icon defaulting to a pencil, parameters only when
    /// there are any.</summary>
    public static FactDto MapFact(Fact f)
    {
        if (string.IsNullOrWhiteSpace(f.ActionId)) return new FactDto(f.Label, f.Value);
        return new FactDto(f.Label, f.Value)
        {
            ActionId = f.ActionId,
            Icon = string.IsNullOrWhiteSpace(f.Icon) ? DefaultFactActionIcon : f.Icon,
            ActionLabel = f.ActionLabel,
            Parameters = f.Parameters is { Count: > 0 } ? f.Parameters : null,
        };
    }

    private static CommentDto MapComment(Comment c) =>
        new(c.Id, c.Author, c.Avatar, c.Text, c.Timestamp, c.Replies.Select(MapComment).ToList());

    // Index of the tab selected on first render: the first one flagged Active, else the first tab.
    private static int TabActiveIndex(IReadOnlyList<TabPanel> tabs)
    {
        for (var i = 0; i < tabs.Count; i++)
            if (tabs[i].Active) return i;
        // none declared: none flagged, the renderer opens the first (Java's TabMapper sends the
        // declared value only)
        return -1;
    }
}
