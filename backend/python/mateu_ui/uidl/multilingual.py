"""Ports of multilingual fields (Java's ``TextTranslator`` / ``LanguagesSupplier``; EXPERIMENTAL)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence


class TextTranslator:
    """TRANSLATES the text of a :class:`~mateu_ui.uidl.Multilingual` field. Mateu ships the UI but
    no translation service: subclass it (discovered like any app class, or passed as
    ``add_mateu(text_translators=…)``). Not the i18n ``Translator``, which translates Mateu's own
    labels."""

    def translate(self, text: str, source: str, targets: Sequence[str]) -> Mapping[str, str]:
        """The text in each target language (language → text); a language it cannot translate is
        left out."""
        raise NotImplementedError


class LanguagesSupplier:
    """The languages of the app's multilingual fields that declare none, asked per request; wins
    over ``add_mateu(languages=…)``. The first one is the main one."""

    def languages(self) -> Sequence[str] | None:
        """The language codes; None or empty = no opinion."""
        raise NotImplementedError
