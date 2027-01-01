"""Response helpers: fragments, structure hash (ETag), lookup labels, state binding and value conversion (Java's StructureHashPostProcessor / LookupFieldDataWriter / Hydrater)."""

from __future__ import annotations

from typing import get_args, get_origin

from datetime import (
    date,
    datetime,
    time,
)
from decimal import Decimal
from enum import Enum
from uuid import UUID
import hashlib
import json
import re
from typing import Any

from mateu_ui.dtos import (
    Message as MessageDto,
    ServerSideComponent,
    UICommand,
    UIFragment,
    UIIncrement,
)
from mateu_ui.uidl import (
    Lookup,
    LookupLabelSupplier,
    Searchable,
)

from ...uidl.row_actions import is_row_action_type
from ..row_buttons import has_row_actions
from .. import searchable_selection, row_editing

from .. import action_guard, held_values, multilingual, nested_forms, nested_lookups, validation
from ..mapper import ReflectionMapper
from ..mapper.crud_modes import record_id_field
from ..naming import (
    camel_case,
    humanize,
)
from ..reflection import view_fields
from ..titles import record_title as _record_title
from ..yaml_access import yaml_hidden
from mateu_ui.uidl import components as fluent

from ._base import MixinBase
from ._common import (
    log,
    DRAWER_HOST_KEY,
    RunActionRq,
)


