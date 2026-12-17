"""The browser security headers every Mateu response carries — the same policy as the Java
backends' ``SecurityHeaders`` (``mateu.security-headers.*``) and the TypeScript port.

Configured with ``add_mateu(..., security_headers={...})`` (keys as in Java: ``"script-src"``,
``"connect-src"``, ``"frame-ancestors"``, ``"content-security-policy"``, …) over the
``MATEU_SECURITY_HEADERS_<KEY>`` environment variables. An empty value leaves a header out;
``enabled=false`` turns them all off. A header the response already carries wins.
"""

from __future__ import annotations

import os
from collections.abc import Mapping

DEFAULT_PERMISSIONS_POLICY = (
    "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()"
)

# The default policy (Java's SecurityHeaders.BASELINE_CSP): restricts nothing a Mateu feature loads.
BASELINE_CSP = "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors {frame-ancestors}"

KEYS = (
    "enabled",
    "content-security-policy",
    "csp-report-only",
    "strict-csp",
    "script-src",
    "style-src",
    "connect-src",
    "font-src",
    "img-src",
    "frame-src",
    "frame-ancestors",
    "permissions-policy",
    "referrer-policy",
    "content-type-options",
    "cross-origin-opener-policy",
    "cross-origin-resource-policy",
    "frame-options",
)


def from_env(env: Mapping[str, str] | None = None) -> dict[str, str]:
    """The configuration from ``MATEU_SECURITY_HEADERS_<KEY>`` variables (only those set)."""
    env = os.environ if env is None else env
    out: dict[str, str] = {}
    for key in KEYS:
        value = env.get("MATEU_SECURITY_HEADERS_" + key.replace("-", "_").upper())
        if value is not None:
            out[key] = value
    return out


def security_headers(config: Mapping[str, str] | None = None) -> dict[str, str]:
    """Header name → value; empty when turned off."""
    config = config or {}
    if (config.get("enabled") or "").strip().lower() == "false":
        return {}

    def extra(key: str) -> str:
        v = (config.get(key) or "").strip()
        return " " + " ".join(v.replace(",", " ").split()) if v else ""

    def or_(key: str, fallback: str) -> str:
        v = config.get(key)
        return fallback if v is None else v

    csp = config.get("content-security-policy")
    frame_ancestors = or_("frame-ancestors", "'self'").strip() or "'none'"
    if csp is None and (config.get("strict-csp") or "").strip().lower() != "true":
        csp = BASELINE_CSP.replace("{frame-ancestors}", frame_ancestors)
    if csp is None:
        frame_src = extra("frame-src")
        csp = (
            "default-src 'self'; script-src 'self'" + extra("script-src")
            + "; style-src 'self' 'unsafe-inline'" + extra("style-src")
            + "; img-src 'self' data: blob: https:" + extra("img-src")
            + "; font-src 'self' data:" + extra("font-src")
            + "; connect-src 'self'" + extra("connect-src")
            + ("; frame-src 'self'" + frame_src if frame_src else "")
            + "; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self';"
            + " form-action 'self'; frame-ancestors " + frame_ancestors
        )
    report_only = (config.get("csp-report-only") or "").strip().lower() == "true"
    out: dict[str, str] = {}

    def put(name: str, value: str | None) -> None:
        if value is not None and value.strip():
            out[name] = value.strip()

    put("Content-Security-Policy-Report-Only" if report_only else "Content-Security-Policy", csp)
    put("Permissions-Policy", or_("permissions-policy", DEFAULT_PERMISSIONS_POLICY))
    put("Referrer-Policy", or_("referrer-policy", "strict-origin-when-cross-origin"))
    put("X-Content-Type-Options", or_("content-type-options", "nosniff"))
    put("Cross-Origin-Opener-Policy", or_("cross-origin-opener-policy", "same-origin-allow-popups"))
    put("Cross-Origin-Resource-Policy", or_("cross-origin-resource-policy", ""))
    put("X-Frame-Options", or_("frame-options", ""))  # CSP frame-ancestors covers framing
    return out


class SecurityHeadersMiddleware:
    """Pure ASGI middleware: adds each security header a response does not already carry."""

    def __init__(self, app, headers: Mapping[str, str]):
        self.app = app
        self.headers = [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in headers.items()]

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http" or not self.headers:
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message):
            if message.get("type") == "http.response.start":
                headers = list(message.get("headers") or ())
                present = {k.lower() for k, _ in headers}
                headers.extend((k, v) for k, v in self.headers if k not in present)
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_headers)
