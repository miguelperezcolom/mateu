"""Saved listing views kept on the server (EXPERIMENTAL) — mirrors Java's
``io.mateu.uidl.interfaces.SavedViewStore`` and ``io.mateu.uidl.data.SavedListingView``."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class SavedListingView:
    """One saved view of a listing: the user's name for it, the conditions of its smart search
    bar by state key (``searchText``, ``<field>``, ``<field>_from``/``_to``…) and whether the
    listing opens with it."""

    name: str
    values: dict[str, Any] = field(default_factory=dict)
    preferred: bool = False


class SavedViewStore(ABC):
    """Where the users' saved listing views are kept when they live on the server (the default for
    a signed-in user; ``add_mateu(saved_views="browser")`` keeps them in the browser). Out of the box
    an in-memory store is used — per process, bounded, LOST ON RESTART: pass your own with
    ``add_mateu(saved_view_store=…)`` to keep them. Mateu checks every request (the owner is the
    signed-in caller, names and values are bounded) before calling the store."""

    @abstractmethod
    def list(self, owner: str, scope: str) -> list[SavedListingView]:
        """The owner's views of that listing, in the order they were first saved."""

    @abstractmethod
    def save(self, owner: str, scope: str, view: SavedListingView) -> None:
        """Saves the view, replacing the owner's view of that listing with the same name."""

    @abstractmethod
    def delete(self, owner: str, scope: str, name: str) -> None:
        """Deletes the owner's view of that listing with that name (nothing if none)."""

    @abstractmethod
    def set_preferred(self, owner: str, scope: str, name: str | None) -> None:
        """Makes that view the one the listing opens with, and no other — none when ``name`` is None."""
