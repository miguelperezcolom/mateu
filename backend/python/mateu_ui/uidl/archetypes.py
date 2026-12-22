"""Declarative archetypes composed from field conventions: Dashboard, Foldout, ItemOverview, Welcome, CollectionDetail, GeneralOverview."""

from __future__ import annotations

from typing import Annotated

from .components import Component
from .markers import Colspan, Label
from .views import ComponentTreeSupplier


class Dashboard(ComponentTreeSupplier):
    """Declarative dashboard landing page. Declare type-hinted fields holding fluent components:

    - consecutive ``MetricCard`` fields group into a full-width ``Scoreboard`` KPI band;
    - component fields annotated ``Panel(title, subtitle, col_span, row_span)`` become titled
      tiles on a responsive grid;
    - any other component field lands on the grid as-is.

    Override :meth:`columns` to fix the column count (0 = auto-fit)."""

    def style(self) -> str | None:
        return None

    def columns(self) -> int:
        return 0

    def reorderable(self) -> bool:
        """Whether the viewer may drag the tiles into their own order. The order is kept per viewer
        by the renderer; the field order stays the default. Default: False."""
        return False


class Foldout(ComponentTreeSupplier):
    """Declarative Redwood-style foldout page: the first component field without ``Panel`` is the
    always-visible overview; ``Panel(title, subtitle, icon, open)`` fields are lateral fold-out
    panels."""

    def style(self) -> str | None:
        return None

    def header_title(self) -> str | None:
        """Big heading of the header band above the columns (RDS "overview title"). Defaults to
        the class ``@title``; override to compute it. Return ``None`` to hide the header band."""
        return getattr(type(self), "__mateu_title__", None)

    def header_badges(self) -> list[str]:
        """Label/Value chips shown under the header title. Empty by default."""
        return []

    def orientation(self) -> str:
        """Overview orientation: ``"vertical"`` (overview on the left, default) or ``"horizontal"``
        (overview across the top, panels in a row below)."""
        return "vertical"

    def navigation_header(self):
        """Navigation Header (prev/next + go-to-parent). Return a
        :class:`mateu_ui.uidl.components.FoldoutNavigation`, or ``None`` (default) to hide the bar. Each
        non-blank ``*_action_id`` names a method Mateu runs when the control is clicked."""
        return None

    def overview_edit_action_id(self) -> str | None:
        """ActionId run by the overview's Edit affordance (RDS edit flow). ``None`` (default) hides
        the Edit button; the method typically returns a Dialog (vertical) or navigates (horizontal)."""
        return None

    def panel_summary(self, panel_field_name: str):
        """What a fold-out panel shows while FOLDED (the Redwood foldout-panel ``summary`` slot) —
        a compact digest drawn in the collapsed strip under the rotated title ("3 open", "€1,240
        due"). Receives the panel's field name; None (the default) = title only."""
        return None


class ItemOverview(ComponentTreeSupplier):
    """Item overview page: the first component field without ``Panel`` is the key-info panel
    (left, sticky); ``Panel(title)`` fields become tabs on the right. Override
    :meth:`panel_width` to change the key-info panel width."""

    def style(self) -> str | None:
        return None

    def panel_width(self) -> str:
        return "22rem"


class Welcome(ComponentTreeSupplier):
    """Welcome page: ``Button`` fields become call-to-action buttons inside a centered hero;
    ``Panel(title)`` component fields become highlight tiles on a grid below. Override
    :meth:`hero_overline` / :meth:`hero_title` / :meth:`hero_subtitle` / :meth:`hero_image` for the
    hero chrome; the hero's title and subtitle default to the page's ``@title`` / ``@subtitle``."""

    def style(self) -> str | None:
        return None

    def hero_title(self) -> str | None:
        """The hero's title: the page's declared ``@title`` unless overridden."""
        return getattr(type(self), "__mateu_title__", None)

    def hero_subtitle(self) -> str | None:
        """The hero's subtitle: the page's declared ``@subtitle`` unless overridden."""
        return getattr(type(self), "__mateu_subtitle__", None)

    def hero_image(self) -> str | None:
        return None

    def hero_overline(self) -> str | None:
        """A short line above the hero title introducing it (the Redwood welcome page's
        overline). None (the default) for none."""
        return None

    def hero_tone(self):
        """The hero band's tone (a ``HeroTone``): ``auto`` (the default) keeps the default look,
        any other hue paints a dark tinted band with light ink."""
        from .patterns import HeroTone

        return HeroTone.auto


