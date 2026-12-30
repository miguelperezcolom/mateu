"""Searching: selectors, lookups, listing and crud search, filters, aggregates and grouping (Java's SearchActionHandler / FilterStateAssembler / CrudStore.find)."""

from __future__ import annotations

from mateu_ui.core import observability
from dataclasses import replace
from datetime import (
    date,
    datetime,
)
from decimal import Decimal
from enum import Enum
from typing import Any

from mateu_ui.dtos import (
    ClientSideComponent,
    CustomEventRecord,
    DialogMetadata,
    UICommand,
    UIFragment,
    UIIncrement,
)
from mateu_ui.uidl.page_size import declared_page_size
from mateu_ui.uidl import (
    Aggregate,
    AggregateFunction,
    DateRange,
    GroupBy,
    Label,
    ListingData,
    NumberRange,
    Pageable,
    Required,
    Searchable,
    SortSpec,
)

from ..mapper import (
    enum_set_element_type,
    is_enum,
    listing_types,
    ReflectionMapper,
)
from ..naming import (
    camel_case,
    humanize,
)
from mateu_ui.uidl import GroupActionVisibility

from ..reflection import methods_with, view_fields
from .. import action_guard, held_values, id_set_filter, multilingual, nested_lookups, searchable_selection
from .. import summary_bands
from mateu_ui.uidl.markers import Multilingual
from mateu_ui.uidl.placement import Lookup
from ..validation import editable, row_violations, violations
from ..mapper.crud_modes import hidden_in_current_form
from ..awaiting import awaited
from mateu_ui.uidl import LookupLabelSupplier, ValidationSupplier
from ._base import MixinBase
from .record_not_found import RecordNotFound
from ._common import (
    _whole,
    _sort_key,
    RunActionRq,
)


