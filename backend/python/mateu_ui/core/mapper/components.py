"""Fluent components -> wire components (Java's componentmapper dispatchers: Layout/Display/Overlay ComponentDispatcher)."""

from __future__ import annotations

from contextvars import ContextVar
from typing import Any

import dataclasses

from .. import bound_overlays, held_values, page_templates, routed_tabs
from ..input_purpose import input_purpose
from ..naming import camelcasize

from mateu_ui.dtos import (
    AccordionLayoutMetadata,
    AccordionPanelMetadata,
    DivMetadata,
    FormSectionMetadata,
    NavLinkRecord,
    PairRecord,
    FieldActionRecord,
    TabLayoutMetadata,
    TabMetadata,
    Badge,
    CardMetadata,
    Banner,
    Button,
    Fab,
    FormMetadata,
    Kpi,
    RecordSwitcherRecord,
    RestDataSource,
    MergeFieldRecord,
    MergeRecordRecord,
    RecordMergeMetadata,
    ActionPanelCategoryRecord,
    ActionPanelItemRecord,
    ActionPanelMetadata,
    AddOnPickerMetadata,
    AddOnRecord,
    AnchorMetadata,
    BulletedListMetadata,
    ButtonMetadata,
    CalendarDayRecord,
    CalendarEventRecord,
    CalendarMetadata,
    CalloutCardMetadata,
    ChecklistItemRecord,
    ChecklistMetadata,
    ChipRecord,
    ClientSideComponent,
    CommentRecord,
    CommentThreadMetadata,
    ComparisonCardMetadata,
    CustomComponentMetadata,
    DashboardLayoutMetadata,
    DashboardPanelMetadata,
    DialogMetadata,
    DrawerMetadata,
    DropZoneMetadata,
    EmptyStateMetadata,
    EntityHeaderMetadata,
    FactRecord,
    FaqItemRecord,
    FaqMetadata,
    FeatureGridMetadata,
    FeatureRecord,
    FileItemRecord,
    FileListMetadata,
    FoldoutLayoutMetadata,
    FoldoutNavigation as FoldoutNavigationWire,
    FoldoutPanelInfo,
    FormFieldMetadata,
    FunnelMetadata,
    FunnelStageRecord,
    GanttMetadata,
    GanttTaskRecord,
    HeatCellRecord,
    HeatmapMetadata,
    HeroSectionMetadata,
    HorizontalLayoutMetadata,
    KanbanCardRecord,
    KanbanColumnRecord,
    KanbanMetadata,
    LedgerLineRecord,
    LedgerMetadata,
    MapMarkerRecord,
    MapMetadata,
    MatrixCellRecord,
    MatrixColumnRecord,
    MatrixEditorRecord,
    MatrixGridMetadata,
    MatrixLayerRecord,
    MatrixLegendItemRecord,
    MatrixRowRecord,
    MatrixSectionRecord,
    MatrixSelectionActionRecord,
    ConfirmationTextsRecord,
    MatrixToneRuleRecord,
    MeterMetadata,
    MetricCardMetadata,
    MicroFrontendMetadata,
    NoticeMetadata,
    OfferCardMetadata,
    Option,
    OrgChartMetadata,
    OrgNodeRecord,
    PaymentMethodRecord,
    PaymentPickerMetadata,
    PeerNav,
    PlanningBlockRecord,
    PlanningBoardMetadata,
    PlanningResourceRecord,
    PopoverMetadata,
    ElementMetadata,
    TooltipMetadata,
    ConfirmDialogMetadata,
    DetailsMetadata,
    SplitLayoutMetadata,
    BreadcrumbsMetadata,
    BreadcrumbRecord,
    IconMetadata,
    NotificationMetadata,
    PricingPlanRecord,
    PricingTableMetadata,
    ProcessItemRecord,
    ProcessMonitorMetadata,
    ProgressStepsMetadata,
    QueueGroupRecord,
    QueueItemRecord,
    ResourceGridMetadata,
    ResourceItemRecord,
    ResponsiveGridMetadata,
    ScoreboardMetadata,
    SeparatorMetadata,
    MarkdownMetadata,
    CodeMetadata,
    CodeNoteRecord,
    ImageMetadata,
    BadgeMetadata,
    AvatarMetadata,
    AvatarGroupMetadata,
    ChartMetadata,
    ChartDataRecord,
    ChartDatasetRecord,
    BpmnMetadata,
    ProgressBarMetadata,
    SkeletonMetadata,
    StatMetadata,
    StatusItemRecord,
    StatusListMetadata,
    StepRecord,
    TaskProgressMetadata,
    TaskQueueMetadata,
    TestimonialRecord,
    TestimonialsMetadata,
    TextMetadata,
    TimelineItemRecord,
    TimelineMetadata,
    TrendChartMetadata,
    VerticalLayoutMetadata,
    FormLayoutMetadata,
)
from mateu_ui.uidl import components as fluent
from mateu_ui.uidl import RecordSwitcherSupplier

from ..registry import normalize
from mateu_ui.uidl.patterns import hero_tone_wire

from . import grid_layouts
from ._base import MixinBase


# The business components being resolved on the way down this request's mapping (per request, like
# every other piece of mapping state).
_RESOLVING: ContextVar[tuple[str, ...]] = ContextVar("mateu_component_refs", default=())
_MAX_REF_DEPTH = 20


def _hour(value) -> str | None:
    return None if value is None else value.strftime("%H:%M")


def _moment(day, at) -> str | None:
    """``2027-01-04``, or ``2027-01-04T08:10`` when the block says its time."""
    if day is None:
        return None
    return day.isoformat() if at is None else f"{day.isoformat()}T{_hour(at)}"


