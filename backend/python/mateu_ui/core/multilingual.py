"""Multilingual fields (Java's ``infra.multilingual``; EXPERIMENTAL): the languages of a field, the
registered translator, the ``translate-<field>`` action and the one text a listing cell shows."""

from __future__ import annotations

import os
from collections.abc import Iterable, Mapping
from typing import Any

#: the prefix of a field's translate action (``translate-<field>``)
ACTION_PREFIX = "translate-"
#: the key the translations travel under in the answer's data
RESULT_KEY = "_translations"


def _clean(languages: Iterable[Any] | None) -> list[str]:
    out: list[str] = []
    for language in languages or ():
        text = str(language).strip() if language is not None else ""
        if text and text not in out:
            out.append(text)
    return out


class Texts(dict):
    """A multilingual value in a form's state (language → text): kept whole, never flattened into
    ``<field>-<language>`` like a nested form's map."""


class MultilingualSupport:
    """One per application: the translators and language suppliers ``add_mateu`` collected and the
    configured languages (``languages=`` / ``MATEU_LANGUAGES``)."""

    def __init__(self, translators: Iterable[Any] = (), suppliers: Iterable[Any] = (),
                 languages: str | Iterable[str] | None = None) -> None:
        self.translators = [t for t in translators if t is not None]
        self.suppliers = [s for s in suppliers if s is not None]
        configured = languages if languages is not None else os.environ.get("MATEU_LANGUAGES")
        self.configured = _clean(configured.split(",") if isinstance(configured, str) else configured)

    @property
    def translator(self):
        """The translator (the first one registered), or None."""
        return self.translators[0] if self.translators else None

    def resolve(self, declared: Iterable[str] | None) -> list[str]:
        """The declared languages, else the app's, else English — trimmed, no blanks or repeats."""
        own = _clean(declared)
        if own:
            return own
        for supplier in self.suppliers:
            try:
                supplied = _clean(supplier.languages())
            except Exception:  # noqa: BLE001 - a failing supplier has no opinion
                supplied = []
            if supplied:
                return supplied
        return list(self.configured) or ["en"]

    def languages_of(self, f) -> list[str]:
        """The languages of a ``Multilingual()`` field."""
        from mateu_ui.uidl.markers import Multilingual

        marker = f.marker(Multilingual)
        return self.resolve(marker.languages if marker is not None else ())


_current = MultilingualSupport()


def current() -> MultilingualSupport:
    """The application's support (set by ``add_mateu``; none configured → no translator, English)."""
    return _current


def configure(support: MultilingualSupport | None) -> MultilingualSupport:
    """Makes ``support`` the application's (``add_mateu`` calls it; tests too)."""
    global _current
    _current = support or MultilingualSupport()
    return _current


def preferred(values: Mapping[Any, Any] | None, language: str | None) -> str:
    """The one text of a multilingual value: ``language``'s (its primary subtag matches too), else
    the first one with a text, else empty (Java's ``MultilingualText.preferred``)."""
    if not values:
        return ""
    entries = [(str(k), "" if v is None else str(v)) for k, v in values.items()]
    if language and language.strip():
        wanted = language.strip()
        exact = dict(entries).get(wanted, "")
        if exact.strip():
            return exact
        primary = _primary(wanted).lower()
        for key, text in entries:
            if _primary(key).lower() == primary and text.strip():
                return text
    for _, text in entries:
        if text.strip():
            return text
    return ""


def from_cell(f, raw: Any, ui_language: str | None) -> Any:
    """A value read back into a ``Multilingual()`` field from a listing row (a selected row): the
    cell carried one text (``preferred``), so it comes back as that text in the language it was
    shown in — the UI's when the field has it, else the field's main one (Java's
    ``MultilingualText.fromCell``). Any other value is returned as it is."""
    from mateu_ui.uidl.markers import Multilingual

    if not isinstance(raw, str) or f.marker(Multilingual) is None:
        return raw
    if not raw.strip():
        return Texts()
    languages = current().languages_of(f)
    language = languages[0] if languages else "en"
    if ui_language:
        for candidate in languages:
            if candidate == ui_language or _primary(candidate).lower() == _primary(ui_language).lower():
                language = candidate
                break
    return Texts({language: raw})


def _primary(tag: str) -> str:
    for sep in ("-", "_"):
        if sep in tag:
            return tag.split(sep, 1)[0]
    return tag


def main_language_condition(ref: str, main: str) -> str:
    """A required multilingual field: a text in its MAIN language (Java's ``requiredOf``)."""
    text = f"{ref}['{main.replace(chr(39), '')}']"
    return f"{ref} != null && {text} != null && /\\S/.test({text})"


def targets_of(raw: Any) -> list[str]:
    """``_targets`` as sent: a list, or a comma list."""
    if isinstance(raw, str):
        return _clean(raw.split(","))
    if isinstance(raw, (list, tuple, set)):
        return _clean(raw)
    return []
