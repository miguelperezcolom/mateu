"""A record a crud or a listing does not have (a stale link, a mistyped id): the page says so, and draws no
form. A blank one looked like a record, and the lists it embeds asked their store with no parent."""

from __future__ import annotations

from mateu_ui.uidl.more_components import NotFound
from mateu_ui.uidl.messages import RecordNotFound

RECORD_GONE = "This record no longer exists. Reload the list to see the current records."


def not_found_page(missing: RecordNotFound, translate, base_route: str) -> NotFound:
    return NotFound(
        id="not-found",
        title=missing.message or f"{translate('Not found')}: {missing.record_id}",
        message=translate("It may have been deleted, or the link is wrong."),
        back_route="/" + base_route.strip("/"),
        back_label=translate("Go back"),
    )