class ComponentMapperMixin(MixinBase):
    def map_component(self, c) -> ClientSideComponent:
        """A fluent component (``mateu_ui.uidl.components``) -> its wire ClientSide component.
        The Python port of the Java Metric/Scoreboard/Dashboard/Foldout/Hero/… mappers."""
        # one dispatch over every component type: these locals take a different type per branch
        meta: Any
        items: Any
        i: Any
        if isinstance(c, ClientSideComponent):  # pre-composed (archetype wrappers)
            return c
        if isinstance(c, str):  # a text written where a component goes (a Card's title) is that Text
            return self.map_component(fluent.Text(text=c))
        if isinstance(c, fluent.ComponentRef):
            # A business component reference resolves HERE, so a backend-driven app never ships
            # it; an unknown name is a visible placeholder, never an error (Java's
            # ComponentToFragmentDtoMapper ComponentRef branch).
            # A composition that references itself — directly or through another component — closes
            # a cycle: broken where it closes, with the same placeholder (it used to recurse until a
            # RecursionError).
            from ..component_registry import ReadOnlyRef, as_read_only

            chain = _RESOLVING.get()
            entry = (
                self.components.get_for(c.ref, self.authorized)
                if self.components is not None and c.ref not in chain and len(chain) < _MAX_REF_DEPTH
                else None
            )
            if entry is None or entry.component is None:
                return self.map_component(fluent.Text(text=f"Unknown business component: {c.ref}"))
            token = _RESOLVING.set((*chain, c.ref))
            try:
                piece = entry.component
                return self.map_component(as_read_only(piece) if isinstance(c, ReadOnlyRef) else piece)
            finally:
                _RESOLVING.reset(token)
        if isinstance(c, fluent.Card):
            # Java's CardMapper: each slot maps as a component of its own
            def slot(x):
                return self.map_component(x) if x is not None else None

            meta = CardMetadata(
                content=slot(c.content),
                title=slot(c.title),
                subtitle=slot(c.subtitle),
                media=slot(c.media),
                header_prefix=slot(c.header_prefix),
                header=slot(c.header),
                header_suffix=slot(c.header_suffix),
                footer=slot(c.footer),
            )
            if c.variants is not None:
                meta = meta.model_copy(update={"variants": list(c.variants)})
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.MetricCard):
            meta = MetricCardMetadata(
                title=c.title,
                value=c.value,
                unit=c.unit,
                trend=c.trend.value if c.trend is not None else None,
                trend_label=c.trend_label,
                icon=c.icon,
                description=c.description,
                action_id=c.action_id,
                timeframe=c.timeframe,
                lower_is_better=True if c.lower_is_better else None,
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.Scoreboard):
            return self._fluent_client(
                ScoreboardMetadata(), c, [self.map_component(m) for m in c.metrics]
            )
        if isinstance(c, fluent.DashboardPanel):
            meta = DashboardPanelMetadata(
                title=c.title, subtitle=c.subtitle, col_span=c.col_span, row_span=c.row_span
            )
            children = [self.map_component(c.content)] if c.content is not None else []
            return self._fluent_client(meta, c, children)
        if isinstance(c, fluent.DashboardLayout):
            return self._fluent_client(
                DashboardLayoutMetadata(columns=c.columns),
                c,
                [self.map_component(i) for i in c.items],
            )
        if isinstance(c, fluent.ResponsiveGrid):
            children = []
            for i in c.content:
                if isinstance(i, fluent.Slotted):
                    child = self.map_component(i.content)
                    child.slot = i.slot
                else:
                    child = self.map_component(i)
                children.append(child)
            return self._fluent_client(
                ResponsiveGridMetadata(
                    grid_template_columns=c.grid_template_columns(),
                    gap=c.gap,
                    col_spans=list(c.col_spans) or None,
                    stack_below=c.stack_below,
                    grid_template_areas=c.grid_template_areas,
                    sticky_areas=list(c.sticky_areas) or None,
                    reorderable=c.reorderable,
                ),
                c,
                children,
            )
        if isinstance(c, fluent.FoldoutLayout):
            children = []
            if c.overview is not None:
                overview = self.map_component(c.overview)
                overview.slot = "overview"
                children.append(overview)
            infos = []
            for i, panel in enumerate(c.panels):
                infos.append(
                    FoldoutPanelInfo(
                        title=panel.title,
                        subtitle=panel.subtitle,
                        icon=panel.icon,
                        open=panel.open,
                        width=panel.width,
                        auto_open=True if panel.auto_open else None,
                    )
                )
                if panel.content is not None:
                    child = self.map_component(panel.content)
                    child.slot = f"panel-{i}"
                    children.append(child)
                if panel.summary is not None:
                    # the folded strip's digest (the Redwood foldout-panel summary slot)
                    summary = self.map_component(panel.summary)
                    summary.slot = f"summary-{i}"
                    children.append(summary)
            return self._fluent_client(
                FoldoutLayoutMetadata(
                    panels=infos,
                    headerTitle=c.header_title,
                    badges=list(c.badges),
                    orientation=c.orientation,
                    navigation=(
                        FoldoutNavigationWire(
                            title=c.navigation.title,
                            parentLabel=c.navigation.parent_label,
                            parentActionId=c.navigation.parent_action_id,
                            previousActionId=c.navigation.previous_action_id,
                            nextActionId=c.navigation.next_action_id,
                        )
                        if c.navigation is not None
                        else None
                    ),
                    overviewEditActionId=c.overview_edit_action_id,
                ),
                c,
                children,
            )
        if isinstance(c, fluent.HeroSection):
            meta = HeroSectionMetadata(
                title=c.title, subtitle=c.subtitle, image=c.image, height=c.height,
                centered=c.centered, tone=hero_tone_wire(c.tone),
                overline=c.overline if c.overline and c.overline.strip() else None,
            )
            return self._fluent_client(meta, c, [self.map_component(i) for i in c.content])
        if isinstance(c, fluent.EmptyState):
            meta = EmptyStateMetadata(
                icon=c.icon,
                title=c.title,
                description=c.description,
                action_id=c.action_id,
                action_label=c.action_label,
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.Skeleton):
            variant = c.variant.value if c.variant is not None else "text"
            return self._fluent_client(SkeletonMetadata(variant=variant, count=c.count), c)
        if isinstance(c, fluent.Gantt):
            tasks = [
                GanttTaskRecord(
                    id=t.id,
                    title=t.title,
                    start=t.start.isoformat() if t.start is not None else None,
                    end=t.end.isoformat() if t.end is not None else None,
                    progress=t.progress,
                    color=t.color,
                )
                for t in c.tasks
            ]
            return self._fluent_client(
                GanttMetadata(tasks=tasks, on_task_selection_action_id=c.on_task_selection_action_id),
                c,
            )
        if isinstance(c, fluent.PlanningBoard):
            meta = PlanningBoardMetadata(
                resources=[
                    PlanningResourceRecord(
                        id=r.id,
                        label=r.label,
                        group=r.group,
                        attributes=list(r.attributes or ()),
                        icon=r.icon,
                    )
                    for r in c.resources
                ],
                blocks=[
                    PlanningBlockRecord(
                        id=b.id,
                        resource_id=b.resource_id,
                        start=_moment(b.start, b.start_time),
                        end=_moment(
                            b.start if b.end is None and b.end_time is not None else b.end, b.end_time),
                        label=b.label,
                        color=b.color,
                        status=b.status,
                        icon=b.icon,
                        summary=b.summary,
                    )
                    for b in c.blocks
                ],
                from_=c.from_.isoformat() if c.from_ is not None else None,
                to=c.to.isoformat() if c.to is not None else None,
                move_action_id=c.move_action_id,
                select_action_id=c.select_action_id,
                attribute_columns=list(c.attribute_columns or ()),
                resize_action_id=c.resize_action_id,
                open_action_id=c.open_action_id,
                range_select_action_id=c.range_select_action_id,
                slot_minutes=c.slot_minutes,
                day_start=_hour(c.day_start),
                day_end=_hour(c.day_end),
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.Kanban):
            columns = [
                KanbanColumnRecord(
                    id=col.id,
                    title=col.title,
                    color=col.color,
                    limit=col.limit,
                    cards=[
                        KanbanCardRecord(
                            id=card.id,
                            title=card.title,
                            description=card.description,
                            badge=card.badge,
                            color=card.color,
                            action_id=card.action_id,
                        )
                        for card in col.cards
                    ],
                )
                for col in c.columns
            ]
            card = c.card
            meta = KanbanMetadata(
                columns=columns,
                move_action_id=c.move_action_id,
                rows_source=self._fluent_rest_source(c.rows_source),
                column_field=c.column_field,
                card=KanbanCardRecord(
                    id=card.id,
                    title=card.title,
                    description=card.description,
                    badge=card.badge,
                    color=card.color,
                    action_id=card.action_id,
                )
                if card is not None
                else None,
                card_colors=dict(c.card_colors) if c.card_colors else None,
                card_route=c.card_route,
                order_field=c.order_field,
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.Timeline):
            items = [
                TimelineItemRecord(
                    id=it.id,
                    title=it.title,
                    description=it.description,
                    timestamp=it.timestamp,
                    icon=it.icon,
                    color=it.color,
                    action_id=it.action_id,
                )
                for it in c.items
            ]
            return self._fluent_client(TimelineMetadata(items=items), c)
        if isinstance(c, fluent.VerticalLayout):
            out = self._fluent_client(
                VerticalLayoutMetadata(
                    spacing=c.spacing,
                    full_width=c.full_width,
                    horizontal_alignment=c.horizontal_alignment,
                    padding=c.padding,
                    margin=c.margin,
                    spacing_variant=c.spacing_variant,
                    justification=c.justification,
                    wrap=c.wrap,
                    flex_grows=list(c.flex_grows) or None,
                ),
                c,
            )
            out.children = _with_flex_grows([self.map_component(child) for child in c.content], c.flex_grows)
            return out
        if isinstance(c, fluent.FormLayout):
            out = self._fluent_client(
                FormLayoutMetadata(
                    max_columns=c.max_columns if c.max_columns > 0 else 100,
                    auto_responsive=c.auto_responsive,
                    expand_columns=c.expand_columns,
                    column_width=c.column_width,
                    labels_aside=c.labels_aside,
                    expand_fields=c.expand_fields,
                    responsive_steps=c.responsive_steps,
                    item_label_width=c.item_label_width,
                    column_spacing=c.column_spacing,
                    item_row_spacing=c.item_row_spacing,
                    item_label_spacing=c.item_label_spacing,
                ),
                c,
            )
            out.children = [self.map_component(child) for child in c.content]
            return out
        if isinstance(c, fluent.HorizontalLayout):
            out = self._fluent_client(
                HorizontalLayoutMetadata(
                    spacing=c.spacing, wrap=c.wrap, full_width=c.full_width, padding=c.padding,
                    margin=c.margin, spacing_variant=c.spacing_variant,
                    vertical_alignment=c.vertical_alignment, justification=c.justification,
                    flex_grows=list(c.flex_grows) or None,
                ), c
            )
            out.children = _with_flex_grows([self.map_component(child) for child in c.content], c.flex_grows)
            return out
        if isinstance(c, fluent.TabLayout):
            return self._fluent_client(
                TabLayoutMetadata(group_relationship=c.group_relationship, adaptable=c.adaptable,
                                  orientation=c.orientation, variant=c.variant),
                c,
                [self.map_component(tab) for tab in c.tabs],
            )
        if isinstance(c, fluent.Tab):
            return self._fluent_client(
                TabMetadata(label=self.T(c.label), active=c.active, shortcut=c.shortcut or None,
                            badge=c.badge, lazy=c.lazy, tone=c.tone),
                c,
                # an empty tab still has its panel (Java's TabMapper: Children.orEmptySlot)
                [self._slot_or_empty(c.content)],
            )
        if isinstance(c, fluent.FormField):
            return self._fluent_client(
                FormFieldMetadata(
                    field_id=c.field_id,
                    data_type=c.data_type,
                    label=c.label or "",
                    stereotype=c.stereotype,
                    required=c.required,
                    read_only=c.read_only,
                    initial_value=held_values.shown(self, c.initial_value),
                    options=[self.readable_option(_option(o, self._option_text)) for o in c.options],
                    placeholder=self.T(c.placeholder) if c.placeholder else c.placeholder,
                    description=self.T(c.description) if c.description else c.description,
                    autofocus=c.autofocus,
                    slider_min=c.slider_min,
                    slider_max=c.slider_max,
                    step=c.step,
                    options_columns=c.options_columns,
                    css_classes=c.css_classes,
                    options_source=self._fluent_rest_source(c.options_source),
                    property_row=c.property_row,
                    autocomplete=input_purpose(c.autocomplete, c.stereotype, c.read_only),
                    colspan=c.colspan if c.colspan > 0 else 1,
                    step_buttons_visible=c.step_buttons_visible,
                    style=c.style,
                    attributes=_fluent_field_attributes(c),
                    link=NavLinkRecord(href=c.link.href or "", icon=c.link.icon, title=c.link.title,
                                       target=c.link.target) if c.link is not None else None,
                    field_actions=[FieldActionRecord(action_id=a.action_id, label=a.label or "", icon=a.icon)
                                   for a in c.field_actions] or None,
                    columns=[self.map_component(x) for x in c.columns] or None,
                    tones=dict(c.tones) if c.tones else None,
                ),
                c,
            )
        if isinstance(c, fluent.ProgressSteps):
            steps = [
                StepRecord(id=s.id, title=s.title, description=s.description, status=s.status)
                for s in c.steps
            ]
            return self._fluent_client(
                ProgressStepsMetadata(
                    steps=steps, vertical=c.vertical, result_title=c.result_title
                ),
                c,
            )
        if isinstance(c, fluent.Stat):
            return self._fluent_client(
                StatMetadata(
                    label=c.label,
                    value=c.value,
                    unit=c.unit,
                    delta=c.delta,
                    trend=c.trend,
                    spark=list(c.spark),
                    action_id=c.action_id,
                    lower_is_better=True if c.lower_is_better else None,
                ),
                c,
            )
        if isinstance(c, fluent.Calendar):
            events = [
                CalendarEventRecord(
                    id=e.id,
                    title=e.title,
                    date=e.date.isoformat() if e.date is not None else None,
                    end_date=e.end_date.isoformat() if e.end_date is not None else None,
                    start_time=e.start_time,
                    end_time=e.end_time,
                    color=e.color,
                    action_id=e.action_id,
                )
                for e in c.events
            ]
            return self._fluent_client(
                CalendarMetadata(
                    month=c.month.isoformat() if c.month is not None else None,
                    events=events,
                    view=c.view.value if c.view is not None else "month",
                    views=[v.value for v in c.views],
                    days=[
                        CalendarDayRecord(
                            date=d.date.isoformat() if d.date is not None else None,
                            label=d.label,
                            tone=d.tone,
                        )
                        for d in c.days
                    ],
                    day_action_id=c.day_action_id,
                    rolling_days=c.rolling_days,
                    past_days=c.past_days,
                    view_action_id=c.view_action_id,
                ),
                c,
            )
        if isinstance(c, fluent.PricingTable):
            plans = [
                PricingPlanRecord(
                    id=p.id,
                    name=p.name,
                    price=p.price,
                    period=p.period,
                    featured=p.featured,
                    features=list(p.features),
                    cta_label=p.cta_label,
                    action_id=p.action_id,
                )
                for p in c.plans
            ]
            return self._fluent_client(PricingTableMetadata(plans=plans), c)
        if isinstance(c, fluent.OrgChart):
            return self._fluent_client(
                OrgChartMetadata(
                    root=self._org_node(c.root) if c.root is not None else None,
                    display=c.display.value if c.display is not None else None,
                    focus=c.focus,
                ),
                c,
            )
        if isinstance(c, fluent.Heatmap):
            cells = [
                HeatCellRecord(
                    date=cl.date.isoformat() if cl.date is not None else None,
                    value=cl.value,
                    label=cl.label,
                )
                for cl in c.cells
            ]
            return self._fluent_client(HeatmapMetadata(cells=cells), c)
        if isinstance(c, fluent.Funnel):
            stages = [
                FunnelStageRecord(label=s.label, value=s.value, color=s.color) for s in c.stages
            ]
            return self._fluent_client(FunnelMetadata(stages=stages), c)
        if isinstance(c, fluent.TrendChart):
            return self._fluent_client(
                TrendChartMetadata(
                    title=c.title,
                    values=list(c.values),
                    labels=list(c.labels),
                    color=c.color,
                    area=c.area,
                ),
                c,
            )
        if isinstance(c, fluent.FeatureGrid):
            features = [
                FeatureRecord(
                    icon=f.icon, title=f.title, description=f.description, action_id=f.action_id
                )
                for f in c.features
            ]
            return self._fluent_client(
                FeatureGridMetadata(features=features, columns=c.columns), c
            )
        if isinstance(c, fluent.Testimonials):
            items = [
                TestimonialRecord(
                    quote=t.quote, author=t.author, role=t.role, avatar=t.avatar, rating=t.rating
                )
                for t in c.items
            ]
            return self._fluent_client(TestimonialsMetadata(items=items), c)
        if isinstance(c, fluent.Faq):
            items = [
                FaqItemRecord(question=i.question, answer=i.answer, open=i.open) for i in c.items
            ]
            return self._fluent_client(FaqMetadata(items=items), c)
        if isinstance(c, fluent.CalloutCard):
            return self._fluent_client(
                CalloutCardMetadata(
                    title=c.title,
                    description=c.description,
                    icon=c.icon,
                    cta_label=c.cta_label,
                    action_id=c.action_id,
                    theme=c.theme,
                ),
                c,
            )
        if isinstance(c, fluent.CommentThread):
            comments = [self._comment(cm) for cm in c.comments]
            return self._fluent_client(CommentThreadMetadata(comments=comments), c)
        if isinstance(c, fluent.FileList):
            files = [
                FileItemRecord(
                    name=f.name, size=f.size, type=f.type, url=f.url, action_id=f.action_id
                )
                for f in c.files
            ]
            return self._fluent_client(FileListMetadata(files=files), c)
        if isinstance(c, fluent.Checklist):
            items = [
                ChecklistItemRecord(
                    id=i.id, label=i.label, done=i.done, action_id=i.action_id
                )
                for i in c.items
            ]
            return self._fluent_client(ChecklistMetadata(title=c.title, items=items), c)
        if isinstance(c, fluent.ComparisonCard):
            return self._fluent_client(
                ComparisonCardMetadata(
                    title=c.title,
                    left_label=c.left_label,
                    left_value=c.left_value,
                    right_label=c.right_label,
                    right_value=c.right_value,
                    delta=c.delta,
                    trend=c.trend,
                    lower_is_better=c.lower_is_better or None,
                ),
                c,
            )
        if isinstance(c, fluent.Form):
            # a page that fills a template lays its slots out around the content (PageTemplates)
            return self._fluent_client(
                self._form_header(c),
                c,
                [self.map_component(child) for child in page_templates.content_of(c)],
            )
        if isinstance(c, fluent.EntityHeader):
            meta = EntityHeaderMetadata(
                title=c.title,
                badges=[ChipRecord(label=b.label, color=b.color) for b in c.badges],
                subtitle=c.subtitle,
                facts=[self._fact_record(f) for f in c.facts],
                metric_label=c.metric_label,
                metric_value=c.metric_value,
                metric_caption=c.metric_caption,
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.Meter):
            meta = MeterMetadata(
                label=c.label,
                value=c.value,
                max=c.max,
                unit=c.unit,
                caption=c.caption,
                warn_at=c.warn_at,
                danger_at=c.danger_at,
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.TaskProgress):
            meta = TaskProgressMetadata(
                label=c.label,
                total=c.total,
                done=c.done,
                action_label=c.action_label,
                action_id=c.action_id,
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.StatusList):
            items = [
                StatusItemRecord(
                    id=it.id,
                    icon=it.icon,
                    avatar=it.avatar,
                    title=it.title,
                    description=it.description,
                    status=it.status,
                    status_color=it.status_color,
                    action_label=it.action_label,
                    action_id=it.action_id,
                )
                for it in c.items
            ]
            return self._fluent_client(
                StatusListMetadata(
                    items=items,
                    compact=c.compact,
                    frameless=c.frameless,
                    row_action_id=c.row_action_id,
                ),
                c,
            )
        if isinstance(c, fluent.BulletedList):
            return self._fluent_client(BulletedListMetadata(items=list(c.items)), c)
        if isinstance(c, fluent.RecordMerge):
            return self._fluent_client(_record_merge_metadata(c), c)
        if isinstance(c, fluent.ActionPanel):
            return self._fluent_client(
                ActionPanelMetadata(
                    label=(c.label if c.label and c.label.strip() else (None if c.inline else "I want to…")),
                    shortcut=None if c.inline else c.shortcut,
                    categories=[
                        ActionPanelCategoryRecord(
                            title=cat.title,
                            actions=[
                                ActionPanelItemRecord(
                                    label=it.label,
                                    action_id=it.action_id,
                                    parameters=it.parameters,
                                    count=it.count,
                                    populated=it.populated or (it.count is not None and it.count > 0),
                                    disabled=it.disabled,
                                )
                                for it in cat.actions
                            ],
                        )
                        for cat in c.categories
                    ],
                    max_per_category=c.max_per_category if c.max_per_category > 0 else 10,
                    hide_unpopulated_toggle=c.hide_unpopulated_toggle,
                    inline=c.inline,
                    columns=(c.columns if c.columns > 0 else 3) if c.inline else 0,
                ),
                c,
            )
        if isinstance(c, fluent.Map):
            # the ClientSide id defaults to "map" (mirrors Java's MapComponentMapper)
            return ClientSideComponent(
                metadata=MapMetadata(
                    position=c.position,
                    zoom=c.zoom,
                    markers=[
                        MapMarkerRecord(
                            # a marker with no id gets a stable one from its position (Java's
                            # MapComponentMapper.markersOf): the renderer keys features by id
                            id=m.id if m.id and m.id.strip() else f"marker-{i}",
                            latitude=m.latitude,
                            longitude=m.longitude,
                            label=m.label,
                            description=m.description,
                            color=m.color,
                        )
                        for i, m in enumerate(c.markers)
                        if m is not None
                    ],
                    marker_action_id=c.marker_action_id,
                    tile_url=c.tile_url,
                    attribution=c.attribution,
                ),
                id=c.id or "map",
                children=[],
                style=c.style,
                css_classes=c.css_classes,
            )
        if isinstance(c, fluent.MatrixGrid):
            return self._fluent_client(_matrix_grid_metadata(c), c)
        if isinstance(c, fluent.DropZone):
            return self._fluent_client(
                DropZoneMetadata(
                    accept=c.accept, action_id=c.action_id, parameters=dict(c.parameters or {}),
                    title=self.T(c.title) if c.title else c.title,
                    subtitle=self.T(c.subtitle) if c.subtitle else c.subtitle,
                ), c, [self.map_component(child) for child in c.content])
        if isinstance(c, fluent.Notice):
            return self._fluent_client(
                NoticeMetadata(
                    text=self.T(c.text), theme=c.theme, icon=c.icon, no_icon=c.no_icon,
                    action_label=c.action_label, action_id=c.action_id, status=c.status,
                    slim=c.slim, full_width=c.full_width, inline_content=c.inline_content,
                ), c, [self.map_component(child) for child in c.content])
        if isinstance(c, fluent.TaskQueue):
            groups = [
                QueueGroupRecord(
                    label=g.label,
                    items=[
                        QueueItemRecord(
                            id=it.id,
                            title=it.title,
                            caption=it.caption,
                            badges=[
                                ChipRecord(label=b.label, color=b.color) for b in it.badges
                            ],
                            selected=it.selected,
                            action_label=it.action_label,
                            action_id=it.action_id,
                        )
                        for it in g.items
                    ],
                )
                for g in c.groups
            ]
            return self._fluent_client(
                TaskQueueMetadata(action_id=c.action_id, groups=groups), c
            )
        if isinstance(c, fluent.ResourceGrid):
            items = [
                ResourceItemRecord(
                    id=it.id,
                    title=it.title,
                    subtitle=it.subtitle,
                    status_label=it.status_label,
                    status_color=it.status_color,
                    note=it.note,
                    note_color=it.note_color,
                    disabled=it.disabled,
                    recommended=it.recommended,
                    selected=it.selected,
                )
                for it in c.items
            ]
            meta = ResourceGridMetadata(
                action_id=c.action_id,
                columns=c.columns,
                recommended_label=c.recommended_label,
                items=items,
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.OfferCard):
            meta = OfferCardMetadata(
                tag=c.tag,
                title=c.title,
                subtitle=c.subtitle,
                image=c.image,
                features=list(c.features),
                price_label=c.price_label,
                action_label=c.action_label,
                action_id=c.action_id,
                current=c.current,
                current_label=c.current_label,
                added=c.added,
                added_label=c.added_label,
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.AddOnPicker):
            items = [
                AddOnRecord(
                    id=it.id,
                    icon=it.icon,
                    title=it.title,
                    description=it.description,
                    price=it.price,
                    unit=it.unit,
                    included_label=it.included_label,
                    added=it.added,
                )
                for it in c.items
            ]
            meta = AddOnPickerMetadata(
                total_label=c.total_label,
                currency=c.currency,
                action_id=c.action_id,
                items=items,
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.Ledger):
            lines = [
                LedgerLineRecord(
                    concept=ln.concept,
                    amount=ln.amount,
                    included=ln.included,
                    included_label=ln.included_label,
                )
                for ln in c.lines
            ]
            meta = LedgerMetadata(
                currency=c.currency, total_label=c.total_label, lines=lines, total=c.total
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.PaymentPicker):
            methods = [PaymentMethodRecord(id=m.id, label=m.label) for m in c.methods]
            meta = PaymentPickerMetadata(
                action_id=c.action_id,
                method_action_id=c.method_action_id,
                methods=methods,
                selected=c.selected,
                context_label=c.context_label,
                context_value=c.context_value,
                confirm_label=c.confirm_label,
            )
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.ProcessMonitor):
            items = [
                ProcessItemRecord(
                    id=it.id,
                    name=it.name,
                    systems=list(it.systems),
                    ok=it.ok,
                    warnings=it.warnings,
                    errors=it.errors,
                    status=it.status,
                    action_label=it.action_label,
                    action_id=it.action_id,
                )
                for it in c.items
            ]
            return self._fluent_client(ProcessMonitorMetadata(items=items), c)
        if isinstance(c, fluent.Button):
            return self._fluent_client(self._content_button(c), c)
        if isinstance(c, fluent.ListingComponent):
            # A listing authored as data (YAML type: Listing): a client-side Crud over a REST
            # source, the shape Java's CrudlMapper emits for a definition-only listing.
            from mateu_ui.dtos import CrudMetadata, GridColumn, GridColumnMeta

            grid_columns = [
                GridColumn(
                    metadata=GridColumnMeta(
                        id=col.id,
                        label=self.T(col.label),
                        data_type=col.data_type or "string",
                        stereotype=col.stereotype or "regular",
                        sortable=col.sortable,
                        identifier=col.identifier,
                        width=col.width,
                        auto_width=not col.width,
                        align=_column_alignment(col),
                        tones=col.tones,
                        frozen=getattr(col, "frozen", False),
                        value_labels=getattr(col, "value_labels", None),
                        priority=col.priority,
                        action_id=col.action_id,
                        **_fluent_column_shape(col),
                    ),
                    id=col.id,
                )
                for col in c.columns
            ]
            meta = CrudMetadata(
                title=routed_tabs.dedupe_title(self.T(c.title)) if c.title else None,
                subtitle=self.T(c.subtitle) if c.subtitle else None,
                columns=grid_columns,
                searchable=c.searchable,
                page_size=c.page_size if c.page_size > 0 else 10,
                filters=[self.map_component(f).metadata for f in c.filters],
                rows_source=self._fluent_rest_source(c.rows_source),
                grid_layout=grid_layouts.default_of(c.grid_layout, c.grid_layouts),
                grid_layouts=grid_layouts.offered(c.grid_layout, c.grid_layouts),
                compact=c.compact,
                empty_state_message=c.empty_state_message,
                row_route=routed_tabs.relative_row_route(c.row_route),
                grid_style=c.grid_style,
                **{flag: getattr(c, flag) for flag in _LISTING_FLAGS},
                crudl_type=c.listing_type or "table",
                toolbar=[self._form_button(b) for b in c.toolbar],
                size=c.size,
                initial_page=c.initial_page,
                header=[self.map_component(h) for h in c.header] or None,
                footer=[self.map_component(f) for f in c.footer] or None,
                pre_search=[self.map_component(p) for p in c.pre_search] or None,
                detail_path=c.detail_path,
                use_button_for_detail=c.use_button_for_detail,
                lazy_column_rendering=c.lazy_column_rendering,
                vaadin_grid_cell_background=c.vaadin_grid_cell_background,
                vaadin_grid_cell_padding=c.vaadin_grid_cell_padding,
                infinite_scrolling=c.infinite_scrolling,
                lazy_loading=c.lazy_loading,
                multiple_row_selection_enabled=c.multiple_row_selection_enabled,
                on_row_selection_changed_action_id=c.on_row_selection_changed_action_id,
                content_height=c.content_height,
                search_on_enter=c.search_on_enter,
                auto_focus_on_search_text=c.auto_focus_on_search_text,
                filters_layout=c.filters_layout or "auto",
                group_by=c.group_by,
                group_actions=[self._form_button(b) for b in c.group_actions],
                row_status_field=c.row_status_field,
                drag_type=c.drag_type,
                rows_selection_enabled=c.rows_selection_enabled,
                **_fluent_listing_shape(c),
            )
            out = self._fluent_client(meta, c)
            out.id = c.id or "crud"
            out.sizing = "fill"
            return out
        if isinstance(c, fluent.Text):
            # Java's Text.container() defaults to "div" when unset, so a fluent Text always carries
            # container:"div" on the wire (a non-empty default the conformance normaliser keeps).
            return self._fluent_client(
                TextMetadata(
                    text=self.T(c.text), container=c.container or "div", size=c.size,
                    no_margins=c.no_margins, variants=list(c.variants) or None,
                    attributes={str(k): str(v) for k, v in c.attributes.items()} if c.attributes else None,
                ),
                c,
            )
        if isinstance(c, fluent.Separator):
            return self._fluent_client(SeparatorMetadata(), c)
        if isinstance(c, fluent.Code):
            return self._fluent_client(CodeMetadata(
                code=c.code or "", language=c.language, file_name=c.file_name, before=c.before,
                line_numbers=c.line_numbers, first_line=c.first_line if c.first_line > 1 else None,
                wrap_lines=c.wrap_lines, line_action_id=c.line_action_id,
                side_by_side=c.side_by_side,
                notes=[
                    CodeNoteRecord(
                        line=n.line, end_line=n.end_line if n.end_line > 0 and n.end_line != n.line else None,
                        side=n.side, content=self.map_component(n.content) if n.content is not None else None,
                    )
                    for n in c.notes
                ] or None,
            ), c)
        if isinstance(c, fluent.Markdown):
            return self._fluent_client(MarkdownMetadata(markdown=c.markdown), c)
        if isinstance(c, fluent.Image):
            return self._fluent_client(ImageMetadata(src=c.src, alt=c.alt), c)
        if isinstance(c, fluent.Badge):
            return self._fluent_client(
                BadgeMetadata(
                    text=c.text, icon_on_left=c.icon_on_left, icon_on_right=c.icon_on_right,
                    # an unset colour is "normal", as Java's Badge.color() answers (and as the
                    # header badges here already send — the page-suppliers corpus case)
                    color=c.color or "normal", primary=c.primary, small=c.small, pill=c.pill,
                ),
                c,
            )
        if isinstance(c, fluent.Avatar):
            return self._fluent_client(
                AvatarMetadata(name=c.name, abbreviation=c.abbreviation, image=c.image), c
            )
        if isinstance(c, fluent.AvatarGroup):
            return self._fluent_client(
                AvatarGroupMetadata(
                    avatars=[
                        AvatarMetadata(name=a.name, abbreviation=a.abbreviation, image=a.image)
                        for a in c.avatars
                    ],
                    max_items_visible=c.max_items_visible,
                ),
                c,
            )
        if isinstance(c, fluent.Chart):
            data = c.chart_data
            return self._fluent_client(
                ChartMetadata(
                    chart_type=c.chart_type,
                    chart_data=None
                    if data is None
                    else ChartDataRecord(
                        labels=list(data.labels),
                        datasets=[
                            ChartDatasetRecord(label=d.label, data=[float(x) for x in d.data])
                            for d in data.datasets
                        ],
                    ),
                    chart_options=c.chart_options,
                    action_id=c.action_id,
                ),
                c,
            )
        if isinstance(c, fluent.Bpmn):
            return self._fluent_client(BpmnMetadata(xml=c.xml), c)
        if isinstance(c, fluent.ProgressBar):
            return self._fluent_client(
                ProgressBarMetadata(
                    value=c.value, min=c.min, max=c.max, indeterminate=c.indeterminate,
                    value_key=c.value_key, text=c.text, theme=c.theme,
                ),
                c,
            )
        if isinstance(c, fluent.CustomComponent):
            return self._fluent_client(
                CustomComponentMetadata(name=c.name, props=held_values.shown(self, dict(c.props))),
                c,
                [self.map_component(child) for child in c.content],
            )
        if isinstance(c, fluent.Anchor):
            return self._fluent_client(AnchorMetadata(text=c.text, url=c.url, target=c.target), c)
        # Federation — a remote Mateu UI mounted as an island inside this page.
        if isinstance(c, fluent.MicroFrontend):
            extra = {
                name: value
                for name, value in (
                    ("server_side_type", c.server_side_type),
                    ("consumed_route", c.consumed_route),
                    ("action_id", c.action_id),
                    ("chrome", c.chrome.value if c.chrome is not None else None),
                )
                if value is not None
            }
            meta = MicroFrontendMetadata(
                base_url=c.base_url, route=c.route, style=c.style,
                css_classes=c.css_classes, app_state=held_values.shown(self, c.app_state), **extra,
            )
            if c.resolved_by_server():
                # resolved by the host while it builds the response (mateu_ui.core.microfrontends)
                from ..microfrontends import ServerResolution, mark_pending

                meta._server = ServerResolution(timeout_ms=c.timeout_ms, degrade_to_client=True)
                mark_pending()
            return self._fluent_client(meta, c)
        if isinstance(c, fluent.ContentSlot):
            return self.map_content_slot(c)
        # A routed model view (e.g. a Wizard) embedded as an INDEPENDENT server-side component:
        # it maps to a ServerSideComponent carrying the view's OWN serverSideType + actions, so its
        # actions (a wizard's step navigation) route back to itself instead of bubbling to the host
        # — what makes a wizard-in-a-drawer navigate (the Guided Process Drawer). Mirrors Java's
        # ComponentToFragmentDtoMapper EmbeddedView branch.
        if isinstance(c, fluent.EmbeddedView):
            return self.map_embedded_view(c.view)
        if isinstance(c, fluent.ModelViewComponent):
            # drawn inline, on no route of its own: its actions bubble to the host
            return self.map_embedded_view(c.model, route="_empty")
        # Overlays — returned from actions; the sync handler emits them as Add fragments.
        if isinstance(c, fluent.Drawer):
            meta = DrawerMetadata(
                id=c.id,
                header_title=c.header_title,
                subtitle=c.subtitle,
                header=self.map_component(c.header) if c.header is not None else None,
                content=self.map_component(c.content) if c.content is not None else None,
                footer=self.map_component(c.footer) if c.footer is not None else None,
                position=c.position.value,
                width=c.width,
                size=c.size.value if c.size is not None else None,
                maximizable=c.maximizable,
                collapsible=c.collapsible,
                layout=c.layout,
                peer_nav=(
                    PeerNav(
                        prev_label=c.peer_nav.prev_label,
                        prev_route=c.peer_nav.prev_route,
                        next_label=c.peer_nav.next_label,
                        next_route=c.peer_nav.next_route,
                    )
                    if c.peer_nav is not None
                    else None
                ),
                no_padding=c.no_padding,
                modeless=c.modeless,
                bound_state_path=bound_overlays.bound_state_path(c.bind),
            )
            if c.bind is not None and c.bind.strip():
                meta = meta.model_copy(update={"footer": self.map_component(
                    bound_overlays.footer(c.footer, self.T)
                )})
            return self._fluent_client(meta, c)
        # Popover: both halves travel in the metadata; the id falls back to Java's "fieldId".
        if isinstance(c, fluent.Popover):
            meta = PopoverMetadata(
                content=self.map_component(c.content) if c.content is not None else None,
                wrapped=self.map_component(c.wrapped) if c.wrapped is not None else None,
                trigger=c.trigger.value,
            )
            return ClientSideComponent(
                metadata=meta,
                id=c.id if c.id and c.id.strip() else "fieldId",
                style=c.style,
                css_classes=c.css_classes,
            )
        if isinstance(c, fluent.Dialog):
            meta = DialogMetadata(
                id=c.id,
                header_title=c.header_title,
                header=self.map_component(c.header) if c.header is not None else None,
                content=self.map_component(c.content) if c.content is not None else None,
                footer=self.map_component(c.footer) if c.footer is not None else None,
                width=c.width,
                height=c.height,
                no_padding=c.no_padding,
                modeless=c.modeless,
                close_button_on_header=c.close_button_on_header,
                draggable=c.draggable,
                resizable=c.resizable,
                top=c.top,
                left=c.left,
                bound_state_path=bound_overlays.bound_state_path(c.bind),
            )
            if c.bind is not None and c.bind.strip():
                meta = meta.model_copy(update={"footer": self.map_component(
                    bound_overlays.footer(c.footer, self.T)
                )})
            return self._fluent_client(meta, c)
        # Generic building blocks ported from Java (M-A5) — same shapes as Java's ElementMapper,
        # TooltipMapper, ConfirmDialogMapper, DetailsMapper, SplitLayoutMapper, BreadcrumbsMapper,
        # IconMapper and NotificationMapper (whose ids default to "fieldId").
        if isinstance(c, fluent.Element):
            return ClientSideComponent(
                metadata=ElementMetadata(
                    name=c.name, attributes=dict(c.attributes or {}), on=dict(c.on or {}),
                    content=c.content, html=c.html,
                ),
                id=_element_id(c), style=c.style, css_classes=c.css_classes,
            )
        if isinstance(c, fluent.Tooltip):
            return ClientSideComponent(
                metadata=TooltipMetadata(
                    text=self.T(c.text) if c.text else c.text,
                    wrapped=self.map_component(c.wrapped) if c.wrapped is not None else None,
                ),
                id=_field_id_or(c.id), style=c.style, css_classes=c.css_classes,
            )
        if isinstance(c, fluent.ConfirmDialog):
            return ClientSideComponent(
                metadata=ConfirmDialogMetadata(
                    header=self.T(c.header) if c.header else c.header,
                    can_cancel=c.can_cancel, can_reject=c.can_reject, reject_text=c.reject_text,
                    # a neutral "OK" when none is declared (Java's ConfirmDialogMapper; was "Save")
                    confirm_text=c.confirm_text if c.confirm_text and c.confirm_text.strip() else "OK",
                    opened_condition=c.opened_condition if c.opened_condition is not None else "true",
                    confirm_action_id=c.confirm_action_id, reject_action_id=c.reject_action_id,
                    cancel_action_id=c.cancel_action_id,
                ),
                id=_field_id_or(c.id),
                children=[self.map_component(c.content)] if c.content is not None else [],
                style=c.style, css_classes=c.css_classes,
            )
        if isinstance(c, fluent.Details):
            return ClientSideComponent(
                metadata=DetailsMetadata(
                    summary=self.map_component(c.summary) if c.summary is not None else None,
                    content=self.map_component(c.content) if c.content is not None else None,
                    opened=c.opened,
                ),
                id=_field_id_or(c.id), style=c.style, css_classes=c.css_classes,
            )
        if isinstance(c, fluent.SplitLayout):
            # both panes always travel, a missing one as an empty Div (Java's SplitLayoutMapper:
            # Children.orEmptySlot) — the splitter keeps its two sides
            return self._fluent_client(
                SplitLayoutMetadata(
                    orientation=getattr(c.orientation, "value", c.orientation),
                    variant=getattr(c.variant, "value", c.variant),
                    full_width=c.full_width, master_width=c.master_width, master_label=c.master_label,
                ), c, [self._slot_or_empty(x) for x in (c.master, c.detail)])
        if isinstance(c, fluent.AccordionLayout):
            # Java's AccordionLayoutMapper: the panels travel as children, never in metadata
            return self._fluent_client(
                AccordionLayoutMetadata(variant=getattr(c.variant, "value", c.variant)), c,
                [self.map_component(p) for p in c.panels])
        if isinstance(c, fluent.AccordionPanel):
            return ClientSideComponent(
                metadata=AccordionPanelMetadata(label=self.T(c.label), active=c.active, disabled=c.disabled),
                children=[self._slot_or_empty(c.content)], style=c.style, css_classes=c.css_classes,
            )
        if isinstance(c, fluent.FormSection):
            return ClientSideComponent(
                metadata=FormSectionMetadata(title=self.T(c.title)), id="fieldId",
                children=[self.map_component(x) for x in c.content], style=c.style, css_classes=c.css_classes,
            )
        if isinstance(c, fluent.Div):
            return ClientSideComponent(
                metadata=DivMetadata(content=c.content or None), id="fieldId",
                children=[self.map_component(x) for x in c.children], style=c.style, css_classes=c.css_classes,
            )
        if isinstance(c, fluent.Breadcrumbs):
            return ClientSideComponent(
                metadata=BreadcrumbsMetadata(
                    current_item_text=self.T(c.current_item_text) if c.current_item_text else c.current_item_text,
                    breadcrumbs=[BreadcrumbRecord(text=self.T(b.text) if b.text else b.text, link=b.link)
                                 for b in c.breadcrumbs],
                ),
                id=_field_id_or(c.id), style=c.style, css_classes=c.css_classes,
            )
        if isinstance(c, fluent.Icon):
            return ClientSideComponent(
                metadata=IconMetadata(icon=c.icon), id=_field_id_or(c.id),
                style=c.style, css_classes=c.css_classes,
            )
        if isinstance(c, fluent.Notification):
            return ClientSideComponent(
                metadata=NotificationMetadata(
                    title=self.T(c.title) if c.title else c.title,
                    text=self.T(c.text) if c.text else c.text,
                ),
                id=_field_id_or(c.id), style=c.style, css_classes=c.css_classes,
            )
        more = self.map_more_component(c)
        if more is not None:
            return more
        raise TypeError(f"Unsupported fluent component: {type(c).__name__}")

    def map_embedded_view(self, view, route: str | None = None):
        """A routed model view embedded via :class:`fluent.EmbeddedView`. If the wrapped value is
        already a fluent component, it maps inline; otherwise it is a routed view (e.g. a Wizard)
        turned into an INDEPENDENT ServerSideComponent carrying its OWN serverSideType + actions,
        so its actions dispatch back to itself (Java parity: the EmbeddedView branch of
        ComponentToFragmentDtoMapper)."""
        from mateu_ui.uidl import EditableView, Wizard

        if isinstance(view, fluent.Component):
            return self.map_component(view)
        from ..page_scope import built, sealed

        built(view)
        cls = type(view)
        from .view import HOST_ROUTE

        own = getattr(cls, "__mateu_ui__", None)
        host = HOST_ROUTE.get()
        # a view with no route of its own answers on the host's (Java's consumed route)
        if route is None:
            route = "/" + normalize(own) if own is not None or host is None else host
        # an object a ComponentAdapter renders is drawn BY ITS ADAPTER, as it is as a route or a
        # form field (it used to be reflected field by field — no adapter components or actions)
        adapter = self.adapter_of(view)
        if adapter is not None:
            return self.map_adapted(view, adapter, route)
        if isinstance(view, Wizard):
            # The embedded wizard opens on its first step; its "next"/"back" buttons carry the
            # wizard's own serverSideType so navigation routes back to it.
            return sealed(self, cls, self.map_wizard(cls, view, route, 1), None, route)
        from ..islands import seed_state
        from ..scope_seals import scoped

        seeds = seed_state(view) if scoped(cls) else {}
        if seeds and own is not None and issubclass(cls, EditableView):
            # an editable view a page built: an island of its own, that keeps what the page made it about
            return self.island_of(view, view, "embedded")
        mapped = self.map_view(cls, view, route)
        from mateu_ui.dtos import ServerSideComponent

        from .. import page_scope

        # its page gives it an empty parent: it says so, or the list would be one of its own
        orphan = own is not None and not issubclass(cls, EditableView) and page_scope.no_parent(view, cls, seeds)
        if (seeds or orphan) and isinstance(mapped, ServerSideComponent):
            # a list a page built (in a dialog, a composed page) keeps what the page made it about: it
            # travels, sealed, in the list's own state — as a list in a tab has it
            from .. import scope_seals
            from ..islands import EMBEDDED_MARKER

            seal = scope_seals.issue(self, cls, f"{cls.__name__}.embedded", seeds, subresource=False, host=view)
            mapped = mapped.model_copy(update={"initial_data": {
                **(mapped.initial_data or {}),
                **{k: v for k, v in seeds.items() if k not in self.unreadable(cls)}, EMBEDDED_MARKER: True,
                **({scope_seals.SEAL_MARKER: seal} if seal else {}),
            }})
        # an island is a block of the host page, not a page: the automatic breadcrumb trail would
        # trace the HOST's menu and address above it (a trail the view DECLARES is still drawn) —
        # Java's EmbeddedView branch; a composed (tree-supplier) view gets no page of its own there
        from mateu_ui.uidl import ComponentTreeSupplier
        from ..page_breadcrumbs import breadcrumbs_off

        if not isinstance(view, ComponentTreeSupplier):
            breadcrumbs_off(mapped, deep=False)
        # what a page of its own carries in its fragment's data (a lookup's label…) travels WITH
        # the island, which has no fragment of its own (Java's islandData)
        island_data = getattr(self, "island_data", None)
        data = island_data(view) if callable(island_data) else None
        if data:
            mapped = mapped.model_copy(update={"data": data})
        return sealed(self, cls, mapped, None, route)

    def _comment(self, cm) -> CommentRecord:
        return CommentRecord(
            id=cm.id,
            author=cm.author,
            avatar=cm.avatar,
            text=cm.text,
            timestamp=cm.timestamp,
            replies=[self._comment(r) for r in cm.replies],
        )

    def _org_node(self, n) -> OrgNodeRecord:
        return OrgNodeRecord(
            id=n.id,
            title=n.title,
            subtitle=n.subtitle,
            avatar=n.avatar,
            color=n.color,
            action_id=n.action_id,
            children=[self._org_node(child) for child in n.children],
        )

    def _content_button(self, c, in_group: bool = False) -> ButtonMetadata:
        """A content button (Java's ButtonMapper). A group (``buttons``) carries them as children:
        with no action of its own a dropdown (its label only), else a SPLIT button — the primary
        itself with ``split`` (Java's ButtonMapper.groupToDto). A group's buttons, like Java's,
        are "normal"-coloured when they declare no colour."""
        children = [self._content_button(m, True) for m in c.buttons] if c.buttons else None
        if children is not None and not c.action_id:
            return ButtonMetadata(label=self.T(c.label), action_id="", children=children, **action_extras(c))
        grouped = in_group or children is not None
        return ButtonMetadata(
            label=self.T(c.label), action_id=c.action_id, disabled=c.disabled,
            button_style=c.button_style, parameters=held_values.shown(self, c.parameters), route=c.route,
            color=(c.color or "normal") if grouped else c.color,
            children=children, split=children is not None, **action_extras(c),
        )

    def _form_button(self, b) -> Button:
        # Java's FormMapper.mapToButtonDto: the resolved action id (declared, else derived from
        # the label), the style/colour a well-known id implies, the route of a RouteLink button;
        # a group (``buttons``) carries them as children — a dropdown, or a SPLIT button when it
        # has an action of its own
        members = getattr(b, "buttons", ()) or ()
        if members and not b.action_id:
            return Button(label=self.T(b.label), action_id="", children=[self._form_button(m) for m in members],
                          **action_extras(b))
        if members:
            return self._form_button(dataclasses.replace(b, buttons=())).model_copy(
                update={"children": [self._form_button(m) for m in members], "split": True})
        # an INERT YAML button (no actionId, no actionable) carries no action id (yaml_preview's
        # InertButton, Java's YamlUidlMapperFactory.InertButton)
        action_id = "" if getattr(b, "inert", False) else (b.action_id or camelcasize(b.label) or "")
        style = b.button_style
        if style is None and action_id in ("save", "create"):
            style = "primary"
        elif style is None and (
            action_id.startswith("cancel") or action_id in ("back", "backToList")
        ):
            style = "tertiary"
        color = getattr(b, "color", None)
        if color in (None, "normal", "none"):
            deleting = action_id in ("delete", "delete-edit") or action_id.startswith("delete-")
            color = "error" if deleting else None
        return Button(
            label=self.T(b.label), action_id=action_id, disabled=b.disabled,
            button_style=style, color=color, route=getattr(b, "route", None), **action_extras(b),
        )

    def _form_header(self, c) -> FormMetadata:
        """A fluent Form's header as the "Form" wire metadata — the same field names a reflected
        page carries on PageMetadata (mirrors Java's FormMapper). An element the form does not
        declare stays None / empty."""

        button = self._form_button

        switcher = None
        sw = c.record_switcher
        if sw is not None:
            sw_type = getattr(sw.type, "value", sw.type) or "object"
            switcher = RecordSwitcherRecord(
                options=[self.readable_option(self._switcher_option(o)) for o in sw.options],
                value=None if sw.value is None else str(sw.value),
                type=str(sw_type),
                label=self._opt_t(sw.label),
                searchable=bool(sw.searchable),
                disabled=bool(sw.disabled),
                action_id=getattr(sw, "action_id", None) or RecordSwitcherSupplier.ACTION_ID,
                options_source=_wire_source(getattr(sw, "options_source", None)),
                route=getattr(sw, "route", None),
            )
        peer = c.peer_nav
        owns_header = page_templates.owns_header(c)
        return FormMetadata(
            title=self._opt_t(c.title),
            subtitle=self._opt_t(c.subtitle),
            no_header=c.no_header or owns_header,
            toolbar=[] if owns_header else [button(b) for b in c.toolbar],
            buttons=[button(b) for b in c.buttons],
            overline=self._opt_t(c.overline),
            title_placeholder=self._opt_t(c.title_placeholder),
            timestamp=self._opt_t(c.timestamp),
            badges=[
                Badge(text=self.T(b.label or ""), color=b.color or "normal", pill=False)
                for b in c.badges
            ],
            kpis=[Kpi(title=self.T(k.label or ""), text=k.value or "") for k in c.kpis],
            banners=[
                Banner(
                    theme=str(getattr(b.theme, "value", b.theme)).upper(),
                    title=self._opt_t(b.title),
                    description=self._opt_t(b.description),
                    has_icon=False,
                    has_close_button=bool(b.closeable),
                    timeout_seconds=int(b.timeout_seconds or 0),
                )
                for b in c.banners
            ],
            # sorted() is stable: equal orders keep their declaration order
            fabs=[
                Fab(
                    id=f.action_id,
                    icon=f.icon or "",
                    action_id=f.action_id,
                    label=self._opt_t(f.label),
                    order=f.order,
                    button_style=f.button_style or "primary",
                )
                for f in sorted(c.fabs, key=lambda f: f.order)
            ],
            peer_nav=None
            if peer is None
            else PeerNav(
                prev_label=peer.prev_label,
                prev_route=peer.prev_route,
                next_label=peer.next_label,
                next_route=peer.next_route,
            ),
            switcher=switcher,
            template=page_templates.record_of(c.template, c.title),
            header=[self.map_component(x) for x in getattr(c, "header", ())],
            footer=[self.map_component(x) for x in getattr(c, "footer", ())],
            avatar=self._form_avatar(getattr(c, "avatar", None)),
        )

    def _form_avatar(self, avatar):
        """The header avatar, drawn 4rem square (Java's FormMapper: addStyle)."""
        if avatar is None:
            return None
        out = self.map_component(avatar)
        return out.model_copy(update={"style": (out.style or "") + ";width: 4rem;height: 4rem;"})

    @staticmethod
    def _fluent_rest_source(source) -> "RestDataSource | None":
        """A uidl :class:`~mateu_ui.uidl.rest_sources.RestDataSource` (or None) on the wire."""
        if source is None:
            return None
        return RestDataSource(
            ref=source.ref or None,
            url=source.url or None,
            method=source.method if source.url else None,
            headers=dict(source.headers) if source.headers else None,
            body=source.body or None,
            items_path=source.items_path or None,
            value_path=source.value_path if source.url else None,
            label_path=source.label_path if source.url else None,
            proxy=bool(source.proxy),
        )

    def map_content_slot(self, slot) -> ClientSideComponent:
        """A content slot: a micro frontend the server resolves against the content remote, at the
        route its key names (both filled in by the resolver), painting its fallback — or nothing —
        when there is no content (Java's ``MicroFrontendMapper.mapContentSlotToDto``)."""
        from ..microfrontends import ServerResolution, mark_pending, slot_component_id

        id_ = slot_component_id(slot.key)
        fallback = None
        if slot.fallback is not None and slot.fallback.strip():
            fallback = ClientSideComponent(
                metadata=TextMetadata(text=slot.fallback, container="div"),
                id=id_, children=[], style=slot.style, css_classes=slot.css_classes,
            )
        # what the renderers send for a root load (Java: MicroFrontendMapper): a slot degraded to the
        # client must load too
        meta = MicroFrontendMetadata(base_url="", consumed_route="_empty", style=slot.style,
                                     css_classes=slot.css_classes)
        meta._server = ServerResolution(
            timeout_ms=slot.timeout_ms if slot.timeout_ms and slot.timeout_ms > 0 else None,
            slot_key=slot.key,
            fallback=fallback,
            degrade_to_client=bool(slot.degrade_to_client),
        )
        mark_pending()
        return ClientSideComponent(
            metadata=meta, id=id_, children=[], style=slot.style, css_classes=slot.css_classes,
        )

    def _slot_or_empty(self, x) -> ClientSideComponent:
        """A slot that always travels: its component, or an empty Div (Java's Children.orEmptySlot)."""
        return self.map_component(x) if x is not None else ClientSideComponent(metadata=DivMetadata(), id="fieldId")

    def _fluent_client(self, meta, c, children=None) -> ClientSideComponent:
        return ClientSideComponent(
            metadata=meta,
            id=c.id,
            children=children or [],
            style=c.style,
            css_classes=c.css_classes,
        )

    #: The icon of a fact's action button when the fact names none: a pencil (Java:
    #: EntityHeaderMapper.DEFAULT_FACT_ACTION_ICON).
    DEFAULT_FACT_ACTION_ICON = "vaadin:pencil"

    def _fact_record(self, f) -> FactRecord:
        """A fact on the wire (Java: EntityHeaderMapper.mapFact): display-only = label + value;
        with an action id, its button — icon defaulting to a pencil, parameters only when any."""
        action_id = f.action_id if f.action_id and f.action_id.strip() else None
        if action_id is None:
            return FactRecord(label=f.label, value=f.value)
        return FactRecord(
            label=f.label,
            value=f.value,
            action_id=action_id,
            icon=f.icon if f.icon and f.icon.strip() else self.DEFAULT_FACT_ACTION_ICON,
            action_label=f.action_label,
            parameters=dict(f.parameters) if f.parameters else None,
        )

    def collect_action_ids(self, c) -> list[str]:
        """Action ids referenced anywhere in a fluent tree (for the component's actions list):
        every ``action_id`` / ``*_action_id`` string, in tree order — generic, like Java's
        TreeActionHarvester, so a new component that names an action needs no case here. Nested
        server-side islands advertise their own actions and are not walked."""
        out: list[str] = []
        seen: set[int] = set()

        def names_of(node):
            if dataclasses.is_dataclass(node):
                # the wire carries a component's own members (metadata) before its children, and
                # Java's TreeActionHarvester walks the wire: a Form's toolbar before its content
                names = [f.name for f in dataclasses.fields(node)]
                return [n for n in names if n != "content"] + [n for n in names if n == "content"]
            model_fields = getattr(type(node), "model_fields", None)
            if isinstance(model_fields, dict):
                return list(model_fields)
            return []

        def walk(node, depth=0):
            if node is None or depth > 64 or isinstance(node, (str, bytes, int, float, bool)):
                return
            if id(node) in seen:
                return
            seen.add(id(node))
            if isinstance(node, (list, tuple)):
                for item in node:
                    walk(item, depth + 1)
                return
            if isinstance(node, dict):
                for v in node.values():
                    walk(v, depth + 1)
                return
            if type(node).__name__ == "ServerSideComponent":
                return
            # an Element's `on` maps a DOM event to an action id of the view, like an action_id
            if type(node).__name__ == "Element" and isinstance(getattr(node, "on", None), dict):
                out.extend(v for v in node.on.values() if isinstance(v, str) and v)
            package = ".".join((getattr(type(node), "__module__", "") or "").split(".")[:2])
            if package not in {"mateu_ui.uidl", "mateu_ui.dtos", "mateu_ui.core"}:
                return
            for name in names_of(node):
                v = getattr(node, name, None)
                if isinstance(v, str):
                    if v and (name == "action_id" or name.endswith("_action_id")):
                        out.append(v)
                else:
                    walk(v, depth + 1)

        walk(c)
        return list(dict.fromkeys(out))


