"""Form layout: sections, tabs, zones, folding and form rows (Java's SectionFormRenderer / FormLayoutBuilder / LayoutInference)."""

from __future__ import annotations

from mateu_ui.uidl.markers import Hidden, Multilingual
from .. import multilingual
from .decorations import tone_of

import re

from datetime import (
    date,
    datetime,
    time,
)
from decimal import Decimal
from enum import Enum

from mateu_ui.dtos import CustomFieldMetadata, ServerSideComponent
from mateu_ui.dtos import (
    FoldoutLayoutMetadata,
    FoldoutPanelInfo,
    AccordionLayoutMetadata,
    AccordionPanelMetadata,
    ButtonMetadata,
    CardMetadata,
    ClientSideComponent,
    ContentLayoutMetadata,
    DivMetadata,
    FormFieldMetadata,
    FormLayoutMetadata,
    FormRowMetadata,
    HorizontalLayoutMetadata,
    ResponsiveGridMetadata,
    SeparatorMetadata,
    TabLayoutMetadata,
    TabMetadata,
    TextMetadata,
    VerticalLayoutMetadata,
)
from mateu_ui.uidl import (
    PanelWidth,
    Version,
    Aside,
    Inline,
    Multiline,
    PlainText,
    Required,
    Section,
    SeparatorBefore,
    Tab,
)

from .. import (
    form_columns_inference,
    labels_aside_inference,
    layout_inference,
)
from ..naming import camel_case, humanize
from .. import nested_forms
from ..reflection import (
    class_flag,
    methods_with,
    view_fields,
)
from ..islands import EMBEDDED_MARKER
from ._base import MixinBase
from ._common import _field_value, _row_cell

# A @folded_layout section column: grows, and wraps below the previous one under 20rem.
FOLDED_COLUMN_STYLE = "flex: 1 1 20rem; min-width: min(20rem, 100%);"


def _has_affordances(section: "Section | None") -> bool:
    return section is not None and bool(
        section.add_action or section.edit_action or section.view_more_action
    )


def section_affordance_ids(cls) -> list[str]:
    """The action ids every ``Section(add_action=, edit_action=, view_more_action=)`` of a view
    dispatches (camelCase of the method names), in declaration order, deduplicated."""
    out: list[str] = []
    try:
        fields = view_fields(cls)
    except Exception:  # noqa: BLE001 - a view whose hints do not resolve has no affordances
        return out
    for f in fields:
        sec = f.marker(Section)
        if sec is None:
            continue
        for name in (sec.add_action, sec.edit_action, sec.view_more_action):
            if name and camel_case(name) not in out:
                out.append(camel_case(name))
    return out


