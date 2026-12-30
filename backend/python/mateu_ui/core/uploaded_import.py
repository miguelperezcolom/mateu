"""``UploadEnabled``'s Import: whether a listing offers it, and its ``process-import`` action (Java's
``ImportActionRunner``)."""

from __future__ import annotations

from mateu_ui.uidl import UploadEnabled

from . import action_guard
from .awaiting import awaited

OPEN_ACTION = "import"
ACTION = "process-import"


def offered(mapper, cls) -> bool:
    """Whether ``cls`` takes uploads, and the caller may hand it one."""
    return issubclass(cls, UploadEnabled) and mapper.authorized(
        getattr(cls.process_upload, "__mateu_eyes_only__", None))


def run(mapper, cls, view, rq):
    """Runs the view's ``process_upload``, checked as any other action of the view."""
    action_guard.ensure_may_invoke(mapper, cls, cls.process_upload, ACTION, view)
    file_id = (rq.parameters or {}).get("fileId")
    args = [None if file_id is None else str(file_id), rq]
    return awaited(view.process_upload(*args))
