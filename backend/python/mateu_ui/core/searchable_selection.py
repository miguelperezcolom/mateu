"""The glue between a ``Searchable()`` field and the :class:`~mateu_ui.uidl.Selector` it opens (Java's
``SearchableSelection``): what the selector answers when a row is picked or, for a multi-valued field (a list,
set or tuple of ids), when rows are added.

The modal carries, in the selector's component state, whether the field is multi-valued, the ids it held when it
opened and their labels. On a pick the selector answers the merged value — current ids first, the new ones
appended, duplicates dropped — so the renderer just sets it."""

from __future__ import annotations

import logging
from typing import Any, get_args, get_origin

from mateu_ui.dtos import CustomEventRecord, UICommand

log = logging.getLogger("mateu.searchable")

FIELD = "_searchableField"
MULTI = "_searchableMulti"
VALUES = "_searchableValues"
LABELS = "_searchableLabels"
ADD_SELECTED = "select-selected"
LABELS_SUFFIX = "-labels"
LABEL_SUFFIX = "-label"
_COLLECTIONS = (list, set, tuple, frozenset)


def is_multi_valued(annotation: Any) -> bool:
    """Whether a field of that type holds several ids (``list[str]``, ``set[int] | None``…)."""
    if get_origin(annotation) in _COLLECTIONS or annotation in _COLLECTIONS:
        return True
    return any(is_multi_valued(a) for a in get_args(annotation) if a is not type(None))


def labels_of(field_id: str, ids: list, *suppliers: Any) -> dict[str, str]:
    """``{id → label}`` in the order of ``ids``, from the first supplier that knows one; else the id."""
    from mateu_ui.uidl import LookupLabelSupplier

    labels: dict[str, str] = {}
    def said(supplier: Any, one: Any) -> Any:
        try:
            return supplier.label(field_id, one)
        except Exception as e:  # noqa: BLE001 - an id nobody can name (a deleted record) shows as itself
            log.debug("no label for an id of field %s (%s)", field_id, type(e).__name__)
            return None

    for one in ids:
        label = next(
            (found for s in suppliers if isinstance(s, LookupLabelSupplier)
             and (found := said(s, one)) is not None), None)
        labels[str(one)] = str(one) if label is None else str(label)
    return labels


def _event(target: str, name: str, detail: Any = None) -> UICommand:
    return UICommand(target_component_id=target, type="DispatchEvent",
                     data=CustomEventRecord(event_name=name, detail=detail))


def commands(target: str, items: list, state: dict) -> list[UICommand]:
    """Sets the field's value and its label(s), and closes the modal. A single-valued field takes the first."""
    picked = [item for item in items if item is not None]
    field_id = str(state.get(FIELD) or state.get("_fieldId") or state.get("fieldId") or "")
    if not field_id:
        return [_event(target, "close-modal-requested")]  # nothing to write the pick to
    out: list[UICommand] = []
    if state.get(MULTI) in (True, "true"):
        held = state.get(VALUES)
        known = state.get(LABELS)
        labels = {str(k): str(v if v is not None else k) for k, v in known.items()} if isinstance(known, dict) else {}
        values: list = []
        seen: set[str] = set()
        for value in [*(held if isinstance(held, list) else []), *(item.id for item in picked)]:
            if value is not None and str(value) not in seen:
                seen.add(str(value))
                values.append(value)
        for item in picked:
            if item.id is not None:
                labels[str(item.id)] = str(item.label if item.label is not None else item.id)
        ordered = {str(v): labels.get(str(v), str(v)) for v in values}
        out = [
            _event(target, "value-changed", {"fieldId": field_id, "value": values}),
            _event(target, "data-changed", {"key": field_id + LABELS_SUFFIX, "value": ordered}),
            _event(target, "data-changed", {"key": field_id + LABEL_SUFFIX, "value": ", ".join(ordered.values())}),
        ]
    elif picked:
        out = [
            _event(target, "value-changed", {"fieldId": field_id, "value": picked[0].id}),
            _event(target, "data-changed", {"key": field_id + LABEL_SUFFIX, "value": picked[0].label}),
        ]
    else:
        return []
    out.append(_event(target, "close-modal-requested"))
    return out
