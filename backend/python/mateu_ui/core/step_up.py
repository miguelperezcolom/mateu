"""Step-up authentication on the server (Java's StepUpGate / StepUpTokens / Totp, .NET's
StepUp.cs): where a ``@step_up`` action is held until the request carries a valid proof — right
before it runs, after every other check and before its Idempotency-Key is claimed.

Tokens are ``base64url(payload) "." base64url(HMAC-SHA256(secret, base64url(payload)))``, bound to
the caller, the view, the action and the payload. The secret is ``add_mateu(step_up_secret=…)`` /
``MATEU_STEP_UP_SECRET``, else random per process (fine for one instance only).

The verifiers Mateu ships (3.4, Java's ``StepUpProviders``) are registered by :func:`providers_of`
(``totp`` with enrolment, ``supervisor-totp``, ``pin``, ``supervisor-pin``) and, when the
``mateu.step-up.oidc.*`` settings are complete, ``oidc`` (``step_up_verifiers``). Every answer of
``_step-up-verify`` is handed to the ``StepUpAuditListener`` s; an approver's user id is locked out
after repeated failed overrides, whoever the callers were.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import logging
import math
import os
import re
import secrets as _secrets
import struct
import threading
import time
from collections import OrderedDict
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable

from ..dtos import Message as MessageDto, UICommand, UIFragment, UIIncrement
from ..uidl.audit import StepUpAuditEvent, StepUpAuditListener, StepUpOutcome
from ..uidl.step_up import (
    STEP_UP_MARKER,
    StepUpApproval,
    StepUpDirectory,
    StepUpInput,
    StepUpPins,
    StepUpPolicy,
    StepUpProvider,
    StepUpSecretRepository,
    TotpSecrets,
)
from . import idempotency_keys

log = logging.getLogger("mateu_ui.step_up")

HEADER = "X-Mateu-Step-Up"
VERIFY_ACTION = "_step-up-verify"
REQUIRED_TITLE = "Confirm it's you"
REQUIRED_TEXT = "This action needs you to confirm your identity first."
UNAVAILABLE_TEXT = "This action needs you to confirm your identity, and the app offers no way to do it."
EXPIRED = "This confirmation has expired. Try the action again."
WRONG = "That did not confirm it's you. Try again."
TOO_MANY = "Too many attempts. Wait a few minutes and try again."
WRONG_CREDENTIALS = "Those credentials cannot approve this action. Try again."
SELF_APPROVAL = "Someone else must approve this action."
LOCKED_OUT = "Too many failed attempts for that approver. Wait a few minutes and try again."
MAX_FAILURES = 5
WINDOW_SECONDS = 300
CHALLENGE_TTL_SECONDS = 300

#: The configured secret (set by add_mateu).
secret: str | None = None
_RANDOM_SECRET = _secrets.token_bytes(32)
_warned = False
#: The clock (tests move it).
clock: Callable[[], int] = lambda: int(time.time())


# ── settings ──────────────────────────────────────────────────────────────────────────────────

#: The method a ``@step_up`` naming none uses; unset: the first registered verifier.
DEFAULT_METHOD = "mateu.step-up.default-method"
#: The key the secrets kept in a ``StepUpSecretRepository`` are encrypted with.
SECRET_STORE_KEY = "mateu.step-up.secret-store-key"
#: The issuer authenticator apps show next to the account (default ``Mateu``).
TOTP_ISSUER = "mateu.step-up.totp.issuer"
#: Steps of 30 s accepted either side of now (clock drift), 0–10, default 1.
TOTP_SKEW_STEPS = "mateu.step-up.totp.skew-steps"
#: Whether a caller with no authenticator yet enrols one at the prompt (default true).
TOTP_ENROL_ON_FIRST_USE = "mateu.step-up.totp.enrol-on-first-use"
#: Failures against one approver user id before it is locked out (default 5).
LOCKOUT_MAX_FAILURES = "mateu.step-up.lockout.max-failures"
#: How long a locked-out user id stays locked, in minutes (default 15).
LOCKOUT_MINUTES = "mateu.step-up.lockout.minutes"

#: The step-up settings by Java's names (``add_mateu(step_up_settings={...})``); a key missing here
#: is read from its environment variable, named as Java's ``MateuSettings`` names it
#: (``mateu.step-up.default-method`` → ``MATEU_STEP_UP_DEFAULT_METHOD``) — the way the signing
#: secret is ``add_mateu(step_up_secret=…)``, else ``MATEU_STEP_UP_SECRET``.
settings: dict[str, str] = {}


def setting(key: str) -> str | None:
    """The setting ``key`` (``mateu.step-up.*``): ``settings``, else its environment variable;
    None when unset or blank."""
    value = settings.get(key)
    if value is None:
        value = os.environ.get(key.upper().replace(".", "_").replace("-", "_"))
    return value if value is not None and str(value).strip() else None


def setting_int(key: str, fallback: int) -> int:
    value = setting(key)
    try:
        return int(str(value).strip()) if value is not None else fallback
    except ValueError:
        return fallback


def default_method() -> str | None:
    return setting(DEFAULT_METHOD)


def issuer() -> str:
    return setting(TOTP_ISSUER) or "Mateu"


def skew_steps() -> int:
    return max(0, min(10, setting_int(TOTP_SKEW_STEPS, 1)))


def enrol_on_first_use() -> bool:
    value = setting(TOTP_ENROL_ON_FIRST_USE)
    return value is None or value.strip().lower() == "true"


def lockout_max_failures() -> int:
    return max(1, setting_int(LOCKOUT_MAX_FAILURES, 5))


def lockout_seconds() -> int:
    return max(1, setting_int(LOCKOUT_MINUTES, 15)) * 60


class StepUpRequired(Exception):
    """A ``@step_up`` action without a valid proof: it did not run. Answered with a
    ``StepUpRequired`` command (:func:`answer`), never an error."""

    def __init__(self, challenge: dict[str, Any]):
        super().__init__("Step-up authentication required for " + str(challenge.get("actionId")))
        self.challenge = challenge


def find_required(error: BaseException | None) -> StepUpRequired | None:
    seen = 0
    while error is not None and seen < 20:
        if isinstance(error, StepUpRequired):
            return error
        error = error.__cause__ or error.__context__
        seen += 1
    return None


# ── TOTP ──────────────────────────────────────────────────────────────────────────────────────


_BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
TOTP_DIGITS = 6


def _base32(text: str) -> bytes:
    clean = re.sub(r"[\s=-]", "", text).upper()
    if not re.fullmatch(r"[A-Z2-7]*", clean):
        raise ValueError("Not Base32")
    clean += "=" * ((8 - len(clean) % 8) % 8)
    return base64.b32decode(clean)


def _code_at(key: bytes, step: int) -> str:
    # RFC 6238 is HMAC-SHA1: it is what authenticator apps compute (SHA-1 is safe inside an HMAC)
    digest = hmac.new(key, struct.pack(">q", step), hashlib.sha1).digest()  # NOSONAR
    offset = digest[-1] & 0x0F
    binary = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return f"{binary % 1_000_000:06d}"


def totp_code(base32_secret: str, epoch_second: int) -> str:
    """RFC 6238 code (HMAC-SHA1, 6 digits, 30 s) for the step containing ``epoch_second``."""
    return _code_at(_base32(base32_secret), math.floor(epoch_second / 30))


def totp_matching_step(base32_secret: str | None, typed: str | None, epoch_second: int, window: int = 1) -> int:
    """The step whose code ``typed`` is, among now and ``window`` steps either side (clock drift;
    0–10); -1 when none matches. Every candidate is compared, in constant time, whatever matched
    first."""
    if base32_secret is None or typed is None:
        return -1
    code = re.sub(r"\s", "", typed)
    if not re.fullmatch(r"\d{6}", code):
        return -1
    try:
        key = _base32(base32_secret)
    except (ValueError, binascii.Error):
        return -1
    if not key:
        return -1
    now = math.floor(epoch_second / 30)
    drift = max(0, min(10, window))
    found = -1
    for step in range(now - drift, now + drift + 1):
        if hmac.compare_digest(_code_at(key, step), code) and found < 0:
            found = step
    return found


def base32_encode(data: bytes) -> str:
    """RFC 4648 Base32 without padding (what authenticator apps read)."""
    return base64.b32encode(data).decode("ascii").rstrip("=")


def totp_new_secret() -> str:
    """A fresh secret: 160 random bits (RFC 4226's recommendation), in Base32 without padding."""
    return base32_encode(_secrets.token_bytes(20))


def otpauth_uri(issuer_name: str, account: str, base32_secret: str) -> str:
    """The ``otpauth://`` URI authenticator apps enrol from (Google / Microsoft Authenticator,
    1Password, Authy…): ``otpauth://totp/<issuer>:<account>?secret=…&issuer=…``, SHA-1, 6 digits,
    30 seconds — byte-equal to Java's ``Totp.otpauthUri``."""
    label = _uri_enc(issuer_name) + ":" + _uri_enc(account)
    return (f"otpauth://totp/{label}?secret={base32_secret}&issuer={_uri_enc(issuer_name)}"
            f"&algorithm=SHA1&digits={TOTP_DIGITS}&period=30")


def _uri_enc(value: str | None) -> str:
    # Java's URLEncoder (+ → %20): letters, digits and ".-*_" stay, everything else is escaped
    from urllib.parse import quote

    return quote(value or "", safe="*").replace("~", "%7E")


# Replay protection of TOTP codes: per user (hashed), the last step whose code was accepted — a
# code, or an older one, is refused afterwards, so a code seen over the shoulder cannot be reused
# within its window. In memory, bounded; per instance (behind a load balancer the window a code
# could be replayed on ANOTHER instance is its 30–90 seconds, and the proof itself stays single use).
_last_steps: OrderedDict[str, int] = OrderedDict()
_replay_lock = threading.Lock()


def totp_accept(who: str, step: int) -> bool:
    """Whether ``step`` is newer than the last accepted for ``who``; if so, remembers it."""
    key = _sha256(who)
    with _replay_lock:
        last = _last_steps.get(key)
        if last is not None and step <= last:
            return False
        _last_steps[key] = step
        _last_steps.move_to_end(key)
        while len(_last_steps) > 10_000:
            _last_steps.popitem(last=False)
    return True


class TotpStepUpProvider(StepUpProvider):
    """Mateu's reference provider: a code from an authenticator app (RFC 6238), checked against the
    caller's secret — the app's :class:`TotpSecrets`, or (3.4) Mateu's own store over the app's
    :class:`StepUpSecretRepository`, encrypted at rest, where a caller with no authenticator yet
    ENROLS one at the prompt: the challenge carries the ``otpauth://`` URI (the renderer draws the
    QR code) and the first code confirms it. A code is accepted once per user; the window is
    ``mateu.step-up.totp.skew-steps`` steps either side.

    Enrolment at the prompt is TRUST ON FIRST USE: whoever holds the session when the user has no
    authenticator yet sets one up. Turn it off (``mateu.step-up.totp.enrol-on-first-use`` = false)
    when users enrol somewhere stronger (your own page, after a full sign-in)."""

    method = "totp"
    input = StepUpInput.code
    digits = TOTP_DIGITS

    def __init__(self, secrets: TotpSecrets | StepUpSecretRepository):
        if isinstance(secrets, StepUpSecretRepository):
            from .step_up_verifiers import StepUpSecretVault

            self.secrets: TotpSecrets | None = None
            self.vault: Any = StepUpSecretVault(secrets)
        else:
            self.secrets = secrets
            self.vault = None

    def enrolment(self, caller: Any):
        from ..uidl.step_up import StepUpEnrolment

        if self.vault is None or not enrol_on_first_use() or not self.vault.usable():
            return None
        user = _name(caller)
        if user is None or self.vault.confirmed(user) is not None:
            return None
        # the same pending secret while the user is scanning it (a retried action redraws the same QR)
        secret = self.vault.pending(user) or self.vault.start_enrolment(user)
        return StepUpEnrolment(otpauth_uri(issuer(), user, secret), secret)

    def verify(self, response: str, caller: Any) -> bool:
        if self.vault is None:
            assert self.secrets is not None
            step = totp_matching_step(self.secrets.secret_for(caller), response, clock(), skew_steps())
            return step >= 0 and totp_accept(idempotency_keys.caller_of(caller), step)
        if not self.vault.usable():
            return False
        user = _name(caller)
        if user is None:
            return False
        secret = self.vault.confirmed(user)
        if secret is not None:
            return self.accepts(secret, user, response)
        pending = self.vault.pending(user) if enrol_on_first_use() else None
        if pending is not None and self.accepts(pending, user, response):
            self.vault.confirm(user, pending)
            publish(StepUpOutcome.enrolled, user, user, current_action(), self.method, StepUpInput.code.value)
            return True
        return False

    @staticmethod
    def accepts(secret: str, user: str, response: str) -> bool:
        """Whether ``response`` is a fresh code of ``secret`` for ``user``."""
        from .step_up_verifiers import normal

        step = totp_matching_step(secret, response, clock(), skew_steps())
        return step >= 0 and totp_accept("totp|" + normal(user), step)


# ── lock-out and audit ────────────────────────────────────────────────────────────────────────

# Lock-out of an APPROVER's user id after repeated failed supervisor overrides — whoever the callers
# were: ``mateu.step-up.lockout.max-failures`` failures (default 5) within the lock-out period lock
# the id for ``mateu.step-up.lockout.minutes`` (default 15). On top of the per-caller attempt
# limit: it stops a PIN being guessed from several sessions. Keyed by the typed id (hashed),
# existing or not — locking reveals nothing about which ids exist. In memory, per instance.
_lockouts: OrderedDict[str, list[int]] = OrderedDict()


def _lockout_key(user_id: str) -> str:
    return _sha256("approver|" + (user_id or "").strip().lower())


def locked_out(user_id: str) -> bool:
    key, now = _lockout_key(user_id), clock()
    with _lock:
        times = [t for t in _lockouts.get(key, []) if t >= now - lockout_seconds()]
        if times:
            _lockouts[key] = times
        else:
            _lockouts.pop(key, None)
        return len(times) >= lockout_max_failures()


def lockout_failed(user_id: str) -> None:
    key = _lockout_key(user_id)
    with _lock:
        _lockouts.setdefault(key, []).append(clock())
        _lockouts.move_to_end(key)
        while len(_lockouts) > 10_000:
            _lockouts.popitem(last=False)


def lockout_succeeded(user_id: str) -> None:
    with _lock:
        _lockouts.pop(_lockout_key(user_id), None)


#: Who hears every step-up answer (``add_mateu(step_up_audit_listeners=[...])``).
audit_listeners: list[StepUpAuditListener] = []
_failed_audit: set[type] = set()


def publish(outcome: StepUpOutcome, caller: str | None, approver: str | None, action_id: str | None,
            method: str | None, input_kind: str | None) -> None:
    """Hands a step-up answer to the listeners (and logs it: INFO for approvals, WARN for lock-outs
    and rate limits). Never anything typed: a refused override records no user id."""
    event = StepUpAuditEvent(datetime.now(timezone.utc), outcome, caller, approver, action_id, method, input_kind)
    if outcome in (StepUpOutcome.confirmed, StepUpOutcome.enrolled):
        log.info("Step-up %s for action %s (method %s), approver %s", outcome.value, action_id, method, approver)
    elif outcome in (StepUpOutcome.rate_limited, StepUpOutcome.locked_out):
        log.warning("Step-up %s for action %s (method %s)", outcome.value, action_id, method)
    else:
        log.info("Step-up %s for action %s (method %s)", outcome.value, action_id, method)
    for listener in list(audit_listeners):
        try:
            listener.on_step_up(event)
        except Exception as e:  # noqa: BLE001 - an audit trail never changes the answer it reports
            if type(listener) not in _failed_audit:
                _failed_audit.add(type(listener))
                log.warning("StepUpAuditListener %s failed (logged once; later failures at DEBUG): %s",
                            type(listener).__qualname__, e)
            else:
                log.debug("StepUpAuditListener %s failed: %s", type(listener).__qualname__, e)


def current_action() -> str | None:
    """The action the ``_step-up-verify`` in flight confirms (the enrolment audit names it)."""
    ctx = _current.get()
    return ctx.action_id if ctx is not None else None


# ── tokens ────────────────────────────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class Binding:
    caller: str
    view: str
    action_id: str
    payload: str


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * ((4 - len(text) % 4) % 4))


