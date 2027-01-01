"""Crud, listings and their capabilities, paging and typed filters (Java's Crud / Listing / Searchable / Filterable / Navigable / Editable / Creatable / Deletable)."""

from __future__ import annotations

from dataclasses import (
    dataclass,
    field as dataclass_field,
)
from datetime import date
from enum import Enum
from typing import (
    Generic,
    Iterable,
    TypeVar,
)

from .messages import T


# ── Base classes ───────────────────────────────────────────────────────────────
@dataclass(frozen=True)
class SortSpec:
    """One sort criterion of a listing request."""

    field: str
    descending: bool = False


@dataclass(frozen=True)
class Pageable:
    """The page a listing request asks for (0-based page, page size, sort criteria)."""

    page: int = 0
    size: int = 10
    sort: tuple[SortSpec, ...] = ()


class FilterOperator(Enum):
    """The condition of a :class:`FilterCriterion` (mirrors ``io.mateu.uidl.data.FilterOperator``)."""

    #: value within [values[0], values[1]], both inclusive
    between = "between"
    #: value ≥ values[0]
    gte = "gte"
    #: value ≤ values[0]
    lte = "lte"
    #: value equal to any of the values
    in_ = "in"


@dataclass(frozen=True)
class FilterCriterion:
    """A crud search condition the plain filter values cannot hold — a date/number RANGE or a
    multi-select IN — with its values already converted to the field's type (dates, numbers, enum
    members). ``field`` is the entity attribute name. What a criteria-aware :meth:`Crud.find`
    receives to push ranges and IN lists down to the database (mirrors
    ``io.mateu.uidl.data.FilterCriterion``)."""

    field: str
    operator: FilterOperator
    values: tuple = ()


@dataclass(frozen=True)
class PageResult:
    """One page of results plus the total count — what a database-backed ``Crud.find`` returns
    (run the count + page queries inside)."""

    content: list
    total_elements: int