class StateOnly:
    """Marks an archetype's own state field: it rides in the state, the form never draws it (a
    CollectionDetail's selection — Java's ``@Hidden _selectedId``). Framework plumbing."""


class CollectionDetail:
    """Collection-detail page (the Redwood "Collection Detail" template, the Python analogue of
    Java's CollectionDetail archetype): navigation through a dataset — which may or may not have
    a hierarchy — on the left, and the selected item's detail on the right, re-rendered in place
    on every selection without leaving the page. Implement :meth:`rows`, :meth:`id_of`,
    :meth:`title_of` and :meth:`detail`.

    The collection is drawn by the one listing every renderer has (wire ``Crud``, id
    ``collection``): its ``list`` layout for a flat dataset, its ``tree`` layout as soon as
    :meth:`children_of` gives any row children. Opening a row is the listing's ``view``;
    :meth:`selectable` keeps a group node from opening. The page is a reflected form (as Java's):
    the Search field over one full-row component holding the list and the detail."""

    search: Annotated[str | None, Label("Search")] = None
    #: The selected row's id: state, never a field of the form (Java's ``@Hidden _selectedId``).
    selected_id: Annotated[str | None, StateOnly()] = None
    collection_detail_pane: Annotated[Component | None, Colspan(2), Label("")] = None

    #: The id the collection listing travels under (``data["collection"]``).
    COLLECTION_ID = "collection"
    #: The state key the selection rides under (Java's ``_selectedId``): the renderers mark the open
    #: row of the listing from it.
    SELECTED_ID_KEY = "_selectedId"
    #: The built-in actions the page advertises, in order.
    ACTION_IDS = ("search", "view", "selectCollectionItem", "filterCollection")

    __mateu_refresh_action__ = "filterCollection"
    __mateu_refresh_debounce__ = 400

    def __init_subclass__(cls, **kwargs):
        # its actions' ``selection`` is the open item, not checked rows (core.action_enablement)
        super().__init_subclass__(**kwargs)
        for member in vars(cls).values():
            if callable(member) and hasattr(member, "__mateu_action_look__"):
                member.__mateu_picks_item__ = True

    def rows(self, search):
        """The (already filtered) rows to list, in display order — for a tree, the top-level rows."""
        raise NotImplementedError

    def id_of(self, row):
        raise NotImplementedError

    def title_of(self, row):
        raise NotImplementedError

    def detail(self, row):
        raise NotImplementedError

    def caption_of(self, row):
        return None

    def badges_of(self, row):
        return ()

    def list_label(self, count: int) -> str:
        return f"{count} item" if count == 1 else f"{count} items"

    def list_width(self) -> str:
        return "24rem"

    def children_of(self, row):
        """The rows under a row — the next level of a hierarchical dataset. Empty (the default)
        for a flat one. As soon as any row has children the collection is drawn as a tree: ``rows``
        then returns the top-level rows, and the search keeps every row that :meth:`matches` plus
        the ancestors of each match."""
        return ()

    def selectable(self, row) -> bool:
        """Whether a row can be selected to show its detail. True by default; a tree whose inner
        nodes are only groups answers False for them."""
        return True

    def matches(self, row, search_text) -> bool:
        """Whether a row of a tree matches the search text — every word of it is in the row's
        title or caption, case-insensitive. A flat collection is filtered by :meth:`rows` alone."""
        if search_text is None or not str(search_text).strip():
            return True
        text = (str(self.title_of(row)) + " " + str(self.caption_of(row) or "")).lower()
        return all(word in text for word in str(search_text).lower().split())

    def title_label(self) -> str:
        """The header of the title column (blank: the list needs none)."""
        return ""

    def empty_detail(self):
        from mateu_ui.uidl import components as fluent

        return fluent.EmptyState(
            icon="vaadin:list-select",
            title="Select an item",
            description="Pick an item from the list to see its detail.",
            style="flex: 1; margin-top: 3rem;",
        )

    # ── wiring ──────────────────────────────────────────────────────────────────────────────

    def select(self, item_id) -> None:
        """Selects the row with that id (its detail renders on the next render)."""
        self.selected_id = None if item_id is None else str(item_id)
        self.__dict__.pop("_mateu_rendered", None)

    def collection_page(self) -> dict:
        """The collection's rows as the listing reads them — the envelope a listing's ``search``
        answers."""
        rows = self._rendered()[0]
        return {
            "page": {
                "searchSignature": "",
                "pageSize": max(len(rows), 1),
                "pageNumber": 0,
                "totalElements": len(rows),
                "content": rows,
            }
        }

    def _rendered(self):
        """Walks the dataset once per render: (rows, tree, selected row, found)."""
        cached = self.__dict__.get("_mateu_rendered")
        if cached is not None:
            return cached
        found = [False, None]

        def list_row(row, with_children):
            row_id = self.id_of(row)
            if row_id is not None and row_id == self.selected_id:
                found[0], found[1] = True, row
            mapped = {"id": row_id, "title": self.title_of(row)}
            caption = self.caption_of(row)
            if caption is not None:
                mapped["caption"] = caption
            badges = list(self.badges_of(row) or ())
            if badges:
                mapped["badges"] = " · ".join(
                    b.label for b in badges if getattr(b, "label", None) is not None
                )
            if not self.selectable(row):
                mapped["viewable"] = False
            if with_children:
                mapped["children"] = []
            return mapped

        def tree_row(row):
            children = [m for m in (tree_row(c) for c in (self.children_of(row) or ())) if m is not None]
            if not children and not self.matches(row, self.search):
                return None
            mapped = list_row(row, True)
            mapped["children"].extend(children)
            return mapped

        roots = list(self.rows(self.search))
        tree = any(list(self.children_of(r) or ()) for r in roots)
        rows = [m for m in ((tree_row(r) if tree else list_row(r, False)) for r in roots) if m is not None]
        result = (rows, tree, found[1], found[0])
        self.__dict__["_mateu_rendered"] = result
        return result

    @property  # type: ignore[no-redef]
    def collection_detail_pane(self):  # noqa: F811 - the field above declares it, this computes it
        from mateu_ui.uidl import components as fluent

        rows, tree, selected, found = self._rendered()

        def count(rs):
            return sum(1 + count(r.get("children") or []) for r in rs)

        def has(rs, key):
            return any(key in r or has(r.get("children") or [], key) for r in rs)

        # the first column is the row's title — the tree's expandable column — and OPENS the row
        columns = [
            fluent.ListingColumn(
                id="title", label=self.title_label(), data_type="string", priority=1, action_id="view"
            )
        ]
        if has(rows, "caption"):
            columns.append(fluent.ListingColumn(id="caption", label="", data_type="string", priority=2))
        if has(rows, "badges"):
            columns.append(fluent.ListingColumn(id="badges", label="", data_type="status", priority=2))
        listing = fluent.ListingComponent(
            id=self.COLLECTION_ID,
            # the counter is the listing's subtitle: the page already names what is listed
            subtitle=self.list_label(count(rows)),
            searchable=False,
            # the column scrolls with the page, not inside the grid
            all_rows_visible=True,
            grid_layout="tree" if tree else "list",
            columns=tuple(columns),
            style="display: block; width: 100%;",
        )
        detail = self.detail(selected) if found else self.empty_detail()
        # The screen IS a template + slots (coherence-plan #7) on the one responsive grid (#9): a
        # "list detail" template whose fixed-width list column and free-space detail column are the
        # #8 sizing vocabulary, stacking to one column on a narrow container.
        return fluent.ResponsiveGrid(
            id="collection-detail",
            columns=(fluent.GridTrack.fixed(self.list_width()), fluent.GridTrack.fill()),
            stack_below="48rem",
            grid_template_areas='"list detail"',
            content=(
                fluent.Slotted(slot="list", content=listing),
                fluent.Slotted(slot="detail", content=detail),
            ),
        )

    @collection_detail_pane.setter
    def collection_detail_pane(self, value):  # never state: the page computes it
        pass

    def component(self):
        """Deprecated: the page is a reflected form now — use ``collection_detail_pane``."""
        import warnings

        warnings.warn(
            "CollectionDetail.component() is deprecated: use collection_detail_pane",
            DeprecationWarning,
            stacklevel=2,
        )
        return self.collection_detail_pane

    def style(self) -> str | None:
        """Deprecated: the page is a reflected form now, styled like any form (no replacement)."""
        import warnings

        warnings.warn(
            "CollectionDetail.style() is deprecated: no replacement (it is a form now)",
            DeprecationWarning,
            stacklevel=2,
        )
        return "max-width:900px;margin: auto;"