class ResponseHelpersMixin(MixinBase):
    # ── Helpers ──────────────────────────────────────────────────────────────────
    @staticmethod
    def title(type_) -> str:
        return getattr(type_, "__mateu_title__", humanize(type_.__name__))

    def record_title(self, type_, instance) -> str:
        """The window title of a page built from ``instance`` — a record page is named after the
        record, like its page header (Java's getTitle(entity); see :mod:`mateu_ui.core.titles`)."""
        return self.mapper.T(_record_title(type_, instance))

    @staticmethod
    def drawer_host(rq: RunActionRq | None) -> str:
        """The listing a create/edit drawer's save refreshes: the one its form names
        (``DRAWER_HOST_KEY``, written when the drawer opened), else the component that sent the
        request — the listing itself, when it opens the drawer."""
        state = (rq.component_state or {}) if rq is not None else {}
        host = state.get(DRAWER_HOST_KEY)
        return host if isinstance(host, str) and host else ResponseHelpersMixin.target(rq)

    @staticmethod
    def target(rq: RunActionRq | None) -> str:
        """Fragments and commands address the component that initiated the request: its id ECHOED,
        exactly as Java does — an empty initiator (a renderer's page load) gets an empty target,
        which every renderer reads as the page. (Up to 3.0-beta.67 it answered "ux_main", a slot
        only the web client knows: the Redwood renderer painted the shell and left the content
        blank.)"""
        return (rq.initiator_component_id if rq else None) or ""

    def address_of(self, rq: RunActionRq | None) -> dict[str, Any]:
        """The path parameters of the request's route, where the type it names is mounted."""
        return self._address_at(rq.route, rq.server_side_type) if rq is not None else {}

    def _address_at(self, route: str | None, server_side_type: str | None) -> dict[str, Any]:
        from .. import routed_tabs

        routes = getattr(self, "routes", None)
        declared = self.registry.path_params(route)
        if routes is None:
            return declared
        match = routed_tabs.entry_of(routes, route, server_side_type, self.registry.known_type(server_side_type))
        return {**match.path_params, **(match.entry.fixed_params or {})} if match is not None else declared

    def _with_page_seal(self, component, rq: RunActionRq | None):
        """A page with the seal of what the server says its lists are about (``page_scope``)."""
        from .. import page_scope

        cls = self.registry.known_type(component.server_side_type)
        return page_scope.sealed(self.mapper, cls, component, self.address_of(rq), rq.route if rq else None)

    def fragment_response(
        self, title: str, component, rq: RunActionRq | None = None, data=None, with_title_command: bool = True,
        flatten: bool = True,
    ) -> UIIncrement:
        t = self.target(rq)
        # The field values ride BOTH in the component's initialData and in the fragment state (Java
        # parity): the renderer seeds its state from the fragment, the initialData survives a
        # structure-cache hit that strips the component. Read it BEFORE stamping (which may drop it).
        state = None
        if isinstance(component, ServerSideComponent) and component.initial_data:
            component = self._with_page_seal(component, rq)
            # a nested data object's map is repeated flattened under the prefixed ids its fields
            # bind to (supplier-name…), as Java's FormViewSerializer does
            # — a class view's nested objects only: a definition-only page's state is what its
            # route seeded, sent as is (Java's SeededYamlPage)
            state = (
                nested_forms.flatten_state(dict(component.initial_data))
                if flatten
                else dict(component.initial_data)
            )
        component = self._stamp_or_strip_structure(component, rq)
        # A ComponentTreeSupplier view emits no SetWindowTitle command (Java parity — the tree is
        # the whole fragment; there is no Page to name the window from).
        commands = (
            [UICommand(target_component_id=t, type="SetWindowTitle", data=title)]
            if with_title_command
            else []
        )
        return UIIncrement.of(
            commands=commands,
            fragments=[UIFragment(target_component_id=t, component=component, state=state, data=data, action="Replace")],
        )

    @staticmethod
    def _stamp_or_strip_structure(component, rq: RunActionRq | None):
        """Structure ETag / template-ref (phase b of the client structure cache): stamp a routed
        component with a stable hash of its structure and, when the client echoed a still-matching
        hash, omit the component so only state/data travel (the frontend merges them onto its
        cached structure). known_structure_hash is only ever sent on a route load, so an action
        re-render can never accidentally strip. Mirrors io.mateu StructureHashPostProcessor."""
        if not isinstance(component, ServerSideComponent):
            return component
        h = ResponseHelpersMixin._structure_hash(component)
        known = rq.known_structure_hash if rq else None
        # A @static_view is never omitted: the client caches its FULL response the first time it
        # sees it each session and then skips the round-trip entirely, so it must always receive
        # the component (carrying static_view=True) to learn that.
        if known and known == h and not component.static_view:
            return None
        return component.model_copy(update={"structure_hash": h})

    @staticmethod
    def _structure_hash(component: ServerSideComponent) -> str:
        # Normalize away the two per-request fields before hashing so the SAME structure always
        # hashes the same: the top-level id is a fresh value each request (an instance id, not
        # structure) and the hash slot must not feed itself. Nested/structural ids are kept. The
        # client only ever echoes the server's hash, so blanking id here is symmetric. sort_keys
        # gives a canonical order at every nesting level.
        # The page's seed (initial_data) is its STATE, not its structure — hashed, a page whose
        # values changed never got the state-only answer — and so is the random id of every nested
        # component that names none: both are dropped (mirrors Java StructureHashPostProcessor). The
        # fragment state already carries the seed, so a stripped component loses nothing.
        data = component.model_copy(
            update={"id": "", "structure_hash": None, "initial_data": None}
        ).model_dump(by_alias=True, mode="json")
        _without_instance_ids(data)
        canonical = json.dumps(data, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    def lookup_labels(self, cls, instance, supplier_host) -> dict | None:
        """Display labels for reference fields whose value is already set when the form renders:
        ``Searchable()`` fields ask their selector, ``Lookup()`` fields the view's
        :class:`LookupLabelSupplier` (falling back to a match among its ``options(field_name)``).
        They ride as ``<fieldId>-label`` entries in the fragment data — where the renderer's
        combo looks before showing the raw id (mirrors Java's LookupLabelSupplier)."""
        data: dict[str, Any] | None = None
        for f in view_fields(cls):
            # what the caller may not read has neither a value nor a label here, as in the state
            if not self.mapper._permitted(f) or camel_case(f.name) in yaml_hidden.get():
                continue
            value = getattr(instance, f.name, None)
            searchable = f.marker(Searchable)
            field_id = camel_case(f.name)
            if searchable is not None and searchable_selection.is_multi_valued(f.type):
                # the chips and the joined text of a multi-valued field, empty too
                ids = [v for v in value if v is not None] if isinstance(value, (list, tuple, set, frozenset)) else []
                selector = searchable.selector() if ids else None
                labels = searchable_selection.labels_of(field_id, ids, supplier_host, selector)
                data = data or {}
                data[field_id + searchable_selection.LABELS_SUFFIX] = labels
                data[field_id + searchable_selection.LABEL_SUFFIX] = ", ".join(labels.values())
                continue
            if value is None or held_values.said(self.mapper, value) in (None, ""):
                continue
            label = None
            if searchable is not None:
                selector = searchable.selector()
                if isinstance(selector, LookupLabelSupplier):
                    label = selector.label(field_id, value)
            elif f.has(Lookup):
                many = isinstance(value, (list, tuple, set))
                ids = list(value) if many else [value]
                options = []
                for one in ids:
                    one_label = None
                    if isinstance(supplier_host, LookupLabelSupplier):
                        one_label = supplier_host.label(field_id, one)
                    if one_label is None:
                        for o in self.mapper._supplied_options(supplier_host, field_id):
                            if o.value == str(one):
                                one_label = o.label
                                break
                    if one_label is None and not isinstance(supplier_host, LookupLabelSupplier):
                        one_label = str(one)  # no label supplier at all: the raw id (Java)
                    if one_label is not None:
                        options.append({"value": str(one), "label": one_label})
                if options:
                    data = data or {}
                    label = ", ".join(o["label"] for o in options)
                    # The combo's options page, pre-seeded with the current value(s) so it shows
                    # them without a first search (mirrors Java's LookupFieldDataWriter: the
                    # signature is the label for one id, "xxxx" for a collection).
                    data[field_id] = {
                        "searchSignature": "xxxx" if many else label,
                        "pageSize": 1,
                        "pageNumber": 0,
                        "totalElements": 1,
                        "content": options,
                    }
            if label is not None:
                data = data or {}
                data[field_id + "-label"] = label
        nested = self._nested_lookup_labels(instance, supplier_host)
        return {**(data or {}), **nested} if nested else data

    def _nested_lookup_labels(self, instance, supplier_host) -> dict[str, Any]:
        """The same for the ``Lookup()`` fields of the nested forms, by their whole ids: the object holding the field
        is asked first, then the view (as with their options). With nobody to name the value there is no data, and
        the control shows the id."""
        data: dict[str, Any] = {}
        for prefix, owner, f in nested_lookups.values(self.mapper, instance):
            value = getattr(owner, f.name, None)
            if value is None or held_values.said(self.mapper, value) in (None, ""):
                continue
            field_id = prefix + camel_case(f.name)
            many = isinstance(value, (list, tuple, set))
            options = []
            for one in list(value) if many else [value]:
                label = self._label_of(owner, camel_case(f.name), one)
                if label is None:
                    label = self._label_of(supplier_host, field_id, one)
                if label is not None:
                    options.append({"value": str(one), "label": label})
            if options:
                label = ", ".join(o["label"] for o in options)
                data[field_id] = {"searchSignature": "xxxx" if many else label, "pageSize": 1, "pageNumber": 0,
                                  "totalElements": 1, "content": options}
                data[field_id + "-label"] = label
        return data

    def _label_of(self, host, field_id: str, value) -> str | None:
        label = host.label(field_id, value) if isinstance(host, LookupLabelSupplier) else None
        if label is not None:
            return label
        return next((o.label for o in self.mapper._supplied_options(host, field_id) if o.value == str(value)), None)

    def navigate_after_create(self, route: str, rq: RunActionRq | None = None) -> UIIncrement:
        """The navigation a successful CREATE answers with: its "Saved" toast offers "Add another"
        (dispatching the crud's ``new``) — the create flow is where it belongs, not the view of an
        existing record (mirrors Java's PersistActionHandler.offersAddAnother)."""
        moved = self.navigate(route, None, rq)
        return moved.model_copy(update={"messages": [MessageDto(
            variant="success", position="middle", title="", text="Saved", duration=10000,
            undo_label="Add another", undo_action_id="new", undo_parameters={},
        )]})

    def navigate(self, route: str, success_text: str | None, rq: RunActionRq | None = None) -> UIIncrement:
        # A server-driven navigation LEAVES the form on purpose (after a save, a cancel): clear its
        # unsaved-changes flag first, as Java's crud does — without it Save itself asked "you have
        # unsaved changes, leave?" and a cancelled edit kept the whole app dirty.
        return UIIncrement.of(
            commands=[
                UICommand(target_component_id=self.target(rq), type="MarkAsClean", data=None),
                UICommand(target_component_id=self.target(rq), type="NavigateTo", data=route),
            ],
            messages=[]
            if success_text is None
            else [MessageDto(variant="success", position="middle", title="", text=success_text, duration=3000)],
        )

    @staticmethod
    def error(text: str) -> UIIncrement:
        return UIIncrement.of(
            messages=[MessageDto(variant="error", position="middle", title="", text=text, duration=5000)]
        )

    @staticmethod
    def search_text(rq: RunActionRq) -> str | None:
        v = rq.component_state.get("searchText")
        return v if isinstance(v, str) else None

    @staticmethod
    def cell_value(value):
        if value is None:
            return None
        if isinstance(value, datetime):
            from ..mapper._common import local_date_time_text

            return local_date_time_text(value)
        if isinstance(value, date):
            return value.isoformat()
        if isinstance(value, Enum):
            return value.name
        return value

    def bind_state(self, instance, state: dict[str, Any] | None, *, record: bool = False, creating: bool | None = None, fixed: dict[str, Any] | None = None, by: Any = None) -> None:
        """Binds the request's state to ``instance``: through ``page_scope.bind``, where what a page says
        its lists are about is decided. ``record``, ``fixed``: see there. ``creating``: it is what a save stores, a
        new record or one there is. ``by``: whose record it is, which offers the options of its fields."""
        from .. import held_values, page_scope

        saving = held_values.saving.set(record)
        new = held_values.creating.set(creating)
        chosen = held_values.chosen.set(False)
        offering = held_values.offering.set(((by,) if by is not None else (), ""))
        try:
            page_scope.bind(self._bind_state, self._hydrated, instance, state, record=record, fixed=fixed)
        finally:
            held_values.offering.reset(offering)
            held_values.chosen.reset(chosen)
            held_values.creating.reset(new)
            held_values.saving.reset(saving)

    def _bind_and_hydrate(self, instance, state: dict[str, Any], shut: frozenset = frozenset()) -> None:
        """The values and the hooks of an object NESTED in the one ``bind_state`` binds. ``shut``: what else
        the list it is in keeps from the caller."""
        self._bind_state(instance, state, shut)
        self._hydrated(instance)

    def under_parent(self, crud, record, rq: RunActionRq, stored: bool) -> None:
        """``record``, about to be saved, under the parent ``crud`` is a list of: what its page sealed, or
        its route says (``cust/:bookingId/orders``), whatever the record's form does."""
        from .. import page_scope, routed_tabs, scope_seals, subresources

        own = subresources.own_fields(type(crud))
        parent = {name: value for name, value in page_scope.address().items() if name in own}
        parent.update({camel_case(name): value for name, value in routed_tabs.scope_values_for(type(crud)).items()})
        parent.update(scope_seals.sealed(scope_seals.fixed_scope(self.mapper, type(crud), rq)))
        # the parent's id (``cust/:id/orders``) is never the record's own
        parent.pop(camel_case(record_id_field(type(record)) or ""), None)
        if parent:
            # the parent of one that has it already is not to be changed by opening it under another; a zero or
            # an empty text is one too, but in a record that is new
            put = frozenset(
                camel_case(f.name) for f in view_fields(type(record))
                if (value := getattr(record, f.name, None)) is None or (not stored and value in ("", 0))
            )
            self._bind_state(record, parent, put=put)

    @staticmethod
    def _hydrated(instance) -> None:
        # the view's own hooks, once its state is bound: hydrate() first (derive/load more data),
        # then on_hydrated() (Java's Hydratable.hydrate, then PostHydrationHandler.onHydrated)
        from mateu_ui.uidl.suppliers import Hydratable, PostHydrationHandler
        from .. import dev_specs

        if isinstance(instance, Hydratable):
            instance.hydrate()
        elif callable(getattr(type(instance), "hydrate", None)) and dev_specs.enabled():
            log.warning(
                "%s has a hydrate() method but does not inherit Hydratable: it is not called",
                type(instance).__qualname__,
            )
        if isinstance(instance, PostHydrationHandler):
            instance.on_hydrated()

    def _bind_state(
        self, instance, state: dict[str, Any], shut: frozenset = frozenset(), put: frozenset | None = None
    ) -> None:
        from .. import held_values, page_scope

        # what the server itself put in the state is written whatever a definition file says of it
        put = page_scope.put_in(instance) if put is None else put
        # a field a components.yaml business component hides or locks for the caller (the view's
        # own tree may draw it): never written from the wire
        from ..component_registry import without_locked
        from ..subresources import is_orchestrator, is_subresource

        state = without_locked(type(instance).__qualname__, state, self._locked_by_pieces(instance))
        state = row_editing.without_blank_rows(self.mapper, type(instance), state)
        chosen = held_values.chosen.get()
        hosts, path = held_values.offering.get()
        for f in view_fields(type(instance)):
            held_values.chosen.set(chosen or f.has(Lookup))
            held_values.offering.set(((*hosts, instance), f"{path}{camel_case(f.name)}-"))
            if (f.name.startswith("_") and nested_forms.is_nested_form_type(f.type)) or nested_forms.is_held(f):
                # a _private object (a service, a client) or a ClassVar/Final one the view holds is
                # never written from the wire (Y6)
                continue
            if is_orchestrator(f.type) or is_subresource(f) or getattr(f.type, "__mateu_ui__", None) is not None:
                # a list (or a routed view) the page embeds is an island: the page says what it is
                # about, and the island posts its own requests — nothing of it comes from the page's
                continue
            # Mass-assignment guard: a field hidden (EyesOnly) or locked (ReadOnlyUnless) for this
            # caller is never written from the wire — it keeps its server-side value.
            key = camel_case(f.name)
            if key in shut or not (
                action_guard.may_write(self.mapper, f, type(instance))
                or (key in put and action_guard.opened(self.mapper, f, type(instance)))
            ):
                continue
            if nested_forms.is_nested_form_field(f):
                # a nested data object: rebuilt from its nested map overlaid with the flattened
                # <field>-* keys its fields edit (Java's ReflectionInstanceFactory.unflatten),
                # into the object it already holds — its initializers survive
                held_one = getattr(instance, f.name, None)
                incoming, which = held_values.said_of(
                    self.mapper, f, held_one, state, key, nested_forms.nested_state_of(state, key)
                )
                if which == "only its id":
                    from mateu_ui.uidl import UserFacingException

                    raise UserFacingException(
                        f"{validation._label(f)} can't be changed by its id alone: what the form shows of it is of another one."
                    )
                if which == "half":
                    self._refuse_half(f)
                if which == "not found":
                    from mateu_ui.uidl import UserFacingException

                    raise UserFacingException(held_values.not_found(validation._label(f)))
                if which == "picked":
                    import copy as _copy

                    one, beside = incoming
                    one = _copy.copy(one)
                    held_values.chosen.set(True)
                    self._bind_and_hydrate(one, beside)
                    setattr(instance, f.name, one)
                    continue
                if which == "none":
                    setattr(instance, f.name, None)
                    continue
                if which == "another" and (another := held_values.made(f.type)) is not None:
                    self._bind_another(instance, f, held_one, another, incoming)
                    continue
                held_values.chosen.set(chosen)
                if incoming is not None:
                    if getattr(instance, f.name, None) is None and held_values.says_nothing(self.mapper, incoming, f.type):
                        continue  # the empty form of an object that is not there: it is still not there
                    missing = getattr(instance, f.name, None) is None
                    target = nested_forms.nested_value(instance, f)
                    if target is not None:
                        # bound into a COPY the instance then owns: the object it holds may be
                        # shared — a class-level default (``svc: Svc = SHARED``) is the same object
                        # in every request, so binding into it wrote one caller's values into every
                        # other caller's view (GA review 2, Y6). Each level copies its own.
                        import copy as _copy

                        try:
                            target = _copy.copy(target)
                            setattr(instance, f.name, target)
                        except Exception:  # noqa: BLE001 - an object that cannot be copied is not written
                            continue
                        self._bind_and_hydrate(target, incoming, held_values.fixed_in(type(target), missing, in_form=True))
                continue
            if key not in state:
                continue
            if isinstance(f.type, type) and issubclass(f.type, fluent.Component):
                # a component-holder field is structure, not data: the wire never writes it
                # (Java's HolderFieldChecker)
                continue
            if is_row_action_type(f.type):
                continue  # the server's buttons, never the client's
            row_type = ReflectionMapper.grid_row_type(f)
            if row_type is not None and isinstance(state[key], list):
                # Grid rows arrive as camelCase dicts — rebuild them as typed row objects. When a row
                # has a value the caller may not change (or read), or is of a subclass, each is laid over the one the server
                # has, so those values survive the save instead of falling back to the row type's
                # defaults (GA review 2, Y4: saving a note wiped every line's price).
                import copy as _copy

                held = getattr(instance, f.name, None)
                incoming_rows = [raw for raw in state[key] if isinstance(raw, dict)]
                stored = [self._as_row(row, row_type) for row in held] if isinstance(held, (list, tuple)) else []
                kept = (
                    held_values.keeps(self.mapper, row_type, stored)
                    or has_row_actions(row_type)
                    or any(held_values.of_other_class(row_type, row) for row in stored)
                )
                picks = held_values.picked_rows(self.mapper, f, row_type, incoming_rows, stored)
                rest = [raw for raw, pick in zip(incoming_rows, picks) if pick is None]
                told = iter(
                    held_values.rows_over(self.mapper, rest, stored, row_type, validation._label(f)) if kept else [None] * len(rest)
                )
                over = [pick if pick is not None else next(told) for pick in picks]
                new = held_values.shut_in(self.mapper, stored, row_type) if kept else frozenset()
                rows = []
                for raw, mine in zip(incoming_rows, over):
                    row = _copy.copy(mine) if mine is not None else row_type()
                    self._bind_and_hydrate(
                        row, raw, (frozenset() if mine is not None else new) | held_values.fixed_in(type(row), mine is None)
                    )
                    rows.append(row)
                setattr(instance, f.name, rows)
                continue
            raw = state[key]
            # a multilingual field read back from a listing row arrives as the text its cell showed
            from ..translations import locale_of

            raw = multilingual.from_cell(f, raw, locale_of(self.mapper))
            if isinstance(raw, multilingual.Texts):
                setattr(instance, f.name, dict(raw))
                continue
            if raw is None or (isinstance(raw, str) and raw.strip() == "" and f.type is not str):
                # A cleared input: the field is cleared too (Java's FieldValueConverter). Keeping
                # the initializer made the screen (empty) and the server disagree.
                setattr(instance, f.name, None)
                continue
            value = self.convert_value(raw, f.type, f.name)
            if value is not None:
                if isinstance(raw, (dict, list)):
                    now = getattr(instance, f.name, None)
                    if held_values.has_objects(now) or held_values.keeps(self.mapper, f.type, now):
                        value = held_values.laid(self.mapper, raw, f.type, now, validation._label(f), self._bind_and_hydrate)
                        if isinstance(value, list) and get_origin(f.type) in (tuple, set, frozenset):
                            value = get_origin(f.type)(value)
                setattr(instance, f.name, value)

    def _refuse_half(self, f):
        """Refuses to save what would be half of one object and half of another."""
        from mateu_ui.uidl import UserFacingException

        raise UserFacingException(f"{validation._label(f)} can't be changed here, because it has data that you can't see.")

    def _bind_another(self, instance, f, held, another, incoming) -> None:
        """Another object in the place of the one a field holds (held_values.said_of): whole, or the server's own when it
        has something this caller may not write; without one, a save is refused: it would be half of each."""
        from mateu_ui.uidl import UserFacingException

        from .. import held_values

        if held is not None and held_values.creating.get() is not None and held_values.keeps_from_them(self.mapper, f.type, held):
            self._refuse_half(f)
        if held_values.in_part(self.mapper, f, held, incoming):
            raise UserFacingException(f"{validation._label(f)} can't be changed with only part of its fields: send the whole object.")
        chosen = held_values.chosen.set(True)
        try:
            self._bind_and_hydrate(another, incoming)
        finally:
            held_values.chosen.reset(chosen)
        setattr(instance, f.name, another)

    @staticmethod
    def _as_row(row, row_type):
        """A stored row as an object of the list's class: one kept as a map says the same."""
        if not isinstance(row, dict):
            return row
        built = row_type()
        for f in view_fields(row_type):
            if f.name in row or camel_case(f.name) in row:
                setattr(built, f.name, row.get(f.name, row.get(camel_case(f.name))))
        return built

    def _locked_by_pieces(self, instance) -> dict[str, str]:
        """Field id → the business component locking it, for a view that draws its own tree:
        STRICT — every restricted business component of the app counts, whatever the view drew
        before (it may draw one only in some state). A YAML layout's are dropped earlier, in
        ``_guard_yaml_access``, by the same rule."""
        components = getattr(self, "components", None)
        if components is None or not callable(getattr(type(instance), "component", None)):
            return {}
        return components.app_wide_locked_by(self.mapper.authorized)

    @staticmethod
    def convert_value(raw, target, field: str = ""):
        try:
            if raw is None:
                return None
            if target is str:
                return raw if isinstance(raw, str) else str(raw)
            if target is bool:
                # a text-typed boolean ("false", from a restored URL or a Yes/No option) is not
                # truthy just because it is a non-empty string
                if isinstance(raw, str):
                    return raw.strip().lower() in ("true", "1", "yes", "on")
                return bool(raw)
            if target is int:
                return int(raw)
            if target is float:
                return float(raw)
            if target is Decimal:
                return Decimal(str(raw))
            if target is UUID:
                return raw if isinstance(raw, UUID) else UUID(str(raw))
            if target is date:
                return date.fromisoformat(raw)
            if target is datetime:
                return datetime.fromisoformat(raw)
            if target is time:
                return time.fromisoformat(raw)
            if isinstance(target, type) and issubclass(target, Enum):
                try:
                    return target[raw]
                except KeyError:
                    return target(raw)
            origin = get_origin(target)
            if origin in (list, set, frozenset, tuple) and isinstance(raw, (list, tuple)):
                # a collection of plain values: convert each element to the declared item type
                args = [a for a in get_args(target) if a is not Ellipsis]
                item = args[0] if args else None
                items = [
                    ResponseHelpersMixin.convert_value(v, item, field) if item is not None else v for v in raw
                ]
                items = [v for v in items if v is not None]
                return items if origin is list else origin(items)
            return raw
        except Exception as e:  # noqa: BLE001 - logged, not fatal
            # never the value (nor the exception's text, which quotes it): it may be personal data or a secret
            log.warning(
                "field %s: a %s could not be converted to %s, the field keeps its value (%s)",
                field or "?", type(raw).__name__, getattr(target, "__name__", target), type(e).__name__,
            )
            return None


_INSTANCE_ID = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")


def _without_instance_ids(node: Any) -> None:
    """Drops every UUID-valued ``id`` from the tree, in place."""
    if isinstance(node, dict):
        value = node.get("id")
        if isinstance(value, str) and _INSTANCE_ID.fullmatch(value):
            node["id"] = None
        for child in node.values():
            _without_instance_ids(child)
    elif isinstance(node, list):
        for child in node:
            _without_instance_ids(child)
