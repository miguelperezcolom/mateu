"""CRUD actions: routes, export, bulk actions, the drawer, save, inline row updates, optimistic locking (Java's crud ActionHandlers / OptimisticLock)."""

from __future__ import annotations

import base64
from mateu_ui.core import observability
from contextlib import contextmanager
from enum import Enum
import inspect
import re
import typing
from typing import (
    Any,
    Callable,
    Iterable,
    get_args,
    get_origin,
)

from mateu_ui.dtos import (
    Button as ButtonRecord,
    ButtonMetadata,
    ClientSideComponent,
    DialogMetadata,
    DrawerMetadata,
    HorizontalLayoutMetadata,
    Message as MessageDto,
    TextMetadata,
    UICommand,
    UIFragment,
    UIIncrement,
    VerticalLayoutMetadata,
)

from mateu_ui.uidl import components as fluent
from mateu_ui.uidl.export import ListingExport
from mateu_ui.uidl.messages import Message, UserFacingException

from .. import action_enablement, action_guard, nested_forms, nested_lookups, subresources
from ..naming import camel_case
from ..reflection import class_flag, methods_with, return_type, view_fields
from ..registry import normalize, type_name
from ..export import FORMATS
from ..mapper.crud import _capable
from ..mapper.crud_modes import crud_form_mode, without_hidden_inputs
from ..awaiting import awaited
from ._base import MixinBase
from mateu_ui.uidl import Lookup, Restorable, Searchable, UserFacingError
from . import island_lists
from ..validation import editable
from .record_not_found import RecordNotFound, not_found_page
from .undo_delete import deleted_message, is_restorable, restore_ids, restored_message
from ._common import (
    _whole,
    DRAWER_HOST_KEY,
    RunActionRq,
    SAVED_IN_DRAWER_EVENT,
    version_field,
)


#: The edit drawer's "Save and next" action (the Redwood create-edit-drawer
#: spPrimaryActionAndNext; Java's PersistActionHandler.SAVE_AND_NEXT).
SAVE_AND_NEXT = "save-and-next"

#: The options of a field of the record's form, when its source is the server's to call.
RESTFETCH = "__restfetch__"
from .. import uploaded_import
from mateu_ui.uidl import UploadEnabled


def only_the_edited_cell(row: dict, edited_field: str, id_field: str | None, version_key: str | None) -> dict:
    """The cells an inline edit writes when the request names the edited one: that cell, plus
    the row's id and version (they identify and guard the record) — Java's
    UpdateRowActionHandler.onlyTheEditedCell."""
    cells = {k: row[k] for k in (id_field, version_key) if k is not None and k in row}
    cells[edited_field] = row[edited_field]
    return cells


#: Stamped on both conflict-dialog buttons: the action they re-dispatch answers by closing the
#: dialog too (Java's OptimisticLock.FROM_CONFLICT_DIALOG). Without it the dialog stayed open.
FROM_CONFLICT_DIALOG = "_conflictDialog"


def _from_conflict_dialog(rq: RunActionRq) -> bool:
    v = (rq.parameters or {}).get(FROM_CONFLICT_DIALOG)
    return v is True or (v is not None and str(v).lower() == "true")


def _classes_in(declared: Any) -> list[type]:
    """The class a field declares, or the ones of what it holds (``list[House]``, ``House | None``)."""
    arguments = typing.get_args(declared)
    if arguments:
        return [cls for argument in arguments for cls in _classes_in(argument)]
    return [declared] if isinstance(declared, type) else []


def _shows(page: Any, list_type: type, field: str | None, depth: int = 4) -> bool:
    """Whether a page, or a record of a list, shows the list, in that field when it is named."""
    from ..scope_seals import _type_arguments

    if not isinstance(page, type) or depth == 0 or (page.__module__ or "").split(".")[0] in ("mateu_ui", "builtins"):
        return False
    for name, item in methods_with(page, "__mateu_menu_item__"):  # the menu of an app shows it too
        opened = return_type(item)
        if (opened is list_type and (field is None or field.replace("-", "").lower() == name.replace("_", "").lower())) \
                or _shows(opened, list_type, field, depth - 1):
            return True
    records = _type_arguments(page)
    if records:
        return field is not None and any(_shows(r, list_type, field, depth - 1) for r in records)
    return any(
        (cls is list_type and (field is None or field.replace("-", "").lower() == f.name.replace("_", "").lower()))
        or _shows(cls, list_type, field, depth - 1)
        for f in view_fields(page) for cls in _classes_in(f.type)
    )


def _is_list(cls: type) -> bool:
    from mateu_ui.uidl import Crud, Listing

    return issubclass(cls, (Crud, Listing))


def _shown_by(cls: type, mapper=None, records: bool = True, kept: frozenset = frozenset()) -> list[type]:
    """What a class shows: the classes of its fields and the selectors they open, what its menu and its actions say
    they answer, and the records and filters of a list. With a ``mapper``, only the ones that are for its caller, and not
    those of the members in ``kept``, by their wire names."""
    if (cls.__module__ or "").split(".")[0] in ("mateu_ui", "builtins"):
        return []
    fields = [f for f in view_fields(cls) if mapper is None or action_guard.shown(mapper, f) and camel_case(f.name) not in kept]
    declared = [f.type for f in fields] + [m.selector for f in fields if (m := f.marker(Searchable)) and m.selector]
    methods = dict(methods_with(cls, "__mateu_menu_item__"))
    methods.update((name, fn) for name, fn, of_a_record in action_guard.answers(cls) if records or not of_a_record)
    declared += [return_type(fn) for name, fn in methods.items()
                 if mapper is None or mapper.authorized(getattr(fn, "__mateu_eyes_only__", None)) and camel_case(name) not in kept]
    if _is_list(cls):
        declared += [*(_records_of(cls) if records else ()), *_filters_of(cls)]
    return [held for each in declared for held in _classes_in(each)]


def _records_of(list_type: type) -> list[type]:
    """The records of a list: its rows, and what it opens and edits."""
    from mateu_ui.uidl import Creatable, Crud, Editable, Listing, Navigable

    from ..mapper._common import capability_class, filterable_filters_type
    from ..scope_seals import _type_arguments

    filters = filterable_filters_type(list_type)
    # its filters are no record of it, unless they are of the class of one
    declared = [a for a in _type_arguments(list_type) if a is not filters]
    declared += [capability_class(list_type, each) for each in (Crud, Listing, Navigable, Editable, Creatable)]
    declared += [return_type(fn) for name in ("view", "edit", "creation_form") if (fn := getattr(list_type, name, None))]
    return [held for each in declared for held in _classes_in(each)]


def _filters_of(list_type: type) -> list[type]:
    """The filters of a list, for whoever may open it, whatever closes its records."""
    from ..mapper._common import filterable_filters_type

    filters = filterable_filters_type(list_type)
    return [] if filters is None or filters in _records_of(list_type) else [filters]


def _answered_by(list_type: type, of_a_record: bool = False) -> list[type]:
    """What the actions of a list say they answer: its own ones, or those that it puts on the page of a record."""
    declared = [return_type(fn) for _, fn, theirs in action_guard.answers(list_type, of_a_list=True) if theirs is of_a_record]
    return [held for each in declared for held in _classes_in(each)]


def _within(classes: Iterable[type], into_lists: bool = True) -> set[type]:
    """Those classes and everything they show, at any depth."""
    seen: set[type] = set()
    pending = list(classes)
    while pending:
        cls = pending.pop()
        if cls not in seen:
            seen.add(cls)
            if into_lists or not _is_list(cls):
                pending += _shown_by(cls)
    return seen


def _finds_in(list_type: type) -> Callable[[str], Any]:
    """The id of the record a list finds under one."""
    def find(id_: str) -> Any:
        found = list_type()
        return _id_of(found, awaited((getattr(found, "get", None) or found.view)(id_)))

    return find


def _real_id(find: Callable[[str], Any]) -> Callable[[str], Any]:
    """``find``, for a list that may answer an id it does not know with an error: whoever needs it says so."""

    def real_id(id_: str) -> Any:
        try:
            return find(id_)
        except Exception:  # noqa: BLE001 - the same call, or the write, fails next
            return None

    return real_id


def _as_segment(id_: str) -> str:
    """An id is one segment of an address, whatever is written in it."""
    return "|" if id_.strip(".") == "" else re.sub(r"[/?#%\\]", "|", id_)


def _alike(one: str, other: str) -> bool:
    """Whether the two addresses may be the same one, whatever their parameters are."""
    a, b = one.strip("/").split("/"), other.strip("/").split("/")
    return len(a) == len(b) and all(x.startswith(":") or y.startswith(":") or x == y for x, y in zip(a, b))


