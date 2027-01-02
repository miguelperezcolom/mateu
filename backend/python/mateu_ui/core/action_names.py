"""A component's action id may be written as the method's own name (``pick_line``): the wire has it in camelCase
(``pickLine``), which is what the browser sends back. Only for methods the camelCase id already reaches (the
application's own, not private): nothing else becomes callable."""

from __future__ import annotations

import inspect
from functools import lru_cache

from pydantic import BaseModel

from . import action_guard
from .naming import camel_case

#: What is the application's data, never a component.
_DATA = {"initial_data", "data", "state", "app_data", "app_state", "content"}


@lru_cache(maxsize=2048)
def aliases(type_: type) -> dict[str, str]:
    """``{own name: wire id}`` of the methods of a class whose two spellings differ."""
    return {
        name: camel_case(name)
        for name, value, klass in action_guard._members(type_)
        if "_" in name and inspect.isfunction(value)
        and (not action_guard._is_framework_class(klass) or action_guard._has_marker(value, action_guard.ACTION_MARKERS))
    }


def named(names: dict[str, str], action_id: str) -> str:
    """``action_id`` as the wire has it; of ``action-on-view-open_figure`` only the last part is a name."""
    before, dash, name = action_id.rpartition("-")
    return before + dash + names[name] if name in names else action_id


def name_the_actions(increment, registry, type_: type | None) -> None:
    """Renames, in the answer, the action ids written as a method's own name. ``type_``: the view of the request;
    a server side component inside the answer says its own."""

    def walk(node, names: dict[str, str]) -> None:
        if isinstance(node, BaseModel):
            own = getattr(node, "server_side_type", None)
            if own:
                found = registry.known_type(own)
                names = aliases(found) if found is not None else {}
                for action in getattr(node, "actions", None) or []:
                    if names and getattr(action, "id", None):
                        _set(action, "id", named(names, action.id))
            for key in type(node).model_fields:
                value = getattr(node, key)
                if key == "action_id" or key.endswith("_action_id"):
                    if names and isinstance(value, str):
                        _set(node, key, named(names, value))
                # (a layout holds its components in "content"; rows are plain dicts, which have no fields to walk)
                elif key not in _DATA or key == "content":
                    walk(value, names)
        elif isinstance(node, (list, tuple)):
            for item in node:
                walk(item, names)

    names = aliases(type_) if type_ is not None else {}
    for fragment in getattr(increment, "fragments", None) or []:
        walk(getattr(fragment, "component", None), names)


def _set(node: BaseModel, key: str, value) -> None:
    node.__dict__[key] = value
