"""ASP.NET-style ``add_mateu`` — wires the ``POST /mateu/v3/sync/{route}`` endpoint onto a FastAPI app.

Per request the adapter

1. binds the request (headers, base url, a correlation id) as the request in flight
   (``mateu_ui.core.request_context``), so the parameterless identity/secrets providers can read it;
2. runs the (synchronous) handler in Starlette's THREADPOOL — the handler reflects, maps and may
   fetch a proxied upstream over HTTP, and running that on the event loop would freeze every other
   request until the slowest upstream answered;
3. answers any unhandled exception with an error-message increment (``mateu_ui.core.errors``) instead
   of a raw 500, logging the traceback under the correlation id.
"""

from __future__ import annotations

import asyncio
import logging
import os
from collections.abc import Callable, Mapping, Sequence
from types import ModuleType
from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse
from starlette.concurrency import run_in_threadpool

from mateu_ui.core import MateuForbiddenException, MateuRegistry, RunActionRq, SyncHandler
from mateu_ui.core.errors import dev_mode_from_env, error_increment, new_correlation_id
from mateu_ui.core.identity import framework_identity_provider, identity_from_claims, warn_on_startup
from mateu_ui.core import error_boundary, observability
from mateu_ui.core.microfrontends import DefaultCorrelationIdProvider
from mateu_ui.core import (
    agent_push,
    dev_specs,
    documents,
    idempotency_keys,
    mobile_manifest,
    progress,
    public_base,
    pwa,
    rum as _rum,
    sign_in_providers,
    ui_page,
    version_skew,
)
from mateu_ui.core.naming import humanize
from mateu_ui.core.mcp import handle_jsonrpc
from mateu_ui.core.request_context import MateuRequest, bound_request, normalise_headers
from mateu_ui.core.rum import RumConfig
from mateu_ui.uidl import Identity, UserFacingException

log = logging.getLogger("mateu.fastapi")

#: The live-updates event stream (``_live-updates``): an empty heartbeat this often, and the stream
#: closes after LIVE_MAX_SECONDS so a subscription nobody reads cannot live forever — the browser
#: reconnects at once (mirrors Java's LiveUpdatesActionRunner). Module-level so tests can shorten them.
LIVE_HEARTBEAT_SECONDS: float = 20
LIVE_MAX_SECONDS: float = 300

#: Response header carrying the request's correlation id (also in the error toast and the log).
CORRELATION_HEADER = "X-Mateu-Correlation-Id"

_FORBIDDEN_BODY = {
    "messages": [
        {"variant": "error", "position": "middle", "title": "", "text": "Forbidden", "duration": 0}
    ]
}


#: The (plain text) body of the 415 a non-JSON POST to a Mateu endpoint gets.
_JSON_BODIES_ONLY_MESSAGE = "Mateu endpoints accept only application/json bodies"

# Every event stream carries these (Java's SseHeaders): nginx — and the proxies that follow its
# convention — stops buffering the response, and nothing on the way caches or compresses it, so
# each event reaches the browser when it is written.
SSE_HEADERS = {"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"}


def _is_json_content_type(content_type: str | None) -> bool:
    """``application/json`` or any ``application/*+json``, parameters ignored."""
    if not content_type or not content_type.strip():
        return False
    media = content_type.split(";", 1)[0].strip().lower()
    return media == "application/json" or (media.startswith("application/") and media.endswith("+json"))


def _non_json_refusal(request: Request) -> Response | None:
    """The 415 a body NOT declared JSON gets on sync, SSE and MCP: ``text/plain``, the form encodings
    or no Content-Type are exactly what a cross-site page can make the browser send without a CORS
    preflight, with the user's cookies — refusing them keeps a cookie-authenticated app safe from
    cross-site request forgery (Java: ``JsonBodyGuard``; .NET: ``JsonBodiesOnly``)."""
    if _is_json_content_type(request.headers.get("content-type")):
        return None
    return Response(_JSON_BODIES_ONLY_MESSAGE, status_code=415, media_type="text/plain")


def mcp_enabled_from_env() -> bool:
    """``MATEU_MCP_ENABLED`` (true/1/yes) — the native MCP endpoint is OFF unless enabled."""
    return os.environ.get("MATEU_MCP_ENABLED", "").strip().lower() in ("1", "true", "yes")


def mcp_push_enabled_from_env() -> bool:
    """``MATEU_MCP_PUSH_ENABLED`` (true/1/yes) — live UI push is OFF unless enabled (and it needs
    the MCP endpoint too)."""
    return os.environ.get("MATEU_MCP_PUSH_ENABLED", "").strip().lower() in ("1", "true", "yes")


