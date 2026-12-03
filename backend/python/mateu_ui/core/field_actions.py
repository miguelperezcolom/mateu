"""A field's own buttons — ``FieldAction()`` markers (mirrors Java's ``FieldActionsReader`` and the
field-action leg of ``RunMethodActionRunner``).

A field declares them; the field carries them on the wire as ``fieldActions`` (each dispatching
``fieldaction-<field>-<method>``, camelCase names), the view advertises those ids, and an id
resolves ONLY to a method one of the view's fields declares, on a field the caller sees — any
other ``fieldaction-`` id is a crafted one and answers 403. The method may take a
:class:`~mateu_ui.uidl.FieldActionEvent`, built from the request's ``_fieldId`` / ``_value`` /
``_language`` parameters and its origin. Experimental.
"""

from __future__ import annotations

import inspect

from mateu_ui.uidl import FieldAction, FieldActionEvent

from .naming import camel_case, humanize
from .reflection import view_fields

#: ``fieldaction-<field>-<method>``.
PREFIX = "fieldaction-"


def of(f) -> list[FieldAction]:
    """The field's declarations, in declaration order."""
    return [m for m in f.markers if isinstance(m, FieldAction)]


def id_of(f, action: FieldAction) -> str:
    """The id a field's action answers to, on the class declaring the field."""
    return PREFIX + camel_case(f.name) + "-" + camel_case(action.method)


def label_of(action: FieldAction) -> str:
    """The declared label, else the method's name humanized (``clean_up`` → "Clean up")."""
    return action.label if action.label else humanize(action.method)


def find(type_, action_id: str | None):
    """``(field, marker)`` of the declaration ``action_id`` names on ``type_``; None when none
    does."""
    if not action_id or not action_id.startswith(PREFIX):
        return None
    for f in view_fields(type_):
        for action in of(f):
            if id_of(f, action) == action_id:
                return f, action
    return None


def method_of(type_, action: FieldAction):
    """The plain function of ``type_`` the declaration names (by its camelCase name, so
    ``clean_up`` and ``cleanUp`` both work); never a ``_``-prefixed member, a nested class, a
    static/class method object or a callable attribute. None when there is none."""
    wanted = camel_case(action.method)
    for klass in type_.__mro__:
        for name, val in vars(klass).items():
            if name.startswith("_") or camel_case(name) != wanted:
                continue
            return val if inspect.isfunction(val) else None
    return None


def event_of(rq) -> FieldActionEvent:
    """The event a field's action is told, from the request (Java's
    ``RunMethodActionRunner.fieldActionEvent``): an origin the client did not send reads as
    ``unknown``."""
    from .sync_handler._common import ActionOrigin

    sent = getattr(rq, "parameters", None) or {}
    field_id = sent.get("_fieldId")
    language = sent.get("_language")
    origin = getattr(rq, "origin", None)
    return FieldActionEvent(
        field_id=field_id if isinstance(field_id, str) else None,
        value=sent.get("_value"),
        language=language if isinstance(language, str) else None,
        origin=origin if origin is not None else ActionOrigin(),
    )