class Crud(Generic[T]):
    """Base for a CRUD view of ``T`` (the analogue of Java's AutoCrud / C#'s Crud<T>)."""

    #: Subclasses set the element type, or it is inferred from ``Crud[Foo]``.
    element_type: type | None = None

    def fetch(self, search: str | None) -> Iterable[T]:
        raise NotImplementedError

    def find(
        self, search_text: str | None, filters: dict, pageable: Pageable, criteria: tuple = ()
    ) -> PageResult | None:
        """Database pushdown: override to run the search+filter+sort+paginate as ONE query
        (count + page inside) and return the page with its real total — the framework then skips
        its in-memory pipeline entirely. Default ``None`` = keep the in-memory ``fetch`` pipeline.
        The Python analogue of Java's ``CrudStore.find``.

        An override that declares the ``criteria`` parameter receives the range and multi-select
        conditions TYPED, as :class:`FilterCriterion` entries (``between``/``gte``/``lte`` for date
        and ``RangeFilter`` number ranges, ``in`` for enum multi-selects, values converted to the
        field's type), and ``filters`` WITHOUT the keys those criteria came from — the plain
        equality values only (Java's ``FilterCriteriaBuilder``). An override with the older
        three-parameter signature keeps receiving the raw component state (camelCase keys; range
        bounds as ``<field>_from``/``<field>_to``, multi-selects as value lists)."""
        return None

    def get(self, id: str) -> T | None:
        for e in self.fetch(None):
            if self.id_of(e) == id:
                return e
        return None

    def save(self, entity: T) -> None:
        """Persists a created/edited entity. Override to store it: the default REFUSES with a
        user-facing "Not implemented" error naming this override (it used to do nothing, so a crud
        that only implemented :meth:`fetch` answered "Saved" and discarded every write — .NET's
        ``Crud<T>.Save`` refuses the same way, Java's ``AutoCrud.store()`` is abstract)."""
        raise self._not_implemented(f"save({self._element_name()})")

    def delete(self, id: str) -> None:
        """Removes an entity by id. Override to delete it from your store: the default REFUSES
        with a user-facing "Not implemented" error naming this override."""
        raise self._not_implemented("delete(id)")

    def _not_implemented(self, member: str) -> Exception:
        from .messages import UserFacingException

        name = type(self).__name__
        return UserFacingException(
            f"{name} cannot store changes yet: override {member} in {name}.",
            title="Not implemented",
        )

    def _element_name(self) -> str:
        element = self.element_type
        if element is None:
            for base in getattr(type(self), "__orig_bases__", ()):
                args = getattr(base, "__args__", ())
                if args and isinstance(args[0], type):
                    element = args[0]
                    break
        return element.__name__ if isinstance(element, type) else "entity"

    def csv_exportable(self) -> bool:
        """Override to return True and the listing toolbar offers "Export CSV" (action
        ``export-csv``), which downloads the WHOLE filtered result set (search text + smart
        search bar filters) as a CSV file, one column per visible entity field. The analogue of
        Java's ``Listing.csvExportable`` on an AutoCrud."""
        return False

    def excel_exportable(self) -> bool:
        """Override to return True to offer "Export Excel" (``export-excel``: the whole filtered
        result set). Shown only while a ``ListingExporter`` for ``ExportFormat.EXCEL`` is
        registered — Mateu ships no spreadsheet engine."""
        return False

    def pdf_exportable(self) -> bool:
        """Override to return True to offer "Export PDF" (``export-pdf``). Shown only while a
        ``ListingExporter`` for ``ExportFormat.PDF`` is registered — Mateu ships no PDF engine."""
        return False

    def bulk_bar(self) -> bool:
        """Override to return True and the toolbar actions that need a selection are drawn in a
        BULK BAR shown above the rows while some are selected instead of in the toolbar (Java's
        ``Listing.bulkBar()``). Experimental."""
        return False

    def infinite_scrolling(self) -> bool:
        """Bring the next page as the user reaches the end of the rows, instead of a pager (Java's
        ``Listing.infiniteScrolling()``). False by default. Experimental."""
        return False

    def grid_layouts(self) -> list[str]:
        """The layouts the USER may switch the results between — ``"table"``, ``"list"``,
        ``"cards"``, ``"masterDetail"`` — the first one being the default; empty (the default) or
        a single layout = no view switcher (Java's ``Crud.gridLayouts()``). Experimental."""
        return []

    @staticmethod
    def id_of(entity) -> str | None:
        v = getattr(entity, "id", None)
        return None if v is None else str(v)

    def display(self):
        """This crud's built-in affordances (the Redwood collection-container /
        create-edit-drawer ``displayOptions``): the New and Delete buttons (on / off / disabled),
        the edit drawer's "Save and next" (default off) and its error banner (default on). See
        :class:`mateu_ui.uidl.CrudDisplay`; e.g. ``dataclasses.replace(CrudDisplay.defaults(),
        create=Toggle.disabled)``."""
        from .patterns import CrudDisplay

        return CrudDisplay.defaults()

    def can_create(self) -> bool:
        """Whether the user may create records here (Java's ``Crud.canCreate()``). False drops the
        New button and refuses a forced ``new``/``create`` (403)."""
        return True

    def can_view(self) -> bool:
        """Whether a record has a page of its own (Java's ``Crud.canView()``). False makes the rows open
        nothing and answers not-found at ``/{id}``."""
        return True

    def can_edit(self) -> bool:
        """Whether the user may edit records here (Java's ``Crud.canEdit()``). False refuses a
        forced ``edit``/``save``/``save-and-next``/``update-row`` and the ``/{id}/edit`` route (403)."""
        return True

    def can_delete(self) -> bool:
        """Whether the user may delete records here (Java's ``Crud.canDelete()``). False drops the
        Delete button and refuses a forced ``delete`` (403)."""
        return True

    def edit_in_place(self) -> bool:
        """When True the record's page (``/orders/7``) is its EDIT form — Save and Reload in its
        toolbar, the unsaved-changes guard on, no ``/edit`` hop (Java's ``Crud.editInPlace()``).
        Opt-in: by default ``@record_page(edit_in_place=True)`` on the crud, else False. Needs the
        crud to edit (:meth:`can_edit`); an ``@edit_in_drawer`` crud keeps its drawer."""
        return bool(getattr(type(self), "__mateu_edit_in_place__", False))

    def reload_label(self) -> str:
        """The label of an edit-in-place record page's Reload (:meth:`edit_in_place`): it goes back
        to the record, reloaded from the store, discarding the edits."""
        return "Reload"

    def save_and_next_label(self) -> str:
        """The edit drawer's "Save and next" label."""
        return "Save and next"

    def next_id_after(self, current_id) -> str | None:
        """The id of the row that follows ``current_id`` in the listing, for the edit drawer's
        "Save and next" — None when it was the last one (the drawer then closes as after a plain
        save). The default walks ``fetch(None)`` in its own order; override to follow the user's
        filters/sort or to page through a large table."""
        if current_id is None:
            return None
        current = str(current_id)
        found = False
        for row in self.fetch(None):
            row_id = self.id_of(row)
            if found:
                return row_id
            found = row_id is not None and row_id == current
        return None


