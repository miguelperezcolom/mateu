"""Every page any test draws, against ``editable_now``: a field that goes out with no input is locked. So the next
way to draw one without it is caught by whoever draws it first."""

from __future__ import annotations

from typing import Any

from mateu_ui.core import editable_now, page_values
from mateu_ui.core.naming import camel_case
from mateu_ui.uidl import Disabled, DisabledUnless, Hidden, Step


def _drawn(node: Any, cls: str, out: list[tuple[str, dict]]) -> None:
    if isinstance(node, list):
        for item in node:
            _drawn(item, cls, out)
    elif isinstance(node, dict):
        cls = node.get("serverSideType") or cls if node.get("type") == "ServerSide" else cls
        if node.get("type") == "FormField" and node.get("fieldId"):
            out.append((cls, node))
        for value in node.values():
            _drawn(value, cls, out)


def _declared(cls: type, key: str) -> Any:
    found = None
    for step in key.split("-"):
        found = next((f for f in editable_now._fields(cls) if camel_case(f.name) == step), None)
        if found is None:
            return None
        cls = found.type
    return found


def believed(handler: Any, answer: Any) -> list[str]:
    """What ``answer`` draws with no input and a request would still say; and what it draws with one, and is
    not taken from it."""
    fields: list[tuple[str, dict]] = []
    _drawn(answer.model_dump(mode="json", by_alias=True), "", fields)
    out = []
    handler_, rq = page_values._current.get()
    given = page_values._address(handler_, rq)
    for name, field in fields:
        cls = handler.registry.known_type(name) if name else None
        if not isinstance(cls, type) or editable_now.by_code(cls):
            continue
        key = str(field["fieldId"])
        if any(f.has(Step) for f in editable_now._fields(cls)) and not editable_now._result_step(cls) & {key}:
            continue  # a step the user went past is drawn as a summary: they can go back and type
        locks = page_values._locks(handler, cls)
        locked = locks[key] or key in given if key in locks else None
        shown = field.get("readOnly") or field.get("propertyRow") or field.get("propertyCell") or field.get("stereotype") in editable_now.SHOWN
        if locked is not None and bool(shown) != bool(locked):
            # one disabled or hidden goes out as an input, with a rule that shuts it
            declared = _declared(cls, key)
            if key in given or key in editable_now.unseen(handler.mapper, cls) or not editable_now.locks(handler.mapper, cls)[key]:
                continue  # it is its page's to say, or not for the caller to see
            if shown or declared is None or not any(declared.has(m) for m in (Disabled, DisabledUnless, Hidden)):
                out.append(f"{name}.{key} is {'not ' if shown else ''}locked")
    return out
