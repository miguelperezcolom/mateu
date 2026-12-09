"""An app's DEFAULT colour scheme (``@app(default_color_scheme)``, YAML ``defaultColorScheme:``)
on the wire and on the served page (Java's ``io.mateu.core.infra.ColorSchemes``).

The page carries it as ``<meta name="mateu-color-scheme" content="dark">`` right after ``<head>``,
ahead of the renderer's early theme script (``assets/mateu-theme.js``), which paints that scheme
before the first frame unless the user stored a choice of their own. ``system`` (the default)
writes nothing: the device decides."""

from __future__ import annotations


#: The name of the meta tag that carries the app's default scheme.
META = "mateu-color-scheme"



def wire_value(scheme) -> str | None:
    """``"light"`` / ``"dark"``; ``system``, ``None`` or anything else → ``None``."""
    raw = getattr(scheme, "value", scheme)
    raw = raw.strip().lower() if isinstance(raw, str) else None
    return raw if raw in ("light", "dark") else None


def of_app(app_type) -> str | None:
    """The scheme an ``@app`` class declares, else ``None``."""
    return getattr(app_type, "__mateu_app_default_color_scheme__", None) if app_type is not None else None


def head(html: str, scheme: str | None) -> str:
    """``html`` with the ``mateu-color-scheme`` meta right after ``<head>`` (before any script);
    unchanged for a ``None`` scheme, a page without ``<head>``, or one that already has it."""
    if html is None or scheme is None or f'name="{META}"' in html:
        return html
    if scheme not in ("light", "dark"):
        return html
    end = _head_open_end(html)
    if end < 0:
        return html
    return html[:end] + f'<meta name="{META}" content="{scheme}">' + html[end:]


def _head_open_end(html: str) -> int:
    """The index just past the first ``<head>`` / ``<head …>`` open tag, or -1 — a plain scan (a
    backtracking regex over page input was flagged as a ReDoS risk)."""
    at = html.find("<head")
    while at >= 0:
        nxt = html[at + 5 : at + 6]
        if nxt == ">":
            return at + 6
        if nxt and nxt.isspace():
            close = html.find(">", at + 5)
            return close + 1 if close >= 0 else -1
        at = html.find("<head", at + 5)
    return -1