@dataclass(frozen=True)
class DateRange:
    """A from/to date interval for TYPED filter fields on declarative listings: declare a
    ``DateRange`` field in the Filters class and the smart search bar renders a from–to date
    widget; on search the ``<field>_from``/``<field>_to`` state keys are assembled back into a
    ``DateRange``, so ``search(...)`` receives it ready to apply. Either bound may be ``None``
    (open-ended). The Python analogue of ``io.mateu.uidl.data.DateRange``."""

    from_: "date | None" = None
    to: "date | None" = None

    @property
    def is_empty(self) -> bool:
        return self.from_ is None and self.to is None

    def contains(self, value) -> bool:
        """True when ``value`` falls inside the interval (``None`` bounds open)."""
        if value is None:
            return False
        return (self.from_ is None or value >= self.from_) and (self.to is None or value <= self.to)


@dataclass(frozen=True)
class NumberRange:
    """A min/max numeric interval for TYPED filter fields on declarative listings (the numeric
    counterpart of :class:`DateRange`)."""

    from_: "float | None" = None
    to: "float | None" = None

    @property
    def is_empty(self) -> bool:
        return self.from_ is None and self.to is None

    def contains(self, value) -> bool:
        if value is None:
            return False
        return (self.from_ is None or value >= self.from_) and (self.to is None or value <= self.to)


@dataclass(frozen=True)
class Bar:
    """A bar drawn in a listing cell, on a scale from 0 to ``scale``: a block from ``start`` to
    ``start + length``, in a tone — one row's span on a shared time axis (a trace's waterfall), a
    share of a total, a progress. A row field typed ``Bar`` is a ``bar`` column. ``scale`` 0 or less
    = 100; ``tone`` success | warning | danger | info | neutral (``None`` = the accent colour);
    ``label`` = the text alternative. The Python analogue of ``io.mateu.uidl.data.Bar``."""

    start: float = 0.0
    length: float = 0.0
    scale: float = 100.0
    tone: "str | None" = None
    label: "str | None" = None

    @staticmethod
    def percent(percent: float) -> "Bar":
        """A progress or a share: a block from 0 to ``percent``, on a scale of 100."""
        return Bar(0.0, float(percent), 100.0)


@dataclass(frozen=True)
class SelectedItem:
    """The item a :class:`Selector` reports as chosen: its id (stored as the field value) and
    its human label (shown next to it). The Python analogue of
    ``io.mateu.uidl.interfaces.SelectedItem``."""

    id: object
    label: str


class Selector:
    """Mixin for a :class:`Listing` that acts as a ``Searchable()`` field's selector dialog: the
    listing opens in a modal, every row shows a Select button, and ``selected`` maps the clicked
    row to the (id, label) pair written back into the field. The Python analogue of Java's
    ``Selector``."""

    def selected(self, row) -> SelectedItem:
        raise NotImplementedError

    def selected_items(self, rows: list) -> list:
        """The (id, label) pairs «Add selected» writes into a multi-valued field: the checked rows, each
        through :meth:`selected` unless overridden."""
        return [self.selected(row) for row in rows]


F = TypeVar("F")
R = TypeVar("R")
D = TypeVar("D")
E = TypeVar("E")
C = TypeVar("C")
I = TypeVar("I")  # noqa: E741 - the record id type, mirroring Java's <Id>


@dataclass(frozen=True)
class SearchRequest:
    """Everything a listing search receives, in one object: the free-text ``search_text``
    (populated when the listing is :class:`Searchable`), the hydrated ``filters`` object (when
    it is :class:`Filterable` — read it typed via ``Filterable.filters(request)``), the
    range/multi-select ``criteria`` the filters object cannot carry, and the :class:`Pageable`
    (page/size/sort). Adding a new search input in the future means adding a component here —
    the ``search(request, http)`` signature never changes. The Python analogue of
    ``io.mateu.uidl.data.SearchRequest``."""

    search_text: str = ""
    filters: object | None = None
    criteria: tuple = ()
    pageable: Pageable = dataclass_field(default_factory=Pageable)
    #: the framework's reserved id-set filter (``?ids=A,B``): the rows asked for, empty for all. A search
    #: that does not honour it is narrowed to them (Java's ``SearchRequest.ids``).
    ids: tuple[str, ...] = ()


class UploadEnabled:
    """A view that takes an uploaded file: a listing gets an Import button. The renderer sends the
    picked file to the app's ``/upload`` endpoint and hands its answer to :meth:`process_upload` as the
    file id. What it returns is the answer of the action, as of any other (Java's ``UploadEnabled``)."""

    def process_upload(self, file_id: str | None, request=None):
        raise NotImplementedError(f"{type(self).__name__}.process_upload")


