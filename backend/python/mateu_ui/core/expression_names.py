"""A field's name changes on the wire (``birth_date`` → ``birthDate``), and a client-side expression is
evaluated against the wire's names: one that says ``state.birth_date`` silently never holds. Said once in
the log when the view is registered, with the name it should have."""

from __future__ import annotations

import logging
import re
from typing import Any, Iterator

from .naming import camel_case
from .reflection import view_fields

_log = logging.getLogger("mateu.expressions")
_NAMED = re.compile(r"""\bstate(?:\??\.(\w+)|\[\s*['"](\w+)['"]\s*\])""")
_ATTRIBUTES = ("value", "expr", "expression", "filter", "condition")


def _expressions(cls: type, fields) -> Iterator[str]:
    declared: list[Any] = [
        *cls.__dict__.get("__mateu_rules__", ()),
        *getattr(cls, "__mateu_validations__", ()),
        *getattr(cls, "__mateu_triggers__", ()),
        *(marker for f in fields for marker in f.markers),
    ]
    for item in declared:
        for attribute in _ATTRIBUTES:
            text = getattr(item, attribute, None)
            if isinstance(text, str) and "state" in text:
                yield text


def check_expression_names(cls: type) -> None:
    try:
        fields = view_fields(cls)
        renamed = {f.name: camel_case(f.name) for f in fields if camel_case(f.name) != f.name}
        if not renamed:
            return
        said: set[str] = set()
        for text in _expressions(cls, fields):
            for match in _NAMED.finditer(text):
                name = match.group(1) or match.group(2)
                if name in renamed and name not in said:
                    said.add(name)
                    _log.warning(
                        "%s.%s: an expression names state.%s, which the screen does not have; write state.%s: %s",
                        cls.__module__, cls.__qualname__, name, renamed[name], text,
                    )
    except Exception as error:  # noqa: BLE001 - a diagnostic must not stop the registration
        _log.debug("expression names of %s not checked (%s)", cls.__qualname__, error)