def _int_from_env(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        log.warning("Mateu: %s=%r is not a number; using %d", name, raw, default)
        return default


def authenticated_principal(request: Request) -> Identity | None:
    """The identity the app's own authentication established, or None: an ``Identity`` its
    dependency/middleware put in ``request.state.mateu_identity``, else Starlette's
    ``AuthenticationMiddleware`` (``request.user`` + ``request.auth.scopes``).

    Roles, groups and permissions are read from the user object's ``roles`` / ``groups`` /
    ``permissions`` attributes when it has them, its name from ``username`` / ``display_name``.
    Trusted as is: the app authenticated it."""
    state_identity = getattr(request.state, "mateu_identity", None)
    if isinstance(state_identity, Identity):
        return state_identity
    if "user" not in request.scope:
        return None  # no AuthenticationMiddleware installed
    user = request.scope.get("user")
    if user is None or not getattr(user, "is_authenticated", False):
        return None
    auth = request.scope.get("auth")

    def values(source: Any, name: str) -> tuple[str, ...]:
        raw = getattr(source, name, None) if source is not None else None
        if raw is None:
            return ()
        if isinstance(raw, str):
            return tuple(v for v in raw.split(" ") if v)
        return tuple(str(v) for v in raw)

    return Identity(
        roles=values(user, "roles"),
        groups=values(user, "groups"),
        scopes=values(auth, "scopes"),
        permissions=values(user, "permissions"),
        name=_user_name(user),
        claims=_user_claims(user),
    )


#: What a Starlette user object may say about the person (its attributes of these names), read
#: only to show them in the header's user menu.
_PROFILE_CLAIMS = (
    "name", "given_name", "family_name", "preferred_username", "login", "nickname",
    "email", "picture", "avatar_url",
)


def _user_claims(user: Any) -> dict[str, Any]:
    """The claims a Starlette user carries: the user itself when it is a mapping, its ``claims``
    mapping, then its attributes named like the profile claims (``name``, ``email``, ``picture``…)."""
    claims: dict[str, Any] = {}
    from collections.abc import Mapping as _Mapping

    if isinstance(user, _Mapping):
        claims.update({str(k): v for k, v in user.items()})
    try:
        own = getattr(user, "claims", None)
    except Exception:  # noqa: BLE001 - a user object that cannot tell
        own = None
    if isinstance(own, _Mapping):
        for k, v in own.items():
            claims.setdefault(str(k), v)
    for attribute in _PROFILE_CLAIMS:
        try:
            value = getattr(user, attribute, None)
        except Exception:  # noqa: BLE001 - e.g. BaseUser's abstract properties
            value = None
        if isinstance(value, str):
            claims.setdefault(attribute, value)
    return claims


def _user_name(user: Any) -> str | None:
    """The authenticated user's name: ``username``, else Starlette's ``display_name``."""
    for attribute in ("username", "display_name"):
        try:
            value = getattr(user, attribute, None)
        except NotImplementedError:  # BaseUser leaves display_name abstract
            value = None
        if isinstance(value, str) and value:
            return value
    return None


def _local_origin(request: Request) -> str | None:
    """This server's origin as the ASGI server reports the LOCAL socket (``scope["server"]``) —
    never the Host header a client controls."""
    server = request.scope.get("server")
    if not server or not server[0]:
        return None
    host, port = server[0], server[1]
    scheme = "https" if request.scope.get("scheme") == "https" else "http"
    if ":" in str(host):
        host = f"[{host}]"
    return f"{scheme}://{host}" + (f":{port}" if port else "")


def add_mateu(
    app: FastAPI,
    *sources: ModuleType | type,
    translator=None,
    base_url: str = "",
    cors_origins: Sequence[str] | None = None,
    security_headers: Mapping[str, str] | None = None,
    cors: bool | None = None,
    identity_provider: Callable[[], Identity | None] | None = None,
    secrets_provider: Callable[[str], str | None] | None = None,
    dev: bool | None = None,
    proxy_timeout_seconds: float = 30.0,
    environment: str | None = None,
    live_reload: bool | None = None,
    mcp: bool | None = None,
    ui: str | os.PathLike[str] | None = None,
    mcp_push: bool | None = None,
    mcp_push_rate_per_minute: int | None = None,
    mcp_push_max_sessions: int | None = None,
    mcp_push_max_sessions_per_owner: int | None = None,
    mcp_push_max_anonymous_sessions_per_address: int | None = None,
    mcp_push_answer_timeout_ms: int | None = None,
    build_id: str | None = None,
    oracle_cdn_url: str | None = None,
    locale: str | None = None,
    public_base_path: str | None = None,
    remotes: Sequence[Any] | None = None,
    default_timeout_ms: int | None = None,
    max_budget_ms: int | None = None,
    content_remote_id: str | None = None,
    content_route: str | None = None,
    self_base_url: str | None = None,
    content_slots_descriptor_enabled: bool | None = None,
    remote_registry: Any | None = None,
    identity_strategies: Sequence[Any] | None = None,
    fragment_cache_store: Any | None = None,
    correlation_id_provider: Any | None = None,
    resolution_listeners: Sequence[Any] | None = None,
    progress_reattach_grace_seconds: float | None = None,
    inbox_store: Any | None = None,
    sign_in: Sequence[Any] | None = None,
    bff_session_store: Any | None = None,
    login_on_start: bool | None = None,
    logout_url: str | None = None,
    forwarded_prefix_trusted: bool | None = None,
    push_sender: Any | None = None,
    push_token_store: Any | None = None,
    expo_push: bool | None = None,
    expo_push_access_token: str | None = None,
    expo_push_url: str | None = None,
    audit_listeners: Sequence[Any] | None = None,
    presence_store: Any | None = None,
    saved_view_store: Any | None = None,
    saved_views: str | None = None,
    user_profile_suppliers: Sequence[Any] | None = None,
    file_storages: Sequence[Any] | None = None,
    uploads_secret: str | None = None,
    step_up_providers: Sequence[Any] | None = None,
    totp_secrets: Any | None = None,
    step_up_secret: str | None = None,
    text_translators: Sequence[Any] | None = None,
    languages: Sequence[str] | str | None = None,
    listing_max_page_size: int | None = None,
    uploads_max_files_per_ticket: int | None = None,
    rum: RumConfig | bool | None = None,
) -> SyncHandler:
    """Register the Mateu endpoints, discovering ``@app``/``@ui`` views in ``sources``.

    - ``cors_origins`` — CORS is OFF unless you list the origins allowed to call the API
      (``["https://app.example.com"]``; ``["*"]`` only if you really mean every origin). A renderer
      served by the same app needs no CORS at all. (Breaking: CORS used to default to ``*``.)
    - ``identity_provider`` — parameterless; returns the caller's ``Identity`` (roles, groups,
      scopes, permissions) that ``EyesOnly``/``ReadOnlyUnless``/``DisabledUnless`` match against.
      Read the request in flight with ``mateu_ui.core.request_context.current_request()``.
      Default: ``framework_identity_provider()`` — Mateu does NOT authenticate; it takes the
      identity your app established: ``request.state.mateu_identity`` (set by your dependency or
      middleware), else Starlette's ``AuthenticationMiddleware``. A Bearer token is never decoded.
    - ``secrets_provider`` — ``key -> value`` for ``${secret.KEY}`` in proxied REST sources; None →
      the environment variable ``MATEU_SECRET_<KEY>`` (never an arbitrary one).
    - ``environment`` — the deployment environment whose ``type: Environment`` overrides re-point
      the REST sources (default: the ``MATEU_ENVIRONMENT`` variable; neither → as authored).
    - ``dev`` — show exception details in error toasts (default: ``MATEU_DEV`` env var). Off in
      production: users then see a generic text with a correlation id, the detail goes to the log.
    - ``live_reload`` — development mode (default: ``MATEU_DEV`` env var): the specs directory is
      watched, every cache is dropped on change, and ``GET /mateu/dev/events`` (SSE) +
      ``POST /mateu/dev/reload`` are served. Never in a production profile. Pair it with
      ``uvicorn --reload`` for Python changes.
    - ``mcp`` — serve the native MCP endpoint ``POST /mateu/mcp`` (default: the
      ``MATEU_MCP_ENABLED`` env var, else OFF — Java's ``mateu.mcp.enabled``). It gives any caller a
      programmatic way to drive every screen, so the application has to decide to expose it.
    - ``ui`` — serve a web renderer's page too, like a Java app does: the ``static/`` folder of the
      ``io.mateu:mateu-vaadin`` (or ``mateu-vaadin-aura``, ``mateu-redwood``, ``mateu-primer``, ``mateu-ui5``, ``mateu-slds``) jar, or the jar itself (default: the
      ``MATEU_UI`` env var; neither → the sync API only). The page answers the mount and every deep
      link under it, the renderer's assets are served at the origin root, and nothing under
      ``/mateu`` is ever answered with the page. Your own routes keep winning: the page only answers
      what nothing else did.
    - ``mcp_push`` — live UI push (phase C): an MCP caller sends UI to a UI that is OPEN in a tab
      (the ``mateu_list_sessions`` / ``mateu_pair_session`` / ``mateu_push_ui`` / ``mateu_navigate``
      / ``mateu_dispatch_event`` tools, the ``_agent-*`` app actions). Default: the
      ``MATEU_MCP_PUSH_ENABLED`` env var, else OFF; effective only with ``mcp`` on.
      ``mcp_push_rate_per_minute`` (``MATEU_MCP_PUSH_RATE_PER_MINUTE``, default 30 messages per
      session per rolling minute) and ``mcp_push_max_sessions`` (``MATEU_MCP_PUSH_MAX_SESSIONS``,
      default 1000) bound it, ``mcp_push_max_sessions_per_owner``
      (``MATEU_MCP_PUSH_MAX_SESSIONS_PER_OWNER``, default 20 per principal name) keeps one user from
      filling the registry, and ``mcp_push_max_anonymous_sessions_per_address``
      (``MATEU_MCP_PUSH_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS``, default 200) one client address — the
      address the server reports, so behind a reverse proxy run uvicorn with ``--proxy-headers``
      and ``--forwarded-allow-ips`` set to the proxy, or every anonymous UI shares its address.
      ``mcp_push_answer_timeout_ms`` (``MATEU_MCP_PUSH_ANSWER_TIMEOUT_MS``, default 10000) is how
      long ``mateu_get_session_screen`` / ``mateu_set_session_fields`` / ``mateu_run_session_action``
      wait for the tab's answer (``_agent-screen``).
    - ``security_headers`` — the browser security headers every response of the app carries (CSP,
      Permissions-Policy, Referrer-Policy, X-Content-Type-Options, COOP, CORP, X-Frame-Options), keys
      as in Java's ``mateu.security-headers.*`` (``{"connect-src": "https://api.example.com"}``),
      over the ``MATEU_SECURITY_HEADERS_<KEY>`` env vars; ``{"enabled": "false"}`` turns them off.
      See :mod:`mateu_ui.core.security_headers`.
    - ``build_id`` — the id every response of a Mateu endpoint carries in ``X-Mateu-Build`` (how a
      renderer tells the app was redeployed). Default: the ``MATEU_BUILD_ID`` env var, else a
      fingerprint computed once of the package version, the source of the modules defining the
      registered UI classes and the YAML specs served — identical on every replica of one release.
    - ``rum`` — Real User Monitoring (opt-in, design/rum.md): a :class:`RumConfig`
      (``enabled``, ``sample_rate``, ``trace_propagation``, ``spans``,
      ``max_measurements_per_minute``, ``max_series``; each ``None`` field read from
      ``MATEU_RUM_ENABLED``, ``MATEU_RUM_SAMPLE_RATE``, … else its default) or ``True``/``False``.
      On, every Mateu answer carries ``X-Mateu-Rum: sample=<rate>;traces=<0|1>`` and
      ``POST <base>/mateu/v3/client-metrics`` turns the browsers' reports into the
      ``mateu.rum.*`` histograms and ``mateu.rum`` spans through OpenTelemetry; off (the default),
      no header and a 404.
    - ``oracle_cdn_url`` — a mirror of Oracle's CDN (``https://static.oracle.com/cdn``) the Redwood
      renderer's page loads JET, Spectra, the Visual Builder runtime and the gallery images from, for
      an organisation that hosts those files itself (``https://cdn.example.com/oracle/cdn``). Mateu
      never bundles Oracle's files; it only re-points the URLs of the page it serves (only with
      ``ui``). Default: the ``MATEU_ORACLE_CDN_URL`` env var; blank = off; a value that is not an
      absolute http(s) URL, or carries a quote, ``<``, ``>`` or whitespace, is ignored with a warning.
    - ``locale`` — pins the UI language for every request: a BCP 47 tag (``"es"``, ``"pt-BR"``).
      Mateu's own texts and ``AppMetadata.locale`` (``<html lang>``, the client chrome, money
      formatting) use it instead of the browser's ``Accept-Language``; the app's own
      ``Translator.locale()`` still wins. Default: the ``MATEU_LOCALE`` env var; unset = the browser
      decides. An invalid value is ignored with a warning. Java: ``mateu.locale``.
    - ``bff_session_store`` — where a ``bff`` sign-in provider keeps its sessions
      (``mateu_ui.core.bff_auth.BffSessionStore``). Default: this process's memory — with several
      instances, pass a store they share. Java: a ``BffSessionStore`` bean.
    - ``public_base_path`` — the prefix a reverse proxy strips in front of the app (``"/crm"``: the
      proxy serves it at ``https://host/crm/`` and forwards ``/x``), so the served page writes its
      assets, its API base and its PWA links under it. Default: the ``MATEU_PUBLIC_BASE_PATH`` env
      var. Not needed with an ASGI ``root_path`` (``uvicorn --root-path /crm``), which is read too.
      Java: ``mateu.public-base-path``.
    - Server-resolved micro frontends and content slots (EXPERIMENTAL; see
      ``mateu_ui.core.microfrontends``): ``remotes`` — the ``RemoteDescriptor``s the host may call
      on the user's behalf (on top of the ``RemoteCatalogSupplier`` subclasses among the sources;
      same id = this one wins); ``default_timeout_ms`` (500, ``MATEU_MICROFRONTENDS_DEFAULT_TIMEOUT_MS``)
      for a fragment naming no timeout whose remote names none either; ``max_budget_ms`` (2000,
      ``MATEU_MICROFRONTENDS_MAX_BUDGET_MS``), the most a view ever waits; ``content_remote_id``
      (``content``, ``MATEU_CONTENT_SLOTS_REMOTE``) and ``content_route`` (``/content-slots/{key}``,
      ``MATEU_CONTENT_SLOTS_ROUTE``) for content slots; ``self_base_url`` (``MATEU_SELF_BASE_URL``)
      — this server's origin, for a remote registered as a path on it; ``content_slots_descriptor_enabled``
      (``MATEU_CONTENT_SLOTS_DESCRIPTOR_ENABLED``, off) serves the reserved ``__content_slots__``
      action. ``remote_registry``, ``identity_strategies``, ``fragment_cache_store``,
      ``correlation_id_provider`` and ``resolution_listeners`` replace / add to Mateu's own.
    - ``audit_listeners`` — :class:`~mateu_ui.uidl.ActionAuditListener` instances, each told about
      every request once it has ended (who, what, on which records, how it ended; never a value).
      Tracing and metrics need nothing here: they go through the OpenTelemetry API when
      ``opentelemetry-api`` is installed (``MATEU_TELEMETRY_ENABLED=false`` switches them off).
    - ``progress_reattach_grace_seconds`` (EXPERIMENTAL) — how long a ``LongTask`` keeps running
      once nobody watches its stream (the tab reloaded or went away), so the reloaded tab can
      reattach (``_progress-tasks`` / ``_progress-resume``); then it is cancelled. Default: the
      ``MATEU_PROGRESS_REATTACH_GRACE_SECONDS`` env var, else 60; 0 = closing the stream cancels the
      task at once (the old behaviour). A finished task keeps its outcome for the same period.
    - ``inbox_store`` (EXPERIMENTAL) — an ``InboxStore`` keeping the ``inbox`` messages of signed-in
      users (default: Mateu's bounded in-memory store, lost on restart).
    - ``sign_in`` — the ways to sign in every client offers (``SignInProvider``s, display order):
      one → straight to it, several → a sign-in chooser. The ``MATEU_AUTH_PROVIDERS`` env var (+
      ``MATEU_AUTH_PROVIDERS_<ID>_*``) wins when it names any. ``login_on_start`` (default True; env
      ``MATEU_AUTH_LOGIN_ON_START``) and ``logout_url`` (env ``MATEU_AUTH_LOGOUT_URL``) go with them.
      Mateu offers the sign-in only: your app validates the token / session (see the sign-in guide).
    - ``forwarded_prefix_trusted`` — honour the ``X-Forwarded-Prefix`` a prefix-stripping reverse
      proxy sets (default: the ``MATEU_FORWARDED_PREFIX_TRUSTED`` env var, else OFF: the header is a
      claim any client can make). The served page (only with ``ui``) then loads its assets and calls
      the API under that prefix; without it, the ASGI ``root_path`` (``uvicorn --root-path``) is
      the prefix.
    - ``push_sender`` / ``push_token_store`` (EXPERIMENTAL) — remote push: a ``PushSender`` that
      delivers pushes to phones and a ``PushTokenStore`` keeping their tokens (default: in memory,
      lost on restart). ``expo_push=True`` (or ``MATEU_PUSH_EXPO_ENABLED=true``) uses Mateu's Expo
      sender when no ``push_sender`` is given; ``expo_push_access_token`` (or
      ``MATEU_PUSH_EXPO_ACCESS_TOKEN``) is its bearer token. With a sender, an ``inbox`` message to a
      signed-in user reaches their phones while the app is suspended or closed.
    - ``listing_max_page_size`` — the rows one page of a listing may ask for (default: the
      ``MATEU_LISTING_MAX_PAGE_SIZE`` env var, else 500); a page below zero is always the first.
    - ``uploads_max_files_per_ticket`` — the files one upload ticket of a MULTIPLE field may send
      (default: ``MATEU_UPLOADS_MAX_FILES_PER_TICKET``, else 100; a single-file field's: 10).
    - ``saved_view_store`` (EXPERIMENTAL) — a ``SavedViewStore`` keeping the users' saved listing
      views (default: Mateu's bounded in-memory store, per process, lost on restart).
    - ``saved_views`` (EXPERIMENTAL) — ``"server"`` (default: a signed-in caller's saved listing
      views are kept on the server) or ``"browser"``; env ``MATEU_SAVED_VIEWS_STORAGE``.
    - ``presence_store`` (EXPERIMENTAL) — a ``PresenceStore`` keeping record presence
      (``@app(presence=True)``; default: Mateu's bounded in-memory store, per process).
    - ``user_profile_suppliers`` (EXPERIMENTAL) — :class:`~mateu_ui.uidl.UserProfileSupplier`
      instances, asked in order how the signed-in user is shown in the header's user menu (the
      first non-None answer wins). Without one — or when they all answer None — the name, e-mail
      and picture come from the identity's claims (``name``, ``email``, ``picture``; GitHub's
      ``avatar_url``), else its name. Nobody is shown for an anonymous caller.
    - ``text_translators`` (EXPERIMENTAL) — ``TextTranslator`` instances (or classes) on top of the
      subclasses found among the sources: a ``Multilingual()`` field then offers machine translation.
      ``languages`` = the languages of a multilingual field that declares none (a list or a comma
      list; default: the ``MATEU_LANGUAGES`` env var, else English); a ``LanguagesSupplier`` wins.
    - ``file_storages`` (EXPERIMENTAL) — ``FileStorage`` instances (or classes, instantiated with no
      arguments) on top of the subclasses found among the sources: a ``FileUpload()`` field then
      streams its file to ``POST /mateu/v3/upload`` and stores a ``mateu-file:`` reference.
      ``uploads_secret`` signs the upload tickets (default: the ``MATEU_UPLOADS_SECRET`` env var,
      else random per process — a multi-instance deployment must set it).
    - ``step_up_providers`` / ``totp_secrets`` (EXPERIMENTAL) — how a ``@step_up`` action's user
      confirms who they are: ``StepUpProvider`` instances, and/or a ``TotpSecrets`` for the built-in
      ``totp`` provider. ``step_up_secret`` signs the proofs (default: ``MATEU_STEP_UP_SECRET``,
      else random per process — a multi-instance deployment must set it).

    Returns the ``SyncHandler`` (useful in tests).
    """
    if cors and not cors_origins:
        raise ValueError(
            "add_mateu(cors=True) no longer allows every origin: pass the allowed origins "
            "explicitly, e.g. add_mateu(app, ..., cors_origins=['https://app.example.com'])"
        )
    if identity_provider is None:
        warn_on_startup()
    registry = MateuRegistry(*sources)
    handler = SyncHandler(
        registry,
        translator,
        identity_provider=identity_provider if identity_provider is not None else framework_identity_provider(),
        secrets_provider=secrets_provider,
        proxy_timeout_seconds=proxy_timeout_seconds,
        environment=environment,
    )
    handler.configure_microfrontends(
        remotes=remotes,
        default_timeout_ms=default_timeout_ms,
        max_budget_ms=max_budget_ms,
        content_remote_id=content_remote_id,
        content_route=content_route,
        self_base_url=self_base_url,
        content_slots_descriptor_enabled=content_slots_descriptor_enabled,
        remote_registry=remote_registry,
        identity_strategies=identity_strategies,
        fragment_cache_store=fragment_cache_store,
        correlation_id_provider=correlation_id_provider,
        resolution_listeners=resolution_listeners,
    )
    progress.configure(progress_reattach_grace_seconds)
    sign_in_providers.configure(sign_in, login_on_start, logout_url)
    sign_in_providers.warn_on_startup()
    if inbox_store is not None:
        handler.inbox_store = inbox_store
    # remote push: the app's sender, else Mateu's Expo sender when switched on, else off
    from mateu_ui.core import push as remote_push

    if push_sender is None and (remote_push.expo_enabled_from_env() if expo_push is None else expo_push):
        push_sender = remote_push.ExpoPushSender(
            expo_push_url, expo_push_access_token or os.environ.get("MATEU_PUSH_EXPO_ACCESS_TOKEN")
        )
    if push_sender is not None or push_token_store is not None:
        handler.enable_push(push_sender, push_token_store)
    from mateu_ui.core.uploads import Uploads

    storages = list(getattr(registry, "file_storages", []))
    for store in file_storages or ():
        if isinstance(store, type):
            # a class: instantiated once, unless discovery already did
            if not any(type(s) is store for s in storages):
                storages.append(store())
        elif store is not None and store not in storages:
            storages.append(store)
    handler.mapper.uploads = Uploads(storages, secret=uploads_secret)
    from mateu_ui.core import step_up as _step_up

    handler.step_up_providers = _step_up.providers_of(list(step_up_providers or []), totp_secrets)
    if step_up_secret:
        _step_up.secret = step_up_secret
    from mateu_ui.core import multilingual

    translators = list(getattr(registry, "text_translators", []))
    for t in text_translators or ():
        t = t() if isinstance(t, type) else t
        if t is not None and not any(type(x) is type(t) for x in translators):
            translators.append(t)
    multilingual.configure(multilingual.MultilingualSupport(
        translators, getattr(registry, "languages_suppliers", []), languages))
    if inbox_store is not None:
        handler.inbox_store = inbox_store
    if presence_store is not None:
        handler.presence_store = presence_store
    if saved_view_store is not None:
        handler.saved_view_store = saved_view_store
    if saved_views is not None:
        handler.mapper.saved_views_storage = saved_views
    if user_profile_suppliers:
        handler.mapper.user_profile_suppliers = list(user_profile_suppliers)
    if listing_max_page_size is not None:
        handler.listing_max_page_size = int(listing_max_page_size)
    if uploads_max_files_per_ticket is not None:
        handler.mapper.uploads.max_files_per_ticket = int(uploads_max_files_per_ticket)
    show_details = dev_mode_from_env() if dev is None else dev
    mcp_on = mcp_enabled_from_env() if mcp is None else mcp
    # the sidecar's authoring tools call __validate__ over the sync endpoint of an MCP-enabled app
    handler.authoring_open = bool(mcp_on)
    push_on = mcp_push_enabled_from_env() if mcp_push is None else mcp_push
    if push_on and not mcp_on:
        log.warning("Mateu: live UI push needs the MCP endpoint (mcp=True / MATEU_MCP_ENABLED); it stays off")
    sessions = (
        handler.enable_agent_push(
            rate_per_minute=(
                mcp_push_rate_per_minute
                if mcp_push_rate_per_minute is not None
                else _int_from_env("MATEU_MCP_PUSH_RATE_PER_MINUTE", agent_push.DEFAULT_RATE_PER_MINUTE)
            ),
            max_sessions=(
                mcp_push_max_sessions
                if mcp_push_max_sessions is not None
                else _int_from_env("MATEU_MCP_PUSH_MAX_SESSIONS", agent_push.DEFAULT_MAX_SESSIONS)
            ),
            max_sessions_per_owner=(
                mcp_push_max_sessions_per_owner
                if mcp_push_max_sessions_per_owner is not None
                else _int_from_env(
                    "MATEU_MCP_PUSH_MAX_SESSIONS_PER_OWNER", agent_push.DEFAULT_MAX_SESSIONS_PER_OWNER
                )
            ),
            max_anonymous_sessions_per_address=(
                mcp_push_max_anonymous_sessions_per_address
                if mcp_push_max_anonymous_sessions_per_address is not None
                else _int_from_env(
                    "MATEU_MCP_PUSH_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS",
                    agent_push.DEFAULT_MAX_ANONYMOUS_SESSIONS_PER_ADDRESS,
                )
            ),
            answer_timeout_ms=(
                mcp_push_answer_timeout_ms
                if mcp_push_answer_timeout_ms is not None
                else _int_from_env("MATEU_MCP_PUSH_ANSWER_TIMEOUT_MS", agent_push.DEFAULT_ANSWER_TIMEOUT_MS)
            ),
        )
        if push_on and mcp_on
        else None
    )

    if cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(cors_origins),
            allow_methods=["POST", "OPTIONS"],
            allow_headers=["*"],
            expose_headers=[CORRELATION_HEADER, version_skew.BUILD_HEADER, _rum.HEADER],
        )
    # Version skew (X-Mateu-Build / X-Mateu-Renderer): added AFTER the CORS middleware, so it wraps it
    # and also stamps the responses CORS answers (and exposes the header on a CORS the app added).
    skew = version_skew.VersionSkew(registry.registered_types, configured=build_id)
    # The app's pinned UI language (process-wide, like the registry): checked now, so an invalid
    # value warns at startup.
    from mateu_ui.core import pinned_locale

    pinned_locale.configure(locale)
    pinned_locale.pinned()
    app.add_middleware(version_skew.VersionSkewMiddleware, skew=skew)
    # Real User Monitoring (opt-in): X-Mateu-Rum on every Mateu answer, stamped like X-Mateu-Build
    # (and exposed to CORS callers), only when it is on — no header means "install nothing".
    client_metrics = _rum.ClientMetrics(
        rum if isinstance(rum, RumConfig) else RumConfig(enabled=rum if isinstance(rum, bool) else None)
    )
    if client_metrics.header is not None:
        app.add_middleware(_rum.RumHeaderMiddleware, value=client_metrics.header)
    # The browser security headers, outermost: every response of the app, CORS answers included.
    from mateu_ui.core import security_headers as _security_headers

    app.add_middleware(
        _security_headers.SecurityHeadersMiddleware,
        headers=_security_headers.security_headers({**_security_headers.from_env(), **(security_headers or {})}),
    )
    # an offline pack names the build its templates were drawn by
    handler.build_id_provider = lambda: skew.build_id
    # the offline manifest of the app is resolved now: its startup checks (keys that cannot create
    # offline, lookups no dataset covers) warn once at startup instead of at the first device
    if registry.app_type is not None:
        from mateu_ui.core import offline as _offline

        try:
            _offline.resolve(handler, registry.app_type)
        except Exception as e:  # noqa: BLE001 - logged, never fatal
            logging.getLogger("mateu.offline").warning("Offline manifest could not be resolved: %s", e)

    prefix = base_url.rstrip("/")

    def request_of(request: Request) -> MateuRequest:
        # The MOUNT path, never an absolute origin (Java's controllers pass their relative
        # `baseUrl`): the browser resolves it against the page, so the shell keeps working behind a
        # TLS-terminating or Host-rewriting reverse proxy — an origin built from the request the
        # app SAW (http://internal-host:8000) made the shell load its home from an address the
        # browser cannot reach (mixed content / CORS).
        request_base_url = prefix
        return MateuRequest(
            headers=normalise_headers(request.headers.items()),
            base_url=request_base_url,
            correlation_id=new_correlation_id(),
            principal=authenticated_principal(request),
            client_address=request.client.host if request.client is not None else None,
            self_base_url=_local_origin(request),
            query_params=dict(request.query_params),
        )

    def run_bound(mateu_request: MateuRequest, fn: Callable[[], Any]) -> Any:
        # Runs in a worker thread: bind the request HERE so the ContextVar is set in the thread
        # that runs the handler, whatever the threadpool does with the caller's context.
        with bound_request(mateu_request):
            return fn()

    audits = list(audit_listeners or ())
    correlation_ids = correlation_id_provider or DefaultCorrelationIdProvider()

    def observe(mateu_request: MateuRequest, rq: RunActionRq):
        """Begins observing the request (span + metrics + audit): ``(observation, token)``."""
        try:
            cid = correlation_ids.correlation_id(mateu_request)
        except Exception:  # noqa: BLE001 - a failing provider leaves the request without one
            cid = mateu_request.correlation_id
        return observability.begin(rq.route, rq.action_id, rq.server_side_type, cid, mateu_request.headers)

    async def observed_end(observation, mateu_request: MateuRequest) -> None:
        caller = None
        if audits:
            try:
                caller = await run_in_threadpool(
                    run_bound, mateu_request,
                    lambda: handler.mapper.identity_provider() if handler.mapper.identity_provider else None,
                )
            except Exception:  # noqa: BLE001 - an unknown caller is still audited, as anonymous
                caller = None
        observability.end(observation, audits, caller)

    def observed_stream(body, observation, mateu_request: MateuRequest):
        """The SSE body, observed until its LAST answer (a LongTask's steps included)."""

        async def wrapped():
            try:
                async for chunk in body:
                    yield chunk
            finally:
                await observed_end(observation, mateu_request)

        return wrapped()

    def failed(error: Exception, mateu_request: MateuRequest, action_id: str | None = None) -> JSONResponse:
        # A UserFacingException / validation error shows its message; anything else a generic one
        # with the correlation id as reference, the full exception logged under it (mateu.errors).
        cid = mateu_request.correlation_id or new_correlation_id()
        observability.failed(error, for_the_user=error_boundary.for_the_user(error), reference=cid)
        increment = error_increment(error, cid, show_details, action_id)
        return JSONResponse(
            increment.model_dump(by_alias=True, mode="json"), headers={CORRELATION_HEADER: cid}
        )

    async def sync(request: Request, route: str = "") -> Response:
        refused = _non_json_refusal(request)
        if refused is not None:
            return refused
        mateu_request = request_of(request)
        rq: RunActionRq | None = None
        try:
            body = await request.body()
            rq = RunActionRq.model_validate_json(body) if body else RunActionRq()
            if not rq.route:
                rq.route = route
        except Exception as error:  # noqa: BLE001 - the error boundary: never a raw 500
            return failed(error, mateu_request, None)
        # one span + metrics per request (OpenTelemetry, when installed) and the audit listeners
        observation, token = observe(mateu_request, rq)
        try:
            # a request carrying an Idempotency-Key (the mobile app's offline send queue) runs
            # once per caller, action and key: a repeat gets the first answer back. The caller is
            # the identity the configured identity_provider resolves — the SAME one every access
            # check reads, complete — so two users never share a key and changed grants never
            # replay an answer remembered for the old ones. The key is only looked up once the
            # handler reached a checkpoint, i.e. once the request passed the checks its action
            # would pass: a refused request is never answered from memory.
            def keyed_run():
                identity = handler.mapper.identity_provider() if handler.mapper.identity_provider else None
                caller = idempotency_keys.caller_of(identity)
                return idempotency_keys.guarded(
                    caller,
                    rq.action_id,
                    request.headers.get(idempotency_keys.HEADER),
                    lambda: handler.handle(rq, mateu_request.base_url),
                    view=rq.server_side_type,
                    route=rq.route,
                    fingerprint=idempotency_keys.fingerprint_of(rq.component_state, rq.parameters),
                    share=idempotency_keys.share_of(
                        caller, identity, request.client.host if request.client else None
                    ),
                )

            # A keyed run is DETACHED from the caller: it runs in a worker thread that a client
            # leaving (its timeout drops the connection; Starlette cancels this await) does not
            # stop, and it settles its key on its real outcome — a retry joins it.
            increment = await run_in_threadpool(run_bound, mateu_request, keyed_run)
        except MateuForbiddenException as refused:
            # A denied action (disabled_unless/audience not satisfied at invocation): 403 with a
            # generic error message; the reason was logged by the guard and the method never ran.
            observability.failed(refused, forbidden=True)
            return JSONResponse(status_code=403, content=_FORBIDDEN_BODY)
        except Exception as error:  # noqa: BLE001 - the error boundary: never a raw 500
            return failed(error, mateu_request, rq.action_id if rq is not None else None)
        finally:
            await observed_end(observation, mateu_request)
            observability.release(token)
        return JSONResponse(
            increment.model_dump(by_alias=True, mode="json"),
            headers={CORRELATION_HEADER: mateu_request.correlation_id or ""},
        )

    app.add_api_route(f"{prefix}/mateu/v3/sync/{{route:path}}", sync, methods=["POST"])
    # File uploads (EXPERIMENTAL), at the ROOT path the fields' uploadUrl names; raw bytes, so NOT
    # behind the JSON-body guard (the required ticket header forces a CORS preflight instead).
    from ._uploads import add_upload_endpoints

    add_upload_endpoints(
        app,
        lambda: handler.mapper.uploads,
        request_of,
        lambda: handler.mapper.identity_provider() if handler.mapper.identity_provider else None,
    )
    app.add_api_route(f"{prefix}/mateu/v3/sync", sync, methods=["POST"])

    # Real User Monitoring reports (design/rum.md): what the user waited, measured in the browser.
    # Not behind the JSON-body guard (like Java's client-log: a last-resort sendBeacon on pagehide
    # arrives as text/plain); the body is a closed, allow-listed schema and writes nothing but metrics.
    async def client_metrics_endpoint(request: Request, base: str = "") -> Response:
        if not client_metrics.enabled:
            return Response(status_code=404)
        declared = request.headers.get("content-length")
        if declared is not None and declared.strip().isdigit() and int(declared) > _rum.MAX_BODY_BYTES:
            return Response(status_code=413)
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > _rum.MAX_BODY_BYTES:
                return Response(status_code=413)
        principal = authenticated_principal(request)
        status = client_metrics.handle(
            bytes(body),
            principal.name if principal is not None else None,
            request.client.host if request.client is not None else None,
        )
        return Response(status_code=status)

    app.add_api_route(f"{prefix}{_rum.PATH_SUFFIX}", client_metrics_endpoint, methods=["POST"])
    # The server half of a bff sign-in provider (mateu_ui.core.bff_auth), at the ROOT like uploads.
    from mateu_ui.core import bff_auth

    bff_endpoint = bff_auth.BffAuthEndpoint(store=bff_session_store)
    bff_trusted = (
        ui_page.forwarded_prefix_trusted_from_env() if forwarded_prefix_trusted is None else forwarded_prefix_trusted
    )

    def bff_route(op: str, request: Request) -> Response:
        answer = bff_endpoint.handle(
            op,
            bff_auth.BffRequest(
                method=request.method,
                query=request.query_params.get,
                header=request.headers.get,
                scheme=request.url.scheme,
                base=public_base.of(
                    request.scope.get("root_path"),
                    public_base_path
                    or (request.headers.get(ui_page.FORWARDED_PREFIX_HEADER) if bff_trusted else None),
                ),
                trust_forwarded=bool(bff_trusted),
            ),
        )
        response = Response(content=answer.body, status_code=answer.status, headers=answer.headers)
        for c in answer.cookies:
            response.headers.append("set-cookie", c)
        return response

    app.add_api_route(f"{bff_auth.PATH}/{{op:path}}", bff_route, methods=["GET", "POST"])

    # Streamed actions: one text/event-stream "data:" event per increment, at the same
    # /mateu/v3/sse/{route} the Java adapters serve. The app-level `_live-updates` action is the
    # open-ended APP EVENT STREAM of @app(live_updates=True): the last published header values
    # first, then one increment per LiveHeaderValues.publish, an empty heartbeat every
    # LIVE_HEARTBEAT_SECONDS, closing after LIVE_MAX_SECONDS or when the browser goes away. Any
    # other action runs through the sync handler and streams its one increment.
    async def sse(request: Request, route: str = "") -> Response:
        import json as json_module

        from mateu_ui.uidl import LiveHeaderValues

        refused = _non_json_refusal(request)
        if refused is not None:
            return refused
        mateu_request = request_of(request)
        rq: RunActionRq | None = None
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue()

        def enqueue(item) -> None:
            try:
                loop.call_soon_threadsafe(queue.put_nowait, item)
            except RuntimeError:  # the loop is gone: nobody is reading this stream any more
                pass

        # the stream an `_agent-channel` opens: the registry delivers to it from any thread
        channel = agent_push.AgentChannel(
            deliver=lambda data: enqueue(("message", data)), close=lambda: enqueue(("close", None))
        )
        observation, token = None, None
        try:
            body = await request.body()
            rq = RunActionRq.model_validate_json(body) if body else RunActionRq()
            if not rq.route:
                rq.route = route
            parsed = rq
            # observed until its last answer: ended when the stream ends (or here, on a refusal)
            observation, token = observe(mateu_request, rq)
            if rq.action_id == progress.RESUME_ACTION:
                resumed = await _resume_response(
                    request, handler, mateu_request, rq, lambda fn: run_bound(mateu_request, fn)
                )
                await observed_end(observation, mateu_request)
                return resumed

            def first_increment():
                # a LongTask the action returns hands its stream over here (core.progress)
                with progress.collecting_streams() as streams:
                    if parsed.action_id != agent_push.CHANNEL_ACTION:
                        return handler.handle(parsed, mateu_request.base_url), streams
                    with agent_push.bound_channel(channel):
                        return handler.handle(parsed, mateu_request.base_url), streams

            first, task_streams = await run_in_threadpool(run_bound, mateu_request, first_increment)
        except MateuForbiddenException as refused:
            observability.failed(refused, forbidden=True)
            await observed_end(observability.current(), mateu_request)
            return JSONResponse(status_code=403, content=_FORBIDDEN_BODY)
        except Exception as error:  # noqa: BLE001 - the error boundary: never a raw 500
            failure = failed(error, mateu_request, rq.action_id if rq is not None else None)
            await observed_end(observability.current(), mateu_request)
            payload = bytes(failure.body).decode()

            async def one_error():
                yield f"data: {payload}\n\n"

            return StreamingResponse(one_error(), media_type="text/event-stream", headers=SSE_HEADERS)
        finally:
            if token is not None:
                observability.release(token)

        def event(increment) -> str:
            return "data: " + json_module.dumps(increment.model_dump(by_alias=True, mode="json")) + "\n\n"

        headers = {**SSE_HEADERS, CORRELATION_HEADER: mateu_request.correlation_id or ""}
        if rq.action_id == agent_push.CHANNEL_ACTION:
            return StreamingResponse(
                observed_stream(_agent_stream(request, queue, channel, handler, event(first), event),
                                observation, mateu_request),
                media_type="text/event-stream",
                headers=headers,
            )
        if task_streams:
            # a LongTask: its updates as they come. The work runs once, hot, and outlives this
            # stream for the reattach grace period (a reload resumes it); then it is cancelled.
            return StreamingResponse(
                observed_stream(_task_stream(
                    request, task_streams[0], event(first), event,
                    lambda fn: run_bound(mateu_request, fn),
                    progress.task_id_of(first), handler.store_inbox_messages,
                ), observation, mateu_request),
                media_type="text/event-stream",
                headers=headers,
            )
        if rq.action_id != "_live-updates":

            async def single():
                yield event(first)

            return StreamingResponse(
                observed_stream(single(), observation, mateu_request),
                media_type="text/event-stream", headers=headers,
            )

        from mateu_ui.dtos import UICommand, UIIncrement

        from mateu_ui.uidl import LiveNotifications, NotificationChange

        def push(change) -> None:
            enqueue(change)

        # the inbox changes reach only the caller's own sessions (or everyone's)
        caller = await run_in_threadpool(
            run_bound,
            mateu_request,
            lambda: getattr(
                handler.mapper.identity_provider() if handler.mapper.identity_provider else None,
                "name",
                None,
            ),
        )

        def push_notification(change) -> None:
            if LiveNotifications.is_for(change, caller):
                enqueue(change)

        unsubscribe_header = LiveHeaderValues.subscribe(push)
        unsubscribe_notifications = LiveNotifications.subscribe(push_notification)

        # record presence: a change of a record THIS caller has open (any tab) — never another's
        from mateu_ui.core import presence as presence_core

        presence_store = handler.presence_store
        presence_scope = presence_core.scope_of(mateu_request.base_url, rq.server_side_type)

        def push_presence(scope: str, record: str) -> None:
            if scope == presence_scope and presence_core.is_on(presence_store, scope, record, caller):
                enqueue(("presence", presence_core.snapshot(presence_store, scope, record, caller)))

        app_type = handler.registry.known_type(rq.server_side_type) if rq.server_side_type else None
        unsubscribe_presence = (
            presence_store.on_change(push_presence)
            if caller and presence_core.enabled_for(app_type, handler.registry)
            else (lambda: None)
        )

        def unsubscribe() -> None:
            unsubscribe_header()
            unsubscribe_notifications()
            unsubscribe_presence()

        async def stream():
            try:
                yield event(first)
                deadline = loop.time() + LIVE_MAX_SECONDS
                while True:
                    remaining = deadline - loop.time()
                    if remaining <= 0:
                        break
                    try:
                        change = await asyncio.wait_for(
                            queue.get(), timeout=min(LIVE_HEARTBEAT_SECONDS, remaining)
                        )
                        if isinstance(change, tuple) and change and change[0] == "presence":
                            command = presence_core.command(change[1])
                        elif isinstance(change, NotificationChange):
                            command = LiveNotifications.command(change)
                        else:
                            command = UICommand.update_header_value(change.id, change.value)
                        increment = UIIncrement.of(commands=[command])
                    except asyncio.TimeoutError:
                        # a tab that went silent leaves its records, even if nobody else calls
                        presence_core.sweep(presence_store)
                        increment = UIIncrement.of()
                    if await request.is_disconnected():
                        break
                    yield event(increment)
            finally:
                unsubscribe()

        return StreamingResponse(
            observed_stream(stream(), observation, mateu_request),
            media_type="text/event-stream", headers=headers,
        )

    app.add_api_route(f"{prefix}/mateu/v3/sse/{{route:path}}", sse, methods=["POST"])
    app.add_api_route(f"{prefix}/mateu/v3/sse", sse, methods=["POST"])

    # A document an action parked (mateu_ui.core.documents), served ONCE. No auth beyond the token: a
    # new tab or a download link cannot carry a bearer token, and the 256-bit, short-lived,
    # single-use token was only handed out to a user allowed to run the action.
    async def document(token: str) -> Response:
        served = await run_in_threadpool(documents.serve, token)
        return Response(content=served.body, status_code=served.status, headers=served.headers)

    app.add_api_route(f"{prefix}{documents.PATH_MARKER}{{token}}", document, methods=["GET"])

    def presented_by():
        """The class presenting this mount to the mobile app and the installable app: the @app
        class, else — a YAML mount — its `type: AppShell` definition (title, else pageTitle)."""
        if registry.app_type is not None:
            return registry.app_type
        from mateu_ui.core import yaml_app_shell

        shell = yaml_app_shell.mount_shell(handler, prefix)
        return yaml_app_shell.manifest_source(shell) if shell is not None else None

    # The UI manifest the generic Mateu mobile app reads (experimental): public and cacheable — a
    # name, an icon, the wire version and, optionally, which OIDC provider the host app trusts.
    async def manifest() -> Response:
        return Response(
            content=mobile_manifest.manifest_json(presented_by()),
            status_code=200,
            headers=mobile_manifest.HEADERS,
        )

    app.add_api_route(f"{prefix}{mobile_manifest.PATH}", manifest, methods=["GET"])

    # The Progressive Web App's files (Java's Pwa): the web app manifest, the service worker, its
    # registration script and Mateu's icons — public; an unknown file is a 404 (never the page).
    # a plain def: FastAPI runs it in its threadpool, and reading a packaged file blocks
    def pwa_file(file: str, request: Request) -> Response:
        # the manifest's scope and the worker's allowed scope are the PUBLIC ones (public_base)
        base = public_base.of(request.scope.get("root_path"), public_base_path)
        served = pwa.asset(file, base + prefix, presented_by())
        if served is None:
            return Response(status_code=404)
        return Response(content=served.body, status_code=200, headers=served.headers)

    app.add_api_route(f"{prefix}{pwa.DIR}{{file}}", pwa_file, methods=["GET"])

    # Native MCP endpoint — the app is also an MCP (the agent-operability plane). A JSON-RPC 2.0
    # message in, the projected wire out; reuses the SyncHandler so RBAC applies as on sync, and the
    # SAME error boundary: a tool call that fails shows the generic text + reference, never the raw
    # exception (which may carry SQL, paths, other users' data). OFF unless enabled.
    async def mcp_endpoint(request: Request) -> Response:
        refused = _non_json_refusal(request)
        if refused is not None:
            return refused
        mateu_request = request_of(request)
        try:
            message = await request.json()
        except ValueError:
            return JSONResponse(
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}}
            )

        def sync_fn(route, action_id, component_state, parameters):
            rq = RunActionRq(
                route=route or "",
                action_id=action_id or "",
                component_state=component_state or {},
                parameters=parameters or {},
            )
            try:
                increment = handler.handle(rq, mateu_request.base_url)
            except MateuForbiddenException:
                # a refused request is the tool error "Forbidden" (never the guard's own wording,
                # which names roles and annotations); a FAILING action stays a screen message
                raise UserFacingException("Forbidden") from None
            except Exception as error:  # noqa: BLE001 - the error boundary, as on sync
                cid = mateu_request.correlation_id or new_correlation_id()
                increment = error_increment(error, cid, show_details, rq.action_id)
            return increment.model_dump(by_alias=True, mode="json")

        def respond():
            push = None
            if sessions is not None:
                # who is calling: its principal name, else its agent key (what the sidecar sends)
                provider = handler.mapper.identity_provider
                identity = provider() if provider else None
                caller = agent_push.Caller.of(
                    getattr(identity, "name", None), mateu_request.header(agent_push.AGENT_KEY_HEADER)
                )
                push = agent_push.PushContext(sessions, caller)
            return handle_jsonrpc(message, sync_fn, show_details, push)

        try:
            response = await run_in_threadpool(run_bound, mateu_request, respond)
        except Exception as error:  # noqa: BLE001
            return failed(error, mateu_request)
        if response is None:
            return JSONResponse(status_code=202, content=None)
        return JSONResponse(response)

    if mcp_on:
        app.add_api_route(f"{prefix}/mateu/mcp", mcp_endpoint, methods=["POST"])

    if live_reload is False:
        # an explicit False wins over MATEU_DEV=true: the manifest stopped advertising devEvents
        # it did not serve (the natives retried that 404 every 30 s)
        dev_specs.enable(False)
    elif dev_specs.enabled() if live_reload is None else live_reload:
        dev_specs.enable(True)
        _add_dev_endpoints(app)

    renderer = ui_page.configured_renderer(ui)
    # the project's declared renderer (specs/ui/project.yaml) vs the one served: warn once
    from mateu_ui.core import project_renderer

    project_renderer.warn_on_startup(renderer)
    if renderer is not None:
        app_type = registry.app_type
        title = (
            (
                getattr(app_type, "__mateu_app__", None)
                or getattr(app_type, "__mateu_title__", None)
                or humanize(app_type.__name__)
            )
            if app_type is not None
            else "Mateu"
        )
        oracle_cdn, rejected = ui_page.resolve_oracle_cdn(oracle_cdn_url)
        if rejected:
            log.warning("%s", rejected)
        app.add_middleware(
            MateuUiMiddleware,
            renderer=renderer,
            base_url=prefix,
            title=str(title),
            debug=show_details,
            oracle_cdn=oracle_cdn,
            app_type=presented_by(),
            build_id=lambda: skew.build_id,
            forwarded_prefix_trusted=(
                ui_page.forwarded_prefix_trusted_from_env()
                if forwarded_prefix_trusted is None
                else forwarded_prefix_trusted
            ),
            public_base_path=public_base_path,
        )
        log.info("Mateu UI: serving %s at %s", renderer.location, prefix or "/")
        if oracle_cdn:
            log.info("Mateu UI: Oracle's CDN content is loaded from %s", oracle_cdn)
    else:
        # no renderer: a browser opening the mount gets a hint (still a 404), not a bare JSON 404
        app.add_middleware(MateuApiHintMiddleware, base_url=prefix)
    # RUM at any base URL under the mount (Java: ClientMetrics.isEndpoint, a path suffix) — added
    # LAST, so every other Mateu route (sync/sse routes ending the same way) is matched first
    app.add_api_route(f"{prefix}/{{base:path}}{_rum.PATH_SUFFIX}", client_metrics_endpoint, methods=["POST"])
    return handler