@dataclass(frozen=True)
class GroupSummary:
    """One group of a ``GroupBy()`` listing: its value (as text), how many rows it has, its value
    for every ``Aggregate()`` column, and the ``@group_action`` ids it must NOT show (Java's
    ``GroupSummary``)."""

    value: str
    count: int
    aggregates: dict = dataclass_field(default_factory=dict)
    hidden_actions: tuple = ()


@dataclass(frozen=True)
class SummaryValue:
    """One value of a summary band line: its label (``Amount``), the value, how it reads
    (``money``, ``integer``, ``number``; None = as is) and an optional tone. Java's
    ``SummaryValue`` (since 3.0.23, EXPERIMENTAL)."""

    label: str
    value: object | None = None
    data_type: str | None = None
    tone: str | None = None


@dataclass(frozen=True)
class SummaryLine:
    """One line of a summary band: what it stands for (``EUR``; None = the only line) and its
    values. Java's ``SummaryLine`` (since 3.0.23)."""

    label: str | None = None
    values: tuple = ()


@dataclass(frozen=True)
class ListingSummaryBand:
    """The always-visible summary band of a listing (``@summary`` on the row class): one line per
    key, returned with every page so it follows the filters. Java's ``ListingSummaryBand``."""

    lines: tuple = ()


@dataclass(frozen=True)
class ListingData:
    """What a listing search returns: the ``Row`` objects plus an optional real total. With
    ``total_elements`` set the framework treats ``rows`` as the already-paged window (database
    pushdown); left ``None`` the framework sorts and paginates ``rows`` in memory. ``groups``: the
    ``GroupBy()`` summaries the search computed itself — when left None the framework synthesizes
    them (one per group value, counted over the returned rows; Java's
    ``ListingData.withSynthesizedGroups``). The Python analogue of ``io.mateu.uidl.data.ListingData``."""

    rows: list
    total_elements: int | None = None
    groups: list | None = None
    #: The size of the page ``rows`` is (with ``total_elements``): None = the size asked for.
    #: Java's ``ListingData.from(rows)`` answers one page holding every row (page size = rows).
    page_size: int | None = None
    #: The summary band (``@summary`` rows) the search computed itself; None = the framework
    #: computes it from the returned rows (Java's ``ListingData.withSynthesizedSummary``).
    summary: ListingSummaryBand | None = None

    @staticmethod
    def of(rows: Iterable) -> "ListingData":
        return ListingData(rows=list(rows))


class Listing(Generic[R]):
    """A listing: rows shown as a searchable, sortable, paginated grid. Implement
    ``search(request, http)`` to return the ``Row`` objects (a :class:`ListingData`, or any
    iterable) — that alone gives you the listing with column sorting and pagination; the Row
    type's fields become the columns.

    Every further feature is an optional capability, activated by DECLARING it as an extra
    base class:

    - :class:`Searchable` — free-text search box (``request.search_text``)
    - :class:`Filterable` ``[F]`` — filter bar built reflectively from ``F``
      (``self.filters(request)``)
    - :class:`Navigable` ``[Detail, Id]`` — rows open a read-only detail (``/:id``)
    - :class:`Editable` ``[Editor, Id]`` — records can be edited; WITHOUT :class:`Navigable`
      the editor opens in a drawer over the listing (the "editable listing" idiom)
    - :class:`Creatable` ``[Form, Id]`` — the New button + create form (``/new``)
    - :class:`Deletable` ``[Id]`` — row selection + the Delete button

    A listing with none of them is just the table. :class:`Crud` is simply a listing with all
    the capabilities; the Python analogue of Java's ``Listing<Row>`` + capability interfaces."""

    def search(self, request: SearchRequest, http=None) -> "ListingData | Iterable[R]":
        """The rows matching the request (``http`` — the inbound action request — is optional
        in overrides: implement ``search(self, request)`` if you don't need it)."""
        raise NotImplementedError

    def grid_layout(self) -> str:
        """The grid layout the renderer uses: ``"auto"`` (renderer decides), ``"table"``,
        ``"list"``, ``"cards"``, ``"masterDetail"`` or ``"tree"`` — tree shows hierarchical rows
        whose row type carries a self-referential children list, and is never auto-selected. The
        Python analogue of ``ListingBackend.gridLayout``."""
        return "auto"

    def grid_layouts(self) -> list[str]:
        """The layouts the USER may switch the results between — ``"table"``, ``"list"``,
        ``"cards"``, ``"masterDetail"``: the renderer draws a compact view switcher in the
        listing's toolbar, re-draws the rows already fetched in the chosen layout and remembers the
        choice per listing. The default is :meth:`grid_layout` when declared, else the first one
        listed. Empty (the default), a single layout or a ``"tree"`` listing = no switcher (Java's
        ``Listing.gridLayouts()``). Experimental."""
        return []

    def bulk_bar(self) -> bool:
        """Draw the toolbar actions that need a selection in a BULK BAR shown above the rows
        while some are selected ("3 selected · [actions] · Clear selection") instead of in the
        toolbar. False by default (Java's ``Listing.bulkBar()``). Experimental."""
        return False

    def infinite_scrolling(self) -> bool:
        """Bring the next page when the user reaches the end of the rows, instead of a pager: for a list that is
        read on and on (a mailbox, a feed). ``search`` is called page by page either way. False by default (Java's
        ``Listing.infiniteScrolling()``). Experimental."""
        return False

    def searches_on_opening(self) -> bool:
        """Whether the listing runs its search as soon as it opens. A search-first listing answers False: it opens
        empty and waits for the query (Java's ``Listing.searchesOnOpening()``)."""
        return True


