"""URL templates with their values percent-encoded by POSITION.

The Python twin of the Java ``TemplateInterpolator.interpolateUrl`` (and of libs/mateu
``interpolateUrl`` on the browser leg): a value is DATA and must never change the shape of the
request. Without encoding, an id of ``1/../../admin?x=`` turned ``/people/${state.id}`` into a request
for ``/admin`` — and on the proxied leg that is the SERVER fetching whatever the client asked for.

* in the ORIGIN (scheme + authority, or a template that starts with ``${...}`` — a configured base)
  the value is substituted raw, but a ``${state.x}`` there is refused;
* in the PATH it is encoded as a segment (``/`` → ``%2F``) and a dot segment (``.``/``..``) is
  refused, because URL parsers resolve those even percent-encoded;
* after a literal ``?`` or ``#`` it is encoded as a query component.

The encoding is RFC 3986 strict (everything but ``A-Z a-z 0-9 - . _ ~``), byte for byte what the
other backends and renderers produce.
"""

from __future__ import annotations

import logging
import re
import urllib.parse
from typing import Any, Callable

from . import proxy_expression

_PLACEHOLDER = re.compile(r"\$\{([^}]+)\}")
_ANY_PLACEHOLDER = re.compile(r"\$\{[^}]*\}")
_SECRET_ORIGIN = re.compile(r"secret\.[A-Za-z0-9_.-]+")


#: the only environment variables a ``${secret.X}`` may fall back to
SECRET_ENV_PREFIX = "MATEU_SECRET_"


def secret_env_name(key: str) -> str:
    """The environment variable a ``${secret.KEY}`` falls back to: ``MATEU_SECRET_KEY`` (a key that
    already carries the prefix is used as is). Mirrors the Java/.NET backends."""
    return key if key.startswith(SECRET_ENV_PREFIX) else SECRET_ENV_PREFIX + key


def url_encode(value: str) -> str:
    """Percent-encode everything but the RFC 3986 unreserved characters (UTF-8, upper-case hex)."""
    return urllib.parse.quote(value or "", safe="")


# ── the expressions a source template may use beside a plain path ───────────────────────────────

_ENCODE_CALL = "encodeURIComponent"


def encode_call_argument(expr: str) -> str | None:
    """The argument of an expression that is exactly ONE ``encodeURIComponent(...)`` call, else None
    (``encodeURIComponent(a) + encodeURIComponent(b)`` is not one). Twin of Java's
    ``TemplateInterpolator.encodeCallArgument`` and libs/mateu's ``encodeCallArgument``."""
    e = expr.strip()
    if not e.startswith(_ENCODE_CALL):
        return None
    rest = e[len(_ENCODE_CALL):].strip()
    if not rest.startswith("(") or not rest.endswith(")"):
        return None
    depth = 0
    quote = ""
    i = 0
    while i < len(rest):
        c = rest[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = ""
        elif c in "'\"`":
            quote = c
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if depth == 0 and i != len(rest) - 1:
                return None  # the call closes before the end: something follows it
        i += 1
    return rest[1:-1] if depth == 0 else None


def is_money(v: Any) -> bool:
    """A money value: what a ``dataType: money`` field holds (``{value, currency, locale}``)."""
    return isinstance(v, dict) and "value" in v and "currency" in v


def template_text(v: Any) -> str:
    """A resolved value as the text that lands in a template: a MONEY value as its amount (its
    currency is ``${state.price.currency}``) — it used to land as a dict's repr and the endpoint
    answered 400."""
    if v is None:
        return ""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (list, tuple)):
        # as JavaScript's String(v), the browser leg: `a,b` (Python's repr sent `['a', 'b']`)
        return ",".join(template_text(x) for x in v)
    if isinstance(v, float):
        return proxy_expression.text(v)
    if is_money(v):
        amount = v.get("value")
        if isinstance(amount, float) and amount.is_integer():
            return str(int(amount))
        return template_text(amount)
    if isinstance(v, dict):
        return "[object Object]"
    return str(v)


def js_text(v: Any) -> str:
    """A value as JavaScript's ``String(v)`` converts it — what ``encodeURIComponent(v)`` encodes in
    the browser: a list as ``a,b`` (a multi-select's values), a money value as its amount."""
    if isinstance(v, (list, tuple)):
        return ",".join(js_text(x) for x in v)
    return template_text(v)


def resolve_expression(
    expr: str,
    state: dict | None,
    secret: Callable[[str], str | None],
    route: dict | None = None,
) -> Any:
    """The value a ``${...}`` expression names, or None. A plain ``state.a.b`` path keeps its old
    meaning (a FLAT key ``a.b`` wins over a walk); exactly ONE ``encodeURIComponent(x)`` is the
    already-encoded value; anything else is evaluated with the browser's meaning by
    :mod:`proxy_expression` (Java's TemplateInterpolator + ProxyExpression), so a source flipped to
    ``proxy: true`` sends what it sent from the browser. An expression outside that subset renders
    empty and is logged once. ``route`` is the ``route`` scope (``${route.customerId}``): chosen by the
    URL the client asked for, it is encoded by position and never chooses the origin, like the state."""
    expr = expr.strip()
    if _PLAIN_STATE_PATH.fullmatch(expr):
        return _state_path(state or {}, expr[6:])
    if _PLAIN_ROUTE_PATH.fullmatch(expr):
        return (route or {}).get(expr[6:])
    inner = encode_call_argument(expr)
    if inner is not None:
        return url_encode(js_text(resolve_expression(inner, state, secret, route)))
    try:
        value = proxy_expression.evaluate(expr, state or {}, secret, route)
    except proxy_expression.Unsupported as e:
        _warn_unsupported(expr, str(e))
        return None
    except Exception:  # noqa: BLE001 — e.g. a member of a missing value: renders empty, as before
        return None
    return None if value is proxy_expression.UNDEFINED else value


