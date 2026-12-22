"""Step-up authentication on the server (Java's StepUpGate / StepUpTokens / Totp, .NET's
StepUp.cs): where a ``@step_up`` action is held until the request carries a valid proof — right
before it runs, after every other check and before its Idempotency-Key is claimed.

Tokens are ``base64url(payload) "." base64url(HMAC-SHA256(secret, base64url(payload)))``, bound to
the caller, the view, the action and the payload. The secret is ``add_mateu(step_up_secret=…)`` /
``MATEU_STEP_UP_SECRET``, else random per process (fine for one instance only).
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
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable

from ..dtos import Message as MessageDto, UICommand, UIFragment, UIIncrement
from ..uidl.step_up import STEP_UP_MARKER, StepUpApproval, StepUpInput, StepUpPolicy, StepUpProvider, TotpSecrets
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
MAX_FAILURES = 5
WINDOW_SECONDS = 300
CHALLENGE_TTL_SECONDS = 300

#: The configured secret (set by add_mateu).
secret: str | None = None
_RANDOM_SECRET = _secrets.token_bytes(32)
_warned = False
#: The clock (tests move it).
clock: Callable[[], int] = lambda: int(time.time())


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


def totp_matching_step(base32_secret: str | None, typed: str | None, epoch_second: int) -> int:
    """The step whose code ``typed`` is (now ± one step); -1 when none matches."""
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
    for step in (now - 1, now, now + 1):
        if hmac.compare_digest(_code_at(key, step), code):
            return step
    return -1


class TotpStepUpProvider(StepUpProvider):
    """Mateu's reference provider: a code from an authenticator app, checked against the secret
    the app's :class:`TotpSecrets` holds for the caller; a code is accepted once per caller."""

    method = "totp"
    _last: dict[str, int] = {}
    _lock = threading.Lock()

    def __init__(self, secrets: TotpSecrets):
        self.secrets = secrets

    def verify(self, response: str, caller: Any) -> bool:
        step = totp_matching_step(self.secrets.secret_for(caller), response, clock())
        if step < 0:
            return False
        who = _sha256(idempotency_keys.caller_of(caller))
        with self._lock:
            if self._last.get(who, -1) >= step:
                return False
            if len(self._last) > 10_000:
                self._last.clear()
            self._last[who] = step
        return True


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


def providers_of(providers: list[StepUpProvider] | None, totp_secrets: TotpSecrets | None) -> list[StepUpProvider]:
    """The app's providers, then Mateu's TOTP over its secrets when it has no totp provider."""
    result = list(providers or [])
    if totp_secrets is not None and not any(getattr(p, "method", "") == "totp" for p in result):
        result.append(TotpStepUpProvider(totp_secrets))
    return result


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
    if not method:
        return providers[0] if providers else None
    return next((p for p in providers if getattr(p, "method", "") == method), None)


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
    raise StepUpRequired(
        {
            "challenge": issue_challenge(provider.method, max_age_seconds(policy.max_age), binding, roles, permissions),
            "method": provider.method,
            "input": getattr(getattr(provider, "input", "code"), "value", getattr(provider, "input", "code")),
            "prompt": provider.prompt(ctx.identity),
            "actionId": binding.action_id,
        }
    )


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
    credentials = provider is not None and getattr(provider, "input", None) == StepUpInput.credentials
    user: str | None = None
    if credentials:
        typed = params.get("user")
        user = typed.strip() if isinstance(typed, str) and typed.strip() and len(typed) <= 256 else None
        if user is not None and same_user(user, _name(ctx.identity)):
            # an override is someone ELSE's: refused before any provider is asked (no guess made)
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
        return _verify_answer(rq, "error", TOO_MANY)
    wrong = WRONG_CREDENTIALS if credentials else WRONG
    response = params.get("response")
    if (
        provider is None
        or not isinstance(response, str)
        or not response
        or len(response) > 1024
        or (credentials and user is None)
    ):
        return _verify_answer(rq, "error", wrong)
    approver = provider.approve(user, response, ctx.identity)
    if approver is None:
        if credentials:
            # never the user id typed (it may be a password typed in the wrong field), never the PIN
            log.info("Supervisor override refused for action %s: the credentials approve nothing",
                     binding.action_id)
        return _verify_answer(rq, "error", wrong)
    if credentials:
        if same_user(_name(approver), _name(ctx.identity)):
            return _verify_answer(rq, "error", SELF_APPROVAL)
        if (roles or permissions) and not _holds(approver, roles, permissions):
            # the same answer as wrong credentials: whether the user exists stays unsaid
            log.info("Supervisor override refused for action %s: the approver lacks the authority",
                     binding.action_id)
            return _verify_answer(rq, "error", WRONG_CREDENTIALS)
    with _lock:  # the right answer: this attempt does not count as a failure
        failed = _failures.get(caller)
        if failed is not None:
            if now in failed:
                failed.remove(now)
            if not failed:
                del _failures[caller]
    log.info("Step-up confirmed for action %s", binding.action_id)
    who = Approver(user or "", _name(approver) or "", True) if credentials else None
    return _verify_answer(rq, "proof", issue_proof(method, max_age, binding, who))


def reset() -> None:
    """Forgets used proofs, failures and accepted codes (tests)."""
    with _lock:
        _used.clear()
        _failures.clear()
    TotpStepUpProvider._last.clear()