class LayoutMapperMixin(MixinBase):
    # ── Fields & layout ────────────────────────────────────────────────────────
    def wrap_aside(self, cls, instance, content: list) -> list:
        """If the view declares any ``Aside()`` component-holder field, pull those into the aside
        slot of a ContentLayout wrapping the form (main slot) — the Python analogue of Java's
        PageContentBuilder.wrap_aside_if_present. Regions travel as slotted children main-N/aside-N;
        a form with no ``Aside()`` field is returned untouched (the common case, zero overhead)."""
        aside_fields = [f for f in view_fields(cls) if f.has(Aside)]
        if not aside_fields:
            return content
        aside_children = []
        for f in aside_fields:
            value = getattr(instance, f.name, None)
            if callable(value):
                value = value()
            if value is not None:
                aside_children.append(self.map_component(value))
        if not aside_children:
            return content
        marker = aside_fields[0].marker(Aside)
        children = []
        for i, c in enumerate(content):
            c.slot = f"main-{i}"
            children.append(c)
        for i, c in enumerate(aside_children):
            c.slot = f"aside-{i}"
            children.append(c)
        meta = ContentLayoutMetadata(
            asidePosition=marker.position or "end",
            asideWidth=marker.width,
            asideSticky=marker.sticky,
        )
        return [self.client(meta, "content", children)]

    def form_initial_data(self, cls, instance) -> dict:
        """The field values of a form view as one ``{fieldId: value}`` map (Java parity: the values
        ride here and in the fragment state, NOT as a per-field initialValue). Native JSON types are
        kept (int/bool as-is, Decimal → float, dates ISO, enums by name); a grid field yields a list
        of row maps. Every declared data field is seeded, including those hoisted out of the body
        (KPI/Timestamp)."""
        initial_data: dict = {}
        for f in view_fields(cls):
            # A security-hidden field (EyesOnly unauthorized / Audience mismatch) must not reach the
            # wire at all — not even in state. Header-hoisted fields (KPI/Timestamp) still do.
            if not self._permitted(f):
                continue
            row_type = self.grid_row_type(f)
            if row_type is not None:
                # each row as the caller may read it: an EyesOnly cell — or one inside a cell's
                # object — is not sent (GA review 2, Y5)
                initial_data[camel_case(f.name)] = [
                    {
                        camel_case(c.name): _row_cell(self.readable(getattr(item, c.name, None)))
                        for c in view_fields(row_type)
                        if self._permitted(c)
                    }
                    for item in (getattr(instance, f.name, None) or [])
                ]
                continue
            value = getattr(instance, f.name, None)
            if value is not None and nested_forms.is_nested_form_field(f):
                # a nested data object rides as a nested map (the fragment state also repeats it
                # flattened under the prefixed ids — nested_forms.flatten_state)
                initial_data[camel_case(f.name)] = self.form_initial_data(type(value), value)
                continue
            if isinstance(value, dict) and f.has(Multilingual):
                # a multilingual text: language → text (Java leaves an empty one out)
                if value:
                    initial_data[camel_case(f.name)] = multilingual.Texts(
                        {str(k): "" if v is None else str(v) for k, v in value.items()})
                continue
            if value is None or isinstance(
                value, (str, int, float, bool, Decimal, date, datetime, time, Enum)
            ):
                cell = _field_value(value)
                if isinstance(cell, Decimal):
                    cell = float(cell)
                initial_data[camel_case(f.name)] = cell
            elif isinstance(value, (list, tuple, set, frozenset)) and all(
                isinstance(v, (str, int, float, bool, Decimal, date, datetime, Enum)) for v in value
            ):
                # a collection of plain values (tags, a bulleted list, a multi-select) rides as a
                # JSON array, like Java's state serialisation of a List<String>
                cells = [_field_value(v) for v in value]
                initial_data[camel_case(f.name)] = [
                    float(c) if isinstance(c, Decimal) else c for c in cells
                ]
        return initial_data

    def form_cards(self, cls, instance, read_only: bool = False, column_width: str | None = None) -> list:
        # the record shown read-only by a page that asked for it (a crud's view page, an editable
        # view in view mode) — not a class merely declaring read_only: Java's @FoldoutDetail only
        # draws the record views
        record_view = read_only
        read_only = read_only or bool(class_flag(cls, "__mateu_read_only__", False))
        # The optimistic-lock Version() is plumbing, not an input: it rides in the state (the save
        # compares it) but an editable form never shows it — it was an editable number, so a user
        # could type their way past the conflict check (Java's FormFieldFilter.hiddenInEditor).
        fields = [
            f for f in view_fields(cls) if self.visible(f) and (read_only or not f.has(Version))
        ]
        from .. import subresources

        if not any(f.has(Section) for f in fields) and any(
            f.has(Tab) or subresources.is_subresource(f) for f in fields
        ):
            # A tabbed form WITHOUT sections is wrapped in the same outlined section Card as a plain section (the
            # TabLayout nests under Div → VerticalLayout → TabLayout).
            return [self._section_card_wrapper(*self.tabbed_body(cls, fields, instance, read_only))]

        # Group the declared fields into sections (title None = synthetic/unnamed section).
        sections: list[tuple[str | None, list]] = []
        section_zones: list[str] = []
        section_markers: list[Section | None] = []
        current: str | None = None
        current_zone = ""
        current_marker: Section | None = None
        for f in fields:
            # A new section starts when the Section declaration actually changes — comparing
            # EVERY attribute (frozen dataclass equality), not just the caption: two consecutive
            # untitled sections pointing at different zones (or with different property_list/
            # frameless flags) are distinct sections.
            sec = f.marker(Section)
            starts_new = not sections or (
                sec is not None and (current_marker is None or sec != current_marker)
            )
            if sec is not None:
                current = sec.caption
                current_zone = sec.zone
                current_marker = sec
            if starts_new:
                sections.append((current, []))
                section_zones.append(current_zone)
                section_markers.append(current_marker)
            sections[-1][1].append(f)

        # @form_layout on the class: the form's column count and where the field labels sit
        # (an explicit labels_aside=ASIDE|TOP wins; AUTO infers it from the form's shape).
        # Undeclared, the count is inferred from the form's size: 1 column up to 6 visible
        # fields, 2 from 7 on (form_columns_inference — Java's PageFormBuilder.getFormColumns).
        max_columns = form_columns_inference.form_columns(cls)
        aside = labels_aside_inference.labels_aside(fields, max_columns, cls)

        # @zones columns on the class: sections lay out side by side (zones win over inference).
        declared_zones = getattr(cls, "__mateu_zones__", None)
        if declared_zones and len(sections) > 1:
            return [self.build_zones(
                declared_zones, sections, section_zones, section_markers, instance, read_only,
                cls)]

        # @foldout_detail: the read-only view of the record as an overview plus one foldout panel
        # per remaining section (zones win; editing and creating keep the regular form) — Java's
        # SectionFormRenderer → FoldoutDetailRenderer
        foldout = getattr(cls, "__mateu_foldout_detail__", None)
        if foldout is not None and record_view and len(sections) > 1:
            drawn = self.foldout_detail(foldout, sections, section_markers, instance, max_columns)
            if drawn is not None:
                return [drawn]

        # @folded_layout: the section cards side by side in one horizontal row (zones win). The
        # row wraps and each column has a basis and a floor, so at phone width the sections stack
        # instead of the second one being cut off at the screen edge (mirrors Java's
        # FOLDED_COLUMN_STYLE).
        if class_flag(cls, "__mateu_folded_layout__", False) and len(sections) > 1:
            return [ClientSideComponent(
                metadata=HorizontalLayoutMetadata(spacing=True, wrap=True),
                children=[
                    ClientSideComponent(
                        metadata=DivMetadata(),
                        children=[self.section_card(
                            t, self.map_fields(fs, instance, read_only),
                            labels_aside=aside, max_columns=max_columns, titled=True,
                            triggers=self.inline_triggers(fs, instance),
                        )],
                        style=FOLDED_COLUMN_STYLE,
                    )
                    for t, fs in sections
                ],
            )]

        if self.prefer_tabs(cls, sections, read_only):
            return [self.tabs_from_sections(sections, instance, read_only, max_columns)]

        plan = self.fold_plan(cls, sections, read_only)
        if plan is not None:
            return [self.folded_card(plan[0], plan[1], instance, read_only, max_columns)]

        # Several stacked sections carry their titles (each an <h3> inside its Card) and sit in a
        # full-width VerticalLayout; a single section is untitled (Java parity).
        titled = len(sections) > 1
        cards = [
            self.section_card(
                t, self.map_fields(fs, instance, read_only), section_markers[i],
                # a Tab inside a Section groups the fields of THAT section only (Java's
                # SectionFormRenderer → FormLayoutBuilder per section)
                body=self._tabbed_section_body(cls, fs, instance, read_only),
                labels_aside=aside,
                # Section(columns=N): any explicit N >= 1 wins over the form's count (Java's
                # SectionFormRenderer.sectionColumns)
                max_columns=_section_columns(section_markers[i], max_columns),
                titled=titled,
                column_width=column_width,
                # a multi-section form shows its inline nested objects' toolbar / buttons on the
                # section (Java's SectionFormRenderer.renderSections); a single section does not
                triggers=self.inline_triggers(fs, instance) if titled else None,
            )
            for i, (t, fs) in enumerate(sections)
        ]
        if titled:
            return [ClientSideComponent(
                metadata=VerticalLayoutMetadata(spacing=True),
                children=cards,
                style="width: 100%;",
            )]
        return cards

    def foldout_detail(self, foldout, sections, section_markers, instance, max_columns: int):
        """``@foldout_detail``: the record as a FoldoutLayout — the overview (the sections it names,
        else the first one with something to show, each a property list headed by its title when
        there are several) plus one panel per remaining section with content. Empty fields and the
        sections they leave empty are left out. None when no section has content (the caller draws
        the regular form). Mirrors Java's FoldoutDetailRenderer."""
        overview_titles, folded, orientation = foldout
        shown: list[tuple[int, str | None, list]] = []
        for i, (title, fields) in enumerate(sections):
            kept = [f for f in fields if not _foldout_empty(f, instance)]
            if kept:
                shown.append((i, title, kept))
        if not shown:
            return None
        if overview_titles:
            overview = [s for t in overview_titles for s in shown if s[1] == t]
        else:
            overview = [shown[0]]
        overview_children: list = []
        for _, title, fields in overview:
            if len(overview) > 1 and title and title.strip():
                overview_children.append(ClientSideComponent(
                    metadata=TextMetadata(text=self.T(title), container="h5"),
                    style="margin: 0.5rem 0 0 0;",
                ))
            overview_children.append(ClientSideComponent(
                metadata=VerticalLayoutMetadata(),
                children=[ClientSideComponent(
                    metadata=VerticalLayoutMetadata(horizontal_alignment="STRETCH"),
                    children=[self._as_property_row(f)
                              for f in self.map_fields(fields, instance, True)],
                    style="width: 100%;",
                )],
                style="width: 100%;",
            ))
        overview_ids = {s[0] for s in overview}
        children = [_slotted(_single_or_stack(overview_children), "overview")]
        infos: list = []
        for i, title, fields in shown:
            if i in overview_ids:
                continue
            toolbar, footer = self.inline_triggers(fields, instance)
            body = ClientSideComponent(
                metadata=VerticalLayoutMetadata(),
                children=[self.client(
                    FormLayoutMetadata(max_columns=max_columns),
                    None,
                    self.form_rows(self.map_fields(fields, instance, True), max_columns),
                )],
                style="width: 100%;",
            )
            content = [
                *([_right_row(toolbar)] if toolbar else []),
                body,
                *([_right_row(footer)] if footer else []),
            ]
            children.append(_slotted(_single_or_stack(content), f"panel-{len(infos)}"))
            infos.append(FoldoutPanelInfo(
                title=self.T(title) if title else title,
                open=title not in folded,
                width=_panel_width(section_markers[i], fields),
            ))
        return ClientSideComponent(
            metadata=FoldoutLayoutMetadata(panels=infos, orientation=orientation),
            id="_foldout",
            children=children,
        )

    def _tabbed_section_body(self, cls, fields, instance, read_only: bool):
        """The body of a section whose fields carry Tab markers: the section's own untabbed fields
        and tab strip (``tabbed_body`` over the section's fields), or None for a plain section."""
        from .. import subresources

        if not any(f.has(Tab) or subresources.is_subresource(f) for f in fields):
            return None
        parts = self.tabbed_body(cls, fields, instance, read_only)
        if len(parts) == 1:
            return parts[0]
        return ClientSideComponent(
            metadata=VerticalLayoutMetadata(), children=parts, style="width: 100%;"
        )

    def tabbed_body(self, cls, fields, instance, read_only: bool) -> list[ClientSideComponent]:
        """A tabbed form's body: the fields declared BEFORE the first Tab in a form layout of
        their own above the tab strip, then the tabs — with every ``Subresource()`` field moved
        into the tab it names (Java's FormTabArranger noTabFields + Subresources.place +
        FormLayoutBuilder)."""
        from .. import subresources

        movable = [f for f in fields if subresources.is_subresource(f) and f.marker(Tab) is None]
        rest = [f for f in fields if f not in movable]
        first = next((i for i, f in enumerate(rest) if f.marker(Tab) is not None), len(rest))
        untabbed, tabbed = rest[:first], rest[first:]
        groups = self.tab_groups(tabbed)
        subresources.place(groups, movable)
        out: list[ClientSideComponent] = []
        if untabbed:
            max_columns = form_columns_inference.form_columns(cls)
            out.append(self.client(
                FormLayoutMetadata(max_columns=max_columns),
                None,
                self.form_rows(self.map_fields(untabbed, instance, read_only), max_columns),
            ))
        if groups:
            out.append(self.tab_layout(cls, groups, instance, read_only))
        return out

    @staticmethod
    def tab_groups(fields) -> list[dict]:
        """Consecutive fields sharing a Tab name, as ``{name, open, key, show, shortcut, fields}``
        groups."""
        groups: list[dict] = []
        current = "Tab"
        for f in fields:
            tb = f.marker(Tab)
            if tb is not None:
                current = tb.name
            if not groups or groups[-1]["name"] != current:
                # The field that opens a group carries its Tab.open flag (mirrors the Java
                # pair.first().open() rule); fields before any Tab fall into the default group.
                groups.append({
                    "name": current,
                    "open": tb.open if tb is not None else False,
                    "key": tb.key if tb is not None else None,
                    "show": tb.show if tb is not None else None,
                    "shortcut": tb.shortcut if tb is not None else "",
                    "lazy": tb is not None and str(getattr(tb, "load", "EAGER")).upper().endswith("ON_OPEN"),
                    "fields": [],
                })
            groups[-1]["fields"].append(f)
        return groups

    def tab_layout(self, cls, groups, instance, read_only: bool) -> ClientSideComponent:
        from .. import routed_tabs, subresources

        if groups and not isinstance(groups[0], dict):
            groups = self.tab_groups(groups)
        # a tab whose `show` flag is off is not offered at all, its fields with it (Java's
        # FormLayoutBuilder + FeatureFlagGate)
        groups = [g for g in groups if routed_tabs.shows(g["show"])]
        # the tab the URL names (its key after the keys of the tabs holding this form) is open
        routed_key = routed_tabs.routed_tab_key([g["key"] for g in groups])
        # A tab is marked active ONLY when it declares @Tab(open=True); the renderer defaults to
        # the first tab otherwise, so Java does not emit active on the default-selected tab.
        comps = []
        max_columns = form_columns_inference.form_columns(cls)
        for g in groups:
            label = self.T(g["name"])
            count = sum(1 for f in g["fields"] if subresources.is_subresource(f))
            mapped = []
            lazy = bool(g.get("lazy"))
            levels = []
            # the strips inside this tab name it as their ancestor (a nested tab path in the URL)
            with routed_tabs.within_tab(g["key"]):
                for f in g["fields"]:
                    if lazy and self.is_lazy_level(f):
                        # a lazy tab's level: an island loaded when the tab is shown (design A5)
                        levels.append(self.map_lazy_level(f, instance))
                    elif subresources.is_subresource(f) or subresources.is_orchestrator(f.type):
                        # a sub-listing: an island in the tab (Java's EmbeddedOrchestratorFieldBuilder)
                        mapped.append(self.map_orchestrator_field(
                            f, instance, max_columns, (label, count, len(g["fields"]))
                        ))
                    else:
                        # map_fields: a SeparatorBefore() inside a tab paints its divider too
                        mapped.extend(self.map_fields([f], instance, read_only))
            # a grid opening the tab and named like it would repeat the tab's title
            mapped = drop_repeated_grid_label(mapped, label)
            tab_children: list = []
            if mapped or not levels:
                tab_children.append(self.client(
                    FormLayoutMetadata(max_columns=max_columns), None, self.form_rows(mapped, max_columns)
                ))
            tab_children.extend(levels)
            if len(tab_children) > 1:
                tab_children = [ClientSideComponent(
                    metadata=VerticalLayoutMetadata(), children=tab_children, style="width: 100%;",
                )]
            active = routed_key == g["key"] if routed_key is not None else bool(g["open"])
            comps.append(
                self.client(
                    TabMetadata(
                        label=label, active=active, route_key=g["key"] or None,
                        badge=subresources.badge(g["fields"], instance),
                        shortcut=g.get("shortcut") or None,
                        lazy=lazy,
                        tone=(tone_of(instance, g["key"]) if g["key"] else None) or tone_of(instance, label),
                    ),
                    None,
                    tab_children,
                )
            )
        # Developer-declared tabs always carry the group semantics; they are adaptable (renderers
        # may degrade them, e.g. to an accordion) only when the class opted into auto-layout.
        return ClientSideComponent(
            metadata=TabLayoutMetadata(
                group_relationship="alternative",
                adaptable=layout_inference.enabled(cls),
            ),
            children=comps,
            style="width: 100%;",
        )

    @staticmethod
    def is_lazy_level(f) -> bool:
        """A field a lazy tab draws as a LEVEL island: a nested form (never an orchestrator or a
        sub-resource, which are islands of their own already)."""
        from .. import subresources

        return (
            nested_forms.is_nested_form_field(f)
            and not subresources.is_orchestrator(f.type)
            and not subresources.is_subresource(f)
        )

    # ── Layout inference (the @auto_layout decision table, see layout_inference) ─
    def field_weight(self, cls, f) -> int:
        """Estimated visual weight of a declared field, from its effective stereotype."""
        plain = f.has(PlainText) or bool(class_flag(cls, "__mateu_plain_text__", False))
        return layout_inference.estimated_weight(
            self.stereotype_of(f, plain, f.has(Multiline), cls)
        )

    def fold_plan(self, cls, sections, read_only: bool):
        """Fold-optionals rule (Java ``LayoutInference.foldPlan``): on an editable form where the
        developer declared no grouping at all (one unnamed section, no tabs) and the estimated
        weight exceeds one screen, keep the required fields visible and fold the optional ones
        into a collapsed "More options" panel. ``None`` when the rule does not apply."""
        if not layout_inference.enabled(cls) or read_only:
            return None
        # Only when the developer declared no grouping: a single synthetic (unnamed) section.
        # (Java also skips forms with @Tab/@Inline/@Composition/component fields — tabs are
        # handled before this path and the Python backend has no other embedded form fields.)
        if len(sections) != 1 or sections[0][0]:
            return None
        fields = sections[0][1]
        total = sum(self.field_weight(cls, f) for f in fields)
        if total <= layout_inference.FOLD_WEIGHT_THRESHOLD:
            return None
        main = [f for f in fields if f.has(Required)]
        folded = [f for f in fields if not f.has(Required)]
        if not main or len(folded) < layout_inference.FOLD_MIN_OPTIONAL:
            return None
        return main, folded

    def prefer_tabs(self, cls, sections, read_only: bool) -> bool:
        """Sections-to-tabs rule (Java ``LayoutInference.preferTabs``): a read-only view with many
        substantial sections reads better with random access (tabs) than as a long vertical stack
        — and unlike an editable form, hiding groups cannot hide invalid required fields. (Java
        also bails on sticky sections and explicit @Toc/@Zones/@FoldedLayout — the Python backend
        has none of those layout features yet.)"""
        if not layout_inference.enabled(cls) or not read_only:
            return False
        if len(sections) < layout_inference.TABS_MIN_SECTIONS:
            return False
        # a sticky section is meant to stay on screen while the others scroll: never tabs
        if any(_is_sticky(f.marker(Section)) for _, fs in sections for f in fs):
            return False
        total = sum(self.field_weight(cls, f) for _, fs in sections for f in fs)
        return total >= layout_inference.TABS_WEIGHT_THRESHOLD

    def folded_card(
        self, main, folded, instance, read_only: bool, max_columns: int = 2
    ) -> ClientSideComponent:
        """The fold-optionals presentation (Java ``SectionFormRenderer.buildSectionBody``): the
        required fields' form layout, then a collapsed "More options" accordion panel hosting the
        optional fields — all inside the usual unnamed-section card."""
        main_layout = self.client(
            FormLayoutMetadata(max_columns=max_columns),
            None,
            self.form_rows(self.map_fields(main, instance, read_only), max_columns),
        )
        folded_layout = self.client(
            FormLayoutMetadata(max_columns=max_columns),
            None,
            self.form_rows(self.map_fields(folded, instance, read_only), max_columns),
        )
        panel = self.client(
            AccordionPanelMetadata(label=layout_inference.MORE_OPTIONS_LABEL),
            None,
            [folded_layout],
        )
        accordion = self.client(AccordionLayoutMetadata(), None, [panel])
        vlayout = self.client(VerticalLayoutMetadata(), None, [main_layout, accordion])
        div = self.client(DivMetadata(), "fieldId", [vlayout])
        return self.client(CardMetadata(content=div), "fieldId", [])

    def tabs_from_sections(
        self, sections, instance, read_only: bool, max_columns: int = 2
    ) -> ClientSideComponent:
        """Sections-as-tabs presentation (Java ``SectionFormRenderer.tabsFromSections``): one tab
        per section (label = section title). The tab layout carries the group semantics and is
        marked adaptable so renderers may degrade it to an accordion on narrow viewports."""
        comps = []
        for i, (title_, fs) in enumerate(sections):
            form_layout = self.client(
                FormLayoutMetadata(max_columns=max_columns),
                None,
                self.form_rows(
                    drop_repeated_grid_label(
                        self.map_fields(fs, instance, read_only), self.T(title_) if title_ else ""
                    ),
                    max_columns,
                ),
            )
            comps.append(
                self.client(
                    TabMetadata(label=self.T(title_) if title_ else "", active=i == 0),
                    None,
                    [form_layout],
                )
            )
        return self.client(
            TabLayoutMetadata(group_relationship="alternative", adaptable=True), "_tabs", comps
        )

    def build_zones(
        self, declared_zones, sections, section_zones, section_markers, instance, read_only,
        cls=None,
    ) -> ClientSideComponent:
        """Lays out the sections of a @zones form (mirrors Java's SectionFormRenderer.renderZones):
        a section with NO zone is a full-width band, stacked in declaration order; a maximal run of
        zoned sections collapses into one side-by-side row at its position. With no band at all the
        single row is the whole answer (unchanged wire shape); otherwise the bands and rows stack in
        a VerticalLayout."""

        def card_of(i):
            title, fields = sections[i]
            return self.section_card(
                title,
                self.map_fields(fields, instance, read_only),
                section_markers[i],
                body=self._tabbed_section_body(cls, fields, instance, read_only),
                max_columns=_section_columns(section_markers[i], 2),
                titled=True,
                triggers=self.inline_triggers(fields, instance),
            )

        blocks: list = []
        pending: list[int] = []

        def flush():
            if pending:
                blocks.append(self._zoned_row(declared_zones, list(pending), section_zones, card_of))
                pending.clear()

        for i in range(len(sections)):
            if not (section_zones[i] or "").strip():
                flush()
                blocks.append(card_of(i))
            else:
                pending.append(i)
        flush()

        if len(blocks) == 1:
            return blocks[0]
        return ClientSideComponent(
            metadata=VerticalLayoutMetadata(spacing=True), children=blocks, style="width: 100%;"
        )

    def _zoned_row(self, declared_zones, indices, section_zones, card_of) -> ClientSideComponent:
        """One run of zoned sections as a row of columns — each zone a VerticalLayout stacking its
        section cards, its width from the zone declaration; sections with an unrecognised zone fall
        into a trailing flexible column (mirrors Java's SectionFormRenderer.flushZonedRow)."""

        def column(cards) -> ClientSideComponent:
            # Consolidated onto the one responsive grid (coherence-plan #9): the grid track sizes the
            # column, so the column is a bare VerticalLayout (mirrors Java's zoneColumn).
            return ClientSideComponent(
                metadata=VerticalLayoutMetadata(spacing=True), children=list(cards),
                style="min-width: 0;",
            )

        columns = []
        tracks: list[str] = []
        remaining = indices
        for name, width in declared_zones:
            mine = [i for i in remaining if section_zones[i] == name]
            if not mine:
                continue
            remaining = [i for i in remaining if i not in mine]
            columns.append(column(card_of(i) for i in mine))
            tracks.append(width if width else "1fr")
        if remaining:
            columns.append(column(card_of(i) for i in remaining))
            tracks.append("1fr")

        # Zone widths become grid tracks; stack_below collapses the row to one column on narrow
        # containers (mirrors Java's flushZonedRow — the old flex-wrap point was ~20rem/column).
        return ClientSideComponent(
            metadata=ResponsiveGridMetadata(
                grid_template_columns=" ".join(proportional_zone_tracks(tracks)),
                gap=ZONE_GAP,
                stack_below="40rem",
            ),
            children=columns,
            style="width: 100%; align-items: start;",
        )

    def section_card(
        self,
        title: str | None,
        fields,
        section: Section | None = None,
        labels_aside: bool = False,
        max_columns: int = 2,
        titled: bool = False,
        column_width: str | None = None,
        triggers: "tuple[list, list] | None" = None,
        body: ClientSideComponent | None = None,
    ) -> ClientSideComponent:
        toolbar, footer = triggers if triggers is not None else ([], [])
        # a grid opening a titled section and named like it would repeat the heading
        if titled and title:
            fields = drop_repeated_grid_label(list(fields), self.T(title))
        # Section(property_list=True): every data field becomes a read-only property row (label
        # left / value right, divider between rows), stacked full-width — so the body is a plain
        # vertical layout instead of the responsive form layout (mirrors Java's
        # SectionFormRenderer.asPropertyList).
        if body is not None:
            pass
        elif section is not None and section.dense:
            # Section(dense=True): a dense read-only header — the form layout keeps its columns
            # (4 unless declared), labels never aside, every data field a property CELL (label
            # above the plain-text value); grids and components untouched (Java's
            # SectionFormRenderer.asPropertyGrid)
            columns = section.columns if section.columns >= 1 else DENSE_COLUMNS
            body = self.client(
                FormLayoutMetadata(max_columns=columns, labels_aside=False, column_width=column_width),
                None,
                self.form_rows([self._as_property_cell(f) for f in fields], columns),
            )
        elif section is not None and section.property_list:
            body = ClientSideComponent(
                metadata=VerticalLayoutMetadata(horizontal_alignment="STRETCH"),
                children=[self._as_property_row(f) for f in fields],
                style="width: 100%;",
            )
        else:
            body = self.client(
                FormLayoutMetadata(
                    max_columns=max_columns, labels_aside=labels_aside, column_width=column_width
                ),
                None,
                self.form_rows(fields, max_columns),
            )
        # Section(add_action / edit_action / view_more_action): "Add"/"Edit" on the title row and
        # "View more" under the content (mirrors Java's SectionAffordances). The title row then
        # carries the section title itself, so the card is not titled again below.
        if section is not None and _has_affordances(section):
            body = self._with_affordances(section, title, body, toolbar, footer)
            toolbar, footer = [], []
            titled = False
        # Section(frameless=True): no card wrapper, no padding — the content sits bare (mirrors
        # Java's @Section(frameless=true)).
        if section is not None and section.frameless:
            return ClientSideComponent(
                metadata=DivMetadata(),
                children=[
                    *([self._title_row(title or "", toolbar)] if toolbar and title else []),
                    body,
                    *([_footer_row(footer)] if footer else []),
                ],
                style="flex: 1; min-width: 0; width:100%;" + (section.style or ""),
            )
        # A titled section (one of several stacked/zoned sections) carries its title as an <h3>
        # Text inside the Card, and the Card itself takes the flex style.
        if titled and title:
            card = self._titled_section_card(title, body, section, toolbar, footer)
        else:
            card = self._section_card_wrapper(body, section=section)
        return _with_section_extras(card, section)

    def _affordance_button(self, kind: str, method: str, label: str) -> ClientSideComponent:
        action_id = camel_case(method)
        return ClientSideComponent(
            metadata=ButtonMetadata(
                label=self.T(label), action_id=action_id, button_style="tertiary", size="small"
            ),
            id=f"{kind}-{action_id}",
            children=[],
        )

    def _with_affordances(
        self, section: Section, title: str | None, body: ClientSideComponent,
        toolbar: list | None = None, footer: list | None = None,
    ) -> ClientSideComponent:
        """The section body with its affordances: a title row (the title — possibly blank — plus
        "Add" and "Edit", in that order) above it and a right-aligned "View more" under it. An
        inline nested object's toolbar / buttons go first on those rows (Java's renderSections)."""
        top = list(toolbar or [])
        if section.add_action:
            top.append(self._affordance_button("section-add", section.add_action, "Add"))
        if section.edit_action:
            top.append(self._affordance_button("section-edit", section.edit_action, "Edit"))
        children: list = []
        if top:
            heading = ClientSideComponent(
                metadata=TextMetadata(text=self.T(title) if title else "", container="h3"),
                style=" flex: 1; margin: 0;",
            )
            children.append(ClientSideComponent(
                metadata=HorizontalLayoutMetadata(),
                children=[heading, *top],
                style="align-items: center; flex-wrap: wrap; width: 100%;",
            ))
        elif title:
            children.append(ClientSideComponent(
                metadata=TextMetadata(text=self.T(title), container="h3"),
                style=" flex: 1; margin: 0;",
            ))
        children.append(body)
        bottom = list(footer or [])
        if section.view_more_action:
            bottom.append(self._affordance_button(
                "section-view-more", section.view_more_action, "View more"))
        if bottom:
            children.append(ClientSideComponent(
                metadata=HorizontalLayoutMetadata(),
                children=bottom,
                style="justify-content: flex-end; width: 100%;",
            ))
        return ClientSideComponent(
            metadata=VerticalLayoutMetadata(), children=children, style="width: 100%;"
        )

    def _title_row(self, title: str, toolbar: list) -> ClientSideComponent:
        """The section heading, alone or — with an inline nested object's toolbar — in a row with
        its buttons (Java's SectionFormRenderer.buildTitleRow)."""
        heading = ClientSideComponent(
            metadata=TextMetadata(text=self.T(title), container="h3"),
            style=" flex: 1; margin: 0;",
        )
        if not toolbar:
            return heading
        return ClientSideComponent(
            metadata=HorizontalLayoutMetadata(spacing=True),
            children=[heading, *toolbar],
            style="align-items: center; flex-wrap: wrap; width: 100%;",
        )

    def inline_triggers(self, fields, instance) -> tuple[list, list]:
        """The ``@toolbar`` and ``@button`` methods of the ``Inline()`` nested objects among a
        section's fields, as small buttons dispatching ``nested-form-action-<field>-<method>``
        (Java's SectionFormRenderer.collectInlineTriggers)."""
        toolbar: list = []
        footer: list = []
        if isinstance(instance, type):
            return toolbar, footer
        for f in fields:
            if not (f.has(Inline) and nested_forms.is_nested_form_field(f)):
                continue
            if nested_forms.is_being_mapped(f.type) or isinstance(instance, f.type):
                continue
            value = nested_forms.nested_value(instance, f)
            cls = type(value) if value is not None else f.type
            prefix = (
                nested_forms.NESTED_ACTION_PREFIX + nested_forms.field_prefix() + camel_case(f.name) + "-"
            )
            for name, fn in methods_with(cls, "__mateu_toolbar__"):
                toolbar.append(self._section_button(prefix, name, fn, "__mateu_toolbar__"))
            for name, fn in methods_with(cls, "__mateu_button__"):
                if not hasattr(fn, "__mateu_toolbar__") and not getattr(fn, "__mateu_for_grid__", None):
                    footer.append(self._section_button(prefix, name, fn, "__mateu_button__"))
        return toolbar, footer

    def _section_button(self, prefix: str, name: str, fn, marker_attr: str) -> ClientSideComponent:
        marker = getattr(fn, marker_attr)
        label = marker if isinstance(marker, str) else humanize(name)
        style = getattr(fn, "__mateu_toolbar_style__", None) if marker_attr == "__mateu_toolbar__" else None
        return ClientSideComponent(
            metadata=ButtonMetadata(
                label=self.T(label),
                action_id=prefix + camel_case(name),
                color="normal",
                # secondary chrome next to the section title: small by default (Java's
                # shrinkToSmallByDefault)
                size="small",
                shortcut=getattr(fn, "__mateu_shortcut__", None),
                button_style=style if style and style != "none" else None,
                disabled=not self.authorized(getattr(fn, "__mateu_disabled_unless__", None)),
            ),
            children=[],
        )

    def _titled_section_card(
        self, title: str, body: ClientSideComponent, section: Section | None = None,
        toolbar: list | None = None, footer: list | None = None,
    ) -> ClientSideComponent:
        # Card(mateu-section, flex style) → VerticalLayout → [Text h3 title, VerticalLayout(width
        # 100%) → <body>] (mirrors Java's SectionFormRenderer when the section has a heading).
        # An inline nested object's toolbar shares the title row, its buttons follow the body.
        heading = self._title_row(title, list(toolbar or []))
        inner = ClientSideComponent(
            metadata=VerticalLayoutMetadata(),
            children=[body],
            style="width: 100%;",
        )
        content = ClientSideComponent(
            metadata=VerticalLayoutMetadata(),
            children=[heading, inner, *([_footer_row(footer)] if footer else [])],
            # Section(style=...) styles the card's content (Java: the Card's VerticalLayout)
            style=section.style if section is not None and section.style else None,
        )
        return ClientSideComponent(
            metadata=CardMetadata(content=content),
            children=[],
            css_classes="mateu-section",
            style="flex: 1; min-width: 0; width:100%;",
        )

    @staticmethod
    def _section_card_wrapper(
        body: ClientSideComponent, *more: ClientSideComponent, section: Section | None = None
    ) -> ClientSideComponent:
        # A @Section maps to an outlined Card carrying the "mateu-section" marker class; its body
        # is nested under metadata.content as Div → VerticalLayout → <body> (mirrors Java's
        # SectionFormRenderer / CardMapper). The section TITLE does not travel as a FormSection —
        # it lives on the card in Java; here it is not re-emitted (the golden sections carry no
        # title member on the Card).
        vlayout = ClientSideComponent(
            metadata=VerticalLayoutMetadata(),
            children=[body, *more],
            style="width: 100%;" + (section.style if section is not None and section.style else ""),
        )
        div = ClientSideComponent(
            metadata=DivMetadata(),
            children=[vlayout],
            style="flex: 1; min-width: 0; width:100%;",
        )
        return ClientSideComponent(
            metadata=CardMetadata(content=div),
            children=[],
            css_classes="mateu-section",
        )

    @staticmethod
    def _as_property_cell(field: ClientSideComponent) -> ClientSideComponent:
        meta = field.metadata
        if not isinstance(meta, FormFieldMetadata) or meta.stereotype == "grid" or meta.data_type == "component":
            return field
        return field.model_copy(
            update={"metadata": meta.model_copy(update={"property_cell": True, "read_only": True})}
        )

    @staticmethod
    def _as_property_row(field: ClientSideComponent) -> ClientSideComponent:
        meta = field.metadata
        if not isinstance(meta, FormFieldMetadata) or meta.stereotype == "grid":
            return field
        return field.model_copy(
            update={
                "metadata": meta.model_copy(
                    update={"property_row": True, "read_only": True, "colspan": 1}
                )
            }
        )

    def map_fields(self, fields, instance, read_only: bool) -> list:
        """Maps declared fields to DTOs, inserting a full-width separator above any
        ``SeparatorBefore()`` field (mirrors Java's FormLayoutBuilder)."""
        from mateu_ui.uidl.suppliers import VisibilitySupplier

        from .. import field_rules

        out = []
        for f in fields:
            # a field rule by scope (FieldOverrideStore) hides the field, or shows it although
            # the VisibilitySupplier hides it (Java's FormFieldFilter)
            override = field_rules.of(instance, f)
            if override.hidden:
                continue
            # a field the form hides for this request (Java's VisibilitySupplier.isHidden)
            if (
                not override.shown
                and isinstance(instance, VisibilitySupplier)
                and instance.is_hidden(f.name)
            ):
                continue
            # an unconditional Hidden() never renders in the form (Java's FormFieldFilter) —
            # unless a field rule shows it
            hidden = f.marker(Hidden)
            if not override.shown and hidden is not None and not (hidden.value or "").strip():
                continue
            if f.has(SeparatorBefore):
                out.append(ClientSideComponent(
                    metadata=SeparatorMetadata(attributes={"data-colspan": "2"})))
            out.append(self.map_field(f, instance, read_only))
        return out

    #: Stereotypes that are intrinsically wide: in a multi-column form they span the whole row
    #: unless a Colspan() says otherwise (Java's FormLayoutBuilder.WIDE_STEREOTYPES).
    WIDE_STEREOTYPES = frozenset(("grid", "textarea", "richText", "html", "markdown"))

    def _widened(self, field, max_columns: int):
        meta = field.metadata
        if (
            max_columns > 1
            and isinstance(meta, CustomFieldMetadata)
            and isinstance(meta.content, ServerSideComponent)
            and EMBEDDED_MARKER in (meta.content.route or "")
            and (meta.colspan or 1) <= 1
        ):
            # an embedded island is a sub-app: always the whole row
            return field.model_copy(update={"metadata": meta.model_copy(update={"colspan": max_columns})})
        if (
            max_columns > 1
            and isinstance(meta, FormFieldMetadata)
            and (meta.colspan or 1) <= 1
            and meta.stereotype in self.WIDE_STEREOTYPES
        ):
            return field.model_copy(update={"metadata": meta.model_copy(update={"colspan": max_columns})})
        return field

    def form_rows(self, fields, max_columns: int = 2) -> list:
        rows: list = []
        pending: list = []
        used = 0  # columns consumed by the pending row (fields carry a colspan)
        for field in fields:
            field = self._widened(field, max_columns)
            # A separator always takes a full row of its own (data-colspan spans the columns).
            if isinstance(field.metadata, SeparatorMetadata):
                field = field.model_copy(update={"metadata": field.metadata.model_copy(
                    update={"attributes": {"data-colspan": str(max_columns)}})})
                if pending:
                    rows.append(self.client(FormRowMetadata(), None, pending))
                    pending, used = [], 0
                rows.append(self.client(FormRowMetadata(), None, [field]))
                continue
            span = getattr(field.metadata, "colspan", 1) or 1
            # A field that would overflow the row's remaining columns starts a new row (a colspan=2
            # field thus always lands on its own row). Mirrors Java's FormLayoutBuilder.buildRows.
            if pending and used + span > max_columns:
                rows.append(self.client(FormRowMetadata(), None, pending))
                pending, used = [], 0
            pending.append(field)
            used += span
            if used >= max_columns:
                rows.append(self.client(FormRowMetadata(), None, pending))
                pending, used = [], 0
        if pending:
            rows.append(self.client(FormRowMetadata(), None, pending))
        return rows