class CrudHandlerMixin(MixinBase):
    def handle_crud(self, crud_type, element, base_route, rq: RunActionRq) -> UIIncrement:
        nothing = island_lists.of_no_parent(self.mapper, crud_type, base_route, rq)
        if nothing is not None:
            return nothing
        if island_lists.is_embedded(rq):
            answer = island_lists.handle(
                self.mapper, crud_type, base_route, rq,
                lambda r: self.or_not_found(lambda: self._handle_crud(crud_type, element, base_route, r), base_route, r),
                (element,),
            )
        else:
            answer = self.or_not_found(lambda: self._handle_crud(crud_type, element, base_route, rq), base_route, rq)
        if _from_conflict_dialog(rq) and answer is not None:
            # a conflict-dialog button: whatever it answers, the dialog it was pressed in closes
            # (the topmost overlay — an edit drawer under it is closed, or not, by the answer)
            close = UICommand.close_modal().model_copy(
                update={"target_component_id": self.target(rq)}
            )
            answer = answer.model_copy(update={"commands": [close, *answer.commands]})
        return answer

    def _options_of_the_form(self, crud, element, mode: str, id_: str | None, rq: RunActionRq, pinned: dict) -> UIIncrement:
        """The options the server fetches for a field of the record's form. What the user cannot change of the record
        is the stored one's to say, as in any other call its form makes."""
        wanted = (rq.parameters or {}).get("_sourceId")
        action_guard.ensure_class_access(self.mapper, element)
        self._check_rest_source_access(element, "options", wanted)
        source = self.mapper.resolve_rest_source(element, "options", wanted)
        if source is None:
            return UIIncrement(app_data={"_restfetch": {}})
        with self._form_on_screen(crud, element, mode, id_, rq):
            return self._proxied_answer(source, rq, pinned)

    @contextmanager
    def _form_on_screen(self, crud, element, mode: str, id_: str | None, rq: RunActionRq):
        """The record's form as the caller has it: a copy of the stored record with what they typed."""
        import copy

        from .. import page_scope

        stored = self.get_or_new(crud, element, id_) if id_ is not None else None
        if stored is None and mode != "new" and (named := self._row_id(rq)):
            stored = awaited(crud.get(named))  # a drawer's form: its address is the list's
        if stored is not None:
            page_scope.of_record(lambda: stored)
        record = copy.deepcopy(stored) if stored is not None else self.new_child(element)
        page_scope.on_screen(record, unsaved=stored is None)
        with crud_form_mode("new" if stored is None else "edit"):
            self.bind_state(record, without_hidden_inputs(element, rq.component_state or {}, stored is None), record=True, by=crud)
            if stored is None:
                page_scope.of_new(record)
            yield record

    def _edits_list(self, element, list_action, may_save: bool) -> bool:
        field, _, suffix = list_action
        if not self.mapper.visible(field):
            return False
        return suffix == "_selected" or (may_save and editable(self.mapper, element, field))

    def or_not_found(self, draw, base_route: str, rq: RunActionRq) -> UIIncrement:
        """``draw()``, or the not-found page when it opens a record that does not exist."""
        try:
            return draw()
        except RecordNotFound as missing:
            if rq.action_id not in (None, "", "__load__"):
                raise
            page = not_found_page(missing, self.mapper.T, base_route)
            return self.fragment_response(page.title or "", self.mapper.map_component(page), rq)

    def _handle_crud(self, crud_type, element, base_route, rq: RunActionRq) -> UIIncrement:
        # a crud bound only by the authored route table never passes _handle_core's @ui/@app check
        action_guard.ensure_class_access(self.mapper, crud_type)
        crud = crud_type()
        # a crud inside a record master's tab gets the chain's path parameters (its customerId) —
        # Java's mountOf applies them to the known type's state on every request
        from .. import routed_tabs

        chain = routed_tabs.scope_values_for(crud_type)
        for name, value in chain.items():
            setattr(crud, name, value)
        from .. import scope_seals, subresources

        # what a page fixes for a crud it embeds (a sub-resource's parent context — its vcnId)
        # comes from the page's seal, never from the request (refused before the store is called)
        fixed = scope_seals.fixed_scope(self.mapper, crud_type, rq)
        if fixed is not None:
            scope_seals.apply(crud, fixed, keep=chain)
        # the fields that are no page's context: the request state seeds them, as Java hydrates the
        # orchestrator from the component state
        from .. import page_scope

        page_scope.bind_list(crud, rq.component_state, fixed)
        mode, id_ = self.parse_crud_route(base_route, rq.route)
        aid = rq.action_id
        # A drawer's Save names no record in its route (it is sent with the listing's): the record
        # is the one the drawer's form state names. Read off the route alone, a save of an EXISTING
        # record from the drawer ran as a create and stored a copy under a new id.
        if id_ is None and aid == "save" and getattr(crud_type, "__mateu_edit_in_drawer__", False):
            id_ = self._row_id(rq)
        # the record this action opens or writes, wherever the request names it
        names_a_record = aid is not None and (
            aid == SAVE_AND_NEXT
            or (aid in ("view", "edit") and getattr(crud_type, "__mateu_edit_in_drawer__", False))
        )
        writes = aid in ("create", "save", SAVE_AND_NEXT)
        real_id = _real_id(lambda known: _id_of(crud, awaited(crud.get(known))))
        nested_lookup = aid is not None and nested_lookups.is_one(aid)
        if aid is not None and (nested_lookup or aid.startswith(("action-on-view-", nested_forms.NESTED_ACTION_PREFIX, RESTFETCH))):
            of_a_form = nested_lookup or aid.startswith((nested_forms.NESTED_ACTION_PREFIX, RESTFETCH))
            self._ensure_page_reachable(crud_type, base_route, id_, mode == "new", of_a_form, rq, real_id)
        self.ensure_record_reachable(
            crud_type, base_route, id_ if id_ is not None else self._row_id(rq) if names_a_record else None,
            edits=writes or aid == "edit" or (aid in (None, "") and mode == "edit"), real_id=real_id,
        )
        if aid == "new" or mode == "new" or (writes and id_ is None):
            self.ensure_may_create(crud_type, base_route)

        if aid == RESTFETCH:
            return self._options_of_the_form(crud, element, mode, id_, rq, scope_seals.sealed(fixed))
        # A Lookup() field on the entity form searches its options through the crud view.
        if aid and nested_lookup:
            # one of a nested form is searched on the record as it is on screen
            with self._form_on_screen(crud, element, mode, id_, rq) as record:
                if aid.startswith("search-"):
                    return self.field_search(crud, rq, record)
                return self.field_code_search(element, rq, record)
        if aid and aid.startswith("search-"):
            return self.field_search(crud, rq)
        # A Searchable() field on the entity form opens its selector dialog.
        if aid and aid.startswith("codesearch-"):
            return self.field_code_search(element, rq)

        if aid == "search":
            return self.crud_search(crud, element, rq)
        # Crud.display(): a disabled (or off) New / Delete cannot be forced from the client either
        display = self.mapper._crud_display(crud_type, crud)
        # the WRITES a crud does not offer are refused (403), not only undrawn — a read-only crud
        # (@read_only on the crud class), can_create/can_edit/can_delete() False, a disabled/off
        # create, delete or "Save and next" — mirrors Java's CrudWriteGate: a crafted request used
        # to create, save and delete anyway, and a forced new / save-and-next answered nothing
        read_only_crud = bool(class_flag(crud_type, "__mateu_read_only__", False))
        may_create = not read_only_crud and display.create.enabled()
        may_edit = not read_only_crud and _capable(crud, "can_edit")
        may_delete = not read_only_crud and display.delete.enabled()
        may_view = _capable(crud, "can_view")
        # no record page (can_view False): a typed or bookmarked one is not served either — hiding the
        # row link is UX, this is the rule (Java's ViewRouteResolver)
        if mode == "view" and id_ is not None and not may_view:
            raise RecordNotFound(id_)
        # create or update is decided by the ROUTE (crud_save: no id = insert), so that is what is
        # gated, whatever the action calls itself
        persists = aid in ("create", "save", SAVE_AND_NEXT)
        refused = (
            (aid == "new" and not may_create)
            or (persists and id_ is None and not may_create)
            or (persists and id_ is not None and not may_edit)
            or (aid == "update-row" and not may_edit)
            or (aid == SAVE_AND_NEXT and not display.save_and_next.enabled())
            or (aid in ("delete", Restorable.RESTORE_ACTION) and not may_delete)
            # the Undo of a delete is offered only by a crud that declares Restorable
            or (aid == Restorable.RESTORE_ACTION and not is_restorable(crud))
            or (aid == "edit" and not may_edit)
            # a drawer crud's "view" opens its editor, so it is the edit gate that holds there
            or (aid == "view" and not may_view
                and not (getattr(crud_type, "__mateu_edit_in_drawer__", False) and may_edit))
            or (aid in (None, "") and mode == "new" and not may_create)
            or (aid in (None, "") and mode == "edit" and not may_edit)
        )
        if refused:
            from ..action_guard import MateuForbiddenException

            raise MateuForbiddenException(f"Forbidden: {aid or mode} on {crud_type.__name__}")
        # the row editing of a list field of the record's form, as in any other page's: it changes the rows in the form's
        # state and stores nothing, and is only for a list the form lets this caller edit (a click on a row writes nothing)
        list_action = self.list_field_action(element, aid)
        if list_action is not None:
            creates = mode == "new" or (id_ is None and self._row_id(rq) is None)
            with crud_form_mode("new" if creates else "edit"):
                if self._edits_list(element, list_action, may_create if creates else may_edit):
                    return self.handle_list_field_action(element, *list_action, rq)
        # a BUILT-IN write passed the crud's write gates: a repeated Idempotency-Key may now be
        # answered from memory (a custom action claims it later, in ensure_may_invoke)
        if persists or aid in ("update-row", "delete", Restorable.RESTORE_ACTION):
            from .. import idempotency_keys, step_up

            step_up.check_class(crud_type, aid)

            idempotency_keys.checkpoint()
        if aid == uploaded_import.ACTION and isinstance(crud, UploadEnabled):
            return self.map_result(uploaded_import.run(self._invoke, self.mapper, crud_type, crud, rq), rq)
        if aid in ("create", "save", SAVE_AND_NEXT):
            return self.crud_save(crud, element, id_, rq, base_route)
        if aid == "update-row":
            return self.update_row(crud, element, rq)
        if aid == "delete" and id_ is None:
            # Delete on the LISTING: the rows selected in the grid (Java's DeleteActionHandler);
            # the listing re-runs its search in place.
            deleted = self._selected_ids(rq)
            # all of them or none
            self.ensure_record_reachable(crud_type, base_route, *deleted, real_id=real_id)
            for row_id in deleted:
                self.delete(crud, row_id)
            refreshed = self.crud_search(crud, element, rq)
            # a crud declaring Restorable offers the way back (W-V-DELETE-FEEDBACK)
            return refreshed.model_copy(update={"messages": [
                deleted_message(deleted) if is_restorable(crud) and deleted else
                MessageDto(variant="success", position="middle", title="", text="Deleted", duration=3000)
            ]})
        if aid == Restorable.RESTORE_ACTION:
            ids = restore_ids(rq)
            self.ensure_record_reachable(crud_type, base_route, *ids)
            if ids:
                self._invoke(crud.restore_all_by_id, ids, rq)
                observability.record_ids(ids)
            refreshed = self.crud_search(crud, element, rq)
            return refreshed.model_copy(update={"messages": [restored_message(len(ids))]})
        if aid == "delete":
            return self.navigate(base_route, None if id_ is None else self.delete(crud, id_), rq)
        # Crud.<format>_exportable: only an exportable crud answers its export (the id is wire
        # input); the format's exporter is looked up when it runs.
        if aid in FORMATS and self.mapper._opted_into_export(crud_type, crud, aid):
            return self.export_listing(crud, crud_type, element, aid, rq)
        # edit_in_drawer (the Redwood "Create and Edit - Drawer" template): New and row clicks
        # open the crud form in a Drawer over the listing instead of navigating; cancels just
        # close it. Route-based /new — /{id}/edit deep links keep working unchanged.
        if getattr(crud_type, "__mateu_edit_in_drawer__", False):
            if aid == "new":
                return self.crud_drawer(crud_type, element, page_scope.blank(element()), "new", f"{base_route}/new", rq)
            if aid in ("view", "edit"):
                row_id = self._row_id(rq)
                if row_id is not None:
                    return self.crud_drawer(
                        crud_type, element, self.get_or_new(crud, element, row_id), "edit",
                        f"{base_route}/{row_id}/edit", rq,
                    )
            if aid == "cancel-edit" and _from_conflict_dialog(rq) and id_ is not None:
                # the conflict dialog's Reload: discard my changes and show THEIRS in the same
                # drawer (the open drawer is refreshed in place); handle_crud closes the dialog
                reloaded = self.crud_drawer(
                    crud_type, element, self.get_or_new(crud, element, id_), "edit",
                    f"{base_route}/{id_}/edit", rq,
                )
                return reloaded.model_copy(update={"commands": [
                    *reloaded.commands,
                    UICommand(target_component_id=self.target(rq), type="MarkAsClean", data=None),
                ]})
            if aid in ("cancel-new", "cancel-edit", "cancel-view"):
                close = UICommand.close_modal()
                # the drawer's form tracks unsaved changes: leaving it clears them (Java parity)
                return UIIncrement(commands=[
                    close.model_copy(update={"target_component_id": self.target(rq)}),
                    UICommand(target_component_id=self.target(rq), type="MarkAsClean", data=None),
                ])
        if aid == "view":
            # the id column's link (first column, actionId "view"): open the record's route
            row_id = self._row_id(rq)
            if row_id is not None:
                return self.navigate(f"{base_route}/{row_id}", None, rq)
        # The form's toolbar (New, Edit, Add another, Cancel, Back to list) moves between the
        # crud's routes. Java's mediator answers them (NewActionHandler, CancelToListActionHandler…);
        # without them here every one of those buttons answered "Action not found".
        base = base_route.rstrip("/")
        if aid == "new":
            return self.navigate(f"{base}/new", None, rq)
        if aid == "edit" and id_ is not None:
            return self.navigate(f"{base}/{id_}/edit", None, rq)
        if aid in ("cancel-new", "cancel-view"):
            return self.navigate(base_route, None, rq)
        if aid == "cancel-edit":
            return self.navigate(base_route if id_ is None or not may_view else f"{base}/{id_}", None, rq)
        if aid in (None, ""):
            if mode == "new":
                return self.render_entity(
                    crud_type, element, page_scope.blank(self.new_child(element)), "new", f"{base_route}/new", rq
                )
            if mode == "view":
                if self.record_page_edits(crud, may_edit):
                    # edit in place (Java's ViewRouteResolver + Crud.recordPageEdits): the record's
                    # page IS its edit form — Save / Reload, the unsaved-changes guard on, no /edit
                    return self.render_entity(
                        crud_type, element, self.get_or_new(crud, element, id_), "edit",
                        f"{base_route}/{id_}", rq, cancel_label=crud.reload_label(),
                    )
                return self.render_entity(
                    crud_type, element, self.get_or_new(crud, element, id_), "view", f"{base_route}/{id_}", rq
                )
            if mode == "edit":
                return self.render_entity(
                    crud_type, element, self.get_or_new(crud, element, id_), "edit", f"{base_route}/{id_}/edit", rq
                )
            # an island's listing is a block of the host page: it does not name the window
            from .. import islands

            return self.fragment_response(
                self.title(crud_type),
                self.mapper.map_view(crud_type, crud, base_route),
                rq,
                with_title_command=islands.EMBEDDED_MARKER not in islands.island_flags(),
            )
        if aid and aid.startswith(nested_forms.NESTED_ACTION_PREFIX):
            # a nested data object of the ENTITY (its record form's sub-form): Java's record form
            # is the entity's own server-side component, so the method runs on the entity's nested
            # object hydrated from the form's flattened state (RunMethodActionRunner). A detached
            # copy: an in-memory get() may hand out the stored instance, and an action persists
            # nothing.
            import copy

            from .. import page_scope

            stored = self.get_or_new(crud, element, id_) if id_ is not None else None
            entity = copy.deepcopy(stored) if stored is not None else element()
            if id_ is not None:
                page_scope.of_record(lambda: stored)
            page_scope.on_screen(entity, unsaved=id_ is None)
            self.bind_state(
                entity, without_hidden_inputs(element, rq.component_state or {}, id_ is None), record=True, by=crud
            )
            with crud_form_mode("new" if id_ is None else "edit"):
                return self._run_nested_action(element, entity, rq)
        if aid and aid.startswith("action-on-row-"):
            return self.action_on_rows(crud, crud_type, element, rq)
        if aid and aid.startswith("action-on-view-"):
            return self.action_on_view(crud, crud_type, element, id_, base_route, rq)
        action_guard.no_such_action(crud_type, aid)

    def action_on_view(self, crud, crud_type, element, id_, base_route, rq: RunActionRq) -> UIIncrement:
        """A @view_toolbar_button on the record view page: runs the crud method on the record
        rebuilt from the page state (mirrors Java's ActionOnViewActionHandler). None / the record
        → the record page re-rendered in place; messages only → shown over the record RELOADED;
        the record with messages → both; anything else maps as a regular action result."""
        fn = action_guard.resolve_view_action(crud_type, (rq.action_id or "")[len("action-on-view-"):])
        if fn is None:
            action_guard.no_such_action(crud_type, rq.action_id)
        from .. import page_scope

        record_id = id_ if id_ is not None else self._row_id(rq)
        may_edit = not class_flag(crud_type, "__mateu_read_only__", False) and _capable(crud, "can_edit")
        if record_id is not None:
            # whether the button is enabled is the stored record's to say; the record page edits nothing
            # unless the crud edits in place
            page_scope.of_record(
                lambda: self._stored_record(crud, record_id), whole=not self.record_page_edits(crud, may_edit)
            )
        action_guard.ensure_may_invoke(self.mapper, crud_type, fn, rq.action_id)
        record = element()
        self.bind_state(record, rq.component_state or {}, record=True, by=crud)
        page_scope.on_screen(record)
        if id_ is not None and page_scope.feeding(element):
            # whose lists the record page embeds: the stored record's to say, not the request's
            page_scope.stored(element, record, crud.get(id_))
        if record_id is not None and hasattr(record, "id"):
            setattr(record, "id", record_id)
        method = fn.__get__(crud, crud_type)
        args = []
        for p in list(inspect.signature(method).parameters.values()):
            if p.kind not in (p.POSITIONAL_OR_KEYWORD, p.POSITIONAL_ONLY):
                continue
            args.append(rq if p.name == "request" or p.annotation in (RunActionRq, "RunActionRq") else record)
        result = method(*args)
        items = list(result) if isinstance(result, (list, tuple)) else [result]
        messages = [i for i in items if isinstance(i, Message)]
        others = [i for i in items if i is not None and not isinstance(i, Message)]
        shown = None
        if not others:
            if result is None:
                shown = record
            elif record_id is not None:
                # it acted on the record and only has something to SAY: show it again, reloaded
                shown = page_scope.from_server(awaited(crud.get(record_id))) or record
        elif len(others) == 1 and isinstance(others[0], element):
            shown = others[0]
        if shown is None:
            return self.map_result(result, rq)
        route = f"{base_route.rstrip('/')}/{record_id}" if record_id is not None else base_route
        page = self.render_entity(crud_type, element, shown, "view", route, rq)
        if messages:
            page = page.model_copy(update={
                "messages": [*page.messages, *self.map_result(messages, rq).messages]
            })
        return page

    @staticmethod
    def _stored_record(crud, record_id):
        try:
            return awaited(crud.get(record_id))
        except (ValueError, LookupError):
            return None  # an id this crud rejects is a record it does not have

    def export_listing(self, crud, crud_type, element, action_id: str, rq: RunActionRq) -> UIIncrement:
        """export-csv / export-excel / export-pdf on an exportable crud: the WHOLE filtered result
        set (search text + smart search bar filters, the same rows the listing pages through), one
        column per visible entity field, handed to the format's ListingExporter and answered as a
        DownloadFile command (mirrors Java's ExportActionRunner)."""
        _, export_format = FORMATS[action_id]
        exporter = self.mapper.exporters.for_format(export_format)
        if exporter is None:
            # the button only shows while an exporter exists: a request naming a format nobody
            # writes is a message for the user, never a crash
            raise UserFacingException(
                "This application has no exporter for that format.", title="Export not available"
            )
        rq = self.guarded_query(rq, element)
        rows = self._filtered_rows(crud, self.row_props(element), rq)
        file = exporter.export(
            ListingExport(
                format=export_format,
                title=self.title(crud_type),
                columns=self.mapper.export_columns(element),
                rows=rows,
                search_text=(rq.component_state or {}).get("searchText"),
            )
        )
        content = base64.b64encode(file.content).decode("ascii")
        return UIIncrement(commands=[UICommand(
            target_component_id=self.target(rq),
            type="DownloadFile",
            data={
                "filename": file.filename or export_format.default_filename,
                "mimeType": file.media_type or export_format.default_media_type,
                "base64Content": content,
            },
        )])

    def export_csv(self, crud, element, rq: RunActionRq) -> UIIncrement:
        """Kept for callers of the former CSV-only entry point."""
        return self.export_listing(crud, type(crud), element, "export-csv", rq)

    def action_on_rows(self, crud, crud_type, element, rq: RunActionRq) -> UIIncrement:
        """A @list_toolbar_button bulk action: runs the named method on the crud with the grid's
        selected rows (componentState crud_selected_items) rebuilt as typed entities — a
        ``list[Row]``-annotated parameter receives them. A None result re-runs the search so the
        listing reflects the changes; anything else maps as a regular action result (mirrors
        Java's ActionOnRowActionHandler)."""
        # Only a @list_toolbar_button method is a bulk row action — never save/delete/any other
        # method of the crud (security: the id is wire input).
        fn = action_guard.resolve_row_action(crud_type, (rq.action_id or "")[len("action-on-row-"):])
        if fn is None:
            action_guard.no_such_action(crud_type, rq.action_id)
        # the selection is the STORED rows it names, for the rule's re-check and for the method alike
        posted, rq = rq, self._with_stored_selection(crud, element, rq)
        action_enablement.begin(rq, posted)
        action_guard.ensure_may_invoke(self.mapper, crud_type, fn, rq.action_id)
        method = fn.__get__(crud, crud_type)
        result = method(*self._build_bulk_arguments(method, element, rq))
        if _messages_only(result):
            # a result that only TELLS the user something changed the rows all the same: the
            # listing is searched again and the messages ride along (it used to stay stale)
            return _with_messages_of(self.crud_search(crud, element, rq), self.map_result(result, rq))
        if result is not None:
            return self.map_result(result, rq)
        return self.crud_search(crud, element, rq)

    #: The most rows one bulk action reads again — the bound an export has (Java's StoredSelection).
    MAX_SELECTED_ROWS = 10_000

    def _with_stored_selection(self, crud, element, rq: RunActionRq) -> RunActionRq:
        """``rq`` with its selection read again from the crud (Java's StoredSelection). The browser
        posts the selected rows whole (``crud_selected_items``); the re-check of ``enabled_when``
        over ``selection`` and the ``list[Row]`` handed to the method both read them, so a row with
        a real id and values of the caller's choosing satisfied the rule and reached the method as
        the record. Each row is read again with ``crud.get(id)`` and the stored one takes its place,
        as the caller may read it (the shape a listing sends). A row the crud does not have is not
        selected, a row named twice counts once, more than :attr:`MAX_SELECTED_ROWS` are refused
        before the crud is asked, and any failure of ``get`` stops the action.

        The limit: a crud that cannot find by id (``get`` raises ``NotImplementedError`` — it
        overrides ``find`` and neither ``fetch`` nor ``get``) keeps the posted rows; its action
        must use only their ids and load what it acts on."""

        def reread(state):
            if not isinstance(state, dict):
                return None
            posted = state.get("crud_selected_items")
            if not isinstance(posted, list) or not posted:
                return None
            by_id: dict[str, dict] = {}
            for row in posted:
                if isinstance(row, dict) and row.get("id") is not None:
                    by_id.setdefault(str(row["id"]), row)
            if len(by_id) > self.MAX_SELECTED_ROWS:
                raise UserFacingError(f"Too many rows selected: at most {self.MAX_SELECTED_ROWS} at a time.")
            props = self.row_props(element)
            stored = []
            for id_, row in by_id.items():
                try:
                    found = awaited(crud.get(id_))
                except (ValueError, LookupError):
                    found = None  # an id this crud rejects is a row it does not have
                if found is None:
                    continue
                wire = self._row_dict(found, props)
                for key, value in row.items():
                    # what the client keeps beside the row's own values (its position, its marks)
                    if isinstance(key, str) and key.startswith("_"):
                        wire.setdefault(key, value)
                stored.append(wire)
            return {**state, "crud_selected_items": stored}

        try:
            update: dict = {}
            state = reread(rq.component_state)
            if state is not None:
                update["component_state"] = state
            parameters = rq.parameters if isinstance(rq.parameters, dict) else None
            initiator = reread(parameters.get("initiatorState")) if parameters else None
            if initiator is not None:
                update["parameters"] = {**parameters, "initiatorState": initiator}
        except NotImplementedError:
            return rq
        return rq.model_copy(update=update) if update else rq

    def _build_bulk_arguments(self, method, element, rq: RunActionRq) -> list:
        """Fills a bulk method's parameters: a ``list[Row]`` (or bare ``list``) parameter
        receives the selected rows rebuilt as typed entities (the same bind_state path
        update-row uses); anything unfillable is None."""
        params = [
            p for p in inspect.signature(method).parameters.values()
            if p.kind in (p.POSITIONAL_OR_KEYWORD, p.POSITIONAL_ONLY)
        ]
        if not params:
            return []
        raw = (rq.component_state or {}).get("crud_selected_items")
        selection = raw if isinstance(raw, list) else []
        args = []
        for p in params:
            if p.name == "group_value":
                # a @group_action: the clicked group header's value
                args.append((rq.parameters or {}).get("_groupValue"))
                continue
            row_type = self._selected_row_type(p.annotation, element)
            if row_type is None:
                args.append(None)
                continue
            rows = []
            for item in selection:
                if isinstance(item, dict):
                    row = row_type()
                    self.bind_state(row, item, record=True)
                    rows.append(row)
            args.append(rows)
        return args

    @staticmethod
    def _selected_row_type(annotation, element):
        """The row type of a ``list[Row]`` parameter (a bare ``list`` defaults to the crud
        element type)."""
        if annotation is list:
            return element
        if get_origin(annotation) is list:
            args = get_args(annotation)
            return args[0] if args and isinstance(args[0], type) else element
        return None

    def record_reachable(self, list_type: type, base_route: str, id_: str, edits: bool = False) -> bool:
        """Whether the caller may open record ``id_`` of a list. Only the addresses the application
        gives the list count, never the one a request says: the ones the routes file or its ``@ui``
        gives it, and one of them has to open the record. When it has none, no closed address may
        hang from the page that shows it. ``base_route`` only fills the parameters of an address."""
        closed = self._closed_routes()
        return not closed or self.open_records_of(list_type, base_route, closed, edits)(id_)

    def _closed_routes(self) -> list:
        """The entries of the routes file whose address is closed to the caller."""
        return [
            e for e in self.routes.authored().routes
            if e.route and not self.routes.is_reachable(e.route, self.mapper.authorized)
        ]

    def open_records_of(
        self, list_type: type, base_route: str, closed: list, edits: bool = False
    ) -> Callable[[str], bool]:
        """:meth:`record_reachable` for many records: ``closed`` and the list's addresses are looked up once.
        ``edits``: the address they are edited at has to be open too."""
        own = self._addresses_of(list_type)

        def reachable(at: str) -> bool:
            return self.routes.is_reachable(at, self.mapper.authorized)

        def opens(at: str, id_: str) -> bool:
            pattern = at.strip("/")
            if ":" in pattern:
                here = "/".join(base_route.strip("/").split("/")[: pattern.count("/") + 1])
                if _alike(pattern, here):
                    pattern = here
                elif any(_alike(e.route, f"{pattern}/{id_}") for e in closed):
                    return False
            return reachable(f"{pattern}/{id_}")

        def may_open(id_: str) -> bool:
            names = [n for i in (id_, _as_segment(id_)) for n in ([i, f"{i}/edit"] if edits else [i])]
            if own:
                return any(all(opens(at, name) for name in names) for at in own)
            return not any(self._is_of(e, list_type, name) for e in closed for name in names)

        return may_open

    def _addresses_of(self, list_type: type) -> list[str]:
        """The addresses the routes file and its ``@ui`` give a list. Where an app serves it is not one of them."""
        name = type_name(list_type)
        own = [e.route for e in self.routes.authored().routes if (e.view_model or "").strip() == name]
        return own + self.registry.routes_of(name)[:1]

    def shown(self, list_type: type) -> bool:
        """Whether the application shows a list: at an address of its own or in the menu of an app."""
        return bool(self._addresses_of(list_type)) or any(
            return_type(item) is list_type
            for cls in self.registry.classes if isinstance(cls, type)
            for _, item in methods_with(cls, "__mateu_menu_item__")
        )

    def is_for_the_caller(self, list_type: type) -> bool:
        """Its class, and one of its own addresses, if it has any."""
        own = self._addresses_of(list_type)
        return action_guard.class_access_granted(self.mapper, list_type) and (
            not own or any(self.routes.is_reachable(at, self.mapper.authorized) for at in own)
        )

    def closed_addresses_of(self, list_type: type) -> list:
        """The entries closed to the caller that say something of the records of a list."""
        lists = [at.strip("/").split("/") for at in self._addresses_of(list_type)]

        def matters(entry) -> bool:
            segments = entry.route.strip("/").split("/")
            if not lists:
                return any(self._is_of(entry, list_type, "/".join(segments[-n:])) for n in (1, 2))
            return any(_alike("/".join(segments[: len(at)]), "/".join(at[: len(segments)])) for at in lists)

        return sorted((e for e in self._closed_routes() if matters(e)), key=lambda e: e.route)

    def _is_of(self, entry, list_type: type, id_: str) -> bool:
        """Whether a closed address is the one of record ``id_`` of a list nobody gives an address: it
        hangs from the page that shows the list (``guests/:guest/rooms/:id``, where the guest's page
        shows ``rooms``) and opens no page of its own."""
        segments, length = entry.route.strip("/").split("/"), len(id_.split("/"))
        if entry.view_model or entry.definition or not _alike("/".join(segments[-length:]), id_):
            return False
        if self.registry.resolve(None, entry.route) is not None:
            return False
        at = segments[:-length]
        for n in range(len(at), -1, -1):
            prefix = "/".join(at[:n])
            match = self.routes.match(prefix)
            bound = match.entry.view_model if match else None
            page = self.registry.resolve(None, prefix) or self.registry.authored_type(bound)
            if page is not None and _shows(page, list_type, at[-1] if n < len(at) else None):
                return True
        return False

    def ensure_record_reachable(
        self, list_type: type, base_route: str, *ids: str | None, edits: bool = False,
        real_id: Callable[[str], Any] | None = None,
    ) -> None:
        """``real_id`` says the id of the record the list finds under one: its store may find record 7 under 07."""
        closed = self._closed_routes()
        if not closed:
            return
        may_open = self.open_records_of(list_type, base_route, closed, edits)
        find = real_id if real_id is not None and self.closed_addresses_of(list_type) else None
        for id_ in ids:
            if not id_:
                continue
            found = find(id_) if find is not None and may_open(id_) else None
            if not may_open(id_) or (found not in (None, "") and not may_open(str(found))):
                action_guard.deny(f"a record of {type_name(list_type)} declares access: not satisfied")

    def _ensure_page_reachable(
        self, list_type: type, base_route: str, id_: str | None, new: bool, of_a_form: bool, rq: RunActionRq,
        real_id: Callable[[str], Any],
    ) -> None:
        """A record's page runs a method of the application: every id the request names has to be of a record
        the caller may open. One that names none is a new record's form (``of_a_form``), or nobody knows which it is."""
        if not self.closed_addresses_of(list_type):
            return
        state, parameters = rq.component_state or {}, rq.parameters or {}
        initiator = parameters.get("initiatorState")
        named = [id_, parameters.get("id"), state.get("id"), state.get("_recordId")]
        if isinstance(initiator, dict):
            named += [initiator.get("id"), initiator.get("_recordId")]
        ids = [str(i) for i in named if i is not None and str(i).strip() != ""]
        if new:
            ids = [i for i in ids if real_id(i) is not None]  # the id a new one is going to have
        elif not ids and not of_a_form:
            action_guard.deny(f"nothing says which record of {type_name(list_type)} it is")
        if new or not ids:
            self.ensure_may_create(list_type, base_route)
        self.ensure_record_reachable(list_type, base_route, *ids, real_id=real_id)

    def ensure_record_of_an_open_list(self, rq: RunActionRq) -> None:
        """A request may name a class that some list declares as a part of itself (its records' page or one of their
        forms, its filters, or a class nested in one of them) when the application registers it (a component adapter
        draws it): having no page of its own, it is judged by those lists. When one of them is closed to the caller, by
        an address or by a role on its class, another has to open the record to them, or be open to them when it is of
        its filters; or, unless an address closes the very class of the records, a page they may open has to show the
        class or say an action answers it.

        A list is judged too, when it is only within others (inside a record, at any depth, or in the dialog of a
        field): with nothing of those open to the caller, something else open to them has to show it. So is a form the
        application doesn't register, which the server finds through the page that holds it: an open one has to."""
        if not rq.server_side_type:
            return
        # a list inside a page, or the form of a lazy tab, goes by its host's name, registered or not
        registered = self.registry.known_type(rq.server_side_type)
        island = subresources.island_crud(self.registry, rq.route, rq.server_side_type)
        level = self._level_island(rq)
        form = registered or (island and island[0]) or (level and level[1])
        if form is None or self._every_address_of(form):
            return
        known = self._known_lists()
        lists = {} if _is_list(form) else self._lists_that_declare(form, known)

        def granted(cls: type) -> bool:
            return action_guard.class_access_granted(self.mapper, cls)

        def is_open(cls: type) -> bool:  # where an app serves it is no address of its own: it is closed there too
            at = [*self._addresses_of(cls), *self._bindings_of(type_name(cls))[0]]
            return not at or any(self.routes.is_reachable(a, self.mapper.authorized) for a in at)

        def kept_from_them(page: type) -> frozenset:  # what its files hide, or refuse to run, and those of what it extends
            by_files = [self._kept_by_files(cls, rq.route or "") for cls in page.__mro__ if cls is not object]
            return frozenset(name for hidden, _, refused, _ in by_files for name in hidden | refused)

        def opens_none(each: type) -> bool:
            return not granted(each) or not is_open(each) or not self._opens_some_record(each)

        within = any(
            form in _within([*_records_of(each), *_answered_by(each, True)]) and opens_none(each)
            or form in _within([*_filters_of(each), *_answered_by(each)]) and not (granted(each) and is_open(each))
            for each in known if each is not form)
        within = within or registered is None and not _is_list(form) and any(
            form in _within([page]) and self._every_address_of(page) for page in self._pages())
        if not within and all(granted(each) and not (of_records and self.closed_addresses_of(each)) and not (of_filters and not is_open(each))
               for each, (of_records, of_filters) in lists.items()):
            return
        by_address = any(form in _records_of(each) and self.closed_addresses_of(each) for each in lists)
        # what the pages they may open show: in a list, or as a record of one, and what is in none
        theirs: set[type] = set()
        shown: set[type] = set()

        def look(cls: type, of_a_list: bool) -> None:
            seen = theirs if of_a_list or _is_list(cls) else shown
            if cls in seen or not granted(cls):
                return
            seen.add(cls)
            kept, a_list = kept_from_them(cls), _is_list(cls)
            opens = not a_list or not opens_none(cls)
            if a_list:  # what its own actions answer is no record of it
                for name, fn, of_a_record in action_guard.answers(cls):
                    if not of_a_record and camel_case(name) not in kept and self.mapper.authorized(getattr(fn, "__mateu_eyes_only__", None)):
                        for held in _classes_in(return_type(fn)):
                            look(held, of_a_list)
            for held in _shown_by(cls, self.mapper, opens, kept):
                look(held, of_a_list or a_list)

        for page in self._pages():
            if self._every_address_of(page) and is_open(page):
                look(page, False)
        if within and form not in theirs | shown:
            action_guard.deny(f"nothing open to the caller shows {type_name(form)}")
        if _is_list(form) or not lists or not by_address and form in shown:
            return
        of_a_form = (rq.action_id or "").startswith(nested_forms.NESTED_ACTION_PREFIX)
        for each, (of_records, of_filters) in lists.items():
            if each not in theirs:
                continue
            if of_filters and is_open(each):
                return
            if not of_records:
                continue
            try:
                self._ensure_page_reachable(each, "", None, False, of_a_form, rq, _real_id(_finds_in(each)))
                return
            except action_guard.MateuForbiddenException:
                continue
        action_guard.deny(f"no list opens this {type_name(form)} to the caller")

    def _pages(self) -> list[type]:
        """The registered classes, and those that the authored routes open."""
        bound = [self.registry.authored_type(e.view_model) for e in self.routes.authored().routes if e.view_model]
        return list(dict.fromkeys([*self.registry.classes, *(cls for cls in bound if cls is not None)]))

    def _every_address_of(self, page: type) -> list[str]:
        name = type_name(page)
        return [*self._bindings_of(name)[0], *self.registry.routes_of(name)]

    def _opens_some_record(self, list_type: type) -> bool:
        """Whether the caller may open one of its records: any other, or one with an address of its own."""
        named = [id_ for e in self.routes.authored().routes for id_ in (e.route or "").strip("/").split("/")]
        may_open = self.open_records_of(list_type, "", self._closed_routes())
        return any(may_open(id_) for id_ in dict.fromkeys(["any-other", *named])
                   if id_ and id_[0] != ":" and id_ not in ("new", "edit"))

    def _known_lists(self) -> list[type]:
        classes = self.registry.classes
        return sorted((cls for cls in {*classes, *_within(classes)} if _is_list(cls)), key=type_name)

    @staticmethod
    def _lists_that_declare(form: type, known: list[type]) -> dict[type, tuple[bool, bool]]:
        """The lists that declare that class: whether it is of their records, and of their filters."""
        lists = {cls: tuple(form in _within(of(cls), into_lists=False) for of in (_records_of, _filters_of)) for cls in known}
        return {cls: (of[0], of[1]) for cls, of in lists.items() if any(of)}

    def ensure_may_create(self, list_type: type, base_route: str) -> None:
        """Refuses the caller a create when the address for it (``recs/new``) is closed to them."""
        closed = [e for e in self._closed_routes() if e.route.strip("/").split("/")[-1] == "new"]
        if not closed:
            return

        def opens(at: str) -> bool:
            pattern = at.strip("/")
            here = "/".join(base_route.strip("/").split("/")[: pattern.count("/") + 1])
            return not any(_alike(e.route, f"{here if _alike(pattern, here) else pattern}/new") for e in closed)

        own = self._addresses_of(list_type)
        if not (any(map(opens, own)) if own
                else not any(self._is_of(e, list_type, "new") for e in closed)):
            action_guard.deny(f"creating in {type_name(list_type)} declares access: not satisfied")

    @staticmethod
    def parse_crud_route(base_route: str, route: str | None):
        r = "/" + normalize(route)
        bp = base_route.rstrip("/")
        suffix = r[len(bp):].strip("/") if r.startswith(bp + "/") else ""
        if suffix == "":
            return "list", None
        if suffix == "new":
            return "new", None
        parts = suffix.split("/")
        # the record the route names: measured as ":id" (observability), whatever it looks like
        observability.record_segment(parts[0])
        if len(parts) >= 2 and parts[1] == "edit":
            return "edit", parts[0]
        return "view", parts[0]

    def crud_drawer(
        self, crud_type, element, entity, mode, route, rq: RunActionRq,
        save_action_id: str = "create", error_message: str | None = None,
    ) -> UIIncrement:
        """The edit_in_drawer create/edit form: the same entity form the /new — /{id}/edit routes
        render, wrapped in a Drawer emitted as an Add fragment over the listing."""
        crud = crud_type()
        display = self.mapper._crud_display(crud_type, crud)
        # the edit drawer's "Save and next" (CrudDisplay.save_and_next, the Redwood
        # spPrimaryActionAndNext): saves and moves the drawer on to the next row
        save_and_next = (
            ButtonRecord(
                label=crud.save_and_next_label(),
                action_id=SAVE_AND_NEXT,
                disabled=not display.save_and_next.enabled(),
            )
            if mode == "edit" and display.save_and_next.shown()
            else None
        )
        form = self.mapper.map_entity_form(
            crud_type, element, entity, mode, route, save_action_id=save_action_id,
            save_and_next=save_and_next,
        )
        # the drawer's form names the listing it was opened from: the save's refresh runs there
        form = form.model_copy(update={"initial_data": {
            **(form.initial_data if isinstance(form.initial_data, dict) else {}),
            DRAWER_HOST_KEY: self.drawer_host(rq),
        }})
        content = form
        if error_message is not None:
            # the Redwood create-edit-drawer error banner: a danger Notice over the form
            content = ClientSideComponent(
                metadata=VerticalLayoutMetadata(),
                children=[
                    self.mapper.map_component(
                        fluent.Notice(
                            id="crud-drawer-error", text=error_message, theme="danger",
                            full_width=True,
                        )
                    ),
                    form,
                ],
                style="width: 100%;",
            )
        # Always the same id: re-sending it while it is open refreshes it in place (the "same
        # Drawer.id" contract of an Add fragment) — Save and next and the error banner use it.
        drawer = ClientSideComponent(
            metadata=DrawerMetadata(
                id="crud-edit-drawer",
                header_title="New" if mode == "new" else "Edit",
                content=content,
                width="36rem",
                # @split_crud: the list and the form side by side — a modeless drawer leaves the
                # listing usable behind it (the port idiom of Java's SPLIT crud mediator)
                modeless=bool(getattr(crud_type, "__mateu_split_crud__", False)),
            ),
            id="crud-edit-drawer",
        )
        return UIIncrement(
            fragments=[
                UIFragment(
                    target_component_id=self.target(rq),
                    component=drawer,
                    data=self.lookup_labels(element, entity, crud_type()),
                    action="Add",
                )
            ]
        )

    def _row_id(self, rq: RunActionRq) -> str | None:
        raw = rq.parameters.get("id") if rq.parameters else None
        if raw is None:
            raw = rq.component_state.get("id") if rq.component_state else None
        return None if raw is None else str(raw)

    @staticmethod
    def record_page_edits(crud, may_edit: bool) -> bool:
        """Whether the crud's record page is drawn as its edit form (Java's
        ``Crud.recordPageEdits``): it declares :meth:`~mateu_ui.uidl.Crud.edit_in_place`, may edit,
        and keeps no edit drawer."""
        return (
            may_edit
            and not getattr(type(crud), "__mateu_edit_in_drawer__", False)
            and bool(crud.edit_in_place())
        )

    def render_entity(
        self, crud_type, element, entity, mode, route, rq: RunActionRq | None = None,
        cancel_label: str = "Cancel",
    ) -> UIIncrement:
        crud = crud_type()
        return self.fragment_response(
            self.record_title(element, entity),
            # can_edit() / can_create() False: the view page offers no Edit / Add another
            self.mapper.map_entity_form(
                crud_type, element, entity, mode, route,
                can_edit=_capable(crud, "can_edit") and not class_flag(crud_type, "__mateu_read_only__", False),
                can_create=self.mapper._crud_display(crud_type, crud).create.enabled(),
                cancel_label=cancel_label,
            ),
            rq,
            self.lookup_labels(element, entity, crud_type()),
        )

    @staticmethod
    def new_child(element):
        """A fresh record — under a record master, with its fields named like the chain's path
        parameters filled in (Java's FilteredAutoCrud.buildCreationForm + scopeValuesFor)."""
        from .. import routed_tabs

        entity = element()
        for name, value in routed_tabs.scope_values_for(element).items():
            setattr(entity, name, value)
        return entity

    def crud_save(self, crud, element, id_, rq: RunActionRq, base_route) -> UIIncrement:
        stored = awaited(crud.get(id_)) if id_ is not None else None
        if id_ is not None and stored is None:
            # a save at a route naming a record that is not stored edits nothing: refused, never
            # inserted — a crud whose can_create() is False created records this way, and a
            # forged route wrote a record held only to what an EDIT form locks (Java's
            # FilteredAutoCrud.toEditedEntity, .NET's CrudSave: the same text)
            raise UserFacingException(RECORD_NO_LONGER_EXISTS)
        # The edit binds onto a DETACHED copy: an in-memory get() hands out the stored instance
        # itself, and a refused save (a missing field, a broken constraint) must persist NOTHING —
        # it used to leave the refused values in the stored record (.NET's CopyOf, update_row here)
        entity = _detached(stored) if stored is not None else self.new_child(element)
        # Optimistic locking (Version()): an EDITOR save (creates don't check/bump) whose version
        # is older than the stored one is rejected with the reload/overwrite conflict dialog —
        # BEFORE the state binds, so the stored entity is never mutated on a conflict (mirrors
        # Java's FilteredAutoCrud.save → OptimisticLock.check/bump).
        version = version_field(element) if id_ is not None else None
        stored_version = None
        if version is not None and awaited(crud.get(id_)) is not None:
            stored_version = self._version_of(awaited(crud.get(id_)), version)
            if not self._force_overwrite(rq):
                raw = rq.component_state.get(camel_case(version.name))
                incoming_version = (
                    int(raw)
                    if isinstance(raw, (int, float)) and not isinstance(raw, bool)
                    else stored_version
                )
                if stored_version > incoming_version:
                    return self.conflict_response(
                        "This record changed while you were editing it. Reload to see the"
                        " changes (losing yours) or overwrite them with your version.",
                        "cancel-edit",
                        rq.action_id,
                        rq,
                    )
        # a field the form does not render (HiddenInCreate / HiddenInEditor) takes no value from
        # the client either — Java's ClientWritableFields
        self.bind_state(entity, without_hidden_inputs(element, rq.component_state, id_ is None), record=True, creating=id_ is None, by=crud)
        if id_ is not None:
            setattr(entity, "id", id_)
        else:
            # the id is the user's to choose on a creation form: one that names a STORED record
            # would REPLACE it — built from a creation form, every field the user cannot see or
            # write back to its default (GA round 2, N3; Java's FilteredAutoCrud.create, .NET's
            # crud create). Gated as an edit first (403), then refused: a New form never edits.
            chosen = _id_of(crud, entity)
            if chosen is not None and str(chosen).strip() != "" and (taken := awaited(crud.get(str(chosen)))) is not None:
                crud_type = type(crud)
                self.ensure_record_reachable(crud_type, base_route, str(chosen), real_id=lambda _: _id_of(crud, taken))
                if class_flag(crud_type, "__mateu_read_only__", False) or not _capable(crud, "can_edit"):
                    from ..action_guard import MateuForbiddenException

                    raise MateuForbiddenException(f"Forbidden: save on {crud_type.__name__}")
                raise UserFacingException(RECORD_ALREADY_EXISTS)
        # a required field the form does not render is not the user's to fill (Java's
        # ServerConstraintCheck skips @HiddenInCreate / @HiddenInEditor fields)
        # and neither are its Min/Max/Length/Pattern constraints: the form sent no validation for
        # it, so the server does not check it there either
        with crud_form_mode("new" if id_ is None else "edit"):
            missing = self.required_missing(entity, element, self.mapper)
            broken = self.constraint_violations(entity, element, self.mapper)
        if missing:
            return self.error("Please fill: " + ", ".join(missing))
        if broken:
            return self.error("; ".join(broken))
        if version is not None:
            if stored_version is not None:
                # the record is saved FROM the stored version (adopted on an overwrite too): the
                # client's copy only answered "did you see the latest?" — a version AHEAD of the
                # stored one (a crafted 999) used to be saved and bumped to 1000
                setattr(entity, version.name, stored_version)
            setattr(entity, version.name, self._version_of(entity, version) + 1)
        in_drawer = getattr(type(crud), "__mateu_edit_in_drawer__", False)
        try:
            self.under_parent(crud, entity, rq, stored=id_ is not None)
            awaited(crud.save(entity))
            if id_ is None and _saved_without_id(crud, entity):
                # a create the store keyed by no id: every new record lands on the same empty key,
                # each create replacing the last — said, never answered "Saved" (GA review 2, B-1)
                raise UserFacingException(STORE_ASSIGNED_NO_ID)
            # the audit trail's "on what": the record saved / created
            observability.record_id(id_ if id_ is not None else _id_of(crud, entity))
        except Exception as failure:  # noqa: BLE001 - shown in the drawer, else re-raised
            # drawer mode: a failed save keeps the drawer open and shows WHY inside it (the
            # Redwood create-edit-drawer error banner), with the values the user typed — and is
            # announced, since nothing takes focus (mirrors Java's PersistActionHandler).
            if in_drawer and self.mapper._crud_display(type(crud), crud).error_banner.shown():
                # through the error boundary like any failed action: a UserFacingException as
                # written, anything else the generic text + a reference (logged) — the raw text
                # of a store exception (an SQL statement, its values) used to be shown
                from mateu_ui.core.error_boundary import describe

                message = (
                    describe(failure, rq.action_id).get("text")
                    or "The record could not be saved"
                )
                base = base_route.rstrip("/")
                route = f"{base}/new" if id_ is None else f"{base}/{id_}/edit"
                banner = self.crud_drawer(
                    type(crud), element, entity, "new" if id_ is None else "edit", route, rq,
                    error_message=message,
                )
                return banner.model_copy(update={"commands": [
                    UICommand.announce_assertive(message).model_copy(
                        update={"target_component_id": self.target(rq)}
                    )
                ]})
            raise
        if in_drawer and rq.action_id == SAVE_AND_NEXT and id_ is not None:
            next_id = crud.next_id_after(id_)
            if next_id is not None and self.record_reachable(type(crud), base_route, str(next_id), edits=True):
                # the drawer stays open and is re-sent with the same id for the next row (the Add
                # fragment of an open overlay refreshes it in place) while the listing refreshes:
                # the saved event (Java parity) + the search re-run (the port's listing refresh)
                base = base_route.rstrip("/")
                nxt = self.crud_drawer(
                    type(crud), element, self.get_or_new(crud, element, str(next_id)), "edit",
                    f"{base}/{next_id}/edit", rq,
                )
                target = self.target(rq)
                return nxt.model_copy(update={
                    "messages": [MessageDto(
                        variant="success", position="middle", title="", text="Saved",
                        duration=3000,
                    )],
                    "commands": [
                        UICommand(target_component_id=target, type="MarkAsClean", data=None),
                        UICommand.dispatch_event(SAVED_IN_DRAWER_EVENT).model_copy(
                            update={"target_component_id": target}
                        ),
                        UICommand(
                            target_component_id=target,
                            type="RunAction",
                            data={"actionId": "search", "targetComponentId": self.drawer_host(rq)},
                        ),
                    ],
                })
        if in_drawer:
            # drawer mode: no navigation — close the drawer emitting the saved event and re-run
            # the listing's search in place so the new/edited row shows up.
            close = UICommand.close_modal(SAVED_IN_DRAWER_EVENT)
            return UIIncrement(
                commands=[
                    UICommand(target_component_id=self.target(rq), type="MarkAsClean", data=None),
                    close.model_copy(update={"target_component_id": self.target(rq)}),
                    UICommand(
                        target_component_id=self.target(rq),
                        type="RunAction",
                        # the LISTING searches again with its own filters: run by the drawer's
                    # form (which sent the save) it bubbled to the listing carrying the drawer's
                    # values as the state, read as filters
                    data={"actionId": "search", "targetComponentId": self.drawer_host(rq)},
                    ),
                ],
                messages=[MessageDto(variant="success", position="middle", title="", text="Saved", duration=3000)],
            )
        if id_ is None and self.mapper._crud_display(type(crud), crud).create.enabled():
            # a create's confirmation offers "Add another" (the crud can still create)
            return self.navigate_after_create(base_route, rq)
        if id_ is not None and _capable(crud, "can_view") and self.record_page_edits(crud, True):
            # edit in place: the save stays on the record (its page is the edit form)
            return self.navigate(f"{base_route.rstrip('/')}/{id_}", "Saved", rq)
        return self.navigate(base_route, "Saved", rq)

    def field_search(self, instance, rq: RunActionRq, form=None, only=None, fallback=None) -> UIIncrement:
        """Answers a lookup field's ``search-<fieldId>`` action: the view's ``options(field_name)``
        options for that field, filtered by the typed text (case-insensitive containment on the
        label) and paged, returned as a data-only fragment keyed by the field (mirrors Java's
        SearchFieldActionRunner). A field of a nested form gets the ones of the object holding it, or
        else the view's for its whole id. ``form`` is the object on screen when it is not the view,
        ``only`` the fields of it that are drawn, ``fallback`` who is asked for the options ``instance`` has not."""
        field_id = (rq.action_id or "")[len("search-"):]
        options = []
        if "-" in field_id:
            found = self._nested_field(instance if form is None else form, rq, field_id, Lookup, only)
            options = self.mapper._supplied_options(found.owner, camel_case(found.field.name))
        if not options:
            options = self.mapper._supplied_options(instance, field_id)
        if not options and fallback is not None:
            options = self.mapper._supplied_options(fallback, field_id)
        if not options:
            return self.error(f"no lookup options supplier found for field {field_id}")

        params = rq.parameters or {}
        search_text = str(params.get("searchText") or "").lower()
        page = _whole(params.get("page"), 0)
        size = _whole(params.get("size"), 50)
        if size <= 0:
            size = 50

        matching = [o for o in options if not search_text or search_text in o.label.lower()]
        content = matching[page * size : (page + 1) * size]
        data = {
            field_id: {
                "content": [o.model_dump(by_alias=True) for o in content],
                "pageSize": size,
                "pageNumber": page,
                "totalElements": len(matching),
            }
        }
        return UIIncrement.of(
            fragments=[
                UIFragment(
                    target_component_id=self.target(rq),
                    data=data,
                    action="Replace",
                )
            ]
        )

    def update_row(self, crud, element, rq: RunActionRq) -> UIIncrement:
        """Persists a single row edited in place in the listing grid (inline editing). The edited
        row travels in the _editedRow action parameter (mirrors Java's UpdateRowActionHandler →
        FilteredAutoCrud.updateRow: rebuild the entity, save)."""
        # The write behind inline editing exists only where the crud edits inline (NM11): anywhere
        # else a crafted update-row is refused like an action naming nothing.
        if not getattr(type(crud), "__mateu_inline_editing__", False):
            raise action_guard.MateuForbiddenException(
                f"update-row: {type(crud).__name__} does not edit rows inline"
            )
        row = (rq.parameters or {}).get("_editedRow")
        if not isinstance(row, dict):
            return self.error("update-row requires an _editedRow parameter")
        # A request naming the cell the user edited writes ONLY that cell (+ the row's id and
        # version): the rest of the posted row is the browser's copy of the listing, which a
        # recycled grid cell once filled with another row's values (Java's
        # UpdateRowActionHandler.onlyTheEditedCell). An older client naming none keeps its row.
        edited_field = (rq.parameters or {}).get("_editedField")
        posted_row = row
        if edited_field is not None:
            if not isinstance(edited_field, str) or not edited_field.strip() or edited_field not in row:
                return self.error("update-row: the edited cell is not in the edited row")
            versioned = version_field(element)
            row = only_the_edited_cell(
                row, edited_field, "id", camel_case(versioned.name) if versioned is not None else None
            )
        # The same protection as the editor's save: the row names a STORED record (an unknown id is
        # refused, never inserted), it is laid over a detached copy of that record (the fields it
        # does not carry are kept) and a ReadOnly() column's posted value never reaches the entity.
        raw_id = row.get("id")
        stored = awaited(crud.get(str(raw_id))) if raw_id not in (None, "") else None
        if stored is None:
            return self.error("This row no longer exists. Reload the list to see the current rows.")
        import copy

        from mateu_ui.uidl import ReadOnly
        from ..reflection import class_flag

        entity = copy.copy(stored)
        read_only = bool(class_flag(element, "__mateu_read_only__", False))
        from ..mapper.crud_modes import server_owned

        # ...nor does an edit's server-owned value (GeneratedValue / EditableOnlyWhenCreating),
        # nor a field the LISTING does not show (HiddenInList): an inline edit can only have
        # touched a cell on screen
        from mateu_ui.uidl import HiddenInList

        locked = {
            camel_case(f.name) for f in view_fields(element)
            if read_only or f.has(ReadOnly) or f.has(HiddenInList) or server_owned(f, False)
        }
        # ...nor a HiddenInEditor() field: the row is the EDIT form's record, and what that form
        # does not render is not the user's to write (the editor save's without_hidden_inputs)
        self.bind_state(
            entity, without_hidden_inputs(element, {k: v for k, v in row.items() if k not in locked}, False),
            record=True, creating=False, by=crud,
        )
        entity.id = stored.id if hasattr(stored, "id") else raw_id
        # the row is the EDIT form's record: a HiddenInEditor() field is not the user's to fill,
        # and the constraints the editor would check are checked here too (Java's
        # FilteredAutoCrud.updateRow → ServerConstraintCheck)
        with crud_form_mode("edit"):
            missing = self.required_missing(entity, element, self.mapper)
            broken = self.constraint_violations(entity, element, self.mapper)
        if missing:
            return self.error("Please fill: " + ", ".join(missing))
        if broken:
            return self.error("; ".join(broken))
        # Optimistic locking (Version()): an inline-edit over someone else's save is rejected
        # with the same reload/overwrite dialog; Overwrite re-sends the SAME edited row (the
        # button's parameters merge into the action request), Reload re-runs the search
        # (mirrors Java's FilteredAutoCrud.updateRow + UpdateRowActionHandler).
        version = version_field(element)
        if version is not None:
            stored = awaited(crud.get(crud.id_of(entity)))
            if stored is not None:
                stored_version = self._version_of(stored, version)
                if not self._force_overwrite(rq) and stored_version > self._version_of(entity, version):
                    return self.conflict_response(
                        "This row changed while you were editing it. Reload to see the"
                        " changes or overwrite them with your version.",
                        "search",
                        "update-row",
                        rq,
                        {"_editedRow": posted_row}
                        if edited_field is None
                        else {"_editedRow": posted_row, "_editedField": edited_field},
                    )
                # the row is saved FROM the stored version (on an overwrite too): the client's copy
                # only answered "did you see the latest?" -- a crafted version ahead of the stored
                # one (999) used to be saved and bumped to 1000 (the editor save's rule)
                setattr(entity, version.name, stored_version)
            setattr(entity, version.name, self._version_of(entity, version) + 1)
        self.under_parent(crud, entity, rq, stored=True)
        awaited(crud.save(entity))
        observability.record_id(getattr(entity, "id", None))
        return UIIncrement.of(
            messages=[MessageDto(variant="success", position="middle", title="", text="Saved", duration=3000)]
        )

    # ── Optimistic locking (Version(), mirrors Java's OptimisticLock) ────────────
    @staticmethod
    def _version_of(entity, version) -> int:
        v = getattr(entity, version.name, 0)
        return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else 0

    @staticmethod
    def _force_overwrite(rq: RunActionRq) -> bool:
        """The conflict dialog's explicit override: the Overwrite button re-dispatches the
        save with ``_forceOverwrite`` (a bool, or "true" from a serialized round-trip)."""
        v = (rq.parameters or {}).get("_forceOverwrite")
        if isinstance(v, bool):
            return v
        return v is not None and str(v).lower() == "true"

    def conflict_response(
        self, text, reload_action_id, overwrite_action_id, rq: RunActionRq,
        overwrite_parameters: dict | None = None,
    ) -> UIIncrement:
        """The optimistic-lock conflict dialog: reload (discard my changes and see theirs) or
        overwrite (my version wins, explicitly — the Overwrite button re-dispatches the save
        action with ``_forceOverwrite`` merged into its parameters). Emitted as an Add fragment
        on the initiator like every overlay; both buttons carry FROM_CONFLICT_DIALOG so their
        answer closes it. English texts through the app's translator (mirrors Java's
        OptimisticLock.conflictDialog)."""
        T = self.mapper.T
        reload_parameters: dict[str, Any] = {FROM_CONFLICT_DIALOG: True}
        parameters: dict[str, Any] = {**reload_parameters, "_forceOverwrite": True}
        if overwrite_parameters:
            parameters.update(overwrite_parameters)
        buttons = ClientSideComponent(
            metadata=HorizontalLayoutMetadata(),
            children=[
                ClientSideComponent(
                    metadata=ButtonMetadata(
                        label=T("Reload"), action_id=reload_action_id,
                        parameters=reload_parameters,
                    ),
                    children=[],
                ),
                ClientSideComponent(
                    metadata=ButtonMetadata(
                        label=T("Overwrite"), action_id=overwrite_action_id,
                        button_style="primary", parameters=parameters,
                    ),
                    children=[],
                ),
            ],
            style="justify-content: flex-end; gap: 0.5rem;",
        )
        dialog = ClientSideComponent(
            metadata=DialogMetadata(
                header_title=T("Modified by another user"),
                width="30rem",
                content=ClientSideComponent(
                    metadata=VerticalLayoutMetadata(),
                    children=[
                        ClientSideComponent(metadata=TextMetadata(text=T(text)), children=[]),
                        buttons,
                    ],
                ),
            ),
            children=[],
        )
        return UIIncrement.of(
            fragments=[
                UIFragment(target_component_id=self.target(rq), component=dialog, action="Add")
            ]
        )