class Filterable(Generic[F]):
    """Input capability: declaring it on a :class:`Listing` shows the filter bar, built
    reflectively from the ``F`` filters type — each field becomes a filter widget
    (``DateRange``/``NumberRange``/``set[SomeEnum]`` fields render range and multi-select
    widgets). The hydrated filters object travels inside the :class:`SearchRequest`; read it
    typed via :meth:`filters`. A listing that does not declare ``Filterable`` shows no filter
    bar and receives ``None`` filters. The filters type comes from the generic argument, or
    from the ``filters_class`` class attribute."""

    #: Explicit filters type; overrides the ``Filterable[F]`` generic argument when set.
    filters_class = None

    def filters(self, request: SearchRequest):
        """The hydrated filters object carried by the request, typed."""
        return request.filters


class Navigable(Generic[D, I]):
    """Interaction capability: declaring it on a :class:`Listing` makes rows clickable —
    clicking opens the read-only detail page (``/:id``) rendered from the object :meth:`view`
    returns."""

    def view(self, id, http=None) -> D:
        raise NotImplementedError


class Editable(Generic[E, I]):
    """Interaction capability: declaring it on a :class:`Listing` makes records editable — the
    detail gains an Edit button opening the form :meth:`edit` returns (``/:id/edit``), and
    submitting it calls :meth:`save` with the form state hydrated into an ``Editor`` instance.
    WITHOUT :class:`Navigable`, the editor opens in a DRAWER over the listing instead of
    navigating (the "editable listing" idiom, like ``@edit_in_drawer`` cruds)."""

    def edit(self, id, http=None) -> E:
        raise NotImplementedError

    def save(self, editor: E, http=None):
        """Persists the submitted edit-form state and returns the record id."""
        raise NotImplementedError


class Creatable(Generic[C, I]):
    """Interaction capability: declaring it on a :class:`Listing` adds the New button — it
    opens the blank (or pre-populated) form :meth:`creation_form` returns (``/new``), and
    submitting it calls :meth:`create` with the form state hydrated into a ``Form`` instance."""

    def creation_form(self, http=None) -> C:
        raise NotImplementedError

    def create(self, form: C, http=None):
        """Persists the submitted creation-form state and returns the new record's id."""
        raise NotImplementedError


class Deletable(Generic[I]):
    """Interaction capability: declaring it on a :class:`Listing` enables row selection and the
    Delete button — deleting calls :meth:`delete_all_by_id` with the selected ids."""

    def delete_all_by_id(self, selected_ids: list, http=None) -> None:
        raise NotImplementedError


class Restorable(Generic[I]):
    """Interaction capability (EXPERIMENTAL, W-V-DELETE-FEEDBACK): a deletable listing (a
    :class:`Crud`, a capability listing) that can bring deleted records back. Declaring it makes
    the delete UNDOABLE: Delete asks for no confirmation, deletes and answers a toast ("2 records
    deleted") with Undo, which calls :meth:`restore_all_by_id` with the same ids and refreshes the
    listing. Without it Delete keeps asking first. How records come back is the app's (a soft
    delete, a trash table…); restore must accept ids it no longer holds. (Java's
    ``io.mateu.uidl.interfaces.Restorable``, .NET's ``IRestorable<TId>``.)"""

    #: the reserved action an Undo of a delete runs
    RESTORE_ACTION = "restore-deleted"
    #: the action parameter carrying the ids to restore
    RESTORE_IDS = "_restoreIds"

    def restore_all_by_id(self, deleted_ids: list, http=None) -> None:
        raise NotImplementedError
