"""The selection of a page that selects in place (CollectionDetail's item, GeneralOverview's
record) kept in the page's URL as a query parameter — ``/hotels?item=h2`` — so a reload, a shared
link or Back/forward land on the same selection (mirrors Java's ``orchestrators.SelectionInUrl``):
selecting pushes the URL (``PushStateToHistory``), a route LOAD reads it back."""

from __future__ import annotations

from contextvars import ContextVar
from urllib.parse import quote, unquote_plus

from mateu_ui.dtos import UICommand, UIIncrement

#: The route of the request in flight as it arrived, query included (the handler strips the query
#: before resolving). Per request, so a ContextVar.
route_with_query: ContextVar[str | None] = ContextVar("mateu_route_with_query", default=None)

#: CollectionDetail's query parameter (Java's ``CollectionDetail.URL_PARAMETER``).
ITEM = "item"
#: GeneralOverview's query parameter (Java's ``GeneralOverview.URL_PARAMETER``).
RECORD = "record"


def _route(rq) -> str:
    return route_with_query.get() or rq.route or ""


def from_url(rq, name: str) -> str | None:
    """The value of query parameter ``name`` of the page's URL: the request's own query, else the
    query the route carries."""
    from ..request_context import current_request

    in_flight = current_request()
    if in_flight is not None:
        value = (in_flight.query_params or {}).get(name)
        if value is not None and str(value).strip():
            return str(value)
    route = _route(rq)
    if "?" not in route:
        return None
    for pair in route.split("?", 1)[1].split("&"):
        key, _, value = pair.partition("=")
        if unquote_plus(key) == name:
            value = unquote_plus(value)
            return value if value.strip() else None
    return None


def url_with(route: str | None, name: str, value: str) -> str:
    """The page's URL with ``name`` set to ``value``, every other query parameter kept."""
    route = route or ""
    path, _, query = route.partition("?")
    kept = [
        pair
        for pair in (query.split("&") if query else [])
        if pair and unquote_plus(pair.partition("=")[0]) != name
    ]
    kept.append(quote(name, safe="") + "=" + quote(str(value), safe=""))
    return path + "?" + "&".join(kept)


def with_selection_in_url(answer: UIIncrement, rq, target: str | None, name: str, value) -> UIIncrement:
    """The answer with the selection written into the page's URL — the PushStateToHistory first,
    as Java's request-level updateUrl puts it."""
    if value is None or not str(value).strip():
        return answer
    push = UICommand(
        target_component_id=target, type="PushStateToHistory", data=url_with(_route(rq), name, str(value))
    )
    return answer.model_copy(update={"commands": [push, *(answer.commands or [])]})