class GeneralOverview(ComponentTreeSupplier):
    """Record overview page (the Redwood "General Overview" template, the Python analogue of
    Java's GeneralOverview archetype): a record context switcher at the top jumps between records
    without leaving the page; the selected record renders below — typically an ``EntityHeader``
    over property cards. Implement :meth:`switcher_options`, :meth:`load` and :meth:`overview`."""

    record: str | None = None

    __mateu_refresh_action__ = "switchRecord"
    __mateu_refresh_debounce__ = 0

    def switcher_options(self):
        """``(value, label)`` pairs — value = record id, label = what the user reads."""
        raise NotImplementedError

    def load(self, record_id: str):
        raise NotImplementedError

    def record_label(self) -> str:
        """The label of the record switcher ("Customer", "Project"…), so its options say what they
        are; "" (default) = unlabelled (Java's ``GeneralOverview.recordLabel``). EXPERIMENTAL."""
        return ""

    def overview(self, row):
        raise NotImplementedError

    def empty_overview(self):
        from mateu_ui.uidl import components as fluent

        return fluent.EmptyState(
            icon="🗂", title="Select a record", description="Pick a record in the switcher above."
        )

    def info(self, row):
        """The contextual ``info`` panel (the Redwood general-overview ``info`` slot): secondary,
        read-only context about the record, beside the overview on wide pages and stacked with it
        on narrow ones (above it when ``display().promote_info_slot`` is on). None (default) =
        no info panel."""
        return None

    def info_width(self) -> str:
        """The info panel's width on wide pages (a CSS length)."""
        return "20rem"

    def display(self):
        """This page's built-in affordances (see :class:`GeneralOverviewDisplay`)."""
        from .patterns import GeneralOverviewDisplay

        return GeneralOverviewDisplay.defaults()

    def _overview_with_info(self, row):
        from mateu_ui.uidl import components as fluent

        main = self.overview(row)
        display = self.display()
        info = self.info(row) if display.info.shown() else None
        if info is None:
            return main
        # main + info on the one responsive grid: side by side on wide pages, stacked below 48rem.
        # The stacked order is the child order, which promote_info_slot flips (info first = on top).
        slots = (
            (fluent.Slotted(slot="info", content=info), fluent.Slotted(slot="main", content=main))
            if display.promote_info_slot.enabled()
            else (fluent.Slotted(slot="main", content=main), fluent.Slotted(slot="info", content=info))
        )
        return fluent.ResponsiveGrid(
            id="general-overview",
            columns=(fluent.GridTrack.fill(), fluent.GridTrack.fixed(self.info_width())),
            stack_below="48rem",
            grid_template_areas='"main info"',
            content=slots,
        )

    def component(self):
        from mateu_ui.uidl import components as fluent

        options = list(self.switcher_options())
        if not self.record and options:
            self.record = str(options[0][0])
        row = self.load(self.record) if self.record else None
        return fluent.VerticalLayout(
            spacing=True,
            content=(
                *(
                    ()
                    if getattr(self, "_switcher_in_trail", False)
                    else (fluent.FormField(field_id="record", label=self.record_label(), options=tuple(options)),)
                ),
                self._overview_with_info(row) if row is not None else self.empty_overview(),
            ),
        )
