"""Step-up authentication (Java's ``@StepUp`` / ``StepUpProvider`` / ``TotpSecrets``).

An action decorated ``@step_up`` asks the user to confirm who they are right before it runs: the
server refuses to run it until the request carries a PROOF it issued itself — short-lived,
single-use and bound to the caller, the view, the action and the payload. Without one it answers a
``StepUpRequired`` command with a signed challenge; the renderer asks, sends the answer to
``_step-up-verify`` and repeats the request with the proof in the ``X-Mateu-Step-Up`` header.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import threading
from dataclasses import dataclass
from datetime import datetime
from enum import Enum
from typing import Any

__all__ = [
    "InMemoryStepUpSecretRepository",
    "StepUpApproval",
    "StepUpDirectory",
    "StepUpEnrolment",
    "StepUpInput",
    "StepUpPins",
    "StepUpPolicy",
    "StepUpProvider",
    "StepUpSecretRepository",
    "TotpSecrets",
    "step_up",
]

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
    #: Nothing typed here: the user confirms at their IDENTITY PROVIDER — the renderer opens the
    #: challenge's ``url`` (an OIDC re-authentication with ``max_age`` / ``acr_values``) in a popup
    #: and sends back what the provider's callback hands it. (3.4)
    redirect = "redirect"


@dataclass(frozen=True)
class StepUpEnrolment:
    """What a user needs to set a verifier up the first time they are asked — today, an
    authenticator app: the ``otpauth://`` URI (the QR code the renderer draws encodes it; tapping it
    on a phone opens the authenticator) and the same secret in Base32 for typing it by hand. The
    prompt then asks for the first code, which confirms the enrolment.

    The only answer of Mateu that ever carries a secret: shown once, to the signed-in user, before
    anything was stored as theirs. (3.4)"""

    uri: str
    secret: str

    def __repr__(self) -> str:
        # never the secret in a log line that prints the record
        return "StepUpEnrolment(…)"

    __str__ = __repr__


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
    the provider only checks what the user typed.

    This is the VERIFIER strategy ``@step_up`` delegates to: ``@step_up(method=…)`` picks one per
    action; the setting ``mateu.step-up.default-method`` picks the app's default (else the first
    registered). Mateu ships these, each active once the app supplies what it needs (3.4):

    - ``totp`` — a code from an authenticator app (RFC 6238), with enrolment by QR code on first
      use: ``add_mateu(step_up_secret_repository=…)`` (or, without enrolment, ``totp_secrets=…``);
    - ``supervisor-totp`` — another user's id + their authenticator code: a secret repository and a
      :class:`StepUpDirectory`;
    - ``pin`` / ``supervisor-pin`` — the caller's own PIN / another user's id + PIN: a
      :class:`StepUpPins` (and a :class:`StepUpDirectory` for the override);
    - ``oidc`` — a re-authentication at the identity provider with ``max_age`` / ``acr_values``:
      the ``mateu.step-up.oidc.*`` settings.

    An app's own provider with the same method replaces Mateu's."""

    #: The id ``@step_up(method=…)`` names, e.g. ``totp``.
    method: str = ""

    #: What the user types.
    input: StepUpInput = StepUpInput.code

    #: How many digits a ``code`` answer has (the secret field of a ``credentials`` answer, when it
    #: is a code): the renderer shows a numeric field of that length. 0: not a fixed-length code. (3.4)
    digits: int = 0

    def enrolment(self, caller: Any) -> StepUpEnrolment | None:
        """What ``caller`` needs to set this verifier up, when they have not yet — the challenge
        then carries it (the renderer draws the QR code) and the first answer confirms it. None
        (the default): nothing to set up. (3.4)"""
        return None

    def redirect_url(self, caller: Any) -> str | None:
        """For a ``redirect`` verifier: where the renderer sends the user to confirm (an
        authorization URL of the identity provider). None otherwise. (3.4)"""
        return None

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


class StepUpSecretRepository:
    """Where Mateu keeps the per-user secrets of its step-up verifiers (the TOTP secrets of
    authenticator apps, an enrolment waiting for its confirmation code): a plain key–value store
    the app supplies — a table, a column of its users, a vault. Pass one to
    ``add_mateu(step_up_secret_repository=…)``.

    The values Mateu hands over are ALREADY ENCRYPTED (AES-256-GCM, bound to the key they are
    stored under) with the setting ``mateu.step-up.secret-store-key``: the repository stores opaque
    text and never sees a secret. Keys look like ``totp:<user id>``; values fit in 512 characters.

    Supplying one activates the ``totp`` verifier (with enrolment) and — with a
    :class:`StepUpDirectory` — ``supervisor-totp``. :class:`InMemoryStepUpSecretRepository` is the
    demo one (forgets everything on restart). Encryption needs the ``cryptography`` package
    (``pip install "mateu-ui[step-up]"``). (3.4)"""

    def load(self, key: str) -> str | None:  # pragma: no cover - abstract
        """The value stored under ``key``, or None."""
        raise NotImplementedError

    def save(self, key: str, value: str) -> None:  # pragma: no cover - abstract
        """Stores ``value`` under ``key``, replacing what was there."""
        raise NotImplementedError

    def delete(self, key: str) -> None:  # pragma: no cover - abstract
        """Forgets ``key`` (nothing happens when it is not there)."""
        raise NotImplementedError