class SearchHandlerMixin(MixinBase):
    def _nested_field(self, form, rq: RunActionRq, field_id: str, marker: type, only=None) -> nested_lookups.Found:
        """The field ``field_id`` names in one of ``form``'s nested forms; refused when it is not drawn."""
        found = nested_lookups.find(self.mapper, form, field_id, marker, only)
        if found is None:
            action_guard.no_such_action(type(form), rq.action_id)
        return found

    def field_code_search(self, host_type, rq: RunActionRq, form=None, only=None) -> UIIncrement:
        """Opens a ``Searchable()`` field's selector dialog: the selector Listing (with its Select
        column, own actions and OnLoad search) rides as the content of a Dialog emitted as an Add
        fragment; the host field id travels in the selector's initial data so the row pick can
        address it back (mirrors Java's CodeSearchFieldActionRunner)."""
        field_id = (rq.action_id or "")[len("codesearch-"):]
        selector_type: Any = None
        multi = False
        named = None
        if "-" in field_id:
            holder = form if form is not None else host_type()
            nested = self._nested_field(holder, rq, field_id, Searchable, only)
            selector_type = nested.field.marker(Searchable).selector
            multi = searchable_selection.is_multi_valued(nested.field.type)
            named = nested.owner if isinstance(nested.owner, LookupLabelSupplier) else None
        for f in view_fields(host_type):
            if camel_case(f.name) == field_id and f.has(Searchable):
                action_guard.ensure_field_visible(self.mapper, host_type, f)
                selector_type = f.marker(Searchable).selector
                multi = searchable_selection.is_multi_valued(f.type)
                break
        listing = listing_types(selector_type) if selector_type is not None else None
        if listing is None:
            return self.error(f"no selector found for field {field_id}")

        component = self.mapper.map_listing(selector_type, rq.consumed_route or "")
        initial: dict[str, Any] = {"_fieldId": field_id}
        if multi:
            # a pick ADDS to the ids the field holds: the selector opens with row selection and «Add selected»
            held = (rq.component_state or {}).get(field_id)
            ids = [v for v in held if v is not None] if isinstance(held, list) else []
            # the view model labels its own ids when it can, else the selector (Java's SearchableValues)
            if named is None and issubclass(host_type, LookupLabelSupplier):
                named = form if form is not None else host_type()
            initial.update({
                "fieldId": field_id,
                searchable_selection.FIELD: field_id,
                searchable_selection.MULTI: True,
                searchable_selection.VALUES: ids,
                searchable_selection.LABELS: searchable_selection.labels_of(field_id, ids, named, selector_type()),
            })
            component = self.mapper.with_add_selected(component)
        component.initial_data = initial
        dialog = ClientSideComponent(
            metadata=DialogMetadata(content=component), children=[],
        )
        return UIIncrement.of(
            fragments=[
                UIFragment(
                    target_component_id=self.target(rq),
                    component=dialog,
                    action="Add",
                )
            ]
        )

    def selector_row_selected(self, view, row_type, rq: RunActionRq) -> UIIncrement:
        """A selector dialog's row pick: rebuilds the clicked row, asks the Selector for the
        (id, label) pair and writes it back into the host field via the event bus —
        value-changed sets the value, data-changed the display label, close-modal-requested
        dismisses the dialog (mirrors Java's Listing.handleActionOnRow("select")). A multi-valued
        field ADDS the row to the ids it holds (``searchable_selection``)."""
        raw = (rq.parameters or {}).get("_clickedRow")
        if not isinstance(raw, dict):
            return self.error("action-on-row-select requires a _clickedRow parameter")
        row = row_type()
        self.bind_state(row, raw, record=True)
        return UIIncrement(commands=searchable_selection.commands(
            self.target(rq), [view.selected(row)], rq.component_state or {}))

    def selector_rows_added(self, view, row_type, rq: RunActionRq) -> UIIncrement:
        """«Add selected» of a multi-valued field's selector: every checked row."""
        checked = (rq.parameters or {}).get("crud_selected_items") or (rq.component_state or {}).get(
            "crud_selected_items")
        rows = []
        for raw in checked if isinstance(checked, list) else []:
            if isinstance(raw, dict):
                row = row_type()
                self.bind_state(row, raw, record=True)
                rows.append(row)
        return UIIncrement(commands=searchable_selection.commands(
            self.target(rq), view.selected_items(rows), rq.component_state or {}))

    def listing_search(self, view, rq: RunActionRq) -> UIIncrement:
        """A capability Listing's search: builds the :class:`SearchRequest` — free text only
        when the listing is Searchable, and when it is Filterable the TYPED filters hydrated
        from the component state (``<field>_from``/``<field>_to`` keys assemble into
        DateRange/NumberRange, value lists — or comma-joined strings after a URL restore —
        into enum sets, blank/unparseable bounds and stale constants dropped, mirroring Java's
        FilterStateAssembler) — calls ``search(request, http)`` and sorts + paginates the
        returned rows (unless the ListingData carries its own total: database pushdown, the
        rows are the already-paged window)."""
        filters_type, row_type = listing_types(type(view)) or (None, None)
        rq = with_declared_page_size(rq, view)
        rq = self.guarded_query(rq, row_type)
        request = self.build_search_request(view, filters_type, rq)
        found = self._invoke(view.search, request, rq)
        if request.ids and isinstance(found, ListingData):
            kept = id_set_filter.narrow(list(found.rows), request.ids, row_type)
            if len(kept) != len(found.rows):
                # one page of the requested rows (Java's IdSetFilter.narrow)
                found = replace(
                    found, rows=kept, total_elements=None if found.total_elements is None else len(kept))
                if found.total_elements is not None:
                    rq = rq.model_copy(update={"component_state": {**(rq.component_state or {}), "page": 0}})
                    request = replace(request, pageable=replace(request.pageable, page=0))
        elif request.ids:
            found = id_set_filter.narrow(list(found or []), request.ids, row_type)
        props = self.row_props(row_type) if row_type is not None else []
        supplied_groups = None
        if isinstance(found, ListingData):
            if found.groups is not None:
                supplied_groups = [
                    {
                        "value": g.value,
                        "count": g.count,
                        "aggregates": dict(g.aggregates or {}),
                        **({"hiddenActions": list(g.hidden_actions)} if g.hidden_actions else {}),
                    }
                    for g in found.groups
                ]
            if found.total_elements is not None:
                rows = _numbered(
                    [self._row_dict(item, props, view) for item in found.rows],
                    request.pageable.page, request.pageable.size,
                )
                crud_data: dict = {"page": {
                    "content": rows,
                    # the page the listing itself says it answers (Java's Page.pageSize), else
                    # the size asked for
                    "pageSize": found.page_size if found.page_size is not None else request.pageable.size,
                    "pageNumber": request.pageable.page,
                    "totalElements": found.total_elements,
                }}
                groups = supplied_groups if supplied_groups is not None else self._synthesized_groups(list(found.rows), props)
                if groups is not None:
                    crud_data["groups"] = self._apply_group_visibility(view, groups)
                self._attach_summary_band(crud_data, row_type, lambda: list(found.rows), found.summary)
                return UIIncrement.of(
                    fragments=[UIFragment(target_component_id=self.target(rq), data={"crud": crud_data}, action="Replace")]
                )
            items = list(found.rows)
        else:
            items = list(found or [])
        increment = self._page_rows(items, props, rq, view)
        groups = supplied_groups if supplied_groups is not None else self._synthesized_groups(items, props)
        if groups is not None:
            data: Any = increment.fragments[0].data
            data["crud"]["groups"] = self._apply_group_visibility(view, groups)
        page_data: Any = increment.fragments[0].data
        self._attach_summary_band(
            page_data["crud"], row_type, lambda: items,
            found.summary if isinstance(found, ListingData) else None,
        )
        return increment

    def assemble_filters(self, filters_type, state: dict):
        filters = filters_type()

        def bound(key: str) -> str | None:
            raw = state.get(key)
            return str(raw) if raw is not None and str(raw).strip() != "" else None

        for f in view_fields(filters_type):
            key = camel_case(f.name)
            t = f.type
            if t is DateRange:
                lower = self._parse_date(bound(key + "_from"))
                upper = self._parse_date(bound(key + "_to"))
                if lower is not None or upper is not None:
                    setattr(filters, f.name, DateRange(from_=lower, to=upper))
            elif t is NumberRange:
                lower = self._parse_number(bound(key + "_from"))
                upper = self._parse_number(bound(key + "_to"))
                if lower is not None or upper is not None:
                    setattr(filters, f.name, NumberRange(from_=lower, to=upper))
            elif enum_set_element_type(t) is not None:
                if key not in state:
                    continue
                el: Any = enum_set_element_type(t)
                values = set()
                for v in self._multi_values(state[key]):
                    try:
                        values.add(el[v])
                    except KeyError:
                        continue  # stale constant after a URL restore — dropped, not fatal
                setattr(filters, f.name, values)
            elif key in state and state[key] is not None:
                value = self.convert_value(state[key], t, f.name)
                if value is not None:
                    setattr(filters, f.name, value)
        return filters

    @staticmethod
    def _parse_date(raw: str | None):
        if not raw:
            return None
        try:
            return date.fromisoformat(raw[:10])
        except ValueError:
            return None

    @staticmethod
    def _parse_number(raw: str | None):
        if not raw:
            return None
        try:
            return float(raw)
        except ValueError:
            return None

    def _page_rows(self, items: list, props, rq: RunActionRq, host=None) -> UIIncrement:
        """Sorts (Pageable.sort), paginates and serializes rows into the standard listing data
        fragment — shared by crud and declarative-listing searches."""
        state = rq.component_state or {}
        prop_by_camel = {**{p.name: p.name for p in props}, **{camel_case(p.name): p.name for p in props}}
        for spec in reversed(state.get("sort") or []):
            key = spec.get("fieldId") or spec.get("field") or ""
            # only a row field the caller may see: sorting by a hidden one leaks its order
            field = prop_by_camel.get(key)
            if not field:
                continue
            reverse = spec.get("direction", "ascending") == "descending"
            items.sort(key=self._by_attr(field), reverse=reverse)
        total = len(items)
        page = _whole(state.get("page"), 0)
        size = _whole(state.get("size"), 10)
        if size <= 0:
            size = total or 1
        window = items[page * size : page * size + size]
        rows = _numbered([self._row_dict(item, props, host) for item in window], page, size)
        data = {"crud": {"page": {"content": rows, "pageSize": size, "pageNumber": page, "totalElements": total}}}
        return UIIncrement.of(
            fragments=[UIFragment(target_component_id=self.target(rq), data=data, action="Replace")]
        )

    @staticmethod
    def _with_lookup_labels(row: dict, item, props, host) -> dict:
        """A listing row with its Lookup() fields' LABELS beside their ids (``<field>-label``): the
        column reads it (GridColumn.labelPath), so "t-3" is drawn "Platform", and the id stays the
        row's value. The label is the listing's (``label(field, id)``, a LookupLabelSupplier), as on
        a form; with none, nothing is added. (Java's DataMapper.withLookupLabels.)"""
        label_of = getattr(host, "label", None)
        if not callable(label_of):
            return row
        for p in props:
            value = getattr(item, p.name, None)
            if not p.has(Lookup) or value is None or value == "":
                continue
            field = camel_case(p.name)
            if isinstance(value, (list, tuple, set)):
                labels = [label_of(field, one) for one in value]
                label = ", ".join(str(x) for x in labels if x is not None)
            else:
                label = label_of(field, value)
            if label is not None:
                row[field + "-label"] = label
        return row

    def _row_dict(self, item, props, host=None) -> dict:
        """A row as a camelCase dict; a self-referential children list (tree layouts) recurses so
        every level of the hierarchy rides in the same payload. ``host`` (the listing): the
        labels of the row's Lookup() fields, beside their ids."""
        row: dict[str, Any] = {}
        for p in props:
            child_type = ReflectionMapper.grid_row_type(p)
            value = getattr(item, p.name, None)
            if child_type is not None:
                child_props = self.row_props(child_type)
                row[camel_case(p.name)] = [self._row_dict(c, child_props) for c in (value or [])]
            elif p.has(Multilingual) and isinstance(value, dict):
                # a multilingual cell has room for one text: the UI's language, else the first written
                from ..translations import locale_of

                row[camel_case(p.name)] = multilingual.preferred(value, locale_of(self.mapper))
            else:
                # a nested object / list of them as the caller may read it (GA review 2, Y5)
                row[camel_case(p.name)] = self.cell_value(self.mapper.readable(_mapped_value(self.mapper, p, value)))
        return self._with_lookup_labels(row, item, props, host) if host is not None else row

    def guarded_query(self, rq: RunActionRq, row_type) -> RunActionRq:
        """The listing query of ``rq`` held to what the caller may ask (Java's ListingQueryGuard):
        a sort or filter key naming a row field the caller may not read is dropped (sorting or
        filtering by a hidden value leaks it), a page below zero is the first page, and a page
        size of 0 or less, or above the cap, is the cap: ``listing_max_page_size`` (``MATEU_LISTING_MAX_PAGE_SIZE``, 500)."""
        state = dict(rq.component_state or {})
        if row_type is not None:
            hidden = {
                key for p in view_fields(row_type) if not self.mapper._permitted(p)
                for key in (p.name, camel_case(p.name))
            }
        else:
            hidden = set()
        changed = False
        if row_type is not None:
            # a sort names a column or a PATH into the row (badge.code, what a search backed by a
            # database sorts by): either way through a field the caller may not read
            sort = state.get("sort")
            if isinstance(sort, list):
                kept = [
                    s for s in sort
                    if not (isinstance(s, dict) and self._names_what_the_caller_may_not_read(
                        row_type, str(s.get("fieldId") or s.get("field") or "")))
                ]
                if len(kept) != len(sort):
                    state["sort"], changed = kept, True
        if hidden:
            for key in list(state):
                base = key[:-5] if key.endswith(("_from")) else key[:-3] if key.endswith("_to") else key
                if key in hidden or base in hidden:
                    del state[key]
                    changed = True
        page = _as_int(state.get("page"))
        if page is not None and page < 0:
            state["page"], changed = 0, True
        size = _as_int(state.get("size"))
        cap = listing_max_page_size(self)
        # a size of 0 or less meant "every row" to a default fetch: it is the cap too (Java's
        # ListingQueryGuard, .NET's GuardedQuery)
        if size is not None and (size <= 0 or size > cap):
            state["size"], changed = cap, True
        return rq.model_copy(update={"component_state": state}) if changed else rq

    def _names_what_the_caller_may_not_read(self, row_type, path: str) -> bool:
        """Whether a sort field — a column or a path into the row — goes through or ends in a field
        the caller may not read (Java's ``ListingQueryGuard.namesWhatTheCallerMayNotRead``). A
        segment that names no field ends the walk: there is nothing known to refuse."""
        current = row_type
        for segment in path.split("."):
            if not isinstance(current, type):
                return False
            try:
                fields = view_fields(current)
            except Exception:  # noqa: BLE001 — a type that cannot be reflected names no field
                return False
            f = next((p for p in fields if segment in (p.name, camel_case(p.name))), None)
            if f is None:
                return False
            if not self.mapper._permitted(f):
                return True
            current = _walked_type(f.type)
        return False

    def row_props(self, row_type) -> list:
        """The fields of a listing row the CALLER may see — ONE filter for the row cells (tree
        children too), the sort and filter keys, the summaries and the exports: an ``EyesOnly``
        field the caller does not satisfy, or one the ``Audience`` projects out, is never a value
        of the row data (the column was already dropped; the value still travelled)."""
        return [p for p in view_fields(row_type) if self.mapper._permitted(p)]

    def crud_search(self, crud, element, rq: RunActionRq) -> UIIncrement:
        rq = with_declared_page_size(rq, crud)
        rq = self.guarded_query(rq, element)
        props = self.row_props(element)
        state = rq.component_state or {}
        spec = self._summary_spec(props)
        # The GroupBy() column is the implicit primary sort, so rows of the same group stay
        # contiguous in the listing (the user's own sort applies within groups; mirrors Java's
        # ListingSummarySpec.prependGroupSort).
        # the grid sends {fieldId, direction} (the Sort record's own shape is {field, …}): reading
        # only "field" dropped every sort a user clicked on a crud header
        user_sort = [
            {"field": s.get("field") or s.get("fieldId") or "", "direction": s.get("direction", "ascending")}
            for s in (state.get("sort") or []) if isinstance(s, dict)
        ]
        sort = self._prepend_group_sort(user_sort, spec)

        # Database pushdown: an overridden find runs search+filter+sort+paginate as one query
        # and returns the page with its real total — skip the in-memory pipeline entirely
        # (Aggregate()/GroupBy() summaries are still computed in memory over fetch, the analogue
        # of Java's default CrudRepository.summaries over findAll()).
        pageable = Pageable(
            page=_whole(state.get("page"), 0),
            size=_whole(state.get("size"), 10),
            sort=tuple(
                SortSpec(field=s.get("field", ""), descending=s.get("direction") == "descending")
                for s in sort
            ),
        )
        # a find declaring `criteria` gets the ranges / multi-selects TYPED and the equality values
        # without their keys (Java's FilterCriteriaBuilder); an older 3-parameter one, the raw state
        from .. import filter_criteria

        if filter_criteria.accepts_criteria(crud.find):
            criteria, example = filter_criteria.extract(element, state)
            found = awaited(crud.find(self.search_text(rq), example, pageable, criteria=criteria))
        else:
            found = awaited(crud.find(self.search_text(rq), state, pageable))
        if found is not None:
            content, total, ids = list(found.content), found.total_elements, id_set_filter.ids_of(state)
            kept = id_set_filter.narrow(content, ids, element)
            if len(kept) != len(content):
                content, total, pageable = kept, len(kept), replace(pageable, page=0)
            rows = _numbered(
                [self._row_dict(item, props, crud) for item in content], pageable.page, pageable.size
            )
            crud_data: dict[str, Any] = {"page": {
                "content": rows, "pageSize": pageable.size, "pageNumber": pageable.page,
                "totalElements": total,
            }}
            filtered: list = []

            def whole_filtered_set() -> list:
                if not filtered:
                    filtered.append(self._filtered_rows(crud, props, rq))
                return filtered[0]

            self._attach_summaries(crud_data, spec, whole_filtered_set)
            self._attach_summary_band(crud_data, element, whole_filtered_set)
            if "groups" in crud_data:
                crud_data["groups"] = self._apply_group_visibility(crud, crud_data["groups"])
            return UIIncrement.of(
                fragments=[UIFragment(target_component_id=self.target(rq), data={"crud": crud_data}, action="Replace")]
            )

        # filter
        items = self._filtered_rows(crud, props, rq)
        # sort — Pageable.sort is a list of {field, direction:'ascending'|'descending'}; the field
        # is the camelCased column, mapped back to the item attribute.
        prop_by_camel = {**{p.name: p.name for p in props}, **{camel_case(p.name): p.name for p in props}}
        for sort_spec in reversed(sort):
            # only a row field the caller may see: sorting by a hidden one leaks its order
            field = prop_by_camel.get(sort_spec.get("field", ""))
            if not field:
                continue
            reverse = sort_spec.get("direction", "ascending") == "descending"
            items.sort(key=self._by_attr(field), reverse=reverse)
        total = len(items)
        # paginate in memory
        page = _whole(state.get("page"), 0)
        size = _whole(state.get("size"), 10)
        if size <= 0:
            size = total or 1
        window = items[page * size : page * size + size]
        rows = _numbered([self._row_dict(item, props, crud) for item in window], page, size)
        crud_data = {
            "page": {
                "content": rows,
                "pageSize": size,
                "pageNumber": page,
                "totalElements": total,
            }
        }
        self._attach_summaries(crud_data, spec, lambda: items)
        self._attach_summary_band(crud_data, element, lambda: items)
        if "groups" in crud_data:
            crud_data["groups"] = self._apply_group_visibility(crud, crud_data["groups"])
        return UIIncrement.of(
            fragments=[UIFragment(target_component_id=self.target(rq), data={"crud": crud_data}, action="Replace")]
        )

    def _filtered_rows(self, crud, props, rq: RunActionRq) -> list:
        """fetch + the smart-search-bar filters: the WHOLE filtered result set the summaries
        aggregate over (not just the visible page)."""
        state = rq.component_state or {}
        found = [
            item
            for item in awaited(crud.fetch(self.search_text(rq)))
            if self._matches_filters(item, props, state)
        ]
        return id_set_filter.narrow(found, id_set_filter.ids_of(state))

    # ── Listing aggregates + row grouping (Aggregate()/GroupBy(), mirrors Java's
    # ListingSummarySpec + CrudRepository.summaries) ─────────────────────────────

    @staticmethod
    def _summary_spec(props):
        """What the row class asks to be summarized: the Aggregate() columns
        ``(camel_key, field_name, function)`` and the GroupBy() field, read once per request."""
        aggregates = [
            (camel_case(f.name), f.name, f.marker(Aggregate).function)
            for f in props
            if f.has(Aggregate)
        ]
        group_by = next((f.name for f in props if f.has(GroupBy)), None)
        return aggregates, group_by

    @staticmethod
    def _prepend_group_sort(sort: list, spec) -> list:
        """Prepends the group column to the sort (unless the user already sorts by it first),
        deduping any other occurrence of it."""
        _, group_by = spec
        if group_by is None:
            return sort
        group_key = camel_case(group_by)
        if sort and sort[0].get("field") == group_key:
            return sort
        return [{"field": group_key, "direction": "ascending"}] + [
            s for s in sort if s.get("field") != group_key
        ]

    def _attach_summaries(self, crud_data: dict, spec, filtered_rows) -> None:
        """Attaches the aggregation companion of the search next to the page: ``aggregates``
        carries the totals of every Aggregate() column over the WHOLE filtered result set (the
        listing's totals footer) and ``groups`` one summary per GroupBy() group — its value (as
        text), row count and per-group aggregates, sorted case-insensitively by value (mirrors
        Java's ListingData.aggregates/groups filled by CrudRepository.summaries)."""
        aggregates, group_by = spec
        if not aggregates and group_by is None:
            return
        rows = filtered_rows()
        crud_data["aggregates"] = self._aggregate_over(rows, aggregates)
        groups = []
        if group_by is not None:
            by_group: dict[str, list] = {}
            # Java keys groups by String.valueOf(value) — sorted case-insensitively.
            for item in sorted(rows, key=lambda it: self._group_text(getattr(it, group_by, None)).casefold()):
                by_group.setdefault(self._group_text(getattr(item, group_by, None)), []).append(item)
            groups = [
                {"value": value, "count": len(members), "aggregates": self._aggregate_over(members, aggregates)}
                for value, members in by_group.items()
            ]
        crud_data["groups"] = groups

    def _attach_summary_band(self, crud_data: dict, row_type, rows, supplied=None) -> None:
        """The summary band (``@summary`` on the row class, 3.0.23) next to the page: the one the
        listing returned itself, else computed over ``rows()`` — the WHOLE filtered set of a crud,
        the returned rows of a custom listing (Java's ``ListingData.withSynthesizedSummary`` /
        ``FilteredAutoCrud``). Absent when the row class declares none."""
        if supplied is not None:
            crud_data["summary"] = summary_bands.to_wire(supplied)
        elif summary_bands.declared(row_type) is not None and self._band_is_the_callers(row_type):
            crud_data["summary"] = summary_bands.from_rows(row_type, list(rows()), self._group_text)
        self._without_hidden_summaries(crud_data, row_type)

    def _unreadable(self, row_type) -> set[str]:
        """The names (as declared and camelCase) of the row fields the caller may not read."""
        if row_type is None:
            return set()
        return {
            key for p in view_fields(row_type) if not self.mapper._permitted(p)
            for key in (p.name, camel_case(p.name))
        }

    def _band_is_the_callers(self, row_type) -> bool:
        """Whether the ``@summary`` band may be sent whole: it totals every ``Aggregate()`` column,
        one line per value of its key — not when the caller may not read one of them."""
        hidden = self._unreadable(row_type)
        if not hidden:
            return True
        by = (summary_bands.declared(row_type) or ("",))[0]
        return by not in hidden and not any(
            f.name in hidden for f in view_fields(row_type) if f.has(Aggregate)
        )

    def _without_hidden_summaries(self, crud_data: dict, row_type) -> None:
        """Takes out of a listing's answer what it says ABOUT a column the caller may not read
        (Java's ``DataMapper.withoutHiddenSummaries``): that column's ``Aggregate()`` total, overall
        and per group, the groups keyed by its values, and the summary band keyed by it or totalling
        it. The rows leave the column out; its total, the search narrowed to one row, was that
        row's value. Every listing answer goes through here — a crud's computed summaries, the
        groups synthesized for a custom listing, the ones it computed itself."""
        hidden = self._unreadable(row_type)
        if not hidden:
            return
        if isinstance(crud_data.get("aggregates"), dict):
            crud_data["aggregates"] = {k: v for k, v in crud_data["aggregates"].items() if k not in hidden}
        if crud_data.get("groups"):
            group_by = next((f.name for f in view_fields(row_type) if f.has(GroupBy)), None)
            if group_by is not None and group_by in hidden:
                crud_data["groups"] = []
            else:
                crud_data["groups"] = [
                    {**g, "aggregates": {k: v for k, v in g["aggregates"].items() if k not in hidden}}
                    if isinstance(g, dict) and isinstance(g.get("aggregates"), dict) else g
                    for g in crud_data["groups"]
                ]
        if crud_data.get("summary") is not None and not self._band_is_the_callers(row_type):
            del crud_data["summary"]

    def _apply_group_visibility(self, view, groups: list[dict]) -> list[dict]:
        """A ``GroupActionVisibility`` listing is asked per group and per ``@group_action``; the
        ones answering False ride as the group's ``hiddenActions`` (Java's
        ``GroupActions.applyVisibility``)."""
        if not isinstance(view, GroupActionVisibility) or not groups:
            return groups
        methods = [name for name, _ in methods_with(type(view), "__mateu_group_action__")]
        if not methods:
            return groups
        out = []
        for group in groups:
            hidden = [
                camel_case(m) for m in methods if not view.group_action_visible(m, str(group.get("value")))
            ]
            out.append({**group, "hiddenActions": hidden} if hidden else group)
        return out

    def _group_text(self, value) -> str:
        """The text of a group's key, without what is inside it that is not for the caller to read."""
        return held_values.said(self.mapper, value, group_value) or group_value(None)

    def _synthesized_groups(self, items: list, props) -> list[dict] | None:
        """One summary per ``GroupBy()`` value, counted over the returned rows in order of
        appearance — for a custom listing that computed none (Java's
        ``ListingData.withSynthesizedGroups``)."""
        group_by = next((p.name for p in props if p.has(GroupBy)), None)
        if group_by is None or not items:
            return None
        counts: dict[str, int] = {}
        for item in items:
            key = self._group_text(getattr(item, group_by, None))
            counts[key] = counts.get(key, 0) + 1
        return [{"value": value, "count": count, "aggregates": {}} for value, count in counts.items()]

    @staticmethod
    def _aggregate_over(rows: list, aggregates: list) -> dict:
        """One aggregate per Aggregate() column over ``rows``: count counts non-None values;
        sum/avg/min/max run over the numeric values as floats (a column with no numeric values
        is omitted) — mirrors Java's CrudRepository.aggregateOver."""
        totals: dict[str, Any] = {}
        for key, name, function in aggregates:
            values = [v for v in (getattr(row, name, None) for row in rows) if v is not None]
            if function is AggregateFunction.count:
                totals[key] = len(values)
                continue
            numbers = [
                float(v) for v in values
                if isinstance(v, (int, float, Decimal)) and not isinstance(v, bool)
            ]
            if not numbers:
                continue
            if function is AggregateFunction.sum:
                totals[key] = sum(numbers)
            elif function is AggregateFunction.avg:
                totals[key] = sum(numbers) / len(numbers)
            elif function is AggregateFunction.min:
                totals[key] = min(numbers)
            elif function is AggregateFunction.max:
                totals[key] = max(numbers)
        return totals

    def _by_attr(self, name: str):
        """Rows in the order of an attribute, never in that of something in it the caller may not read."""
        return lambda item: _sort_key(held_values.said(self.mapper, value := getattr(item, name, None)) and value)

    def _matches_filters(self, item, props, state: dict) -> bool:
        """Applies the smart search bar's filter values (component state) over the fetched rows,
        mirroring the Java defaults: strings by case-insensitive containment, bools/numbers by
        equality, enums as IN over the multi-select values (a list, or comma-joined after a URL
        restore), and <field>_from/<field>_to range bounds for temporals and RangeFilter numerics.
        A filter counts as applied when its key is present and non-blank."""
        for p in props:
            key = camel_case(p.name)
            t = p.type
            value = getattr(item, p.name, None)
            if held_values.said(self.mapper, value) is None:
                value = None  # nobody finds out by a filter what they may not read

            if not SearchHandlerMixin._in_range(value, t, state.get(key + "_from"), state.get(key + "_to")):
                return False

            if key not in state:
                continue
            raw = state[key]
            if is_enum(t):
                wanted = SearchHandlerMixin._multi_values(raw)
                current = value.name if isinstance(value, Enum) else ("" if value is None else str(value))
                if wanted and current not in wanted:
                    return False
                continue
            if raw is None or (isinstance(raw, str) and raw.strip() == ""):
                continue
            if t is str:
                if str(raw).lower() not in ("" if value is None else str(value)).lower():
                    return False
            elif t is bool:
                wanted_bool = raw if isinstance(raw, bool) else str(raw).lower() == "true"
                if value is not wanted_bool:
                    return False
            elif t in (int, float, Decimal):
                try:
                    if value is None or float(value) != float(str(raw)):
                        return False
                except (TypeError, ValueError):
                    pass  # unparseable filter value: ignored rather than fatal
            elif str(value).lower() != str(raw).lower():
                return False
        return True

    @staticmethod
    def _in_range(value, t, from_, to) -> bool:
        """Range bounds compare at date granularity for temporals (the widget picks days) and as
        floats for numerics; blank/unparseable bounds are ignored rather than fatal."""

        def blank(bound) -> bool:
            return bound is None or (isinstance(bound, str) and bound.strip() == "")

        if blank(from_) and blank(to):
            return True
        if value is None:
            return False
        if t in (date, datetime):
            day = value.date() if isinstance(value, datetime) else value

            def parse(bound):
                try:
                    return date.fromisoformat(str(bound).strip()[:10])
                except ValueError:
                    return None

            lower = None if blank(from_) else parse(from_)
            upper = None if blank(to) else parse(to)
            if lower is not None and day < lower:
                return False
            if upper is not None and day > upper:
                return False
            return True
        if t in (int, float, Decimal):

            def parse_num(bound):
                try:
                    return float(str(bound).strip())
                except ValueError:
                    return None

            v = float(value)
            lower = None if blank(from_) else parse_num(from_)
            upper = None if blank(to) else parse_num(to)
            if lower is not None and v < lower:
                return False
            if upper is not None and v > upper:
                return False
        return True

    @staticmethod
    def _multi_values(raw) -> list[str]:
        # multi-select values arrive as a list from a live client, comma-joined after a URL restore
        if raw is None:
            return []
        if isinstance(raw, list):
            return [str(v) for v in raw if str(v) != ""]
        return [v.strip() for v in str(raw).split(",") if v.strip()]

    @staticmethod
    def get_or_new(crud, element, id_):
        # an offline pack draws its record templates for an EMPTY record (no store read): no value
        # of a real record ever reaches a template
        from .. import offline

        if id_ is not None and offline.is_template(id_):
            template = element()
            try:
                setattr(template, "id", offline.TEMPLATE_ID)
            except Exception:  # noqa: BLE001 - a record with no settable id
                pass
            return template
        from .. import page_scope

        if id_ is None:
            return page_scope.blank(element())
        found = awaited(crud.get(id_))
        if found is None:
            raise RecordNotFound(id_)
        return page_scope.drawn_record(found)

    @staticmethod
    def delete(crud, id_) -> str:
        awaited(crud.delete(id_))
        # the audit trail's "on what" (never the record's values)
        observability.record_id(id_)
        return "Deleted"

    @staticmethod
    def required_missing(entity, element, mapper=None) -> list[str]:
        """The labels of the required fields left empty — only the ones the user can edit
        (``validation.editable``: a locked one carries no constraint). A ``ValidationSupplier``'s own
        rules replace them, as on the client."""
        if isinstance(entity, ValidationSupplier):
            return []
        out = []
        for f in view_fields(element):
            if f.has(Required) and not hidden_in_current_form(f) and editable(mapper, element, f):
                v = getattr(entity, f.name, None)
                if v is None or (isinstance(v, str) and v.strip() == ""):
                    out.append(f.marker(Label).value if f.has(Label) else humanize(f.name))
        return out

    @staticmethod
    def constraint_violations(entity, element, mapper=None) -> list[str]:
        """``"<label>: <message>"`` for every Min/Max/Size/Pattern constraint the entity breaks —
        the server-side leg of the client-side validations (Required() is reported separately).
        A field the crud record form being checked does not render (``HiddenInCreate()`` on a
        create, ``HiddenInEditor()`` on an edit) is skipped: the client sent no validation for
        it (Java's ServerConstraintCheck → PageFormBuilder.rendersAsInput), and so is one the user
        cannot edit (``validation.editable`` — Java's PageFormBuilder.isEditable). None of a
        ``ValidationSupplier``."""
        if isinstance(entity, ValidationSupplier):
            return []
        fields = [
            f for f in view_fields(element)
            if not hidden_in_current_form(f) and editable(mapper, element, f)
        ]
        return [
            f"{label}: {message}"
            for label, message in violations(entity, element, fields)
            if message != "Cannot be empty"
        ] + [
            # the rows of the grids edited in place are this form's input too
            broken for f in fields if mapper is not None
            for broken in row_violations(mapper, f, getattr(entity, f.name, None))
        ]


