"""The user-switchable layouts of a listing (``grid_layouts()``), as the wire carries them:
``gridLayout`` is the default the listing opens with, ``gridLayouts`` the choices the view switcher
offers.

Only ``table``, ``list``, ``cards`` and ``masterDetail`` are ways of LOOKING at the same rows;
``auto`` is not a layout and ``tree`` is a shape of the data, so neither is offered, and a tree
listing offers no switcher at all. A declared ``grid_layout`` the list leaves out is offered first
(it is the default). Fewer than two choices = no switcher. (Java's core ``GridLayouts``.)"""

from __future__ import annotations

from collections.abc import Iterable

_SWITCHABLE = ("table", "list", "cards", "masterDetail")


def _layout(value) -> str | None:
    # an Enum member travels by its value (or name), a string as is
    if value is None:
        return None
    return str(getattr(value, "value", value))


def offered(declared, layouts: Iterable | None) -> list[str] | None:
    """The choices the switcher offers, in order; None when there is nothing to switch between."""
    declared = _layout(declared)
    listed = [_layout(layout) for layout in (layouts or ())]
    if declared == "tree" or not listed:
        return None
    out: list[str] = []
    # a declared default the list leaves out is still a choice: the first one
    if declared in _SWITCHABLE and declared not in listed:
        out.append(declared)
    for layout in listed:
        if layout in _SWITCHABLE and layout not in out:
            out.append(layout)
    return out if len(out) >= 2 else None


def default_of(declared, layouts: Iterable | None) -> str:
    """The layout the listing opens with: the declared one, else the first offered one, else
    ``auto``."""
    declared_layout = _layout(declared)
    if declared_layout and declared_layout != "auto":
        return declared_layout
    choices = offered(declared_layout, layouts)
    return choices[0] if choices else "auto"


def grid_layouts_of(target) -> list:
    """``grid_layouts()`` of a listing or crud (an instance, else a fresh one of the class); empty
    when it declares none or cannot answer."""
    obj = target
    if isinstance(target, type):
        try:
            obj = target()
        except Exception:  # noqa: BLE001 — a class that cannot be built offers no switcher
            return []
    ask = getattr(obj, "grid_layouts", None)
    try:
        return list(ask() or ()) if callable(ask) else []
    except Exception:  # noqa: BLE001
        return []


def grid_layout_of(target) -> str:
    """``grid_layout()`` of a listing or crud, ``auto`` when it declares none."""
    obj = target
    if isinstance(target, type):
        try:
            obj = target()
        except Exception:  # noqa: BLE001
            return "auto"
    ask = getattr(obj, "grid_layout", None)
    try:
        return (_layout(ask()) or "auto") if callable(ask) else "auto"
    except Exception:  # noqa: BLE001
        return "auto"