_PLAIN_ROUTE_PATH = re.compile(r"route\.[A-Za-z_$][\w$]*")
_PLAIN_STATE_PATH = re.compile(r"state\.[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*")
_WARNED: set[str] = set()


def _warn_unsupported(expr: str, why: str) -> None:
    if len(_WARNED) < 1000 and expr not in _WARNED:
        _WARNED.add(expr)
        logging.getLogger(__name__).warning(
            "A source template the server cannot evaluate renders empty: ${%s} (%s)", expr, why
        )


def _state_path(state: dict, path: str) -> Any:
    """``a.b.c`` in the state: a flat key first (as always), else a walk through nested dicts."""
    if path in state:
        return state[path]
    current: Any = state
    for part in path.split("."):
        if not isinstance(current, dict):
            return None
        current = current.get(part.strip())
    return current


def _origin_end(t: str) -> int:
    scheme = t.find("://")
    first_placeholder = t.find("${")
    if scheme >= 0 and (first_placeholder < 0 or scheme < first_placeholder):
        i = scheme + 3
        while i < len(t):
            if t.startswith("${", i):
                close = t.find("}", i)
                i = len(t) if close < 0 else close + 1
                continue
            if t[i] in "/?#":
                return i
            i += 1
        return len(t)
    if t.startswith("${"):
        close = t.find("}")
        return len(t) if close < 0 else close + 1
    return 0


def client_chosen_origin(template: str | None) -> str | None:
    """The first placeholder in the ORIGIN of ``template`` that is not configuration (a
    ``${secret.X}``) — a value the client would choose the host with, which :func:`interpolate_url`
    refuses — or None. The validator's ``proxy_unsafe_template`` (Java's ``UrlOrigin.clientChosen``)."""
    if not template or "${" not in template:
        return None
    origin = _origin_end(template)
    for m in _PLACEHOLDER.finditer(template):
        if m.start() >= origin:
            break
        expr = m.group(1).strip()
        inner = encode_call_argument(expr)
        if not _SECRET_ORIGIN.fullmatch((inner if inner is not None else expr).strip()):
            return expr
    return None


def _authority_open(resolved: str) -> bool:
    """Whether ``resolved`` — the url as written so far, placeholders substituted — is an absolute
    url still inside its authority: ``scheme://host`` with no ``/``, ``?`` or ``#`` after it yet."""
    scheme = resolved.find("://")
    return scheme >= 0 and not any(c in resolved[scheme + 3 :] for c in "/?#")


def interpolate_url(template: str | None, value_of: Callable[[str], str]) -> str:
    """Interpolate ``template`` resolving each ``${expr}`` with ``value_of(expr)`` (already a string;
    unknown → ""), encoding by position. Raises ``ValueError`` when a value is refused."""
    if not template or "${" not in template:
        return template or ""
    origin = _origin_end(template)
    written: list[str] = []  # the url as resolved so far
    last_end = 0

    def repl(m: re.Match) -> str:
        nonlocal last_end
        written.append(template[last_end : m.start()])
        last_end = m.end()
        placed = place(m)
        written.append(placed)
        return placed

    def place(m: re.Match) -> str:
        expr = m.group(1).strip()
        # ``${encodeURIComponent(x)}`` — how a value had to be written before Mateu encoded it —
        # is encoded ONCE: ``value_of`` answers it already encoded, so it is not encoded again
        # (that sent ``a%252Cb`` for ``a,b``).
        inner = encode_call_argument(expr)
        value = value_of(expr) or ""
        if m.start() < origin:
            # only configuration may choose the host: any other expression reads the client state
            # somehow (`String(state.host)`, `state['host']`, a bare `host`)
            if not _SECRET_ORIGIN.fullmatch((inner if inner is not None else expr).strip()):
                raise ValueError(f"A client state value cannot choose the origin of a URL: {template}")
            return value
        # a configured base that names a host and no path (`${secret.HOST}${state.x}`,
        # `${secret.HOST}:${state.port}`): what follows it without a "/" is still the authority,
        # and path encoding keeps `.evil.example` whole — the client would pick the host
        if _authority_open("".join(written)) and not _SECRET_ORIGIN.fullmatch(
            (inner if inner is not None else expr).strip()
        ):
            raise ValueError(f"A client state value cannot choose the origin of a URL: {template}")
        before = _ANY_PLACEHOLDER.sub("", template[: m.start()])
        if "?" not in before and "#" not in before and value in (".", ".."):
            raise ValueError(f"A dot segment is not a valid path value: {value}")
        return value if inner is not None else url_encode(value)

    return _PLACEHOLDER.sub(repl, template)