def group_value(value) -> str:
    """The text a ``GroupBy()`` group is keyed and labelled by — Java's ``String.valueOf``: an
    enum member is its NAME (``North``, never Python's ``Region.North``) unless its enum class
    writes its own ``__str__``, None is ``null`` and a bool ``true``/``false``. The row carries the
    same text, which is how the listing puts each row under its group."""
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, Enum):
        own = type(value).__dict__.get("__str__")
        if own is not None and getattr(own, "__qualname__", "").split(".")[-2:-1] == [type(value).__name__]:
            return str(value)
        return value.name
    if isinstance(value, datetime):
        return java_local_date_time(value)
    return str(value)


def java_local_date_time(value: datetime) -> str:
    """Java's ``LocalDateTime.toString``: ``2026-11-02T10:30`` — seconds only when not zero, the
    fraction only when there is one (milliseconds or microseconds, in groups of three)."""
    text = value.strftime("%Y-%m-%dT%H:%M")
    if value.second or value.microsecond:
        text += value.strftime(":%S")
        if value.microsecond:
            micros = value.microsecond
            text += f".{micros // 1000:03d}" if micros % 1000 == 0 else f".{micros:06d}"
    return text


def _numbered(rows: list[dict], page: int, size: int) -> list[dict]:
    """Stamps each row of a listing page with ``_rowNumber`` — its position in the WHOLE result
    (``page * size + i``), the id the grid tells rows apart by (``item-id-path="_rowNumber"``:
    selection, the active row, details). Java's ``DataMapper`` stamps every page it serves."""
    for i, row in enumerate(rows):
        row["_rowNumber"] = page * size + i
    return rows