def _column_alignment(col) -> str | None:
    """A column's alignment: the declared one, else numbers (and money) at the end and booleans
    centred (Java's GridColumnMapper.getAlignment)."""
    if col.align:
        return col.align
    if col.data_type in ("integer", "number", "money") or col.stereotype == "money":
        return "end"
    if col.data_type == "bool":
        return "center"
    return None


def _with_flex_grows(children: list, flex_grows) -> list:
    """Each child's style followed by its ``flex-grow`` (Java's HorizontalLayoutMapper.applyFlowGrows)."""
    for i, grow in enumerate(flex_grows or ()):
        if i < len(children):
            children[i] = children[i].model_copy(
                update={"style": (children[i].style or "") + f"flex-grow: {grow};"})
    return children


def _option(o, text=str) -> Option:
    """A fluent option — a ``(value, label)`` pair or an :class:`OptionItem` — on the wire. The
    value keeps its type (Java's OptionDto.value is an Object): a pair's is stringified, as the
    code API always did."""
    if isinstance(o, fluent.OptionItem):
        return Option(
            value=o.value, label=o.label, description=o.description, image=o.image,
            image_style=o.image_style, icon=o.icon, children=[_option(x, text) for x in o.children],
        )
    if isinstance(o, Option):
        return o
    if not isinstance(o, (tuple, list)) or len(o) != 2:
        raise TypeError(f"FormField(options=…) takes (value, label) pairs, Option(value, label) or OptionItem, got {o!r}")
    v, label = o
    return Option(value=text(v), label=label if isinstance(label, str) else text(label))