#: Java's SectionFormRenderer.stickyStyle: a sticky section's card stays pinned while the form
#: scrolls (the renderer stacks several under the page header).
STICKY_SECTION_STYLE = "position: sticky; top: var(--mateu-sticky-top, 0.5rem); z-index: 2;"


_PERCENTAGE_TRACK = re.compile(r"\d*\.?\d+%")

# The gutter between the columns of a zoned row: their property rows run label-left / value-right,
# so with a narrow gap one column's value ran into the next one's label (mirrors Java's
# SectionFormRenderer.ZONE_GAP).
ZONE_GAP = "2rem"


def drop_repeated_grid_label(fields: list, title: str | None) -> list:
    """A grid that opens a section or a tab and is named like it (``Section("Services")`` over a
    services list, a "Passengers" tab holding the passengers) would print the same word twice: the
    heading and, right under it, the grid's own label. The grid's label is dropped — the
    hidden-label convention (an empty label): renderers still name the grid from its field id. Only
    the FIRST field counts, and a tab strip met before any field stops the search (mirrors Java's
    RepeatedGridLabel)."""
    if not title or not title.strip():
        return fields
    for i, f in enumerate(fields):
        meta = getattr(f, "metadata", None)
        if isinstance(meta, TabLayoutMetadata):
            return fields
        if not isinstance(meta, FormFieldMetadata):
            continue
        if meta.stereotype != "grid" or (meta.label or "").strip().lower() != title.strip().lower():
            return fields
        out = list(fields)
        out[i] = f.model_copy(update={"metadata": meta.model_copy(update={"label": ""})})
        return out
    return fields


