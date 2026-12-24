"""An :class:`Auditable` view's History: the dialog listing its audit trail and that dialog's own
search (Java's ``AuditActionRunner`` + ``AuditHistoryListing``)."""

from __future__ import annotations

from mateu_ui.dtos import (
    ClientSideComponent,
    DialogMetadata,
    ServerSideComponent,
    UIFragment,
    UIIncrement,
)
from mateu_ui.uidl import (
    AuditEntry,
    AuditFilters,
    Auditable,
    Filterable,
    Listing,
    Searchable,
)

from .. import action_guard
from ..audited_fields import KeptFields, fields_kept_from, record_classes, visible_trail
from ..registry import type_name
from ._base import MixinBase
from ..mapper._common import _id
from ._common import RunActionRq


class AuditHistory(Listing[AuditEntry], Searchable, Filterable[AuditFilters]):
    """The history dialog's listing: searchable, filterable by :class:`AuditFilters`, over what the
    audited view's ``history(...)`` returns (Java's ``AuditHistoryListing``)."""

    def __init__(self, auditable: Auditable | None = None, kept: KeptFields | None = None):
        self.auditable = auditable
        #: the names of the fields the caller may not see: the entries about them are not theirs either
        self.kept = kept or KeptFields()

    def search(self, request, http=None):
        filters = self.filters(request) or AuditFilters()
        return visible_trail(
            lambda page: self.auditable.history(request.search_text, filters, page, http),
            self.kept, request.pageable, type_name(type(self.auditable)),
        )


def claims(cls, rq: RunActionRq) -> bool:
    """Whether the audit trail answers the request: ``history`` on an Auditable view, and the
    history dialog's own ``search`` (its island carries the marker). Checked before the view's own
    handlers: a crud would answer ``history`` with "no such action" and the dialog's ``search`` with
    the crud's rows."""
    if not (isinstance(cls, type) and issubclass(cls, Auditable)):
        return False
    if rq.action_id == Auditable.HISTORY_ACTION:
        return True
    state = rq.component_state or {}
    return rq.action_id == "search" and state.get(Auditable.ISLAND_MARKER) is True


class AuditHandlerMixin(MixinBase):
    def audited_type(self, rq: RunActionRq):
        """The Auditable view the request names (by type, else by route) when the audit trail
        answers it; else None."""
        if rq.action_id not in (Auditable.HISTORY_ACTION, "search"):
            return None
        cls = self.registry.resolve(rq.server_side_type, rq.route)
        if cls is None and rq.route:
            owner = self.registry.resolve_by_prefix(rq.route)
            cls = owner[0] if owner is not None else None
        return cls if claims(cls, rq) else None

    def audit_action(self, cls, rq: RunActionRq) -> UIIncrement:
        action_guard.ensure_class_access(self.mapper, cls)
        listing = AuditHistory(cls(), fields_kept_from(self.mapper, record_classes(cls)))
        if rq.action_id != Auditable.HISTORY_ACTION:
            # the dialog's listing searching: the history's rows
            return self.listing_search(listing, rq)
        mapped = self.mapper.map_listing(AuditHistory, rq.consumed_route or rq.route or "")
        # the listing itself, without the page frame around it (Java's island holds the listing)
        page = mapped.children[0]
        crud = page.children[-1]
        island = ServerSideComponent(
            id=_id(),
            # the AUDITED view's type: the client sends it back with every action of the dialog,
            # and the listing is rebuilt over the audited view each time
            server_side_type=type_name(cls),
            route=rq.consumed_route,
            initial_data={Auditable.ISLAND_MARKER: True},
            style="width: 100%;",
            actions=mapped.actions,
            triggers=mapped.triggers,
            children=[crud],
        )
        dialog = ClientSideComponent(
            metadata=DialogMetadata(
                header_title="History",
                width="80vw",
                height="70vh",
                resizable=True,
                # Java's Dialog builder: no close button in the header (the dialog closes on Esc)
                close_button_on_header=False,
                content=island,
            ),
            id=_id(),
        )
        return UIIncrement(
            fragments=[UIFragment(target_component_id=self.target(rq), component=dialog, action="Add")]
        )