#: The agent channel (``_agent-channel``, live UI push): an empty heartbeat this often, and the
#: stream ends after AGENT_MAX_SECONDS (the UI reconnects at once). Module-level so tests can
#: shorten them.
AGENT_HEARTBEAT_SECONDS: float = 20
AGENT_MAX_SECONDS: float = 300


_END = object()


def _task_stream(request: Request, increments, first: str, event, bound, task_id=None,
                 transform=None):
    """A LongTask's SSE stream (core.progress.stream): its first increment, then each update as
    the work produces it. The work runs HOT in its own thread, bound to the request
    (``progress.HotTask``): this stream is its first subscriber, a resume stream of the same caller
    may join; the browser going away only unsubscribes — with nobody left the grace period starts
    and, unless a resume arrives, the task is cancelled (``on_cancel``)."""
    loop = asyncio.get_running_loop()  # called from the endpoint, on the event loop
    queue: asyncio.Queue = asyncio.Queue()

    def deliver(item) -> None:
        try:
            loop.call_soon_threadsafe(queue.put_nowait, item)
        except RuntimeError:  # the loop is gone: nobody is reading this stream any more
            pass

    task = progress.hot(task_id or "", increments, bound, transform)
    subscription = task.subscribe(deliver)
    task.start()
    # handed over as is (not re-yielded): closing the response closes the subscription stream
    return _subscribed(request, queue, first, event, task, subscription)


