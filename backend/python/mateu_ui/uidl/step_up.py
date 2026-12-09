"""Step-up authentication (Java's ``@StepUp`` / ``StepUpProvider`` / ``TotpSecrets``).

An action decorated ``@step_up`` asks the user to confirm who they are right before it runs: the
server refuses to run it until the request carries a PROOF it issued itself — short-lived,
single-use and bound to the caller, the view, the action and the payload. Without one it answers a
``StepUpRequired`` command with a signed challenge; the renderer asks, sends the answer to
``_step-up-verify`` and repeats the request with the proof in the ``X-Mateu-Step-Up`` header.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Any

__all__ = ["StepUpInput", "StepUpPolicy", "StepUpProvider", "TotpSecrets", "step_up"]

STEP_UP_MARKER = "__mateu_step_up__"


@dataclass(frozen=True)
class StepUpPolicy:
    """Step-up declared as DATA — ``stepUp:`` on a ``sources.yaml`` entry (and on an action): every
    call of it waits for a proof. ``max_age`` is an ISO-8601 duration (default ``PT5M``);
    ``method`` the provider's (empty = the app's only provider). A source declaring it is always
    proxied. On a class, ``actions`` names the actions that need it."""

    max_age: str = "PT5M"
    method: str = ""
    actions: tuple[str, ...] = ()


class StepUpInput(str, Enum):
    """What the user types to confirm who they are."""

    code = "code"
    password = "password"
    text = "text"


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

    def verify(self, response: str, caller: Any) -> bool:  # pragma: no cover - abstract
        """Whether ``response`` confirms ``caller``."""
        raise NotImplementedError


class TotpSecrets:
    """The app's store of TOTP secrets (Base32): pass one to ``add_mateu(totp_secrets=…)`` and the
    built-in ``totp`` provider (RFC 6238: SHA-1, 6 digits, 30 s, one step of drift) is active."""

    def secret_for(self, caller: Any) -> str | None:  # pragma: no cover - abstract
        raise NotImplementedError


def step_up(max_age: str = "PT5M", method: str = "", actions: tuple[str, ...] | list[str] = ()):
    """On a method: the action asks for step-up authentication. On a class (a crud, an editable
    view, a capability listing): the actions named in ``actions`` (save, create, delete…)."""

    policy = StepUpPolicy(max_age=max_age or "PT5M", method=method or "", actions=tuple(actions))

    def deco(target):
        setattr(target, STEP_UP_MARKER, policy)
        return target

    return deco
