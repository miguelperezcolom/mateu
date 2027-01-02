"""What the user is told when an action fails — the Python twin of Java's ``ErrorBoundary``.

A :class:`~mateu_ui.uidl.UserFacingException` (anywhere in the ``__cause__``/``__context__`` chain)
shows its title and message; a pydantic ``ValidationError`` shows its validation messages; anything
else is a bug — a generic message with a 12-character reference the exception is logged under at
ERROR. ``MATEU_ERRORS_DETAILED=true`` restores the raw exception in the toast, for development.
The texts are the same in the three backends.
"""

from __future__ import annotations

import logging
import os
import re
import uuid

from pydantic import ValidationError

from mateu_ui.core.naming import camel_case
from mateu_ui.uidl import UserFacingException

log = logging.getLogger("mateu.errors")

GENERIC_TITLE = "Something went wrong"
GENERIC_TEXT = "An unexpected error occurred. Reference: "
DETAILED_ENV = "MATEU_ERRORS_DETAILED"


def _chain(error: BaseException):
    seen: set[int] = set()
    e: BaseException | None = error
    while e is not None and id(e) not in seen:
        seen.add(id(e))
        yield e
        e = e.__cause__ or e.__context__


def _message(title: str, text: str) -> dict:
    return {
        "variant": "error", "position": "middle", "title": title, "text": text, "duration": 0,
        "persistence": "sticky",
    }


def describe(
    error: BaseException,
    action_id: str | None = None,
    detailed: bool | None = None,
    reference: str | None = None,
) -> dict:
    """The error toast (wire ``Message`` dict) for ``error``, logging it when it is a bug."""
    known = _intended(error)
    if known is not None:
        return known
    # the request's correlation id when the adapter has one (also in X-Mateu-Correlation-Id)
    reference = _logged(error, action_id, reference)
    show = detailed if detailed is not None else os.environ.get(DETAILED_ENV, "").lower() == "true"
    if show:
        source = list(_chain(error))[-1]
        return _message(type(source).__name__, f"{source} (ref {reference})")
    return _message(GENERIC_TITLE, GENERIC_TEXT + reference)


def describe_without_details(
    error: BaseException, action_id: str | None = None, reference: str | None = None
) -> dict:
    """:func:`describe` for an answer that must never carry the raw exception, whatever the dev
    mode (a plain JSON body such as the upload endpoint's): the intended message, else the generic
    one with the reference the exception is logged under."""
    known = _intended(error)
    if known is not None:
        return known
    return _message(GENERIC_TITLE, GENERIC_TEXT + _logged(error, action_id, reference))


def _intended(error: BaseException) -> dict | None:
    """The message an error MEANT the user to read (a UserFacingException, a validation error)."""
    for e in _chain(error):
        if isinstance(e, UserFacingException):
            return _message(e.title or "Error", e.message)
    for e in _chain(error):
        if isinstance(e, ValidationError):
            text = "\n".join(
                sorted(
                    (_field_label(err.get("loc")) + ": " if err.get("loc") else "")
                    + str(err.get("msg", ""))
                    for err in e.errors()
                )
            )
            message = _message("Validation error", text)
            fields = _fields_of(e)
            if fields:
                message["fieldErrors"] = fields
            return message
    return None


def _logged(error: BaseException, action_id: str | None, reference: str | None) -> str:
    """Logs a bug at ERROR under its reference and returns the reference."""
    reference = reference or uuid.uuid4().hex[:12]
    log.error("Error handling action %s [ref %s]", action_id, reference, exc_info=error)
    return reference


def for_the_user(error: BaseException) -> bool:
    """Whether ``error`` is shown as written (a UserFacingException or a validation error), not a bug."""
    return any(isinstance(e, (UserFacingException, ValidationError)) for e in _chain(error))


def _fields_of(error: ValidationError) -> dict[str, str]:
    """The fields the errors are about, by their path in the form: each says it in its place."""
    fields: dict[str, str] = {}
    for err in error.errors():
        path = ""
        for part in err.get("loc") or ():
            if isinstance(part, int):
                path += f"[{part}]"
            else:
                path += ("." if path else "") + camel_case(str(part))
        if path:
            text = str(err.get("msg", ""))
            fields[path] = min(fields.get(path, text), text)
    return dict(sorted(fields.items()))


def _field_label(loc) -> str:
    """The field a validation error is about, as the user knows it ("start_date" -> "Start date")
    rather than its programmer path ("start_date") — Java's ErrorBoundary.labelOf."""
    parts = [str(p) for p in (loc or ()) if not isinstance(p, int)]
    leaf = parts[-1] if parts else ""
    words = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", re.sub(r"[_-]+", " ", leaf)).strip().lower()
    return words[:1].upper() + words[1:] if words else ".".join(str(p) for p in (loc or ()))
