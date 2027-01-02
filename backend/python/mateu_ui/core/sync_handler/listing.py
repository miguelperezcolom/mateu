"""Resolving the Crud / capability Listing a request targets and handling listing actions (Java's CapabilityCrud bridge / ListRouteResolver)."""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

from typing import Any

import inspect
import logging

from mateu_ui.dtos import (
    Message as MessageDto,
    UICommand,
    UIIncrement,
)
from mateu_ui.uidl import (
    Restorable,
    Creatable,
    Deletable,
    Editable,
    Message,
    Filterable,
    Navigable,
    Pageable,
    Searchable,
    SearchRequest,
    Selector,
    SortSpec,
)
from mateu_ui.uidl.suppliers import TitleSupplier, ToolbarSupplier

from mateu_ui.uidl.more_components import NotFound
from .. import action_guard, row_buttons, id_set_filter, searchable_selection, idempotency_keys, nested_lookups, page_scope, scope_seals, step_up, subresources
from ..mapper import (
    capability_class,
    crud_element_type,
    listing_types,
)
from mateu_ui.uidl.messages import UserFacingException

from ..mapper.crud import LISTING_CHANGED_EVENT
from ..mapper.crud_modes import record_id_field
from ..naming import camel_case
from ..registry import normalize
from ._base import MixinBase
from ._common import version_field
from .crud import _from_conflict_dialog, _messages_only, _real_id, _with_messages_of
from . import island_lists
from ..awaiting import awaited
from .record_not_found import RECORD_GONE, RecordNotFound
from .undo_delete import deleted_message, is_restorable, restore_ids, restored_message
from ._common import (
    _whole,
    RunActionRq,
    SAVED_IN_DRAWER_EVENT,
)
from .. import uploaded_import
from mateu_ui.uidl import UploadEnabled


#: what a Navigable listing answers itself, never a method of the record
_BUILT_IN = ("view", "edit", "new", "search", "create", "delete", "cancel-new", "cancel-edit", "cancel-view")


log = logging.getLogger("mateu.sync")

def _searching_the_listing(answer):
    """``RunAction("search")`` with no target answered by one of its actions means the listing's search: run by
    the component that sent the action, which is the page around the listing, the rows stayed as they were."""
    def is_search(a) -> bool:
        return (isinstance(a, UICommand) and a.type == "RunAction" and isinstance(a.data, dict)
                and a.data.get("actionId") == "search" and not a.data.get("targetComponentId"))

    def searching(a):
        if not is_search(a):
            return a
        return UICommand.dispatch_event(LISTING_CHANGED_EVENT).model_copy(
            update={"target_component_id": a.target_component_id})

    if isinstance(answer, (list, tuple)) and any(is_search(a) for a in answer):
        return [searching(a) for a in answer]
    return searching(answer)


#: editors whose Version() was already looked at after a save (the warning is said once)
_VERSIONS_LOOKED_AT: set[type] = set()


def _is_posted_stale(current: Any, posted: Any) -> bool:
    """A number may come back as text; any other version is the one that was sent, or it is not."""
    if hasattr(current, "isoformat"):
        text = current.isoformat()
    else:
        text = str(getattr(current, "value", current))
    try:
        return Decimal(text) > Decimal(str(posted))
    except InvalidOperation:
        return text != str(posted)


