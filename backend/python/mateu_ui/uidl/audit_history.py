"""An audit trail on a view: the History button and its dialog (Java's ``Auditable``,
``AuditEntry`` and ``AuditFilters``)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from typing import Annotated

from .listing import ListingData, Pageable
from .markers import GroupBy


@dataclass
class AuditEntry:
    """One field-level change of an audited record. The history listing groups the entries by
    ``when`` (every save writes its field changes with the same timestamp), so each group reads as
    ONE VERSION of the record — a version-by-version diff (old → new per field). The Python analogue
    of ``io.mateu.uidl.data.AuditEntry``."""

    when: Annotated[datetime | None, GroupBy()] = None
    who: str | None = None
    action: str | None = None
    field: str | None = None
    old_value: str | None = None
    new_value: str | None = None


@dataclass
class AuditFilters:
    """The history dialog's filters (Java's ``io.mateu.uidl.data.AuditFilters``)."""

    date_from: date | None = None
    date_to: date | None = None
    action: str | None = None
    field: str | None = None
    value: str | None = None


class Auditable:
    """Declared by a view (a :class:`Crud`, a listing, a form) that exposes an audit trail. Mateu
    adds the History action — a button on a listing's toolbar — which opens a dialog listing what
    :meth:`history` returns: searchable, filterable by :class:`AuditFilters`, paged, grouped by save
    moment. The Python analogue of ``io.mateu.uidl.interfaces.Auditable`` (.NET's ``IAuditable``)."""

    #: the action the History button dispatches
    HISTORY_ACTION = "history"
    #: the history dialog island's state marker: its ``search`` is the history's
    ISLAND_MARKER = "_mateuAuditHistory"

    def history(
        self, search_text: str, filters: AuditFilters, pageable: Pageable, http=None
    ) -> ListingData:
        raise NotImplementedError
