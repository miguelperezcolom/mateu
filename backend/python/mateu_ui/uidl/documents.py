"""Documents produced by actions — an invoice, a registration card, a report (EXPERIMENTAL).

Return a :class:`Document` from an action (alone or in a list with messages and commands) and the
client shows it (``inline``: a PDF opens in a new tab) or downloads it (``attachment``). Small
documents travel inside the response; large ones and every lazy one are parked on the server and
fetched once from ``{base_url}/mateu/v3/documents/{token}``. Mirrors Java's
``io.mateu.uidl.data.Document``.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Callable
from dataclasses import dataclass, replace
from enum import Enum


class DocumentDisposition(Enum):
    """Show the document (``inline``) or save it (``attachment``)."""

    inline = "inline"
    attachment = "attachment"


PDF = "application/pdf"


@dataclass(frozen=True)
class Document:
    filename: str
    media_type: str = "application/octet-stream"
    content: bytes | None = None
    lazy_content: Callable[[], bytes] | None = None
    disposition: DocumentDisposition = DocumentDisposition.attachment
    print: bool = False

    def __post_init__(self) -> None:
        if self.content is None and self.lazy_content is None:
            raise ValueError("A document needs content or lazy_content")
        if not self.media_type or not self.media_type.strip():
            object.__setattr__(self, "media_type", "application/octet-stream")
        # an attachment is never printed: printing needs it shown
        if self.disposition is DocumentDisposition.attachment and self.print:
            object.__setattr__(self, "print", False)

    @staticmethod
    def inline(filename: str, media_type: str, content: bytes) -> "Document":
        return Document(filename, media_type, content, None, DocumentDisposition.inline)

    @staticmethod
    def attachment(filename: str, media_type: str, content: bytes) -> "Document":
        return Document(filename, media_type, content, None, DocumentDisposition.attachment)

    @staticmethod
    def pdf(filename: str, content: bytes) -> "Document":
        """A PDF shown inline — preview it, then print or save it from the viewer."""
        return Document.inline(filename, PDF, content)

    @staticmethod
    def lazy(filename: str, media_type: str, content: Callable[[], bytes]) -> "Document":
        """Bytes produced only when the browser fetches the document (always by URL)."""
        return Document(filename, media_type, None, content, DocumentDisposition.attachment)

    def shown_inline(self) -> "Document":
        return replace(self, disposition=DocumentDisposition.inline)

    def downloaded(self) -> "Document":
        return replace(self, disposition=DocumentDisposition.attachment, print=False)

    def printed(self) -> "Document":
        """Shown and handed to the browser's print dialog at once."""
        return replace(self, disposition=DocumentDisposition.inline, print=True)

    @property
    def produced_on_demand(self) -> bool:
        return self.content is None

    def bytes(self) -> bytes:
        if self.content is not None:
            return self.content
        assert self.lazy_content is not None
        return self.lazy_content()


class Paper(Enum):
    """Paper sizes, in PostScript points (1/72 inch)."""

    A4 = (595.28, 841.89)
    LETTER = (612.0, 792.0)

    @property
    def width_pt(self) -> float:
        return self.value[0]

    @property
    def height_pt(self) -> float:
        return self.value[1]


@dataclass(frozen=True)
class PageSetup:
    """How a :class:`DocumentRenderer` lays a document out (EXPERIMENTAL; Java's ``PageSetup``).

    The header and footer are plain text repeated on every page; ``{page}``, ``{pages}`` and
    ``{title}`` are replaced by the page number, the page count and ``title``. Each may hold up to
    three parts separated by ``|`` — left, centre and right."""

    PAGE_NUMBERS = "||{page} / {pages}"

    paper: Paper = Paper.A4
    landscape: bool = False
    margin_mm: float = 18
    title: str | None = None
    header: str | None = None
    footer: str | None = None

    def __post_init__(self) -> None:
        if self.paper is None:
            object.__setattr__(self, "paper", Paper.A4)
        if self.margin_mm <= 0:
            object.__setattr__(self, "margin_mm", 18)

    @classmethod
    def a4(cls) -> PageSetup:
        """A4 portrait, 18 mm margins, page numbers in the footer."""
        return cls(footer=cls.PAGE_NUMBERS)

    @classmethod
    def letter(cls) -> PageSetup:
        """US Letter portrait, 18 mm margins, page numbers in the footer."""
        return cls(paper=Paper.LETTER, footer=cls.PAGE_NUMBERS)

    def with_landscape(self, value: bool) -> PageSetup:
        return replace(self, landscape=value)

    def with_margin_mm(self, value: float) -> PageSetup:
        return replace(self, margin_mm=value)

    def with_title(self, value: str | None) -> PageSetup:
        return replace(self, title=value)

    def with_header(self, value: str | None) -> PageSetup:
        return replace(self, header=value)

    def with_footer(self, value: str | None) -> PageSetup:
        return replace(self, footer=value)


class DocumentRenderer(ABC):
    """Turns HTML into a printable document (a PDF) — a port for invoices, registration cards and
    reports (EXPERIMENTAL; Java's ``DocumentRenderer``). **Mateu ships no implementation**: your
    application implements it with the library of its choice and returns the bytes from an action
    wrapped in a :class:`Document`."""

    #: The media type of what :meth:`render` produces.
    media_type: str = PDF

    @abstractmethod
    def render(self, html: str, setup: PageSetup) -> bytes:
        """Renders ``html`` laid out by ``setup``."""

    def render_a4(self, html: str) -> bytes:
        """Renders ``html`` on A4 with page numbers."""
        return self.render(html, PageSetup.a4())
