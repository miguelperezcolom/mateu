"""A record a crud or a listing does not have (a stale link, a mistyped id): the page says so, and draws no
form. A blank one looked like a record, and the lists it embeds asked their store with no parent."""

from __future__ import annotations

from mateu_ui.uidl.more_components import NotFound
from mateu_ui.uidl.messages import UserFacingException

RECORD_GONE = "This record no longer exists. Reload the list to see the current records."


class RecordNotFound(UserFacingException):
    """Opening it answers the not-found page (Java's ``NotFoundPage``); an action, this message."""

    def __init__(self, record_id: object):
        super().__init__(RECORD_GONE)
        self.record_id = record_id

    def page(self, translate, base_route: str) -> NotFound:
        return NotFound(
            id="not-found",
            title=f"{translate('Not found')}: {self.record_id}",
            message=translate("It may have been deleted, or the link is wrong."),
            back_route="/" + base_route.strip("/"),
            back_label=translate("Go back"),
        )