def _messages_only(result) -> bool:
    """Whether a bulk action's result is nothing but messages (a Message, or a list of them)."""
    from mateu_ui.uidl.messages import Message

    if isinstance(result, Message):
        return True
    return (
        isinstance(result, (list, tuple))
        and len(result) > 0
        and all(isinstance(item, Message) for item in result)
    )


def _with_messages_of(refreshed, told):
    """The refreshed listing's increment, carrying the messages the action answered."""
    refreshed.messages = list(refreshed.messages) + list(told.messages)
    return refreshed


#: What a create answers when its id names a stored record — the same text in Java and .NET.
def _detached(stored):
    """A copy of a stored record the request's state can be bound onto without touching the
    record the store holds — its nested data objects and lists included. A record that cannot be
    deep-copied (it holds a handle of its store) is copied one level deep."""
    import copy

    try:
        return copy.deepcopy(stored)
    except Exception:  # noqa: BLE001 - a record holding something that does not copy
        return copy.copy(stored)


RECORD_NO_LONGER_EXISTS = (
    "This record no longer exists. Reload the list to see the current records."
)

RECORD_ALREADY_EXISTS = (
    "A record with this id already exists. Choose another id, or open the record to edit it."
)

#: What a create answers when the store saved the new record without an id — the same text in
#: Java (FilteredAutoCrud.create) and .NET (the crud create).
STORE_ASSIGNED_NO_ID = (
    "The record was saved without an id. The store must assign the id of a new record, or the "
    "id field must be marked EditableOnlyWhenCreating so the user types it."
)


def _saved_without_id(crud, entity) -> bool:
    """Whether a just-created entity still has a blank id — only when the crud can tell (its
    ``id_of``, else an ``id`` attribute)."""
    try:
        id_of = getattr(crud, "id_of", None)
        if callable(id_of):
            value = id_of(entity)
        elif hasattr(entity, "id"):
            value = getattr(entity, "id")
        else:
            return False
    except Exception:  # noqa: BLE001 - a crud that cannot tell is not refused
        return False
    return value is None or str(value).strip() == ""


def _id_of(crud, entity):
    """The id of a just-saved entity, for the audit trail; None when the crud cannot tell."""
    try:
        id_of = getattr(crud, "id_of", None)
        return id_of(entity) if callable(id_of) else getattr(entity, "id", None)
    except Exception:  # noqa: BLE001 - a nice-to-have, never a reason to fail the save
        return None