class ListingHandlerMixin(MixinBase):
    # ── CRUD ───────────────────────────────────────────────────────────────────
    def resolve_crud(self, rq: RunActionRq):
        if rq.server_side_type:
            # a crud bound in the AUTHORED route table (a record master's tab): mounted at the
            # shortest prefix of the route bound to it (Java's ActionInstanceCreator.mountOf)
            from .. import routed_tabs

            mount = routed_tabs.mount_of(self.routes, rq.route, rq.server_side_type)
            if mount is not None:
                # safe to import: mount_of found an AUTHORED entry binding exactly this name
                bound = self.registry.authored_type(rq.server_side_type)
                if bound is not None and crud_element_type(bound) is not None:
                    return bound, crud_element_type(bound), mount
            # a sub-resource island (/_subresource/<Host>/<field>): addressed by its type
            from .. import subresources

            island = subresources.island_crud(self.registry, rq.route, rq.server_side_type)
            if island is not None and crud_element_type(island[0]) is not None:
                return island[0], crud_element_type(island[0]), island[1]
            by_name = self.registry.resolve(rq.server_side_type, None)
            if by_name is not None and crud_element_type(by_name) is not None:
                base = self.registry.base_of(by_name, rq.route)
                return by_name, crud_element_type(by_name), base
        pref = self.registry.resolve_by_prefix(rq.route)
        if pref is not None:
            t, base = pref
            el = crud_element_type(t)
            if el is not None:
                return t, el, "/" + base
        return None

    # ── Capability listings (Listing + Searchable/Filterable/Navigable/Editable/Creatable/
    # Deletable — mirrors Java's CapabilityCrud) ─────────────────────────────────

    def resolve_listing(self, rq: RunActionRq):
        """The capability Listing addressed by the request (by serverSideType, or by route
        prefix so the /:id — /:id/edit — /new sub-routes of its declared capabilities resolve),
        with its base route."""
        if rq.server_side_type:
            by_name = self.registry.resolve(rq.server_side_type, None)
            # a sub-resource island (/_subresource/<Host>/<field>): addressed by its type
            island = subresources.island_crud(self.registry, rq.route, rq.server_side_type)
            if island is not None and listing_types(island[0]) is not None:
                return island
            if by_name is not None and listing_types(by_name) is not None:
                return by_name, self.registry.base_of(by_name, rq.route)
        pref = self.registry.resolve_by_prefix(rq.route)
        if pref is not None:
            t, base = pref
            if listing_types(t) is not None:
                return t, "/" + base
        return None

    @staticmethod
    def _invoke(method, *args):
        """Calls a listing/capability method passing as many of ``args`` as its signature
        accepts — so the trailing ``http`` request argument is optional in overrides (the
        port's analogue of Java's optional HttpRequest injection). What it answers is the server's (``page_scope``)."""
        from ..page_scope import from_server

        try:
            sig = inspect.signature(method)
        except (TypeError, ValueError):
            return from_server(method(*args))
        if any(p.kind == p.VAR_POSITIONAL for p in sig.parameters.values()):
            return from_server(method(*args))
        arity = len([
            p for p in sig.parameters.values()
            if p.kind in (p.POSITIONAL_OR_KEYWORD, p.POSITIONAL_ONLY)
        ])
        return from_server(method(*args[:arity]))

    @staticmethod
    def _keyed_id(rq: RunActionRq, keys: list[str]) -> str | None:
        """The first id the request carries under one of ``keys`` (parameters first, then the
        component state; camelCase as the wire spells them)."""
        for source in (rq.parameters or {}, rq.component_state or {}):
            for key in keys:
                for spelling in (camel_case(key), key):
                    raw = source.get(spelling)
                    if raw is not None and str(raw) != "":
                        return str(raw)
        return None

    @staticmethod
    def _selected_ids(rq: RunActionRq) -> list[str]:
        """The ids of the rows selected in the grid (componentState crud_selected_items)."""
        raw = (rq.component_state or {}).get("crud_selected_items")
        return [
            str(item.get("id"))
            for item in (raw if isinstance(raw, list) else [])
            if isinstance(item, dict) and item.get("id") is not None
        ]

    def handle_listing(self, cls, base_route, rq: RunActionRq) -> UIIncrement:
        answer = self._listing_answer(cls, base_route, rq)
        if _from_conflict_dialog(rq) and answer is not None:
            # a conflict-dialog button: whatever it answers, the dialog it was pressed in closes
            close = UICommand.close_modal().model_copy(update={"target_component_id": self.target(rq)})
            answer = answer.model_copy(update={"commands": [close, *answer.commands]})
        return answer

    def _listing_answer(self, cls, base_route, rq: RunActionRq) -> UIIncrement:
        nothing = island_lists.of_no_parent(self.mapper, cls, base_route, rq)
        if nothing is not None:
            return nothing
        if island_lists.is_embedded(rq):
            return island_lists.handle(
                self.mapper, cls, base_route, rq,
                lambda r: self.or_not_found(lambda: self._handle_listing(cls, base_route, r), base_route, r),
                (*(listing_types(cls) or ()), capability_class(cls, Editable), capability_class(cls, Creatable)),
            )
        return self.or_not_found(lambda: self._handle_listing(cls, base_route, rq), base_route, rq)

    def _handle_listing(self, cls, base_route, rq: RunActionRq) -> UIIncrement:
        action_guard.ensure_class_access(self.mapper, cls)
        view = cls()
        # what the page it is embedded in fixes (its booking): whose rows it lists — from the page's
        # seal, never from the request (refused before the listing is searched)
        fixed = scope_seals.fixed_scope(self.mapper, cls, rq)
        if fixed is not None:
            scope_seals.apply(view, fixed)
        from .. import page_scope

        page_scope.bind_list(view, rq.component_state if island_lists.is_embedded(rq) else None, fixed)
        filters_type, row_type = listing_types(cls) or (None, None)
        aid = rq.action_id
        navigable = issubclass(cls, Navigable)
        editable = issubclass(cls, Editable)
        creatable = issubclass(cls, Creatable)
        deletable = issubclass(cls, Deletable)
        # Editable without Navigable = the "editable listing": rows open the editor in a
        # drawer over the listing (mirrors Java's CapabilityCrud.editInDrawer).
        drawer_editor = editable and not navigable
        editor_type: Any = capability_class(cls, Editable) or row_type
        form_type: Any = capability_class(cls, Creatable) or row_type

        find = view.view if navigable else view.edit if editable else None

        def id_found(id_: str):
            record = self._invoke(find, id_, rq) if find is not None else None
            return None if record is None or isinstance(record, str) else getattr(
                record, record_id_field(type(record)) or "id", None)

        real_id = _real_id(id_found)

        def form_shown():
            """The record's form with what was typed; a copy: nothing is saved here."""
            import copy

            from ..mapper.crud_modes import without_hidden_inputs

            mode, id_ = self.parse_crud_route(base_route, rq.route)
            if mode == "new" and creatable:
                self.ensure_may_create(cls, base_route)
                form = self._invoke(view.creation_form, rq)
            else:
                row_id = id_ if id_ is not None else self._keyed_id(
                    rq, [k for k in (record_id_field(editor_type), record_id_field(row_type), "id") if k])
                self.ensure_record_reachable(cls, base_route, row_id, real_id=real_id)
                form = self._invoke(view.edit, row_id, rq) if editable and row_id is not None else None
            if form is None:
                action_guard.no_such_action(cls, aid)
            form = copy.deepcopy(form)
            new = mode == "new"
            state = without_hidden_inputs(type(form), rq.component_state or {}, new)
            self.bind_state(form, state, record=True, creating=new, by=view)
            return form

        if aid and aid.startswith("search-"):
            return self.field_search(view, rq, form_shown() if nested_lookups.is_one(aid) else None)
        if aid and aid.startswith("codesearch-"):
            return self.field_code_search(cls, rq, form_shown() if nested_lookups.is_one(aid) else None)
        if aid == "search":
            return self.listing_search(view, rq)
        if aid == uploaded_import.ACTION and isinstance(view, UploadEnabled):
            return self.map_result(uploaded_import.run(self._invoke, self.mapper, cls, view, rq), rq)
        # A selector dialog's row pick: write (id, label) back into the host field.
        if aid == "action-on-row-select" and issubclass(cls, Selector):
            return self.selector_row_selected(view, row_type, rq)
        if aid == "action-on-row-" + searchable_selection.ADD_SELECTED and issubclass(cls, Selector):
            return self.selector_rows_added(view, row_type, rq)
        # A @list_toolbar_button bulk method declared on the listing itself: a plain listing
        # dispatches it by the method's own name (Java's Listing.actions), a bridged one — and
        # any listing, through the open wildcard — as action-on-row-<method>.
        bridged = navigable or editable or creatable or deletable
        if aid and aid.startswith("action-on-row-"):
            if navigable:
                # a row button of a list the record holds, pressed on its page
                mode, id_ = self.parse_crud_route(base_route, rq.route)
                if mode == "view" and id_ is not None:
                    answer = self._record_action(view, cls, base_route, id_, rq, real_id)
                    if answer is not None:
                        return answer
            name = aid[len("action-on-row-"):]
            if action_guard.resolve_row_action(cls, name) is None:
                # a @toolbar method, as a listing with capabilities sends it
                fn = action_guard.user_method(cls, name)
                if fn is not None and (hasattr(fn, "__mateu_toolbar__") or (
                        isinstance(view, ToolbarSupplier)
                        and any(b.action_id == name for b in (view.toolbar() or [])))):
                    return self._own_action(view, cls, rq.model_copy(update={"action_id": name}),
                                            lambda: self.listing_search(view, rq))
            return self.listing_bulk_action(view, cls, row_type, rq, name)
        if aid and hasattr(action_guard.resolve_row_action(cls, aid), action_guard.ROW_ACTION_MARKER):
            return self.listing_bulk_action(view, cls, row_type, rq, aid)

        # @split_crud: the record opens in a modeless drawer beside the list
        split = bool(getattr(cls, "__mateu_split_crud__", False))
        if navigable and aid and aid not in _BUILT_IN:
            mode, id_ = self.parse_crud_route(base_route, rq.route)
            if mode == "view" and id_ is not None:
                answer = self._record_action(view, cls, base_route, id_, rq, real_id)
                if answer is not None:
                    return answer
        if navigable and aid == "view":
            row_id = self._keyed_id(rq, [k for k in (record_id_field(row_type), "id") if k])
            if row_id is not None:
                if not split:
                    return self.navigate(f"{base_route}/{row_id}", None, rq)
                self.ensure_record_reachable(cls, base_route, row_id, real_id=real_id)
                detail = page_scope.drawn_record(self._invoke(view.view, row_id, rq))
                if detail is None:
                    raise RecordNotFound(row_id)
                return self.crud_drawer(cls, type(detail), detail, "view", f"{base_route}/{row_id}", rq)
        if split and navigable and editable and aid == "edit":
            _, id_ = self.parse_crud_route(base_route, rq.route)
            row_id = id_ if id_ is not None else self._keyed_id(
                rq, [k for k in (record_id_field(editor_type), "id") if k])
            if row_id is not None:
                self.ensure_record_reachable(cls, base_route, row_id, edits=True, real_id=real_id)
                editor = page_scope.drawn_record(self._invoke(view.edit, row_id, rq))
                if editor is None:
                    raise UserFacingException(RECORD_GONE)
                return self.crud_drawer(
                    cls, editor_type or type(editor), editor, "edit", f"{base_route}/{row_id}/edit", rq,
                    save_action_id="save",
                )
        if split and creatable and aid == "new" and not drawer_editor:
            self.ensure_may_create(cls, base_route)
            form = self._invoke(view.creation_form, rq)
            return self.crud_drawer(cls, form_type or type(form), form, "new", f"{base_route}/new", rq)
        if split and not drawer_editor and aid in ("cancel-new", "cancel-edit", "cancel-view"):
            close = UICommand.close_modal()
            return UIIncrement(commands=[
                close.model_copy(update={"target_component_id": self.target(rq)}),
                UICommand(target_component_id=self.target(rq), type="MarkAsClean", data=None),
            ])
        if drawer_editor:
            if aid in ("view", "edit"):
                row_id = self._keyed_id(rq, [k for k in (record_id_field(row_type), "id") if k])
                if row_id is not None:
                    self.ensure_record_reachable(cls, base_route, row_id, edits=True, real_id=real_id)
                    editor = page_scope.drawn_record(self._invoke(view.edit, row_id, rq))
                    if editor is None:
                        raise UserFacingException(RECORD_GONE)
                    return self.crud_drawer(
                        cls, editor_type or type(editor), editor, "edit",
                        f"{base_route}/{row_id}/edit", rq, save_action_id="save",
                    )
            if creatable and aid == "new":
                self.ensure_may_create(cls, base_route)
                form = self._invoke(view.creation_form, rq)
                return self.crud_drawer(
                    cls, form_type or type(form), form, "new", f"{base_route}/new", rq,
                )
            if aid == "cancel-edit" and _from_conflict_dialog(rq):
                # the conflict dialog's Reload: the drawer shows the stored record, as a crud's does
                keys = [k for k in (record_id_field(editor_type), record_id_field(row_type), "id") if k]
                row_id = self._keyed_id(rq, keys)
                if row_id is not None:
                    self.ensure_record_reachable(cls, base_route, row_id, edits=True, real_id=real_id)
                    editor = page_scope.drawn_record(self._invoke(view.edit, row_id, rq))
                    if editor is None:
                        raise UserFacingException(RECORD_GONE)
                    reloaded = self.crud_drawer(
                        cls, editor_type or type(editor), editor, "edit",
                        f"{base_route}/{row_id}/edit", rq, save_action_id="save",
                    )
                    return reloaded.model_copy(update={"commands": [
                        *reloaded.commands,
                        UICommand(target_component_id=self.target(rq), type="MarkAsClean", data=None),
                    ]})
            if aid in ("cancel-new", "cancel-edit", "cancel-view"):
                close = UICommand.close_modal()
                return UIIncrement(commands=[
                    close.model_copy(update={"target_component_id": self.target(rq)}),
                    UICommand(target_component_id=self.target(rq), type="MarkAsClean", data=None),
                ])
        if not drawer_editor and aid in ("new", "edit", "cancel-new", "cancel-edit", "cancel-view"):
            # The routed forms' toolbars move between the listing's routes (Java's mediator
            # answers them); without them New/Edit/Cancel/Back answered "Action not found".
            _, id_ = self.parse_crud_route(base_route, rq.route)
            base = base_route.rstrip("/")
            if aid == "new" and creatable:
                return self.navigate(f"{base}/new", None, rq)
            if aid == "edit" and editable and id_ is not None:
                return self.navigate(f"{base}/{id_}/edit", None, rq)
            if aid in ("cancel-new", "cancel-view"):
                return self.navigate(base_route, None, rq)
            if aid == "cancel-edit":
                back = f"{base}/{id_}" if navigable and id_ is not None else base_route
                return self.navigate(back, None, rq)
        if editable and aid == "save":
            # the save starts from the STORED record (edit(id)) and takes from the client only
            # what the edit form lets the user write — never a blank object filled from the wire,
            # which wrote read-only / hidden / server-owned fields (.NET's and Java's rule)
            from ..mapper.crud_modes import without_hidden_inputs

            # the edited record's id the way the listing resolves its rows' (record_id_field): the
            # route's, else the posted form's under the editor's key, else under the row's — a
            # record keyed by a business code used to find none (GA round 2, N2; Java's
            # CapabilityCrud.save, .NET's CapabilitySave, the same text)
            _, routed_id = self.parse_crud_route(base_route, rq.route)
            keys = [k for k in (record_id_field(editor_type), record_id_field(row_type), "id") if k]
            row_id = routed_id if routed_id is not None else self._keyed_id(rq, keys)
            self.ensure_record_reachable(cls, base_route, row_id, edits=True, real_id=real_id)
            editor = self._invoke(view.edit, row_id, rq) if row_id is not None else None
            if editor is None:
                raise UserFacingException(RECORD_GONE)
            # the record saved is the one edited: a posted key never redirects the save to another
            # record carrying this one's protected values (GA round 2, D6 in .NET, the same here)
            key_names = set(keys) | {camel_case(k) for k in keys}
            state = {k: v for k, v in (rq.component_state or {}).items() if k not in key_names}
            # somebody saved it since the form was opened: the conflict dialog, as in a Crud. The
            # posted version answers only that: the app is handed the STORED one, and moves it itself
            version = version_field(type(editor))
            was = getattr(editor, version.name, None) if version is not None else None
            if version is not None:
                key = camel_case(version.name)
                opened = state.pop(key, None)
                if was is not None and opened is not None and not self._force_overwrite(rq) and _is_posted_stale(was, opened):
                    return self.conflict_response(
                        "This record changed while you were editing it. Reload to see the"
                        " changes (losing yours) or overwrite them with your version.",
                        "cancel-edit",
                        aid,
                        rq,
                    )
            self.bind_state(editor, without_hidden_inputs(editor_type or type(editor), state, False), record=True, creating=False, by=view)
            step_up.check_class(type(view), aid)
            idempotency_keys.checkpoint()  # the capability is declared: the write may replay
            saved_id = self._invoke(view.save, editor, rq)
            if version is not None:
                self._warn_of_a_version_that_stays(cls, view, type(editor), version.name, was, row_id, rq)
            if drawer_editor or split:
                return self._close_drawer_and_research(rq)
            back = f"{base_route}/{saved_id}" if saved_id is not None else base_route
            return self.navigate(back, "Saved", rq)
        if creatable and aid == "create":
            self.ensure_may_create(cls, base_route)
            # the create starts from creation_form() (its server-side defaults survive) and takes
            # only what the creation form lets the user write
            from ..mapper.crud_modes import without_hidden_inputs

            form = self._invoke(view.creation_form, rq)
            self.bind_state(form, without_hidden_inputs(form_type or type(form), rq.component_state or {}, True), record=True, creating=True, by=view)
            chosen = getattr(form, record_id_field(type(form)) or "id", None)
            if chosen not in (None, "") and find is not None:
                try:
                    self.ensure_record_reachable(cls, base_route, str(chosen), real_id=real_id)
                except action_guard.MateuForbiddenException:
                    if self._invoke(find, str(chosen), rq) is not None:
                        raise
            step_up.check_class(type(view), aid)
            idempotency_keys.checkpoint()  # the capability is declared: the write may replay
            self._invoke(view.create, form, rq)
            if drawer_editor or split:
                return self._close_drawer_and_research(rq)
            # a create's confirmation offers "Add another" (the drawer closes onto the listing's New)
            return self.navigate_after_create(base_route, rq)
        if deletable and aid == "delete":
            deleted = self._selected_ids(rq)
            # all of them or none
            self.ensure_record_reachable(cls, base_route, *deleted, real_id=real_id)
            step_up.check_class(type(view), aid)
            idempotency_keys.checkpoint()  # the capability is declared: the write may replay
            self._invoke(view.delete_all_by_id, deleted, rq)
            refreshed = self.listing_search(view, rq)
            # a listing declaring Restorable offers the way back (W-V-DELETE-FEEDBACK)
            return refreshed.model_copy(update={"messages": [
                deleted_message(deleted) if is_restorable(view) and deleted else
                MessageDto(variant="success", position="middle", title="", text="Deleted", duration=3000)
            ]})
        if deletable and is_restorable(view) and aid == Restorable.RESTORE_ACTION:
            ids = restore_ids(rq)
            self.ensure_record_reachable(cls, base_route, *ids)
            step_up.check_class(type(view), aid)
            idempotency_keys.checkpoint()  # the capability is declared: the write may replay
            if ids:
                self._invoke(view.restore_all_by_id, ids, rq)
            refreshed = self.listing_search(view, rq)
            return refreshed.model_copy(update={"messages": [restored_message(len(ids))]})

        if aid in (None, ""):
            mode, id_ = self.parse_crud_route(base_route, rq.route)
            self.ensure_record_reachable(cls, base_route, id_, edits=mode == "edit", real_id=real_id)
            if mode == "new" and creatable:
                self.ensure_may_create(cls, base_route)
                form = page_scope.blank(self._invoke(view.creation_form, rq))
                return self.fragment_response(
                    self.record_title(form_type or type(form), form),
                    self.mapper.map_entity_form(
                        cls, form_type or type(form), form, "new", f"{base_route}/new",
                        can_edit=editable, can_create=creatable,
                    ),
                    rq,
                )
            if mode == "view" and navigable and id_ is not None:
                detail = page_scope.drawn_record(self._invoke(view.view, id_, rq))
                if detail is None:
                    raise RecordNotFound(id_)
                # a record that lives on another page: view answers where it is (a route string
                # or a whole url), and the row goes there (mirrors Java's Navigable returning a URI)
                if isinstance(detail, str) and (detail.startswith("/") or "://" in detail):
                    return self.navigate(detail, None, rq)
                return self._record_page(cls, detail, base_route, id_, rq)
            if mode == "edit" and editable and id_ is not None:
                editor = page_scope.drawn_record(self._invoke(view.edit, id_, rq))
                if editor is None:
                    raise RecordNotFound(id_)
                return self.fragment_response(
                    self.record_title(editor_type or type(editor), editor),
                    self.mapper.map_entity_form(
                        cls, editor_type or type(editor), editor, "edit",
                        f"{base_route}/{id_}/edit", can_edit=editable, can_create=creatable,
                        save_action_id="save",
                    ),
                    rq,
                )
            if navigable or editable or creatable or deletable:
                # a listing bridged to a CRUD sits at its own route, like a crud (Java parity)
                return self.fragment_response(
                    self.record_title(cls, view) if isinstance(view, TitleSupplier) else self.title(cls),
                    self.mapper.map_view(cls, view, base_route), rq,
                )
            return self.render(cls, view, rq)
        # Anything else: a @button/@toolbar method declared on the listing class.
        if bridged:
            changed = UICommand.dispatch_event(LISTING_CHANGED_EVENT).model_copy(
                update={"target_component_id": self.target(rq)})
            return self._own_action(view, cls, rq, lambda: UIIncrement(commands=[changed]))
        return self.run_action(cls, view, rq)

    def _own_action(self, view, cls, rq: RunActionRq, nothing) -> UIIncrement:
        """An action of the listing itself: ``nothing`` is what is answered when it answers nothing."""
        def rewrite(result):
            if result is None:
                return nothing()
            searching = _searching_the_listing(result)
            return None if searching is result else self.map_result(searching, rq)

        return self.run_action(cls, view, rq, rewrite=rewrite)

    def _warn_of_a_version_that_stays(self, cls, view, editor_class, name, was, row_id, rq: RunActionRq) -> None:
        """Said once per editor: a ``Version()`` its own save does not move forward guards
        nothing, and nobody would know until a change is lost."""
        if editor_class in _VERSIONS_LOOKED_AT:
            return
        _VERSIONS_LOOKED_AT.add(editor_class)
        try:
            after = self._invoke(view.edit, row_id, rq)
            if after is not None and getattr(after, name, None) == was:
                log.warning(
                    "%s saved a %s and its Version() '%s' is still %s: move it forward in save(), or two"
                    " people editing the same record overwrite each other",
                    cls.__name__, editor_class.__name__, name, was,
                )
        except Exception:  # noqa: BLE001 - only a warning
            log.debug("The version of %s could not be looked at", editor_class.__name__, exc_info=True)

    def _record_page(self, cls, detail, base_route, id_, rq: RunActionRq) -> UIIncrement:
        if isinstance(detail, NotFound):  # view answered the page for it itself
            return self.fragment_response(detail.title or "", self.mapper.map_component(detail), rq)
        return self.fragment_response(
            self.record_title(type(detail), detail),
            self.mapper.map_entity_form(
                cls, type(detail), detail, "view", f"{base_route}/{id_}",
                can_edit=issubclass(cls, Editable), can_create=issubclass(cls, Creatable), record_actions=True,
            ),
            rq,
        )

    def _record_action(self, view, cls, base_route, id_, rq: RunActionRq, real_id) -> UIIncrement | None:
        """A ``@toolbar`` (``action-on-view-x``) or ``@button`` (``x``) of the record on its page, run on the
        record ``view`` answers (never on what the request carries). None: not one of the record's."""
        aid = rq.action_id or ""
        toolbar = aid.startswith("action-on-view-")
        name = aid[len("action-on-view-"):] if toolbar else aid
        on_row = aid.startswith("action-on-row-")
        if on_row:
            name = aid[len("action-on-row-"):]
        self.ensure_record_reachable(cls, base_route, id_, real_id=real_id)
        from .. import page_scope

        detail = page_scope.drawn_record(self._invoke(view.view, id_, rq))
        if detail is None:
            raise RecordNotFound(id_)
        record = type(detail)
        if on_row:
            if not row_buttons.row_lists(record):
                return None
            fn = action_guard.resolve_action(record, name, lambda: row_buttons.offered(detail))
        else:
            fn = action_guard.resolve_record_action(record, name, toolbar)
        button = fn is not None and not on_row
        if fn is None and toolbar and isinstance(detail, ToolbarSupplier) and any(
                b.action_id == name for b in (detail.toolbar() or [])):
            fn = action_guard.resolve_action(record, name, lambda: {name})
            button = fn is not None
        if fn is None and not toolbar and not on_row:
            # a row selected in one of its lists, a button of its components
            # (only what is drawn names it: a method nothing on the page offers is not run)
            drawn = action_guard.advertised_ids(self.mapper, record, detail, None)
            if name in drawn:
                fn = action_guard.resolve_action(record, name, lambda: drawn)
        if fn is None and toolbar and not issubclass(cls, Editable):
            # a @button of a record with no edit form is pressed on this page
            fn = action_guard.resolve_record_action(record, name, False)
            button = fn is not None
        if fn is None:
            if toolbar:
                action_guard.no_such_action(cls, aid)
            return None
        from mateu_ui.uidl.suppliers import VisibilitySupplier

        if isinstance(detail, VisibilitySupplier) and detail.is_hidden(fn.__name__):
            action_guard.deny(f"action '{name}' is hidden on this record")
        action_guard.ensure_may_invoke(self.mapper, type(detail), fn, aid, detail)
        method = fn.__get__(detail, type(detail))
        result = _searching_the_listing(awaited(method(*self._build_arguments(method, rq))))
        items = list(result) if isinstance(result, (list, tuple)) else [result]
        messages = [i for i in items if isinstance(i, Message)]
        # the record answered again (a fresh one of its class) is shown as this one is
        shown = next((i for i in items if type(i) is record), None)
        if any(i is not None and i is not shown and not isinstance(i, Message) for i in items):
            return self.map_result(result, rq)
        if shown is not None:
            detail = shown
        elif result is not None and not on_row and not button and not toolbar:
            # a button of its content that only says something leaves the page as it is
            return self.map_result(result, rq)
        if result is not None and not any(i is detail for i in items):
            # it only has something to say: the record is shown again, reloaded
            detail = self._invoke(view.view, id_, rq)
        page = self._record_page(cls, detail, base_route, id_, rq)
        if messages:
            page = page.model_copy(update={
                "messages": [*page.messages, *self.map_result(messages, rq).messages]
            })
        return page

    def _close_drawer_and_research(self, rq: RunActionRq) -> UIIncrement:
        """Drawer-editor save/create: no navigation — close the drawer emitting the saved event
        and re-run the listing's search in place (same contract as the edit_in_drawer crud)."""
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

    def listing_bulk_action(self, view, cls, row_type, rq: RunActionRq, name: str) -> UIIncrement:
        """A @list_toolbar_button bulk action on a capability listing: runs the named method
        with the grid's selected rows rebuilt as typed Row objects; a None result re-runs the
        search so the listing reflects the changes."""
        # Only a @list_toolbar_button method is a bulk row action (security: the id is wire input).
        fn = action_guard.resolve_row_action(cls, name)
        if fn is None:
            action_guard.no_such_action(cls, rq.action_id)
        action_guard.ensure_may_invoke(self.mapper, cls, fn, rq.action_id)
        method = fn.__get__(view, cls)
        result = _searching_the_listing(method(*self._build_bulk_arguments(method, row_type, rq)))
        if _messages_only(result):
            # only messages: the rows changed all the same — refresh and tell
            return _with_messages_of(self.listing_search(view, rq), self.map_result(result, rq))
        if result is not None:
            return self.map_result(result, rq)
        return self.listing_search(view, rq)

    def build_search_request(self, view, filters_type, rq: RunActionRq) -> SearchRequest:
        """Builds the SearchRequest from the component state (mirrors Java's
        SearchRequestBuilder): free text only when the listing is Searchable (empty otherwise),
        the hydrated filters object only when it is Filterable, and the Pageable — sort entries
        accept both the fieldId key (declarative grid) and the field key (crud grid)."""
        state = rq.component_state or {}
        search_text = (self.search_text(rq) or "") if isinstance(view, Searchable) else ""
        filters = (
            self.assemble_filters(filters_type, state)
            if isinstance(view, Filterable) and filters_type is not None
            else None
        )
        sort = tuple(
            SortSpec(
                field=str(s.get("fieldId") or s.get("field") or ""),
                descending=s.get("direction") == "descending",
            )
            for s in (state.get("sort") or [])
            if isinstance(s, dict) and s.get("direction") is not None
        )
        return SearchRequest(
            search_text=search_text,
            filters=filters,
            pageable=Pageable(
                page=_whole(state.get("page"), 0),
                size=_whole(state.get("size"), 10),
                sort=sort,
            ),
            ids=id_set_filter.ids_of(state),
        )
