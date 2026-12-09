"""A dialog or drawer BOUND to the host's state (``Dialog(bind="roomRates")``,
design/backoffice-components.md A2 — Java's ``BoundOverlays``).

The overlay edits a copy of a sub-tree of the host's state; its Apply writes the copy back into
the host (which stays dirty until its own Save) and its Cancel drops it. Both are client-side: the
renderer claims the reserved ids :data:`APPLY` / :data:`CANCEL` on the overlay and never sends them.
The server only says WHERE in the host's state the overlay is bound (``bound_state_path``) and
appends the two buttons to the overlay's footer.
"""

from __future__ import annotations

from typing import Callable

#: The overlay's Apply: its state written into the host's under ``bound_state_path``.
APPLY = "bound-apply"

#: The overlay's Cancel: closed, nothing written.
CANCEL = "bound-cancel"


def bound_state_path(bind: str | None) -> str | None:
    """The host-state key prefix the overlay edits: ``bind`` relative to the level whose action
    opened it (a nested form's action runs at its path, ``conditions-prices-``), dots read as the
    state's dashes. None when the overlay is not bound."""
    if bind is None or not bind.strip():
        return None
    from . import nested_forms

    relative = bind.strip().replace(".", "-").lstrip("-")
    return nested_forms.action_path() + relative


def footer(declared, translate: Callable[[str], str]):
    """The overlay's footer with Cancel / Apply after what the developer put there."""
    from mateu_ui.uidl import components as fluent

    content: list = []
    if declared is not None:
        content.append(declared)
    content.append(fluent.Button(label=translate("Cancel"), action_id=CANCEL, color="normal"))
    content.append(fluent.Button(
        label=translate("Apply"), action_id=APPLY, button_style="primary", color="normal"
    ))
    return fluent.HorizontalLayout(
        content=tuple(content),
        spacing=True,
        style="width: 100%; justify-content: flex-end;",
    )


__all__ = ["APPLY", "CANCEL", "bound_state_path", "footer"]
