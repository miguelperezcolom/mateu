"""Step-up authentication (Java's ``@StepUp`` / ``StepUpProvider`` / ``TotpSecrets``).

An action decorated ``@step_up`` asks the user to confirm who they are right before it runs: the
server refuses to run it until the request carries a PROOF it issued itself — short-lived,
single-use and bound to the caller, the view, the action and the payload. Without one it answers a
``StepUpRequired`` command with a signed challenge; the renderer asks, sends the answer to
``_step-up-verify`` and repeats the request with the proof in the ``X-Mateu-Step-Up`` header.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from enum import Enum
from typing import Any

__all__ = ["StepUpApproval", "StepUpInput", "StepUpPolicy", "StepUpProvider", "TotpSecrets", "step_up"]

STEP_UP_MARKER = "__mateu_step_up__"


@dataclass(frozen=True)
class StepUpPolicy:
    """Step-up declared as DATA — ``stepUp:`` on a ``sources.yaml`` entry (and on an action): every
    call of it waits for a proof. ``max_age`` is an ISO-8601 duration (default ``PT5M``);
    ``method`` the provider's (empty = the app's only provider). A source declaring it is always
    proxied. On a class, ``actions`` names the actions that need it. ``roles`` / ``permissions``
    make it conditional (3.4): a caller holding one runs the action without being asked, and a
    supervisor override's approver must hold one."""

    max_age: str = "PT5M"
    method: str = ""
    actions: tuple[str, ...] = ()
    roles: tuple[str, ...] = ()
    permissions: tuple[str, ...] = ()


class StepUpInput(str, Enum):
    """What the user types to confirm who they are."""

    code = "code"
    password = "password"
    text = "text"
    #: ANOTHER user's id and secret (a PIN, a password): a supervisor override. The provider
    #: implements :meth:`StepUpProvider.approve`. (3.4)
    credentials = "credentials"


@dataclass(frozen=True)
class StepUpApproval:
    """Who confirmed a ``@step_up`` action (Java's ``StepUpApproval``): the caller, or — a
    supervisor override — another user who typed their own id and secret. An action method
    receives it through a parameter annotated ``StepUpApproval`` (None when the caller held the
    authority and nobody was asked); ``ActionAuditEvent.approval`` carries it to the audit trail.
    Never the secret.

    ``user_id`` is who approved (the user id typed for an override, else the caller's name),
    ``name`` the approver's name as the provider knows it, ``override`` whether the approver is
    another user than the caller."""

    user_id: str | None
    name: str | None
    method: str
    at: datetime
    override: bool


class StepUpProvider:
    """A way for the user to confirm who they are — pass instances to
    ``add_mateu(step_up_providers=[...])``. Mateu issues and checks the challenge and the proof;
    the provider only checks what the user typed. Mateu ships TOTP (``add_mateu(totp_secrets=…)``);
    a password re-check or an OIDC re-authentication is a provider the app writes."""

    #: The id ``@step_up(method=…)`` names, e.g. ``totp``.
    method: str = ""

    #: What the user types.
    input: StepUpInput = StepUpInput.code

    def prompt(self, caller: Any) -> str | None:
        """The text shown above the field; None = the renderer's own."""
        return None

    def verify(self, response: str, caller: Any) -> bool:
        """Whether ``response`` confirms ``caller``. A provider implementing :meth:`approve`
        instead need not implement it (False by default)."""
        return False

    def approve(self, user_id: str | None, secret: str, caller: Any) -> Any | None:
        """Who approves — the approver's ``Identity`` — or None when the answer approves nothing.
        By default :meth:`verify`: the caller. A ``credentials`` provider looks ``user_id`` up,
        checks ``secret`` (``hmac.compare_digest``, never logged) and answers THAT user's identity
        (name, roles, permissions); None whether the user does not exist or the secret is wrong.
        Mateu refuses the caller themselves and an approver holding none of the ``@step_up``
        roles/permissions. (3.4)"""
        return caller if self.verify(secret, caller) else None


class TotpSecrets:
    """The app's store of TOTP secrets (Base32): pass one to ``add_mateu(totp_secrets=…)`` and the
    built-in ``totp`` provider (RFC 6238: SHA-1, 6 digits, 30 s, one step of drift) is active."""

    def secret_for(self, caller: Any) -> str | None:  # pragma: no cover - abstract
        raise NotImplementedError


def step_up(
    max_age: str = "PT5M",
    method: str = "",
    actions: tuple[str, ...] | list[str] = (),
    roles: tuple[str, ...] | list[str] | str = (),
    permissions: tuple[str, ...] | list[str] | str = (),
):
    """On a method: the action asks for step-up authentication. On a class (a crud, an editable
    view, a capability listing): the actions named in ``actions`` (save, create, delete…).
    ``roles`` / ``permissions``: a caller holding one is not asked; a supervisor override's
    approver must hold one (3.4)."""

    policy = StepUpPolicy(
        max_age=max_age or "PT5M",
        method=method or "",
        actions=tuple(actions),
        roles=(roles,) if isinstance(roles, str) else tuple(roles),
        permissions=(permissions,) if isinstance(permissions, str) else tuple(permissions),
    )

    def deco(target):
        setattr(target, STEP_UP_MARKER, policy)
        return target

    return deco
