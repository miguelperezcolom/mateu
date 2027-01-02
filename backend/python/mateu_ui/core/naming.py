"""Name conversions, mirroring the C# Naming helper."""

from __future__ import annotations

import re


def is_of(cls: object, *packages: str) -> bool:
    """Whether the class is of one of the packages. One of the application may be in a module whose name only starts
    like it (``collections_app``)."""
    module = getattr(cls, "__module__", None) or ""
    return any(module == p or module.startswith(p + ".") for p in packages)


def camel_case(s: str) -> str:
    """``snake_case`` -> ``camelCase``; ``"name" -> "name"``, ``"first_name" -> "firstName"``."""
    if not s:
        return s
    if "_" not in s:
        return s[0].lower() + s[1:]
    head, *rest = s.split("_")
    return head + "".join(p[:1].upper() + p[1:] for p in rest)


def camelcasize(s: str | None) -> str | None:
    """A label as the action id a button derives from it (Java's ``Button.camelcasize``):
    ``"Save draft"`` -> ``"saveDraft"``, ``"Browse the characters"`` -> ``"browseTheCharacters"``."""
    if not s:
        return s
    s = s.replace(".", " ")
    c = re.sub(
        r"(?<=[A-Z])(?=[A-Z][a-z])|(?<=[^A-Z])(?=[A-Z])|(?<=[A-Za-z])(?=[^A-Za-z])", " ", s
    ).lower()
    c = re.sub(r"[ ]+", " ", c)
    if len(c) > 1:
        parts = c.split(" ")
        c = parts[0] + "".join(z[:1].upper() + z[1:] for z in parts[1:] if z)
    return c


def snake_case(s: str) -> str:
    """``camelCase`` -> ``snake_case``; ``"firstName" -> "first_name"``, ``"name" -> "name"``."""
    out = []
    for i, ch in enumerate(s or ""):
        if ch.isupper() and i > 0:
            out.append("_")
        out.append(ch.lower())
    return "".join(out)


# A version or a code (V2, S3) keeps its capital, as Java's Humanizer keeps it.
_CODE = re.compile(r"[A-Z][0-9]+(?![a-z0-9])")


def _number_starts_a_word(s: str, i: int) -> bool:
    """A number is a word of its own after a word (``line1`` → "Line 1"), not after a single letter (``V2``)."""
    return i > 1 and s[i].isdigit() and s[i - 2 : i].isalpha() and (s[i - 2].isupper() or s[i - 1].islower())


def humanize(s: str) -> str:
    """``first_name`` / ``firstName`` -> ``"First name"`` (matches C# Naming.Humanize)."""
    if not s:
        return s
    out: list[str] = []
    prev_word_char = False  # previous emitted char was a letter/digit (lower)
    for i, c in enumerate(s):
        if c == "_":
            if out and out[-1] != " ":
                out.append(" ")
            prev_word_char = False
            continue
        if (c.isupper() and prev_word_char) or _number_starts_a_word(s, i):
            out.append(" ")
        out.append(c if _CODE.match(s, i) and not s[max(i - 1, 0) : i].isupper() else c.lower())
        prev_word_char = c.isalnum()
    text = "".join(out).strip()
    return text[0].upper() + text[1:] if text else text


def humanize_constant(s: str) -> str:
    """An identifier as Java's ``Humanizer.toUpperCaseFirst`` shows it — used for enum members so
    every backend calls them the same: '.', '_' and '-' are spaces, words split at case and
    letter/non-letter boundaries, then lower case with the first letter upper (``CHECK_OUT`` →
    "Check out", ``CheckOut`` → "Check out", ``ROOM1`` → "Room 1", ``TasksV2`` → "Tasks V2")."""
    if not s:
        return s
    s = s.replace(".", " ").replace("_", " ").replace("-", " ")
    s = re.sub(
        r"(?<=[A-Z])(?=[A-Z][a-z])|(?<=[^A-Z'’])(?=[A-Z])|(?<=[A-Za-z])(?=[^A-Za-z0-9'’])|(?<=[A-Za-z][a-z]|[A-Z]{2})(?=[0-9])",
        " ",
        s,
    )
    s = " ".join(w if re.fullmatch(r"[A-Z][0-9]+", w) else w.lower() for w in s.split(" "))
    s = re.sub(r" +", " ", s)
    return s[:1].upper() + s[1:] if len(s) > 1 else s