async def _subscribed(request: Request, queue, first: str | None, event, task, subscription):
    """Streams what a ``HotTask`` subscription receives until the task ends or the client goes."""
    try:
        if first is not None:
            yield first
        while True:
            try:
                item = await asyncio.wait_for(queue.get(), timeout=1.0)
            except asyncio.TimeoutError:
                if await request.is_disconnected():
                    break
                continue
            if item is progress.END:
                break
            yield event(item)
    finally:
        if task is not None:
            task.unsubscribe(subscription)


async def _resume_response(request: Request, handler: SyncHandler, mateu_request, rq, bound) -> Response:
    """``_progress-resume {taskId}``: the caller's task streamed again — its current state, then
    its later increments reduced to their page-level parts, until it ends. An unknown or foreign
    task: an empty stream (indistinguishable)."""
    import json as json_module

    loop = asyncio.get_running_loop()
    queue: asyncio.Queue = asyncio.Queue()

    def deliver(item) -> None:
        try:
            loop.call_soon_threadsafe(queue.put_nowait, item)
        except RuntimeError:
            pass

    task_id = (rq.parameters or {}).get("taskId")

    def subscribe():
        identity = handler.mapper.identity_provider() if handler.mapper.identity_provider else None
        return progress.resume(None if task_id is None else str(task_id), identity, deliver)

    first, subscription = await run_in_threadpool(bound, subscribe)

    def event(increment) -> str:
        return "data: " + json_module.dumps(increment.model_dump(by_alias=True, mode="json")) + "\n\n"

    headers = {**SSE_HEADERS, CORRELATION_HEADER: mateu_request.correlation_id or ""}

    async def single():
        if first is not None:
            yield event(first)

    if subscription is None:
        return StreamingResponse(single(), media_type="text/event-stream", headers=headers)
    return StreamingResponse(
        _subscribed(request, queue, event(first), event, progress.hot_task_of(str(task_id)), subscription),
        media_type="text/event-stream",
        headers=headers,
    )


