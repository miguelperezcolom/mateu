"""A list embedded in a page (a ``Subresource()`` or any orchestrator field: a list in a tab) moves
INSIDE its tab: New, open, Edit, Cancel, Back and Save draw the next page of the crud where the list
was, and the host page, its address and its window title stay as they are.

A crud on a page of its own answers those buttons with a navigation to its ``/new``, ``/{id}``,
``/{id}/edit``. Embedded, that navigation took the browser out of the record. Here it is followed on
the server and its page answered in place, as an embedded EditableView does with its editor.

What the page needs for the NEXT request travels in its state: that it is embedded, where inside the
crud it is, and what the host fixes (its scope: ``{bookingId: 7}``) — the forms have no such field, so
without it Create would not know which record its rows belong to and Cancel would lose the page's scope
(Java's ``RoutedPage`` + ``CrudNavigationAdjuster``).
"""

from __future__ import annotations

from typing import Any

from mateu_ui.dtos import ServerSideComponent, UICommand, UIFragment, UIIncrement
from mateu_ui.uidl import Message, MessageVariant

from .. import islands, page_scope, routed_tabs, scope_seals, subresources
from ..naming import camel_case
from ..reflection import view_fields
from ..registry import normalize, type_name
from ._common import RunActionRq

#: Where inside the crud the page is: ``""`` (the listing), ``/new``, ``/{id}``, ``/{id}/edit``.
INNER_ROUTE_KEY = "_islandRoute"
#: What the host page fixes of the crud, in the state of the crud's own pages (Java's ``_pageScope``).
SCOPE_KEY = "_pageScope"
#: The commands that would tell the whole window what only happened in one of its tabs.
_WINDOW_COMMANDS = ("SetWindowTitle", "PushStateToHistory")


def is_embedded(rq: RunActionRq) -> bool:
    return islands.EMBEDDED_MARKER in islands.island_flags() or islands.EMBEDDED_MARKER in (
        islands.markers_of_state(rq.component_state)
    )


def scope_of(mapper, cls, rq: RunActionRq) -> dict[str, Any]:
    """What the host fixes of the orchestrator: what its page sealed (``scope_seals``: a request
    without the seal is refused). An orchestrator none of whose fields is context keeps the values
    its page seeded it with: carried by the page, else (the island's first load) its initial data."""
    fixed = scope_seals.fixed_scope(mapper, cls, rq)
    if fixed is not None:
        return scope_seals.sealed(fixed)
    state = rq.component_state or {}
    carried = state.get(SCOPE_KEY)
    if isinstance(carried, dict):
        return dict(carried)
    return {
        wire: state[wire]
        for wire in subresources.own_fields(cls)
        if state.get(wire) is not None
    }


def handle(mapper, cls, base_route: str, rq: RunActionRq, inner, record_types=()) -> UIIncrement:
    """``inner(rq)`` for an embedded list: the request put where its page says it is, and the answer
    kept inside the island. ``record_types``: what its forms edit."""
    base = base_route.rstrip("/")
    scope = scope_of(mapper, cls, rq)
    seal = scope_seals.token_of(rq)
    hides_title = (rq.component_state or {}).get(subresources.HIDE_TITLE_MARKER) not in (None, "", False)
    if routed_tabs.request_route() and subresources.hides_title(routed_tabs.request_route()):
        hides_title = True
    state = {**(rq.component_state or {}), **scope}
    route = "/" + normalize(rq.route)
    within = route == base or route.startswith(base + "/")
    inner_route = route[len(base):] if within else ""
    if rq.action_id and inner_route == "" and isinstance(state.get(INNER_ROUTE_KEY), str):
        inner_route = state[INNER_ROUTE_KEY]
    came_from = inner_route
    rq = rq.model_copy(update={"route": base + inner_route, "component_state": state})
    # the request's route as the mapping reads it (the listing's title and its fixed filters),
    # whichever way the client named the island
    marked = f"{base}{inner_route}?{subresources.EMBEDDED_MARKER}=1"
    if hides_title:
        marked += f"&{subresources.HIDE_TITLE_MARKER}=1"
    if scope:
        marked += f"&{subresources.SCOPE_MARKER}=" + ",".join(scope)
    if seal:
        marked += f"&{scope_seals.SEAL_MARKER}={seal}"
    token = routed_tabs.set_request_route(marked) if subresources.EMBEDDED_MARKER not in (
        routed_tabs.request_route() or ""
    ) else None
    try:
        answer = inner(rq)
        going = next((c for c in answer.commands or [] if c.type == "NavigateTo"), None)
        target = going.data if going is not None and isinstance(going.data, str) else None
        if target is not None and (target.rstrip("/") == base or target.startswith(base + "/")):
            # one of the crud's own pages: drawn here, with what the navigation had to say
            inner_route = target[len(base):].rstrip("/")
            page = inner(rq.model_copy(update={
                "route": base + inner_route, "action_id": "", "parameters": {},
                "component_state": dict(scope), "known_structure_hash": None,
            }))
            answer = page.model_copy(update={
                "commands": [
                    *(c for c in answer.commands if c is not going), *(page.commands or []),
                ],
                "messages": [*(answer.messages or []), *(page.messages or [])],
            })
    finally:
        if token is not None:
            routed_tabs.reset_request_route(token)
    carried: dict[str, Any] = {islands.EMBEDDED_MARKER: True}
    if hides_title:
        carried[subresources.HIDE_TITLE_MARKER] = True
    shown = scope_seals.readable(mapper, cls, scope)
    if shown:
        carried[SCOPE_KEY] = shown
    if seal:
        carried[scope_seals.SEAL_MARKER] = seal
    if came_from and not inner_route:
        # back on the list: the client keeps one state for the tab, and the record's values left in
        # it would be read as the list's filters
        carried.update(_forgotten(state, record_types, scope))
    return _kept_inside(cls, answer, carried, shown, inner_route)