class InMemoryStepUpSecretRepository(StepUpSecretRepository):
    """A :class:`StepUpSecretRepository` in memory — FOR DEMOS AND TESTS: everything enrolled is
    forgotten when the process stops, and each instance of the app has its own. With this one (and
    only this one) Mateu may encrypt with a random key of the process when
    ``mateu.step-up.secret-store-key`` is not set. (3.4)"""

    def __init__(self) -> None:
        self._values: dict[str, str] = {}
        self._lock = threading.Lock()

    def load(self, key: str) -> str | None:
        with self._lock:
            return self._values.get(key) if key is not None else None

    def save(self, key: str, value: str) -> None:
        with self._lock:
            self._values[key] = value

    def delete(self, key: str) -> None:
        with self._lock:
            self._values.pop(key, None)


class StepUpDirectory:
    """Who a user is, by the id typed in a SUPERVISOR OVERRIDE prompt: the identity Mateu checks the
    ``@step_up`` roles / permissions against once the approver's secret (their PIN, their
    authenticator code) matched — an LDAP lookup, your users table, Keycloak's admin API. Pass one
    to ``add_mateu(step_up_directory=…)``.

    With :class:`StepUpPins` it activates ``supervisor-pin``; with a
    :class:`StepUpSecretRepository`, ``supervisor-totp``. (3.4)"""

    def find(self, user_id: str) -> Any | None:  # pragma: no cover - abstract
        """The user's ``Identity`` (their name as the app knows them, their roles and
        permissions), or None when there is no such user (or they may approve nothing: disabled,
        locked…)."""
        raise NotImplementedError


def _b64(data: bytes) -> str:
    # Java's Base64.getEncoder().withoutPadding(): standard alphabet, no "="
    return base64.b64encode(data).decode("ascii").rstrip("=")


def _unb64(text: str) -> bytes:
    if not text or any(c not in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=" for c in text):
        raise ValueError("Not Base64")
    return base64.b64decode(text + "=" * ((4 - len(text) % 4) % 4), validate=True)


class StepUpPins:
    """The app's store of step-up PINs, HASHED: pass one to ``add_mateu(step_up_pins=…)`` and
    Mateu's ``pin`` verifier (the caller's own PIN) is active; with a :class:`StepUpDirectory` also
    ``supervisor-pin`` (another user's id + PIN). Mateu compares in constant time, limits attempts
    per caller and locks a user id out after repeated failures.

    Store what :meth:`hash` answers (``pbkdf2-sha256$<iterations>$<salt>$<hash>`` — the same format
    as Java's ``StepUpPins.hash``, so one table serves both backends), never the PIN. (3.4)"""

    #: PBKDF2 iterations :meth:`hash` uses (OWASP 2023 guidance for PBKDF2-HMAC-SHA256).
    ITERATIONS = 600_000

    def pin_hash_for(self, user_id: str) -> str | None:  # pragma: no cover - abstract
        """The stored hash of ``user_id``'s PIN (:meth:`hash`'s format), or None."""
        raise NotImplementedError

    @staticmethod
    def hash(pin: str, iterations: int = ITERATIONS) -> str:
        """The value to store for ``pin``: PBKDF2-HMAC-SHA256, random 16-byte salt (fewer
        ``iterations`` in tests only)."""
        if not pin:
            raise ValueError("A PIN cannot be empty")
        salt = os.urandom(16)
        return f"pbkdf2-sha256${iterations}${_b64(salt)}${_b64(StepUpPins.derive(pin, salt, iterations))}"

    @staticmethod
    def derive(pin: str, salt: bytes, iterations: int) -> bytes:
        """PBKDF2-HMAC-SHA256 of ``pin``, 32 bytes."""
        return hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, iterations, 32)

    @staticmethod
    def matches(stored_hash: str | None, pin: str | None) -> bool:
        """Whether ``pin`` matches ``stored_hash`` (:meth:`hash`'s format), in constant time.
        False for a None / malformed hash."""
        if not stored_hash or not pin:
            return False
        parts = stored_hash.split("$")
        if len(parts) != 4 or parts[0] != "pbkdf2-sha256":
            return False
        if not (parts[1].isascii() and parts[1].isdigit()):
            return False
        try:
            iterations = int(parts[1])
            if iterations < 1 or iterations > 10_000_000:
                return False
            salt, expected = _unb64(parts[2]), _unb64(parts[3])
        except ValueError:
            return False
        return hmac.compare_digest(StepUpPins.derive(pin, salt, iterations), expected)

    @staticmethod
    def unknown_user_hash() -> str:
        """A hash no PIN matches: compare against it when the user is unknown (same time spent)."""
        return (f"pbkdf2-sha256${StepUpPins.ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA$"
                + _b64(b"no-such-user-no-such-pin-0123456"))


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
