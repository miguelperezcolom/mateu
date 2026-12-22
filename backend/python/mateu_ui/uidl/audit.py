"""The audit hook — Python analogues of the Java uidl types ``io.mateu.uidl.audit.*``.

EXPERIMENTAL: may change in a minor release. Mateu ships UI only: it says what happened; where the
trail is kept is the application's.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from enum import Enum

from .security import Identity
from .step_up import StepUpApproval


class ActionOutcome(str, Enum):
    """How a Mateu request ended: the ``mateu.outcome`` of its span and metrics, and the outcome an
    :class:`ActionAuditListener` hears."""

    #: The request was answered as asked.
    OK = "ok"
    #: Refused with a message meant for the user (a ``UserFacingError`` or a validation error).
    USER_ERROR = "user_error"
    #: Refused (403): the caller may not see the route or run the action.
    FORBIDDEN = "forbidden"
    #: The route, or the record it names, does not exist.
    NOT_FOUND = "not_found"
    #: A bug: the user saw "Something went wrong" with a reference id.
    ERROR = "error"


@dataclass(frozen=True)
class ActionAuditEvent:
    """One Mateu request, as an audit trail needs it: who did what, on which records, when and how
    it ended. It never carries field values, component state or action parameters.

    ``caller`` is the identity the host framework authenticated (None = anonymous); ``view`` the
    view class the request resolved to (else the server-side type the client named);
    ``record_ids`` the ids of the records the action acted on when the CRUD knows them (save,
    create, delete, restore, update-row); ``error_reference`` the reference the user was shown for
    :attr:`ActionOutcome.ERROR`; ``approval`` who confirmed a ``@step_up`` action (the caller, or
    the supervisor who approved an override — 3.4), None when nobody was asked."""

    caller: Identity | None
    route: str
    action_id: str
    view: str | None
    record_ids: tuple[str, ...]
    at: datetime
    duration_millis: int
    outcome: ActionOutcome
    correlation_id: str | None
    error_reference: str | None = None
    approval: StepUpApproval | None = None

    @property
    def reserved_action(self) -> bool:
        """Whether the action is Mateu's own plumbing (its id starts with ``_``)."""
        return self.action_id.startswith("_")


class ActionAuditListener(ABC):
    """Hears every Mateu request once it has ended — the hook for an audit trail. Pass any number
    to ``add_mateu(audit_listeners=[...])``; each hears the same event. A listener that raises does
    not fail the request: Mateu logs it once per listener class and goes on. Keep it quick."""

    @abstractmethod
    def on_action(self, event: ActionAuditEvent) -> None:  # pragma: no cover
        ...


class StepUpOutcome(str, Enum):
    """What a step-up attempt came to (Java's ``StepUpAuditEvent.Outcome``; the values are Java's
    names). (3.4)"""

    #: The answer confirmed it: a proof was issued.
    confirmed = "confirmed"
    #: A first code confirmed a new authenticator: enrolled (and confirmed).
    enrolled = "enrolled"
    #: The answer confirmed nothing (wrong code / PIN, unknown user, no authority).
    refused = "refused"
    #: A supervisor override named the caller themselves.
    self_approval = "selfApproval"
    #: The caller ran out of attempts in the window.
    rate_limited = "rateLimited"
    #: The approver's user id is locked out after repeated failures.
    locked_out = "lockedOut"


@dataclass(frozen=True)
class StepUpAuditEvent:
    """One answer of step-up verification (``@step_up``) — confirmed, refused, locked out, enrolled
    — as :class:`StepUpAuditListener` s hear it. Never carries what was typed. (3.4)

    ``caller`` is who was asking (the signed-in user's name); ``approver`` who approved: the caller
    themselves, or — a supervisor override — the approver's user id; None unless the outcome is
    ``confirmed`` or ``enrolled`` (a refused override never records the user id typed: it may be a
    password typed in the wrong field). ``method`` is the verifier's (``totp``,
    ``supervisor-pin``, ``oidc``…), ``input`` its kind of answer (``code``, ``credentials``,
    ``redirect``…)."""

    at: datetime
    outcome: StepUpOutcome
    caller: str | None
    approver: str | None
    action_id: str | None
    method: str | None
    input: str | None


class StepUpAuditListener(ABC):
    """Hears every answer of step-up verification — approvals and failures: who asked, when, for
    which action, with which verifier, and who approved. Pass any number to
    ``add_mateu(step_up_audit_listeners=[...])``. A listener that raises does not change the answer
    (Mateu logs it once per listener class and goes on). The action that runs afterwards is heard
    by the :class:`ActionAuditListener` s too, with its ``approval``. (3.4)"""

    @abstractmethod
    def on_step_up(self, event: StepUpAuditEvent) -> None:  # pragma: no cover
        ...


__all__ = [
    "ActionAuditEvent",
    "ActionAuditListener",
    "ActionOutcome",
    "StepUpAuditEvent",
    "StepUpAuditListener",
    "StepUpOutcome",
]