def _mapped_value(mapper, p, value):
    """A row value as it travels: a ``Status(mappings)`` field becomes a status object (its type
    from the mapping, else the default; its message the value humanised), a ``MappedValue`` field
    the mapped text (else the default) — Java's StatusFieldMapper / MappedValueFieldMapper."""
    from mateu_ui.core.naming import humanize_constant
    from mateu_ui.uidl.markers import MappedValue, Status

    status = p.marker(Status)
    if status is not None:
        raw = value.value if hasattr(value, "value") and not isinstance(value, str) else value
        text = held_values.said(mapper, raw)
        if text is None:
            return None
        return {
            "type": str(status.mappings.get(text, status.default)),
            "message": humanize_constant(text),
            "value": text,
        }
    mapped = p.marker(MappedValue)
    if mapped is not None:
        raw = value.value if hasattr(value, "value") and not isinstance(value, str) else value
        return mapped.mappings.get(held_values.said(mapper, raw), mapped.default)
    return value


#: The rows one page of a listing may ask for, unless the handler says otherwise.
DEFAULT_MAX_PAGE_SIZE = 500


def listing_max_page_size(handler=None) -> int:
    """``add_mateu(listing_max_page_size=…)``, else ``MATEU_LISTING_MAX_PAGE_SIZE``, else 500."""
    import os

    configured = getattr(handler, "listing_max_page_size", None)
    if isinstance(configured, int) and configured > 0:
        return configured
    try:
        value = int(os.environ.get("MATEU_LISTING_MAX_PAGE_SIZE", ""))
        return value if value > 0 else DEFAULT_MAX_PAGE_SIZE
    except ValueError:
        return DEFAULT_MAX_PAGE_SIZE


