"""A listing's DEFAULT page size: ``@page_size(n)`` and its programmatic twin
:class:`PageSizeSupplier` (Java's ``@PageSize`` / ``PageSizeSupplier``)."""

from __future__ import annotations

from typing import Callable


def page_size(rows: int) -> Callable[[type], type]:
    """Class-level, on a listing (a ``Crud``, a capability ``Listing``, a selector): how many rows a
    page holds until the user picks another size in the pager, in the URL (``?size=50``) or through
    a saved view — the user's pick always wins over it. :class:`PageSizeSupplier` wins over it.
    Undeclared: the renderer's default (10). Mirrors Java's ``@PageSize``."""
    if not isinstance(rows, int) or isinstance(rows, bool) or rows <= 0:
        raise ValueError(f"@page_size: {rows!r} is not a number of rows greater than 0")

    def deco(cls: type) -> type:
        setattr(cls, "__mateu_page_size__", rows)
        return cls

    return deco


class PageSizeSupplier:
    """Implemented by a listing to declare its DEFAULT page size programmatically — the twin of
    :func:`page_size`, and it wins over it. The user's own pick (the pager, the URL, a saved view)
    still wins over both. Return 0 or less for "no opinion". Mirrors Java's ``PageSizeSupplier``."""

    def page_size(self) -> int:
        raise NotImplementedError


def declared_page_size(listing) -> int:
    """The DEFAULT page size ``listing`` (an instance or a class) declares: its
    :class:`PageSizeSupplier` answer (when above 0), else its class's ``@page_size``, else 0."""
    if listing is None:
        return 0
    if isinstance(listing, PageSizeSupplier):
        try:
            supplied = int(listing.page_size() or 0)
        except (TypeError, ValueError):
            supplied = 0
        if supplied > 0:
            return supplied
    cls = listing if isinstance(listing, type) else type(listing)
    declared = getattr(cls, "__mateu_page_size__", 0) or 0
    return declared if declared > 0 else 0
