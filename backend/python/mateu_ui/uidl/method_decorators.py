"""Method-level decorators (the analogue of Java's method annotations: @Button, @Action, @Menu, @KPI, @Fab, ...)."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Any, Callable

from .class_decorators import (
    _Banner,
    _Fab,
    _ListToolbarButton,
)
from ._enums import check_choice, coerce_enum
from .messages import BannerTheme


# ── Method-level decorators ────────────────────────────────────────────────────
def _maybe_bare(arg, attr: str, build):
    """Supports both ``@deco`` and ``@deco("label")`` forms for method decorators."""
    if callable(arg) and not isinstance(arg, str):  # used bare: arg is the method
        setattr(arg, attr, build(None))
        return arg

    def deco(fn):
        setattr(fn, attr, build(arg))
        return fn

    return deco


class Selection(str, Enum):
    """What a button asks of the selected rows (Java's ``Selection``, the ``selection=`` of
    ``@toolbar``/``@button``/``@list_toolbar_button``). Compiled by the SERVER into the button's
    ``enabled_when``: ``none`` → ``selectionCount == 0``, ``one`` → ``selectionCount == 1``,
    ``many`` → ``selectionCount >= 1`` (and rows_selected_required); ``any`` asks nothing."""

    ANY = "any"
    NONE = "none"
    ONE = "one"
    MANY = "many"


@dataclass(frozen=True)
class ActionLook:
    """What a declared action button says about its menu place and its enablement — the
    hierarchical-actions members of ``@toolbar``/``@button``/``@list_toolbar_button``: the menu
    ``section`` it sits under, ``enabled_when``/``visible_when`` (client expressions over
    ``state``, ``data``, ``appState``, ``appData``, ``selection``, ``selectionCount``), the
    ``disabled_reason`` shown while it is disabled, the ``confirm`` text asked before it runs and
    the ``selection`` it needs. The server re-checks ``enabled_when`` before the method runs."""

    section: str | None = None
    enabled_when: str | None = None
    visible_when: str | None = None
    disabled_reason: str | None = None
    confirm: str | None = None
    selection: Selection | None = None

    def merged(self, other: "ActionLook | None") -> "ActionLook":
        """This look with what ``other`` leaves unset (two decorators on one method)."""
        if other is None:
            return self
        return ActionLook(**{
            k: getattr(self, k) if getattr(self, k) is not None else getattr(other, k)
            for k in ("section", "enabled_when", "visible_when", "disabled_reason", "confirm", "selection")
        })


def _blank_to_none(value: str | None) -> str | None:
    return value if isinstance(value, str) and value.strip() else None


def _set_action_look(fn, section, enabled_when, visible_when, disabled_reason, confirm, selection, where: str):
    if all(v is None for v in (section, enabled_when, visible_when, disabled_reason, confirm, selection)):
        return
    look = ActionLook(
        section=_blank_to_none(section),
        enabled_when=_blank_to_none(enabled_when),
        visible_when=_blank_to_none(visible_when),
        disabled_reason=_blank_to_none(disabled_reason),
        confirm=_blank_to_none(confirm),
        selection=None if selection is None else coerce_enum(selection, Selection, f"{where}(selection)"),
    )
    setattr(fn, "__mateu_action_look__", look.merged(getattr(fn, "__mateu_action_look__", None)))


def button(
    arg=None,
    *,
    section: str | None = None,
    enabled_when: str | None = None,
    visible_when: str | None = None,
    disabled_reason: str | None = None,
    confirm: str | None = None,
    selection: "Selection | str | None" = None,
    for_grid: str | None = None,
    group: str | None = None,
    order: int = 0,
):
    """A method exposed as a button below the form (Java's ``@Button``). ``section``,
    ``enabled_when``, ``visible_when``, ``disabled_reason``, ``confirm`` and ``selection`` are the
    hierarchical-actions members (see :class:`ActionLook`).

    ``order`` places it among its siblings (ascending) and buttons sharing a non-blank ``group``
    collapse into ONE menu button labelled with the group name (a ``/`` nests), like
    ``@toolbar``'s.

    ``for_grid`` (the name of a grid field of the form, e.g. ``"lines"``) moves the button into
    that grid's BULK BAR instead of the form's button row: the bar shows above the grid once rows
    are selected, a ``list[Row]`` parameter of the method receives that grid's selected rows and
    the button's expressions see that grid's selection. Not validated — acting on child rows is
    no submit of the record (Java's ``@Button(forGrid)``). Experimental."""
    if callable(arg) and not isinstance(arg, str):  # used bare: arg is the method
        setattr(arg, "__mateu_button__", True)
        return arg

    def deco(fn):
        setattr(fn, "__mateu_button__", arg or True)
        _set_action_look(fn, section, enabled_when, visible_when, disabled_reason, confirm, selection, "@button")
        if group or order:
            setattr(fn, "__mateu_button_look__", ToolbarLook(order=order, group=_blank_to_none(group)))
        grid = _blank_to_none(for_grid)
        if grid is not None:
            setattr(fn, "__mateu_for_grid__", grid.strip())
        return fn

    return deco


def toolbar(
    arg=None,
    *,
    button_style: str | None = None,
    button_color: str | None = None,
    button_size: str | None = None,
    order: int = 0,
    separator_before: bool = False,
    group: str | None = None,
    group_primary: bool = False,
    section: str | None = None,
    enabled_when: str | None = None,
    visible_when: str | None = None,
    disabled_reason: str | None = None,
    confirm: str | None = None,
    selection: "Selection | str | None" = None,
):
    """A method exposed as a button on the page header's TOOLBAR (Java's ``@Toolbar``): labelled
    by the decorator's argument, else the humanized method name; styled ``button_style``
    (primary | secondary | tertiary | tertiaryInline; None = the renderer's default),
    ``button_color`` (normal | success | error | contrast… None = the default colour) and
    ``button_size`` (small | large… None = the default size), with ``separator_before`` drawing a
    separator before it and ``order`` placing it among its siblings (ascending). Advertised as an
    action like a ``@button``, with client and server validation. Supports ``@toolbar``,
    ``@toolbar("Label")`` and ``@toolbar(button_style="primary")``.

    Toolbar methods sharing a non-blank ``group`` collapse into ONE dropdown labelled with the
    group name; the member marked ``group_primary`` makes it a SPLIT button instead — that member
    runs from the button, the others behind its ▾ (Java's ``@Toolbar(group, groupPrimary)``). A
    ``/`` in the group nests (``"Documents/Print"``: the submenu Print inside the Documents menu).

    ``section`` puts the button under a heading of its menu; ``enabled_when``/``visible_when`` are
    client expressions (falsy → disabled / not drawn), ``disabled_reason`` the text shown while it
    is disabled, ``confirm`` a question asked before it runs and ``selection`` (any | none | one |
    many) the rows it needs — compiled into ``enabled_when`` by the server, which re-checks it
    before the method runs (see :class:`ActionLook`).

    Beside ``@list_toolbar_button`` it only DRESSES the bulk button (Java's ``@Toolbar`` next to
    ``@ListToolbarButton``): the button stays on the listing toolbar."""
    if callable(arg) and not isinstance(arg, str):  # used bare: arg is the method
        setattr(arg, "__mateu_toolbar__", True)
        return arg

    def deco(fn):
        setattr(fn, "__mateu_toolbar__", arg or True)
        setattr(fn, "__mateu_toolbar_style__", button_style)
        setattr(fn, "__mateu_toolbar_look__", ToolbarLook(
            button_color=button_color, button_size=button_size, order=order,
            separator_before=separator_before, group=group, group_primary=group_primary,
        ))
        _set_action_look(fn, section, enabled_when, visible_when, disabled_reason, confirm, selection, "@toolbar")
        return fn

    return deco


@dataclass(frozen=True)
class ToolbarLook:
    """The rest of a ``@toolbar``'s appearance besides its style (Java's ``@Toolbar``)."""

    button_color: str | None = None
    button_size: str | None = None
    order: int = 0
    separator_before: bool = False
    #: Toolbar methods sharing a group collapse into one dropdown (Java's @Toolbar(group)).
    group: str | None = None
    #: This member is its group's primary: the group is a SPLIT button (Java's groupPrimary).
    group_primary: bool = False


def action(arg=None):
    """Declares a method as a server-side ACTION without rendering a button for it: the target
    of an undoable toast (``Message.undoable``'s undo action id), of a returned ``RunAction``
    flow step, a drawer/dialog opener fired from client code… Only declared actions can be
    invoked from the wire — a method that is neither marked (``@action``/``@button``/``@fab``,
    ``@list_toolbar_button`` for bulk row actions) nor advertised by the view (an
    ``OnRowSelected`` value, a ``@subscribe_to`` action, an action id of its component tree) is
    NOT an action. Supports ``@action`` and ``@action()``. The Python analogue of Java's
    ``@Action``."""
    return _maybe_bare(arg, "__mateu_action__", lambda _: True)


def menu_item(
    arg=None,
    group: str = "",
    description: str = "",
    icon: str = "",
    image: str = "",
):
    """A menu entry. ``group`` nests the entry under that folder (entries sharing a group become
    its submenu); empty = a top-level leaf entry. A ``/`` in the group nests folders
    (``"Bookings/Reservations"`` = the Reservations folder inside Bookings). ``description``,
    ``icon`` and ``image`` are the entry's look when it shows as a card (its group is a
    ``@menu_group(..., display="cards")``)."""
    if group or description or icon or image:
        label = arg if isinstance(arg, str) else None

        def deco(fn):
            setattr(fn, "__mateu_menu_item__", label or True)
            setattr(fn, "__mateu_menu_group__", group)
            setattr(fn, "__mateu_menu_look__", MenuLook(description=description, icon=icon, image=image))
            return fn

        return deco
    return _maybe_bare(arg, "__mateu_menu_item__", lambda label: label or True)


class MenuDisplay:
    """How a menu group shows its entries (the values of ``@menu_group(display=...)``). The
    Python analogue of Java's ``MenuDisplay``."""

    list = "list"
    cards = "cards"


@dataclass(frozen=True)
class MenuLook:
    """The card look of a menu entry or folder: ``display`` ("cards" on a group), and the
    ``description``/``icon``/``image`` of an entry shown as a card. The Python analogue of Java's
    ``MenuPresentation``."""

    display: str = ""
    description: str = ""
    icon: str = ""
    image: str = ""


def menu_group(
    group: str, display: str = "", description: str = "", icon: str = "", image: str = ""
) -> Callable[[type], type]:
    """The look of a menu folder declared through ``@menu_item(group=...)``, on the ``@app`` class.
    ``display="cards"`` opens the folder as a panel of CARDS (title, description, icon/image, and
    each entry's own children as the card's actions) instead of the usual list — like the product
    menus of a docs site. ``description``/``icon``/``image`` style the folder itself when it is a
    card of an enclosing cards group (``"Bookings/Reservations"`` addresses a nested folder).
    Repeatable. The Python analogue of Java's ``@Menu(display, description, image)`` + ``@Icon``
    on a group field."""

    check_choice(display, ("", MenuDisplay.list, MenuDisplay.cards), "@menu_group(display)")

    def deco(cls: type) -> type:
        looks = dict(getattr(cls, "__mateu_menu_groups__", {}))
        looks.setdefault(
            group.strip("/"),
            MenuLook(display=display, description=description, icon=icon, image=image),
        )
        setattr(cls, "__mateu_menu_groups__", looks)
        return cls

    return deco


class kpi:
    """A KPI: usable BOTH as a method decorator (``@kpi("Amount")``) and as a field marker
    (``Annotated[str, kpi("Amount")]``). As a decorator it stamps ``__mateu_kpi__`` on the method;
    as a marker its instance is found in the field's Annotated metadata. Either way the field/method
    value becomes a header KPI and is hoisted out of the form body (Java parity). Used bare
    (``@kpi``) on a method, the title is the method's humanized name."""

    title: str

    def __new__(cls, title_: Any = ""):
        if callable(title_) and not isinstance(title_, str):
            # bare @kpi: the argument is the method itself — stamp it and give it back
            fn = title_
            name = fn.__name__.replace("_", " ").strip()
            setattr(fn, "__mateu_kpi__", name[:1].upper() + name[1:])
            return fn
        return super().__new__(cls)

    def __init__(self, title_: str = ""):
        self.title = title_

    def __eq__(self, other: object) -> bool:
        return type(other) is kpi and other.title == self.title

    def __hash__(self) -> int:
        return hash((kpi, self.title))

    def __repr__(self) -> str:
        return f"kpi({self.title!r})"

    def __call__(self, fn):
        setattr(fn, "__mateu_kpi__", self.title)
        return fn


def fab(icon: str, label: str | None = None, order: int = 0, button_style: str = "primary"):
    """A floating action button for the method (page-level, or app-level on the app class);
    ``button_style``: primary (default) | secondary | tertiary | none — Java's ``@Fab``."""
    def deco(fn):
        setattr(fn, "__mateu_fab__", _Fab(icon, label, order, button_style or "primary"))
        return fn

    return deco


def action_options(
    timeout_millis: int = 0,
    idempotent: bool = False,
    *,
    background: bool = False,
    sse: bool = False,
    href: str | None = None,
    js: str | None = None,
    custom_event: str | None = None,
    custom_event_detail: str | None = None,
    confirmation_title: str | None = None,
    confirmation_message: str | None = None,
    confirmation_text: str | None = None,
    confirmation_denial_text: str | None = None,
    confirmation_required: bool = False,
    offline: "OfflinePolicy | str" = "FAIL",
    busy_label: str | None = None,
    modal_title: str | None = None,
):
    """Per-action transport knobs. Composes with ``@button``/``@toolbar``/``@fab`` on the same
    method — it says nothing about the UI, only how the CLIENT should call this action.

    ``timeout_millis``: how long to wait before giving up (0 = the client default, 60s). One
    global ceiling cannot serve both a type-ahead lookup, which should give up in seconds so the
    user can retype, and a report export, which may legitimately run for minutes.

    ``idempotent``: re-running this action cannot apply the same change twice, so the client may
    retry it by itself after a transient network failure. Only for genuine reads or naturally
    idempotent writes — when a request times out the client does NOT know whether the server
    processed it, so marking a create idempotent risks a silent duplicate.

    The keyword-only knobs are the rest of Java's ``@Action``: ``background`` (no busy veil / no
    double-submit lock), ``sse`` (the client calls the streaming endpoint — inferred for a method
    annotated ``-> LongTaskRun``, needed for an unannotated one returning a ``LongTask``; ``False``
    never switches the inferred streaming off),``href`` (the button navigates there), ``js`` (client JavaScript, only
    run when the page opts into RunJS), ``custom_event`` / ``custom_event_detail`` (a browser
    custom event dispatched instead of a server call) and the ``confirmation_*`` texts of the
    confirmation dialog, shown when ``confirmation_required`` (the client asks before sending).

    ``offline`` (experimental): what the mobile app does when the action cannot reach the server
    (Java's ``@Action(offline)``). ``OfflinePolicy.QUEUE`` keeps it in the app's send queue and
    sends it once when the connection is back, with an ``Idempotency-Key`` the server honours. Only
    for writes that still make sense later, possibly after other changes.

    ``busy_label`` (experimental, since 3.2): what the pressed button says while the action runs
    (``"Saving…"``; Java's ``@Action(busyLabel)``) — the client always shows a spinner inside the
    busy button. Unset or blank keeps the button's own label; trimmed and translated like the
    button labels (``${i18n.key}`` works). No effect on background actions.

    ``modal_title`` (Java's ``@Action(modalTitle)``): the confirmation dialog's title when
    ``confirmation_title`` is not set; translated like the button labels.
    """
    offline_policy = coerce_enum(offline, OfflinePolicy, "@action_options(offline)")

    def deco(fn):
        setattr(fn, "__mateu_action_options__", (timeout_millis, idempotent))
        setattr(fn, "__mateu_action_extras__", {
            "background": background,
            "sse": sse,
            "href": href,
            "js": js,
            "custom_event": custom_event,
            "custom_event_detail": custom_event_detail,
            "confirmation_title": confirmation_title,
            "confirmation_message": confirmation_message,
            "confirmation_text": confirmation_text,
            "confirmation_denial_text": confirmation_denial_text,
            "confirmation_required": confirmation_required,
            "offline": offline_policy,
            "busy_label": busy_label,
            "modal_title": modal_title,
        })
        return fn

    return deco


class OfflinePolicy(Enum):
    """What a client without connection does with an action (Java's ``OfflinePolicy``).
    Experimental (3.0 GA)."""

    #: Fails while offline, like any other request (the default).
    FAIL = "FAIL"
    #: The app queues it and sends it once when the connection is back.
    QUEUE = "QUEUE"


def banner(
    theme: BannerTheme = BannerTheme.INFO,
    title_: str | None = None,
    closeable: bool = False,
    timeout_seconds: int = 0,
):
    """A page banner whose description is the method's return; ``closeable`` adds a dismiss
    button, ``timeout_seconds`` dismisses it on its own (Java's ``@Banner``)."""
    theme = coerce_enum(theme, BannerTheme, "@banner(theme)")

    def deco(fn):
        setattr(fn, "__mateu_banner__", _Banner(theme, title_, closeable, timeout_seconds))
        return fn

    return deco


def shortcut(keys: str):
    def deco(fn):
        setattr(fn, "__mateu_shortcut__", keys)
        return fn

    return deco


def drag_rows(drag_type: str) -> Callable[[type], type]:
    """Class-level: the rows of the decorated listing (a ``Listing[Row]`` / Crud) can be DRAGGED
    onto a :class:`~mateu_ui.uidl.components.DropZone` accepting ``drag_type`` — the selected rows, or
    the one under the pointer. The drop runs the zone's action with ``_draggedIds`` and
    ``_dragType``. Python analogue of Java's @DragRows."""

    def deco(cls: type) -> type:
        setattr(cls, "__mateu_drag_rows__", drag_type)
        return cls

    return deco


def list_toolbar_button(
    arg=None,
    confirmation_required: bool = False,
    rows_selected_required: bool = True,
    *,
    section: str | None = None,
    enabled_when: str | None = None,
    visible_when: str | None = None,
    disabled_reason: str | None = None,
    confirm: str | None = None,
    selection: "Selection | str | None" = None,
):
    """A toolbar button on a Crud LISTING running the decorated method as a BULK action over the
    rows selected in the grid. The frontend keeps the selection in the ``crud_selected_items``
    component state key and blocks the dispatch while ``rows_selected_required`` and nothing is
    selected; on the server a ``list[Row]``-annotated parameter receives the selected rows
    rebuilt as typed entities. Returning None re-runs the search so the listing reflects the
    changes. Supports ``@list_toolbar_button``, ``@list_toolbar_button("Label")`` and keyword
    flags (mirrors Java's @ListToolbarButton). ``section``, ``enabled_when``, ``visible_when``,
    ``disabled_reason``, ``confirm`` and ``selection`` are the hierarchical-actions members (see
    :class:`ActionLook`)."""
    if callable(arg) and not isinstance(arg, str):  # used bare: arg is the method
        setattr(arg, "__mateu_list_toolbar_button__", _ListToolbarButton(None, confirmation_required, rows_selected_required))
        return arg

    def deco(fn):
        setattr(fn, "__mateu_list_toolbar_button__", _ListToolbarButton(arg, confirmation_required, rows_selected_required))
        _set_action_look(
            fn, section, enabled_when, visible_when, disabled_reason, confirm, selection, "@list_toolbar_button")
        return fn

    return deco


@dataclass(frozen=True)
class _ViewToolbarButton:
    label: str | None
    confirmation_required: bool


def view_toolbar_button(arg=None, confirmation_required: bool = False):
    """A toolbar button on a Crud's RECORD VIEW page (before Back to list / Edit) running the
    decorated crud method on the record shown: a parameter receives the record rebuilt from the
    page state. Returning None (or the record) re-renders the record page in place; returning only
    messages shows them over the record RELOADED (``get``); anything else — a navigation, an
    overlay — maps as a regular action result. Asks first with ``confirmation_required=True`` or a
    confirmation text in ``@action_options``; by default it runs at once. Supports
    ``@view_toolbar_button``, ``@view_toolbar_button("Label")`` and keyword flags (mirrors Java's
    @ViewToolbarButton)."""
    return _maybe_bare(
        arg,
        "__mateu_view_toolbar_button__",
        lambda label: _ViewToolbarButton(label, confirmation_required),
    )


def wizard_completion_action(label: str = "Finish", available_from_step: int | None = None):
    """Marks the wizard method that COMPLETES it (Java's ``@WizardCompletionAction``): the
    penultimate step shows a primary ``label`` button running it (instead of Next), and the LAST
    step becomes the read-only result screen shown after it ran — progress at 100%, no navigation
    buttons. The method reads the bound state of every step and may set the result step's fields;
    a returned ``Message`` is shown as well. Without it, the last step's Finish runs
    ``complete()``.

    ``available_from_step`` (a 1-based ``Step(n)`` number) offers the completion EARLY, beside
    Next, from that step on — a user with nothing more to add can finish (the Redwood
    guided-process ``availableFromStep``; Java's ``@WizardCompletionAction(availableFromStep)``)."""

    def deco(fn):
        setattr(fn, "__mateu_wizard_completion__", label)
        setattr(fn, "__mateu_wizard_completion_from__", available_from_step)
        return fn

    return deco


def group_action(label: str):
    """Marks a listing / crud method as an action on a ``GroupBy()`` group (Java's
    ``@GroupAction``): the grid renders a ``label`` button on every group header row, dispatching
    ``action-on-row-<method>`` with the clicked group's value in ``_groupValue``. A parameter named
    ``group_value`` receives it."""

    def deco(fn):
        setattr(fn, "__mateu_group_action__", label)
        return fn

    return deco