def _fluent_field_attributes(c) -> list:
    """A fluent field's attributes as declared and, on a multilingual field, its languages — the
    declared ones, else the app's (Java's FieldMapper.mapAttributes + MultilingualAttributes)."""
    from mateu_ui.core import multilingual

    attributes = dict(c.attributes or {})
    if c.stereotype == "multilingual":
        declared = [x for x in str(attributes.get("languages") or "").split(",") if x.strip()]
        attributes["languages"] = ",".join(multilingual.current().resolve(declared))
    return [PairRecord(key=str(k), value=None if v is None else str(v)) for k, v in attributes.items()]


def _field_id_or(component_id: str | None) -> str:
    """The wire id of a component Java ids as "fieldId" unless it carries its own."""
    return component_id if component_id and component_id.strip() else "fieldId"


def _element_id(element) -> str:
    """An Element's wire id: its own ``id`` attribute, else a stable hash of its definition, so
    two elements on one page never hydrate into the same container and an element keeps its
    container across re-renders (mirrors Java's ElementMapper.idOf)."""
    attributes = dict(element.attributes or {})
    own = attributes.get("id")
    if own and own.strip():
        return own

    def ordered(m) -> str:
        return "\x01".join(f"{k}={v}" for k, v in sorted((m or {}).items()))

    definition = "\x00".join([element.name, ordered(attributes), ordered(element.on), element.content or ""])
    # FNV-1a (32 bit) over the UTF-8 bytes: a stable, non-cryptographic fingerprint, the same
    # one the .NET port computes, so both ports give one definition the same id
    h = 0x811C9DC5
    for byte in definition.encode("utf-8"):
        h = ((h ^ byte) * 0x01000193) & 0xFFFFFFFF
    return f"element-{h:08x}"