async def _agent_stream(request: Request, queue, channel, handler: SyncHandler, first: str, event):
    """The ``_agent-channel`` stream: the status first, then one increment per message (an
    ``AgentPush`` command), an empty heartbeat every AGENT_HEARTBEAT_SECONDS; ends after
    AGENT_MAX_SECONDS, when a newer channel of the session replaced it or when the UI goes away.
    Whatever ends it, the session counts as disconnected from then on."""
    import asyncio

    from mateu_ui.dtos import UICommand, UIIncrement

    loop = asyncio.get_running_loop()
    try:
        yield first
        deadline = loop.time() + AGENT_MAX_SECONDS
        while True:
            remaining = deadline - loop.time()
            if remaining <= 0:
                break
            try:
                kind, data = await asyncio.wait_for(
                    queue.get(), timeout=min(AGENT_HEARTBEAT_SECONDS, remaining)
                )
                if kind == "close":
                    break
                increment = UIIncrement.of(
                    commands=[UICommand.agent_push(data["kind"], data["event"], data["detail"])]
                )
            except asyncio.TimeoutError:
                increment = UIIncrement.of()
            if await request.is_disconnected():
                break
            yield event(increment)
    finally:
        if handler.agent_push is not None:
            handler.agent_push.channel_closed(channel)