def proportional_zone_tracks(tracks: list[str]) -> list[str]:
    """A row whose zones are ALL percentages ("62% 38%") is a ratio: the tracks become
    "62fr 38fr", sharing what the column gap leaves — as percentages they added up to 100% PLUS
    the gap and the last column was clipped. Any other row keeps its tracks (mirrors Java's
    SectionFormRenderer.proportional)."""
    if tracks and all(_PERCENTAGE_TRACK.fullmatch(t) for t in tracks):
        return [t[:-1] + "fr" for t in tracks]
    return tracks


def _is_sticky(section: Section | None) -> bool:
    return section is not None and section.sticky


#: A dense header's columns when ``Section(columns)`` leaves them unset (Java's
#: SectionFormRenderer.DENSE_COLUMNS).
DENSE_COLUMNS = 4


def _section_columns(section: Section | None, form_columns: int) -> int:
    return section.columns if section is not None and section.columns >= 1 else form_columns


def _with_section_extras(card: ClientSideComponent, section: Section | None) -> ClientSideComponent:
    """Section(sticky=True): the ``mateu-section--sticky`` marker class next to ``mateu-section``
    and the sticky style on the card (Java's sectionCssClasses / stickyStyle)."""
    if section is None or not section.sticky:
        return card
    return card.model_copy(update={
        "css_classes": ((card.css_classes or "mateu-section") + " mateu-section--sticky").strip(),
        "style": (card.style or "") + STICKY_SECTION_STYLE,
    })