def _wire_source(source) -> "RestDataSource | None":
    """A switcher's options source on the wire: a wire descriptor passes through; a uidl
    ``RestDataSource`` is copied with its blank members left out (None)."""
    if source is None or isinstance(source, RestDataSource):
        return source
    return RestDataSource(
        ref=getattr(source, "ref", None) or None,
        url=getattr(source, "url", None) or None,
        method=getattr(source, "method", None) or None,
        headers=getattr(source, "headers", None) or None,
        body=getattr(source, "body", None) or None,
        items_path=getattr(source, "items_path", None) or None,
        value_path=getattr(source, "value_path", None) or None,
        label_path=getattr(source, "label_path", None) or None,
        proxy=bool(getattr(source, "proxy", False)),
    )


def _merge_text(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        # Java's toString of a Boolean
        return "true" if value else "false"
    return str(value).strip()


def _record_merge_metadata(c) -> RecordMergeMetadata:
    """A fluent RecordMerge on the wire — the same rules as Java's RecordMergeMapper: one value per
    record per row (padded/cut), ``differs`` when the trimmed texts are not all equal (None = ""),
    the pick to begin with = the declared one, else the first record with a value."""
    from mateu_ui.core.naming import humanize_constant

    records = list(c.records)
    ids = [r.id if r.id is not None else f"record{i}" for i, r in enumerate(records)]
    record_dtos = [
        MergeRecordRecord(
            id=ids[i],
            label=r.label if r.label and r.label.strip() else f"Record {i + 1}",
            caption=r.caption,
        )
        for i, r in enumerate(records)
    ]
    fields = []
    for f in c.fields:
        values = [f.values[i] if i < len(f.values) else None for i in range(len(ids))]
        texts = [_merge_text(v) for v in values]
        differs = len(set(texts)) > 1
        chosen = f.chosen
        if chosen is None or chosen not in ids:
            chosen = ids[0] if ids else None
            for i, t in enumerate(texts):
                if t:
                    chosen = ids[i]
                    break
        fields.append(
            MergeFieldRecord(
                field_id=f.field_id,
                label=f.label if f.label and f.label.strip() else humanize_constant(f.field_id or ""),
                values=values,
                chosen=chosen,
                editable=f.editable,
                differs=differs,
            )
        )
    return RecordMergeMetadata(
        title=c.title,
        records=record_dtos,
        fields=fields,
        merge_action_id=c.merge_action_id,
        merge_label=c.merge_label if c.merge_label and c.merge_label.strip() else "Merge",
        parameters=c.parameters,
        differences_only=c.differences_only,
    )


#: The fluent listing's grid presentation flags, carried to CrudMetadata as they are.
_LISTING_FLAGS = ("row_stripes", "column_borders", "wrap_cell_content", "no_border", "no_row_border", "all_rows_visible", "column_reordering_allowed")


# ── MatrixGrid (Java's MatrixGridMapper: the same defaults, padding and blanks) ──────────────────


def _blank_to_null(value):
    return None if value is None or not str(value).strip() else value


def _enum_name(value):
    return getattr(value, "value", value)


def _matrix_editor(editor):
    if editor is None:
        return None
    kind = editor.type if editor.type and str(editor.type).strip() else "text"
    return MatrixEditorRecord(type=kind, min=editor.min, max=editor.max, step=editor.step)


def _matrix_columns(columns):
    return [
        MatrixColumnRecord(
            id=col.id, label=col.label, group=col.group, tone=col.tone, past=col.past,
            editor=_matrix_editor(col.editor),
        )
        for col in (columns or ()) if col is not None
    ]


def _matrix_layers(layers) -> list:
    """The layers with an id, in declaration order (a repeated id keeps its first declaration)."""
    out, seen = [], set()
    for layer in layers or ():
        if layer is None or not layer.id or not str(layer.id).strip() or layer.id in seen:
            continue
        seen.add(layer.id)
        out.append(MatrixLayerRecord(
            id=layer.id,
            label=layer.label if layer.label and str(layer.label).strip() else layer.id,
            editable=layer.editable,
            hidden=layer.hidden,
            editor=_matrix_editor(layer.editor),
        ))
    return out


def _matrix_values(values, layer_ids):
    # only the layers the grid DECLARES: a page leaves one out for who may not see it
    out = {str(k): str(v) for k, v in (values or {}).items() if v is not None and str(k) in layer_ids}
    return out or None


def _matrix_row(row, n_cols, layer_ids=()):
    # one cell per column, always: a short row is padded with blanks, a long one cut
    cells = []
    for i in range(n_cols):
        cell = row.cells[i] if i < len(row.cells) else None
        if cell is None:
            cells.append(MatrixCellRecord(value="", tone=None, link=False))
        else:
            values = _matrix_values(cell.values, layer_ids)
            value = "" if cell.value is None else cell.value
            # in a layered grid a blank value travels as the first layer's (for clients that know no layers)
            if value == "" and layer_ids and values and layer_ids[0] in values:
                value = values[layer_ids[0]]
            cells.append(MatrixCellRecord(
                value=value,
                tone=cell.tone,
                link=cell.link,
                mark=_blank_to_null(cell.mark),
                icon=_blank_to_null(cell.icon),
                tooltip=_blank_to_null(cell.tooltip),
                disabled=cell.disabled,
                past=cell.past,
                values=values,
            ))
    return MatrixRowRecord(
        id=row.id,
        label=row.label,
        cells=cells,
        editable=row.editable,
        emphasis=row.emphasis,
        children=[_matrix_row(child, n_cols, layer_ids) for child in (row.children or ()) if child is not None],
        collapsed=row.collapsed,
        editor=_matrix_editor(row.editor),
        attributes={
            str(k): v for k, v in (row.attributes or {}).items() if k is not None and v is not None
        },
    )


def _matrix_grid_metadata(c) -> MatrixGridMetadata:
    columns = _matrix_columns(c.columns)
    n_cols = len(columns)
    selection = _enum_name(c.selection)
    edit_mode = _enum_name(c.edit_mode)
    layers = _matrix_layers(c.layers)
    layer_ids = [layer.id for layer in layers or ()]
    return MatrixGridMetadata(
        row_header_label=c.row_header_label,
        columns=columns,
        sections=[
            MatrixSectionRecord(
                id=sec.id if sec.id and sec.id.strip() else f"section{i}",
                title=sec.title,
                collapsed=sec.collapsed,
                rows=[_matrix_row(r, n_cols, layer_ids) for r in sec.rows if r is not None],
                header=_blank_to_null(sec.header),
            )
            for i, sec in enumerate(c.sections)
        ],
        cell_action_id=c.cell_action_id,
        edit_action_id=c.edit_action_id,
        # the defaults travel as absent: "absent == default" (none / immediate)
        selection=None if selection in (None, "none") else selection,
        selection_actions=[
            MatrixSelectionActionRecord(
                action_id=a.action_id,
                label=a.label,
                icon=a.icon,
                parameters=dict(a.parameters) if a.parameters else None,
                group=_blank_to_null(a.group),
                confirmation=None if a.confirmation is None else ConfirmationTextsRecord(
                    title=a.confirmation.title,
                    message=a.confirmation.message,
                    confirmation_text=a.confirmation.confirmation_text,
                    denial_text=a.confirmation.denial_text,
                ),
            )
            for a in c.selection_actions if a is not None
        ],
        selection_action_id=_blank_to_null(c.selection_action_id),
        edit_mode=None if edit_mode in (None, "immediate") else edit_mode,
        tone_rules=[
            MatrixToneRuleRecord(when=r.when, tone=r.tone)
            for r in c.tone_rules if r is not None and r.when and r.when.strip()
        ],
        legend=[
            MatrixLegendItemRecord(
                label=item.label, tone=item.tone,
                kind="fill" if item.kind is None else _enum_name(item.kind),
            )
            for item in c.legend if item is not None
        ],
        row_filter=c.row_filter,
        attribute_columns=_matrix_columns(c.attribute_columns),
        add_column_action_id=_blank_to_null(c.add_column_action_id),
        add_column_label=_blank_to_null(c.add_column_label),
        layers=layers,
        window_action_id=_blank_to_null(c.window_action_id),
        window_start=_blank_to_null(c.window_start),
        window_label=_blank_to_null(c.window_label),
    )

def _rule_pairs(rules) -> list:
    return [(r[0], r[1]) if isinstance(r, (tuple, list))
            else (r.get("expression") or r.get("expr"), r.get("tone")) if isinstance(r, dict)
            else (getattr(r, "expression", None) or getattr(r, "expr", None), getattr(r, "tone", None))
            for r in (rules or ())]


def _fluent_column_shape(col) -> dict:
    """A fluent listing column's icons by value and tone rules on the wire (Java's
    GridColumnMapper, 3.0.23): absent when unset, blank tone/label/rules dropped."""
    from mateu_ui.dtos.records import IconSpec

    from .crud import _blank_to_none, tone_rules

    out: dict = {}
    icons = {}
    for value, spec in (getattr(col, "icons", None) or {}).items():
        if isinstance(spec, dict):
            icon, tone, label = spec.get("icon"), spec.get("tone"), spec.get("label")
        else:
            icon, tone, label = getattr(spec, "icon", None), getattr(spec, "tone", None), getattr(spec, "label", None)
        if _blank_to_none(icon) is None:
            continue
        icons[str(value)] = IconSpec(icon=str(icon), tone=_blank_to_none(tone), label=_blank_to_none(label))
    if icons:
        out["icons"] = icons
    rules = tone_rules(_rule_pairs(getattr(col, "tone_when", ())))
    if rules:
        out["tone_when"] = rules
    return out


def _fluent_listing_shape(c) -> dict:
    """A fluent Crudl's tone rules, span grouping and summary position on the wire (Java's
    CrudlMapper, 3.0.23): absent when unset; a span carries its columns, else the group column."""
    from .crud import tone_rules

    out: dict = {}
    rules = tone_rules(_rule_pairs(c.row_tone_when))
    if rules:
        out["row_tone_when"] = rules
    if str(c.group_display or "").lower() == "span":
        out["group_display"] = "span"
        out["group_columns"] = list(c.group_columns) or ([c.group_by] if c.group_by else [])
    if str(c.summary_position or "").lower() == "bottom":
        out["summary_position"] = "bottom"
    return out


def action_extras(b) -> dict:
    """The hierarchical-actions members of a fluent button as the wire DTO takes them."""
    return {
        "section": getattr(b, "section", None),
        "enabled_when": getattr(b, "enabled_when", None),
        "visible_when": getattr(b, "visible_when", None),
        "disabled_reason": getattr(b, "disabled_reason", None),
        "confirm": getattr(b, "confirm", None),
        "separator_before": bool(getattr(b, "separator_before", False)),
        "icon_on_left": getattr(b, "icon_on_left", None),
        "icon_on_right": getattr(b, "icon_on_right", None),
    }