class MateuUiMiddleware:
    """Serves a web renderer's page and assets for whatever the app itself did not answer — the
    ASGI twin of Java's index controller + ``SpaRedirectFilter``.

    Pure ASGI, not ``BaseHTTPMiddleware``: it only looks at a GET/HEAD it could answer, lets the
    app run first and steps in when the app answered 404 (so an app's own routes, and the sync
    API, always win), and never touches a streamed response (the SSE endpoints pass through
    untouched). What it answers: a file of the renderer at the origin root (``/assets/…``), the
    renderer's page at the mount and at any deep link under it that accepts HTML and names no
    file; nothing under ``/mateu`` (an API miss stays a 404, never the page)."""

    #: the status the answer is sent with (the API hint answers a 404 with a body of its own)
    status = 200

    def __init__(
        self,
        app,
        renderer: ui_page.RendererFiles,
        base_url: str,
        title: str,
        debug: bool = False,
        oracle_cdn: str | None = None,
        app_type: type | None = None,
        build_id: Callable[[], str] | None = None,
        forwarded_prefix_trusted: bool = False,
        public_base_path: str | None = None,
    ):
        self.app = app
        self.forwarded_prefix_trusted = forwarded_prefix_trusted
        self.public_base_path = public_base_path
        self.oracle_cdn = oracle_cdn
        self.app_type = app_type
        self.build_id = build_id
        self.renderer = renderer
        # the mount as a path ("" for the root, "/shop" otherwise), whatever spelling it was given in
        mount = base_url.strip("/")
        self.base_url = "/" + mount if mount else ""
        self.title = title
        self.debug = debug

    def answer(
        self, path: str, accept: str | None, root_path: str | None = None, forwarded_prefix: str | None = None
    ) -> tuple[str, bytes, str | None] | None:
        """``(content type, body, cache control)`` for what this middleware would serve at ``path``,
        or None when the request is not ours. ``root_path`` and a trusted ``forwarded_prefix`` make the
        public base the page is served under (``public_base.of``)."""
        if path != "/" and ui_page.is_asset(path):
            body = self.renderer.read(path)
            if body is None:
                return None
            return ui_page.content_type_of(path), body, ui_page.cache_control_for(path)
        is_mount = path == (self.base_url or "/") or path == self.base_url + "/"
        if not (is_mount or (ui_page.spa_candidate(path) and ui_page.under_mount(path, self.base_url))):
            return None
        if not ui_page.accepts_html(accept):
            return None
        html = ui_page.render_index(
            self.renderer.index_template(),
            self.base_url,
            self.title,
            self.debug,
            self.oracle_cdn,
            self.app_type,
            self.build_id() if self.build_id else None,
            # under a root_path / MATEU_PUBLIC_BASE_PATH / a trusted X-Forwarded-Prefix the page is
            # written for the PUBLIC path
            public_base.of(root_path, self.public_base_path or forwarded_prefix),
        )
        return "text/html; charset=utf-8", html.encode("utf-8"), ui_page.REVALIDATE_CACHE_CONTROL

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope.get("method") not in ("GET", "HEAD"):
            await self.app(scope, receive, send)
            return
        accept = next((v.decode("latin-1") for k, v in scope.get("headers", []) if k == b"accept"), None)
        # the path below the ASGI root_path (servers may put it in front of `path`, per the spec)
        root_path = scope.get("root_path") or ""
        path = scope["path"]
        if root_path and (path == root_path or path.startswith(root_path + "/")):
            path = path[len(root_path):] or "/"
        # a trusted X-Forwarded-Prefix (forwarded_prefix_trusted) is the proxy prefix when no
        # public_base_path is declared
        forwarded = None
        if getattr(self, "forwarded_prefix_trusted", False):
            forwarded = next(
                (v.decode("latin-1") for k, v in scope.get("headers", []) if k == b"x-forwarded-prefix"), None
            )
        # Everything that touches the disk (a stat, a jar's directory, the page template) runs in a
        # worker thread, never on the event loop; an asset's BYTES are read only once the app has
        # answered 404 and the validators did not already answer 304.
        planned = await run_in_threadpool(self.plan, path, accept, root_path, forwarded)
        if planned is None:
            await self.app(scope, receive, send)
            return
        state = {"started": False, "swallow": False}

        async def send_wrapper(message):
            if message["type"] == "http.response.start" and not state["started"]:
                state["started"] = True
                if message["status"] == 404:
                    state["swallow"] = True
                    return
            if state["swallow"]:
                return
            await send(message)

        await self.app(scope, receive, send_wrapper)
        if not state["swallow"]:
            return
        kind, content_type, payload, cache_control = planned
        extra = []

        def header(name: bytes) -> str | None:
            return next((v.decode("latin-1") for k, v in scope.get("headers", []) if k == name), None)

        if kind == "asset":
            stamp = payload
            gzip = False
            # the renderer's text files gzipped to a browser that accepts it (2.6 MB → 0.65 MB on a
            # Vaadin first load); Java's AssetCompression
            if ui_page.compressible(path):
                extra.append((b"vary", b"Accept-Encoding"))
                gzip = stamp[0] >= ui_page.GZIP_MIN_BYTES and ui_page.accepts_gzip(header(b"accept-encoding"))
            # validators, so a repeat visit (no-cache) costs a 304 and no body — Java's StaticAssetCaching
            etag = ui_page.weak_etag(*stamp)
            if gzip:
                etag = ui_page.gzip_etag(etag)
            if etag:
                extra.append((b"etag", etag.encode("latin-1")))
            extra.append((b"last-modified", ui_page.http_date(stamp[1]).encode("latin-1")))
            if ui_page.not_modified(header(b"if-none-match"), header(b"if-modified-since"), etag, stamp[1]):
                headers = list(extra)
                if cache_control:
                    headers.append((b"cache-control", cache_control.encode("latin-1")))
                await send({"type": "http.response.start", "status": 304, "headers": headers})
                await send({"type": "http.response.body", "body": b""})
                return
            body = await run_in_threadpool(self._asset_body, path, stamp, gzip)
            if body is None:  # gone between the stat and the read
                await send({"type": "http.response.start", "status": 404, "headers": []})
                await send({"type": "http.response.body", "body": b""})
                return
            if gzip:
                extra.append((b"content-encoding", b"gzip"))
        else:
            body = payload
        headers = [(b"content-type", content_type.encode("latin-1")), (b"content-length", str(len(body)).encode())]
        headers.extend(extra)
        if cache_control:
            headers.append((b"cache-control", cache_control.encode("latin-1")))
        await send({"type": "http.response.start", "status": self.status, "headers": headers})
        await send({"type": "http.response.body", "body": b"" if scope["method"] == "HEAD" else body})

    def plan(
        self, path: str, accept: str | None, root_path: str | None = None, forwarded_prefix: str | None = None
    ) -> tuple[str, str, object, str | None] | None:
        """What this middleware would serve at ``path`` — ``("asset", content type, (size, mtime ms),
        cache control)`` for a renderer file (only its stamp: the bytes are read later, and only
        when needed), ``("page", content type, body, cache control)`` for a page — or None when the
        request is not ours. Blocking: called in a worker thread."""
        renderer = getattr(self, "renderer", None)
        if path == "/" + ui_page.DEPLOYABLE_PAGE:
            # the renderer's page for a CDN (no backend fills it): never served by a backend
            return None
        if path != "/" and ui_page.is_asset(path) and renderer is not None:
            stamp = renderer.stamp(path)
            if stamp is None:
                return None
            return "asset", ui_page.content_type_of(path), stamp, ui_page.cache_control_for(path)
        answered = self.answer(path, accept, root_path, forwarded_prefix)
        if answered is None:
            return None
        content_type, body, cache_control = answered
        return "page", content_type, body, cache_control

    def _asset_body(self, path: str, stamp: tuple[int, int], gzip: bool) -> bytes | None:
        """The asset's bytes (gzipped when asked; compressed once per file version). Blocking."""
        if gzip:
            cached = ui_page.cached_gzip(path, stamp)
            if cached is not None:
                return cached
        raw = self.renderer.read(path)
        if raw is None:
            return None
        return ui_page.gzipped(path, raw, stamp) if gzip else raw


