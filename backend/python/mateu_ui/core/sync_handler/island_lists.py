"""A list embedded in a page (a ``Subresource()`` or any orchestrator field: a list in a tab) moves
INSIDE its tab: New, open, Edit, Cancel, Back and Save draw the next page of the crud where the list
was, and the host page, its address and its window title stay as they are.

A crud on a page of its own answers those buttons with a navigation to its ``/new``, ``/{id}``,
``/{id}/edit``. Embedded, that navigation took the browser out of the record. Here it is followed on
the server and its page answered in place, as an embedded EditableView does with its editor.

What the page needs for the NEXT request travels in its state: that it is embedded, where inside the
crud it is, and what the host fixes (its scope: ``{bookingId: 7}``) — the forms have no such field, so
without it Create would not know whose rows it adds to and Cancel would go back to everybody's
(Java's ``RoutedPage`` + ``CrudNavigationAdjuster``).
"""

from __future__ import annotations

from contextvars import ContextVar
from typing import Any

from mateu_ui.dtos import ServerSideComponent, UICommand, UIIncrement

from .. import islands, routed_tabs, subresources
from ..naming import camel_case
from ..reflection import view_fields
from ..registry import normalize, type_name
from ._common import RunActionRq

#: Where inside the crud the page is: ``""`` (the listing), ``/new``, ``/{id}``, ``/{id}/edit``.
INNER_ROUTE_KEY = "_islandRoute"
#: What the host page fixes of the crud, in the state of the crud's own pages (Java's ``_pageScope``).
SCOPE_KEY = "_pageScope"
#: True while an embedded list with no parent answers (its page marked it, and nothing gave it one).
NO_PARENT: ContextVar[bool] = ContextVar("mateu_list_without_parent", default=False)


def without_parent(rq: RunActionRq):
    """What a list with no parent answers instead of asking its store: no rows to a search, nothing
    but a note to any other action (its own drawing, ``""``, goes on as usual); else None."""
    from mateu_ui.dtos import Message as MessageDto, UIIncrement as Increment

    marked = NO_PARENT.get() or bool((rq.component_state or {}).get(subresources.NO_PARENT_MARKER))
    if not marked or rq.action_id in (None, ""):
        return None
    if rq.action_id == "search":
        return "no rows"
    new = (rq.component_state or {}).get(subresources.NO_PARENT_MARKER) == "new"
    text = "Save the record first" if new else "There is no record to work on here."
    return Increment.of(messages=[MessageDto(variant="info", position="middle", title="", text=text, duration=5000)])

#: The commands that would tell the whole window what only happened in one of its tabs.
_WINDOW_COMMANDS = ("SetWindowTitle", "PushStateToHistory")


def is_embedded(rq: RunActionRq) -> bool:
    return islands.EMBEDDED_MARKER in islands.island_flags() or islands.EMBEDDED_MARKER in (
        islands.markers_of_state(rq.component_state)
    )


def scope_of(cls, rq: RunActionRq) -> dict[str, Any]:
    """The orchestrator's own fields the host gave a value: carried by the page, else (the island's
    first load) the ones its initial data brings. What the page carries wins over a form field of
    the same name."""
    state = rq.component_state or {}
    carried = state.get(SCOPE_KEY)
    if isinstance(carried, dict):
        return dict(carried)
    return {
        wire: state[wire]
        for wire in subresources.own_fields(cls)
        if state.get(wire) is not None
    }


def handle(cls, base_route: str, rq: RunActionRq, inner, record_types=()) -> UIIncrement:
    """``inner(rq)`` for an embedded list: the request put where its page says it is, and the answer
    kept inside the island. ``record_types``: what its forms edit."""
    base = base_route.rstrip("/")
    scope = scope_of(cls, rq)
    # what the server said when it drew the list holds for its later requests: a parent named by a
    # request does not make a list whose page gave it none
    orphan = bool((rq.component_state or {}).get(subresources.NO_PARENT_MARKER))
    orphan_token = NO_PARENT.set(orphan)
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
        NO_PARENT.reset(orphan_token)
        if token is not None:
            routed_tabs.reset_request_route(token)
    carried: dict[str, Any] = {islands.EMBEDDED_MARKER: True}
    if orphan:
        carried[subresources.NO_PARENT_MARKER] = (rq.component_state or {})[subresources.NO_PARENT_MARKER]
    if hides_title:
        carried[subresources.HIDE_TITLE_MARKER] = True
    if scope:
        carried[SCOPE_KEY] = scope
    if came_from and not inner_route:
        # back on the list: the client keeps one state for the tab, and the record's values left in
        # it would be read as the list's filters
        carried.update(_forgotten(state, record_types, scope))
    return _kept_inside(cls, answer, carried, scope, inner_route)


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