def _footer_row(buttons: list) -> ClientSideComponent:
    """An inline nested object's ``@button``s, right-aligned under the section content."""
    return ClientSideComponent(
        metadata=HorizontalLayoutMetadata(spacing=False),
        children=list(buttons),
        style="justify-content: flex-end; width: 100%;",
    )


# A @foldout_detail panel's widths (Java's FoldoutDetailRenderer NARROW / MEDIUM / WIDE).
_PANEL_WIDTHS = {PanelWidth.NARROW: "20rem", PanelWidth.MEDIUM: "28rem", PanelWidth.WIDE: "44rem"}


def _panel_width(section, fields) -> str:
    """A foldout panel's width: the section's ``panel_width`` when it fixes one; otherwise wide
    for a list, a mapping or a component, narrow for up to four fields, medium for more."""
    declared = PanelWidth(section.panel_width) if section is not None else PanelWidth.AUTO
    if declared in _PANEL_WIDTHS:
        return _PANEL_WIDTHS[declared]
    from typing import get_origin

    from mateu_ui.uidl import components as fluent

    for f in fields:
        t = get_origin(f.type) or f.type
        if isinstance(t, type) and (
            issubclass(t, (list, tuple, set, frozenset, dict)) or issubclass(t, fluent.Component)
        ):
            return _PANEL_WIDTHS[PanelWidth.WIDE]
        if callable(t) and not isinstance(t, type):
            return _PANEL_WIDTHS[PanelWidth.WIDE]
    return _PANEL_WIDTHS[PanelWidth.NARROW] if len(fields) <= 4 else _PANEL_WIDTHS[PanelWidth.MEDIUM]


def _foldout_empty(f, instance) -> bool:
    """Whether a field has nothing to show in a foldout: None, a blank string or an empty
    collection / mapping. A value that cannot be read counts as something to show."""
    if instance is None or isinstance(instance, type):
        return False
    try:
        value = getattr(instance, f.name)
    except Exception:  # noqa: BLE001 — hiding it would hide a bug
        return False
    if value is None:
        return True
    if isinstance(value, str):
        return not value.strip()
    if isinstance(value, (list, tuple, set, frozenset, dict)):
        return len(value) == 0
    return False


def _slotted(component: ClientSideComponent, slot: str) -> ClientSideComponent:
    component.slot = slot
    return component


def _single_or_stack(children: list) -> ClientSideComponent:
    if len(children) == 1:
        return children[0]
    return ClientSideComponent(
        metadata=VerticalLayoutMetadata(), children=children, style="width: 100%;"
    )


def _right_row(triggers: list) -> ClientSideComponent:
    return ClientSideComponent(
        metadata=HorizontalLayoutMetadata(spacing=True),
        children=list(triggers),
        style="justify-content: flex-end; width: 100%;",
    )
