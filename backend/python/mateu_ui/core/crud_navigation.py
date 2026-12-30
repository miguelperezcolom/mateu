"""A page overriding a crud's sub-screen through an AUTHORED route (Java's ``CrudSubRouteNavigation``).

The authored entry answering ``<base>/:id``, ``<base>/:id/edit`` or ``<base>/new``, with ``<base>`` a crud or
a capability listing, shows its view model instead of the crud's screen. Over a ``Crud`` that page also gets
the crud's navigation: "Back to list" and "Edit" on the record page, "Cancel" on the editor and the creation
page, with the crud's action ids and routes. A method of the page with that name wins, and
``@no_crud_navigation`` turns the buttons off."""

from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass, field

from mateu_ui.uidl import Crud

from .naming import camel_case
from .registry import normalize


@dataclass(frozen=True)
class CrudSubPage:
    view_type: type
    #: (label, action id) for the page's toolbar and for its button bar
    toolbar: tuple[tuple[str, str], ...] = ()
    buttons: tuple[tuple[str, str], ...] = ()
    targets: dict[str, str] = field(default_factory=dict)


#: The navigation of the page being answered, for the mapper to draw.
current: ContextVar[CrudSubPage | None] = ContextVar("mateu_crud_sub_page", default=None)


def owns(view_type: type, action_id: str) -> bool:
    """Whether the page declares a method with that action id: then its button and behaviour win."""
    return any(camel_case(name) == action_id and callable(getattr(view_type, name, None))
               for name in dir(view_type) if not name.startswith("_"))


def sub_page(handler, rq) -> CrudSubPage | None:
    """The crud sub-screen override answering this request, or None."""
    from .mapper._common import crud_element_type, listing_types
    from .mapper.crud import _capable
    from .reflection import class_flag
    from .sync_handler.crud import _finds_in, _real_id

    route = (rq.route or "").split("?", 1)[0]
    match = handler.routes.match(route)
    if match is None or not match.entry.view_model:
        return None
    pattern = [s for s in normalize(match.entry.route).split("/") if s]
    path = [s for s in normalize(route).split("/") if s]
    if len(pattern) < 2 or len(pattern) != len(path):
        return None
    if pattern[-1] == "new":
        kind, base_length, record_id = "new", len(pattern) - 1, None
    elif pattern[-1] == "edit" and len(pattern) >= 3 and pattern[-2].startswith(":"):
        kind, base_length, record_id = "edit", len(pattern) - 2, path[-2]
    elif pattern[-1].startswith(":") and path[-1] != "new":
        kind, base_length, record_id = "view", len(pattern) - 1, path[-1]
    else:
        return None
    base = "/".join(path[:base_length])
    owner = handler.registry.resolve(None, base)
    if owner is None or (crud_element_type(owner) is None and listing_types(owner) is None):
        return None
    view_type = handler.registry.authored_type(match.entry.view_model)
    if view_type is None or crud_element_type(view_type) is not None or listing_types(view_type) is not None:
        return None
    # the page's own requests, or a load the crud would have answered with its screen
    ours = handler.registry.known_type(rq.server_side_type) if rq.server_side_type else None
    if rq.action_id and rq.server_side_type and ours is not view_type:
        return None
    # an island of the page loads itself on the page's route: it is no load of the page
    if ours is not None and ours is not view_type and ours is not owner and "__mateu_app__" not in ours.__dict__:
        return None
    # the record (or the new one) has to be open to the caller as the crud's own screen is
    base_route = "/" + base
    if kind == "new":
        handler.ensure_may_create(owner, base_route)
    else:
        handler.ensure_record_reachable(
            owner, base_route, record_id, edits=kind == "edit", real_id=_real_id(_finds_in(owner)))
    if not issubclass(owner, Crud) or view_type.__dict__.get("__mateu_no_crud_navigation__"):
        return CrudSubPage(view_type)
    list_route = base_route
    if kind == "new":
        return CrudSubPage(view_type, buttons=(("Cancel", "cancel-new"),), targets={"cancel-new": list_route})
    if kind == "edit":
        return CrudSubPage(view_type, buttons=(("Cancel", "cancel-edit"),),
                           targets={"cancel-edit": f"{list_route}/{record_id}"})
    toolbar, targets = [("Back to list", "cancel-view")], {"cancel-view": list_route}
    if not class_flag(owner, "__mateu_read_only__", False) and _capable(owner(), "can_edit"):
        toolbar.append(("Edit", "edit"))
        targets["edit"] = f"{list_route}/{record_id}/edit"
    return CrudSubPage(view_type, toolbar=tuple(toolbar), targets=targets)