class MateuApiHintMiddleware(MateuUiMiddleware):
    """Without a renderer: a GET of the mount that explicitly accepts HTML (a browser navigation)
    and that nothing else answered gets ``ui_page.api_hint_page`` — still a 404, so a JSON client
    or a health check sees exactly what it saw before."""

    status = 404

    def __init__(self, app, base_url: str):
        mount = base_url.strip("/")
        self.app = app
        self.base_url = "/" + mount if mount else ""

    def answer(
        self, path: str, accept: str | None, root_path: str | None = None, forwarded_prefix: str | None = None
    ) -> tuple[str, bytes, str | None] | None:
        if path not in (self.base_url or "/", self.base_url + "/"):
            return None
        if not accept or "text/html" not in accept:
            return None
        return "text/html; charset=utf-8", ui_page.api_hint_page(self.base_url).encode("utf-8"), None


def _add_dev_endpoints(app: FastAPI) -> None:
    """``GET /mateu/dev/events`` (SSE: hello with the boot id, then every change, a ping every 15 s)
    and ``POST /mateu/dev/reload[?scope=app]`` (204), at the server root like Java's."""
    import asyncio

    async def events(request: Request) -> StreamingResponse:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[str] = asyncio.Queue()
        queue.put_nowait(dev_specs.hello())
        def push(json: str) -> None:
            loop.call_soon_threadsafe(queue.put_nowait, json)

        unsubscribe = dev_specs.subscribe(push)

        async def stream():
            try:
                while True:
                    try:
                        json = await asyncio.wait_for(queue.get(), timeout=15)
                    except asyncio.TimeoutError:
                        json = '{"type":"ping"}'
                    if await request.is_disconnected():
                        break
                    yield f"data: {json}\n\n"
            finally:
                unsubscribe()

        return StreamingResponse(stream(), media_type="text/event-stream", headers=SSE_HEADERS)

    async def reload(request: Request) -> Response:
        dev_specs.reload(request.query_params.get("scope"))
        return Response(status_code=204)

    app.add_api_route(dev_specs.EVENTS_PATH, events, methods=["GET"])
    app.add_api_route(dev_specs.RELOAD_PATH, reload, methods=["POST"])


# identity_from_claims: re-exported here because this is where an app wires its own token check
# (request.state.mateu_identity = identity_from_claims(verified_claims)).
__all__ = ["CORRELATION_HEADER", "MateuUiMiddleware", "RumConfig", "add_mateu", "identity_from_claims"]