def _key() -> bytes:
    global _warned
    configured = secret or os.environ.get("MATEU_STEP_UP_SECRET")
    if configured and configured.strip():
        return configured.encode("utf-8")
    if not _warned:
        _warned = True
        log.warning(
            "MATEU_STEP_UP_SECRET is not set: step-up proofs are signed with a random key of this"
            " process (fine for one instance; every instance behind a load balancer must share one)"
        )
    return _RANDOM_SECRET


def _sign(payload: str) -> str:
    body = _b64(payload.encode("utf-8"))
    return body + "." + _b64(hmac.new(_key(), body.encode("ascii"), hashlib.sha256).digest())


def _derived(purpose: str) -> str:
    """base64url(HMAC-SHA256(secret, purpose)): a value derived from the server's secret (the OIDC
    verifier's nonce and PKCE verifier — nothing stored)."""
    return _b64(hmac.new(_key(), purpose.encode("utf-8"), hashlib.sha256).digest())


def _open(token: str | None, kind: str, size: int) -> list[str] | None:
    if not token or not token.strip() or len(token) > 4096:
        return None
    if token.count(".") != 1:
        return None
    body, signature = token.split(".")
    if not body:
        return None
    try:
        # compared as TEXT, against the one spelling this server writes: Base64 decodes several
        # texts to the same bytes (unread bits of the last character, "=" padding), and a proof
        # is remembered as used by its text — each other spelling of a used proof was accepted again
        expected = _b64(hmac.new(_key(), body.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(signature.encode("utf-8"), expected.encode("ascii")):
            return None
        parts = _unb64(body).decode("utf-8").split("|")
    except (ValueError, UnicodeError):
        return None
    return parts if len(parts) == size and parts[0] == "v1" and parts[1] == kind else None


def _enc(value: str | None) -> str:
    return _b64((value or "").encode("utf-8"))


def _dec(value: str) -> str:
    return _unb64(value).decode("utf-8")


def _lines(value: str) -> tuple[str, ...]:
    return tuple(value.split("\n")) if value else ()


@dataclass(frozen=True)
class Approver:
    """Who confirmed: the user id, their provider's name for them, whether it was another user
    than the caller. Never the secret."""

    user_id: str = ""
    name: str = ""
    override: bool = False


def issue_challenge(method: str, max_age_seconds: int, b: Binding,
                    roles: tuple[str, ...] = (), permissions: tuple[str, ...] = ()) -> str:
    return _sign(
        "|".join(
            ["v1", "c", _enc(method), str(max_age_seconds), b.caller, b.view, _enc(b.action_id), b.payload,
             str(clock() + CHALLENGE_TTL_SECONDS), _enc("\n".join(roles)), _enc("\n".join(permissions))]
        )
    )


def read_challenge(token: str | None) -> tuple[str, int, Binding, int, tuple[str, ...], tuple[str, ...]] | None:
    """``(method, max_age, binding, expires, roles, permissions)`` — roles/permissions are the
    authority an override's approver must hold."""
    p = _open(token, "c", 11)
    if p is None:
        return None
    try:
        method, max_age, expires = _dec(p[2]), int(p[3]), int(p[8])
        binding = Binding(p[4], p[5], _dec(p[6]), p[7])
        roles, permissions = _lines(_dec(p[9])), _lines(_dec(p[10]))
    except (ValueError, UnicodeError):
        return None
    return None if expires < clock() else (method, max_age, binding, expires, roles, permissions)


def issue_proof(method: str, max_age_seconds: int, b: Binding, approver: Approver | None = None) -> str:
    at = clock()
    who = approver or Approver()
    return _sign(
        "|".join(
            ["v1", "p", _enc(method), b.caller, b.view, _enc(b.action_id), b.payload, str(at),
             str(at + max(1, max_age_seconds)), _enc(who.user_id), _enc(who.name), "o" if who.override else "s"]
        )
    )


def read_proof(token: str | None) -> tuple[str, Binding, int, int, Approver] | None:
    """``(method, binding, expires, confirmed_at, approver)``."""
    p = _open(token, "p", 12)
    if p is None:
        return None
    try:
        method, confirmed_at, expires = _dec(p[2]), int(p[7]), int(p[8])
        binding = Binding(p[3], p[4], _dec(p[5]), p[6])
        approver = Approver(_dec(p[9]), _dec(p[10]), p[11] == "o")
    except (ValueError, UnicodeError):
        return None
    return None if expires < clock() else (method, binding, expires, confirmed_at, approver)


# ── the gate ──────────────────────────────────────────────────────────────────────────────────


@dataclass
class _Context:
    rq: Any
    header: Callable[[str], str | None]
    identity: Any
    providers: list[StepUpProvider] = field(default_factory=list)
    #: who approved the @step_up action this request runs; None when nobody was asked
    approval: StepUpApproval | None = None
    #: the action a _step-up-verify confirms (its audit events name it)
    action_id: str | None = None


_current: ContextVar[_Context | None] = ContextVar("mateu_step_up", default=None)
_used: dict[str, int] = {}
_failures: dict[str, list[int]] = {}
_lock = threading.Lock()


def begin(rq: Any, header: Callable[[str], str | None], identity: Any, providers: list[StepUpProvider]) -> None:
    """The per-request context (the sync handler sets it)."""
    _current.set(_Context(rq, header, identity, list(providers or [])))


def current_approval() -> StepUpApproval | None:
    """Who approved the ``@step_up`` action this request runs (an action method's
    ``StepUpApproval`` parameter); None when nobody was asked."""
    ctx = _current.get()
    return ctx.approval if ctx is not None else None


def _holds(identity: Any, roles: tuple[str, ...], permissions: tuple[str, ...]) -> bool:
    """The EyesOnly rule over roles and permissions: each declared dimension needs one match."""
    if identity is None:
        return False
    if roles and not any(r in (getattr(identity, "roles", ()) or ()) for r in roles):
        return False
    return not permissions or any(p in (getattr(identity, "permissions", ()) or ()) for p in permissions)


def same_user(a: str | None, b: str | None) -> bool:
    """Whether two user names are the same user (case-insensitive, trimmed)."""
    return bool(a and a.strip() and b is not None and a.strip().casefold() == str(b).strip().casefold())


def providers_of(
    providers: list[StepUpProvider] | None,
    totp_secrets: TotpSecrets | None = None,
    secret_repository: StepUpSecretRepository | None = None,
    directory: StepUpDirectory | None = None,
    pins: StepUpPins | None = None,
) -> list[StepUpProvider]:
    """The step-up verifiers of the app (Java's ``StepUpProviders``): its own providers first, then
    Mateu's, each active once the app supplies what it needs and has no provider of its own with
    that method — ``totp`` over a secret repository (enrolment on first use) or ``totp_secrets``;
    ``supervisor-totp`` over a repository and a directory; ``pin`` over the pins, and
    ``supervisor-pin`` with a directory. ``oidc`` joins when its settings are complete
    (:func:`all_providers`, read when a ``@step_up`` action is reached)."""
    from . import step_up_verifiers as v

    result = list(providers or [])

    def add(method: str, make: Callable[[], StepUpProvider]) -> None:
        if not any(getattr(p, "method", "") == method for p in result):
            result.append(make())

    if secret_repository is not None:
        add(TotpStepUpProvider.method, lambda: TotpStepUpProvider(secret_repository))
        if directory is not None:
            add(v.TotpOverrideStepUpProvider.method, lambda: v.TotpOverrideStepUpProvider(secret_repository, directory))
    elif totp_secrets is not None:
        add(TotpStepUpProvider.method, lambda: TotpStepUpProvider(totp_secrets))
    if pins is not None:
        add(v.PIN_METHOD, lambda: v.PinStepUpProvider(pins))
        if directory is not None:
            add(v.PIN_OVERRIDE_METHOD, lambda: v.PinStepUpProvider(pins, directory))
    return result


def all_providers(providers: list[StepUpProvider]) -> list[StepUpProvider]:
    """``providers`` and, when the ``mateu.step-up.oidc.*`` settings are complete and the app has
    no ``oidc`` provider of its own, Mateu's OIDC verifier (one instance: it caches the IdP's
    discovery document)."""
    from . import step_up_verifiers as v

    if not v.OidcStepUpProvider.configured() or any(getattr(p, "method", "") == v.OIDC_METHOD for p in providers):
        return providers
    return [*providers, v.oidc_provider()]


def _name(identity: Any) -> str | None:
    name = getattr(identity, "name", None) if identity is not None else None
    return name if name and str(name).strip() else None


def binding_of(ctx: _Context) -> Binding:
    rq = ctx.rq
    return Binding(
        _sha256(idempotency_keys.caller_of(ctx.identity)),
        _sha256(idempotency_keys.view_of(getattr(rq, "server_side_type", None), getattr(rq, "route", None))),
        getattr(rq, "action_id", None) or "",
        idempotency_keys.fingerprint_of(getattr(rq, "component_state", None), getattr(rq, "parameters", None)) or "",
    )


def max_age_seconds(text: str | None) -> int:
    m = re.fullmatch(
        r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?", (text or "").strip(), re.IGNORECASE
    )
    if m and any(m.groups()):
        days, hours, minutes, seconds = m.groups()
        total = int(days or 0) * 86400 + int(hours or 0) * 3600 + int(minutes or 0) * 60 + float(seconds or 0)
        if total > 0:
            return int(total)
    log.warning('@step_up(max_age="%s") is not a positive ISO-8601 duration: PT5M used', text)
    return 300


def _find(providers: list[StepUpProvider], method: str | None) -> StepUpProvider | None:
    """The provider for ``method``; a blank method is ``mateu.step-up.default-method``'s, else the
    first one. None when none."""
    providers = all_providers(providers)
    wanted = method or default_method()
    if not wanted:
        return providers[0] if providers else None
    return next((p for p in providers if getattr(p, "method", "") == wanted), None)


def _input_of(provider: StepUpProvider | None) -> str:
    value = getattr(provider, "input", "code") if provider is not None else ""
    return str(getattr(value, "value", value))


def enrolment_of(provider: StepUpProvider, identity: Any) -> dict[str, Any] | None:
    """The caller's enrolment, with its QR code, when the verifier has one for them."""
    # a duck-typed provider of before 3.4 (not a StepUpProvider subclass) has no enrolment at all
    start = getattr(provider, "enrolment", None)
    if getattr(provider, "input", StepUpInput.code) != StepUpInput.code or start is None:
        return None
    try:
        enrolment = start(identity)
    except Exception as e:  # noqa: BLE001 - a verifier that cannot start an enrolment asks for a code
        log.error("A step-up enrolment could not be started: %s", type(e).__name__)
        return None
    if enrolment is None or not getattr(enrolment, "uri", None):
        return None
    from .qr_code import Ecc, QrCode

    result: dict[str, Any] = {"uri": enrolment.uri, "secret": enrolment.secret}
    try:
        result["qr"] = QrCode.encode(enrolment.uri, Ecc.M).to_svg_data_url(4)
    except ValueError:
        pass  # too long for a QR code: the link and the key still work
    return result


def check(fn: Any, type_: Any, action_id: str | None) -> None:
    """The member's own ``@step_up``, else one on the class naming the action."""
    policy = getattr(fn, STEP_UP_MARKER, None) if fn is not None else None
    if isinstance(policy, StepUpPolicy):
        require(policy)
        return
    check_class(type_, action_id)


def check_class(type_: Any, action_id: str | None) -> None:
    """A class-level ``@step_up(actions=…)`` naming the action (crud writes, editable views…)."""
    policy = getattr(type_, STEP_UP_MARKER, None) if type_ is not None else None
    if isinstance(policy, StepUpPolicy) and action_id and action_id in policy.actions:
        require(policy)


def require(policy: StepUpPolicy | None) -> None:
    if policy is None:
        return
    from .action_guard import MateuForbiddenException
    from ..uidl.messages import UserFacingException

    ctx = _current.get()
    if ctx is None or _name(ctx.identity) is None:
        raise MateuForbiddenException("Forbidden: @step_up needs a signed-in caller")
    roles, permissions = tuple(policy.roles or ()), tuple(policy.permissions or ())
    if (roles or permissions) and _holds(ctx.identity, roles, permissions):
        # conditional step-up: the caller holds the authority the action names — nobody to ask
        return
    provider = _find(ctx.providers, policy.method)
    if provider is None:
        log.error(
            "A @step_up action was refused: no StepUpProvider%s is registered",
            f" for method {policy.method}" if policy.method else "",
        )
        raise UserFacingException(UNAVAILABLE_TEXT, title=REQUIRED_TITLE)
    binding = binding_of(ctx)
    token = (ctx.header(HEADER) or "").strip()
    proof = _consume(token, provider.method, binding) if token else None
    if proof is not None:
        _approved(ctx, proof)
        return
    challenge: dict[str, Any] = {
        "challenge": issue_challenge(provider.method, max_age_seconds(policy.max_age), binding, roles, permissions),
        "method": provider.method,
        "input": _input_of(provider),
        "prompt": provider.prompt(ctx.identity),
        "actionId": binding.action_id,
    }
    # 3.4, additive: present only when they say something (a 3.0 renderer ignores them)
    digits = getattr(provider, "digits", 0) or 0
    if digits > 0:
        challenge["digits"] = digits
    enrolment = enrolment_of(provider, ctx.identity)
    if enrolment is not None:
        challenge["enrolment"] = enrolment
    if getattr(provider, "input", None) == StepUpInput.redirect:
        url = provider.redirect_url(ctx.identity)
        if url:
            challenge["url"] = url
    raise StepUpRequired(challenge)


def _consume(token: str, method: str, binding: Binding):
    """The proof when ``token`` is a fresh one for this binding (marked used); else None."""
    proof = read_proof(token)
    if proof is None or proof[0] != method or proof[1] != binding:
        return None
    token_id = _sha256("used|" + token)
    now = clock()
    with _lock:
        for expired in [k for k, v in _used.items() if v < now]:
            del _used[expired]
        if token_id in _used:
            return None
        _used[token_id] = proof[2]
    return proof


def _approved(ctx: _Context, proof) -> None:
    """The action runs on ``proof``: who approved it is kept for the action's
    ``StepUpApproval`` parameter and its audit event."""
    method, binding, _, confirmed_at, who = proof
    caller = _name(ctx.identity)
    user_id = who.user_id or caller
    name = who.name or (None if who.override else caller)
    approval = StepUpApproval(user_id=user_id, name=name, method=method,
                              at=datetime.fromtimestamp(confirmed_at, timezone.utc), override=who.override)
    ctx.approval = approval
    from . import observability

    observed = observability.current()
    if observed is not None:
        observed.approval = approval
    if approval.override:
        log.info("Supervisor override: action %s approved by %s", binding.action_id, user_id)


def answer(required: StepUpRequired, rq: Any) -> UIIncrement:
    """The answer to a held action: the challenge, and a message for renderers that cannot ask."""
    return UIIncrement(
        commands=[UICommand(target_component_id=getattr(rq, "initiator_component_id", None) or "",
                            type="StepUpRequired", data=required.challenge)],
        messages=[MessageDto(variant="warning", position="middle", title=REQUIRED_TITLE, text=REQUIRED_TEXT,
                             duration=0)],
    )


def _verify_answer(rq: Any, key: str, value: str) -> UIIncrement:
    return UIIncrement(
        fragments=[UIFragment(target_component_id=getattr(rq, "initiator_component_id", None) or "",
                              data={"_stepUp": {key: value}}, action="Replace")]
    )


def verify(rq: Any) -> UIIncrement:
    """``_step-up-verify``: ``Data{_stepUp: {proof}}`` when the provider confirms the caller,
    ``{error}`` otherwise; failures limited per caller."""
    from .action_guard import MateuForbiddenException

    ctx = _current.get()
    if ctx is None or _name(ctx.identity) is None:
        raise MateuForbiddenException("Forbidden: _step-up-verify: the caller is not signed in")
    params = getattr(rq, "parameters", None) or {}
    challenge = read_challenge(params.get("challenge") if isinstance(params.get("challenge"), str) else None)
    caller = binding_of(ctx).caller
    if challenge is None or challenge[2].caller != caller:
        return _verify_answer(rq, "error", EXPIRED)
    method, max_age, binding, _, roles, permissions = challenge
    provider = _find(ctx.providers, method)
    caller_name = _name(ctx.identity)
    action_id = binding.action_id
    input_kind = _input_of(provider)
    ctx.action_id = action_id

    def audit(outcome: StepUpOutcome, approver: str | None = None) -> None:
        publish(outcome, caller_name, approver, action_id, method, input_kind)

    credentials = provider is not None and getattr(provider, "input", None) == StepUpInput.credentials
    user: str | None = None
    if credentials:
        typed = params.get("user")
        user = typed.strip() if isinstance(typed, str) and typed.strip() and len(typed) <= 256 else None
        if user is not None and same_user(user, caller_name):
            # an override is someone ELSE's: refused before any provider is asked (no guess made)
            audit(StepUpOutcome.self_approval)
            return _verify_answer(rq, "error", SELF_APPROVAL)
    # the attempt is counted BEFORE the provider is asked, and given back only when it confirms:
    # counted afterwards, every guess sent while another was being checked passed the limit
    now = clock()
    with _lock:
        if len(_failures) > 10_000 and caller not in _failures:
            _failures.clear()
        times = [t for t in _failures.get(caller, []) if t >= now - WINDOW_SECONDS]
        too_many = len(times) >= MAX_FAILURES
        if not too_many:
            times.append(now)
        if times:
            _failures[caller] = times
        else:
            _failures.pop(caller, None)
    if too_many:
        audit(StepUpOutcome.rate_limited)
        return _verify_answer(rq, "error", TOO_MANY)
    if user is not None and locked_out(user):
        # the approver's id is locked, whoever is asking (keyed by the typed id: exists or not)
        audit(StepUpOutcome.locked_out)
        return _verify_answer(rq, "error", LOCKED_OUT)
    wrong = WRONG_CREDENTIALS if credentials else WRONG
    response = params.get("response")
    # an IdP's callback query string (code, state, session_state…) is longer than a typed answer
    max_length = 8192 if provider is not None and getattr(provider, "input", None) == StepUpInput.redirect else 1024
    if (
        provider is None
        or not isinstance(response, str)
        or not response
        or len(response) > max_length
        or (credentials and user is None)
    ):
        audit(StepUpOutcome.refused)
        return _verify_answer(rq, "error", wrong)
    try:
        approver = provider.approve(user, response, ctx.identity)
    except Exception as e:  # noqa: BLE001 - a verifier that fails confirms nothing
        # never logs what was typed
        log.error("Step-up verifier %s failed: %s", type(provider).__qualname__, type(e).__name__)
        approver = None
    if approver is None:
        if credentials and user is not None:
            lockout_failed(user)
        # never the user id typed (it may be a password typed in the wrong field), never the PIN
        audit(StepUpOutcome.refused)
        return _verify_answer(rq, "error", wrong)
    if credentials:
        if same_user(_name(approver), caller_name):
            audit(StepUpOutcome.self_approval)
            return _verify_answer(rq, "error", SELF_APPROVAL)
        if (roles or permissions) and not _holds(approver, roles, permissions):
            # the same answer as wrong credentials: whether the user exists stays unsaid
            if user is not None:
                lockout_failed(user)
            audit(StepUpOutcome.refused)
            return _verify_answer(rq, "error", WRONG_CREDENTIALS)
        if user is not None:
            lockout_succeeded(user)
    with _lock:  # the right answer: this attempt does not count as a failure
        failed = _failures.get(caller)
        if failed is not None:
            if now in failed:
                failed.remove(now)
            if not failed:
                del _failures[caller]
    # never logs the response or the proof
    audit(StepUpOutcome.confirmed, user if credentials else caller_name)
    who = Approver(user or "", _name(approver) or "", True) if credentials else None
    return _verify_answer(rq, "proof", issue_proof(method, max_age, binding, who))


def reset() -> None:
    """Forgets used proofs, failures, lock-outs and accepted codes (tests)."""
    with _lock:
        _used.clear()
        _failures.clear()
        _lockouts.clear()
    with _replay_lock:
        _last_steps.clear()