def of_no_parent(mapper, cls, base_route: str, rq: RunActionRq) -> UIIncrement | None:
    """The answer of a list with no parent (its seal says so, whatever else the request carries: a record
    still being created, a page that gives it an empty one): no rows, and nothing to do in it. Its store is
    not asked.
    None for any other list, and for the list's own drawing."""
    route, base = normalize((rq.route or "").split("?", 1)[0]), normalize(base_route)
    if route.startswith(scope_seals.SUBRESOURCE_PREFIX):
        base = "/".join(route.split("/")[:3])  # a list with no route of its own: _subresource/<page>/<field>
    inside = route != base and route.startswith(f"{base}/" if base else "")
    if (rq.action_id in (None, "") and not inside) or not (why := scope_seals.no_parent(mapper, cls, rq)):
        return None
    if rq.action_id != "search":
        text = "Save the record first" if why == page_scope.NOT_STORED else "There is no record to work on here."
        return UIIncrement.of(messages=[Message(text=mapper.T(text), variant=MessageVariant.INFO).to_wire()])
    state = rq.component_state or {}
    page: dict[str, Any] = {"content": [], "pageSize": state.get("size") or 10, "pageNumber": 0, "totalElements": 0}
    return UIIncrement.of(fragments=[
        UIFragment(target_component_id=rq.initiator_component_id or "", data={"crud": {"page": page}}, action="Replace")
    ])


def _forgotten(state: dict, record_types, scope: dict) -> dict[str, None]:
    names = {
        camel_case(f.name) for t in record_types if isinstance(t, type) for f in view_fields(t)
    }
    return {k: None for k in state if k.split("-", 1)[0] in names and k not in scope}


def _kept_inside(cls, answer: UIIncrement, carried: dict, scope: dict, inner_route: str) -> UIIncrement:
    own = type_name(cls)
    fragments = []
    for fragment in answer.fragments or []:
        page = _own_page(fragment.component, own)
        if page is not None:
            # a drawer over the list is no page of its own: its route stays the list's
            stamps = carried if page is not fragment.component else {**carried, INNER_ROUTE_KEY: inner_route}
            initial = page.initial_data if isinstance(page.initial_data, dict) else {}
            # the list's own state names its scope as the crud's fields; a form's fields are its record's
            seeds = initial or scope
            page.initial_data = {**seeds, **stamps}
            if page is fragment.component:
                sent = fragment.state if isinstance(fragment.state, dict) else {}
                fragment = fragment.model_copy(update={"state": {**seeds, **sent, **stamps}})
        fragments.append(fragment)
    commands: list[UICommand] = [c for c in answer.commands or [] if c.type not in _WINDOW_COMMANDS]
    return answer.model_copy(update={"fragments": fragments, "commands": commands})


def _own_page(component, own: str) -> ServerSideComponent | None:
    """The crud's own page a fragment draws: itself, or the content of the drawer it draws."""
    if isinstance(component, ServerSideComponent):
        return component if component.server_side_type == own else None
    content = getattr(getattr(component, "metadata", None), "content", None)
    # a drawer's form sits under its error banner when a save failed
    for inside in (content, *(getattr(content, "children", None) or [])):
        if isinstance(inside, ServerSideComponent) and inside.server_side_type == own:
            return inside
    return None