def _walked_type(annotation):
    """The class a path goes on into: ``X | None`` and ``list[X]`` are X."""
    import types
    import typing

    for _ in range(4):
        origin = typing.get_origin(annotation)
        args = [a for a in typing.get_args(annotation) if a is not type(None)]
        if origin in (typing.Union, types.UnionType, typing.Annotated) and args:
            annotation = args[0]
        elif origin in (list, set, tuple, frozenset) and args:
            annotation = args[0]
        else:
            break
    return annotation


def _as_int(value):
    if isinstance(value, bool):
        return None
    try:
        return int(value) if isinstance(value, (int, float)) else int(str(value))
    except (TypeError, ValueError, OverflowError):  # NaN and infinity are no number of rows
        return None


def with_declared_page_size(rq: RunActionRq, listing) -> RunActionRq:
    """A search that asks no page size (``size`` absent, or 0 and below) gets the listing's
    DECLARED default (``@page_size`` / ``PageSizeSupplier``); the user's own size always wins
    (Java's SearchRequestBuilder.withDeclaredSize / SearchActionHandler)."""
    declared = declared_page_size(listing)
    if declared <= 0:
        return rq
    state = dict(rq.component_state or {})
    asked = _as_int(state.get("size"))
    if asked is not None and asked > 0:
        return rq
    state["size"] = declared
    return rq.model_copy(update={"component_state": state})
