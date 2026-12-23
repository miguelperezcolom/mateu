"""A listing's summary band (``@summary`` on the row class, since 3.0.23) — Java's
``io.mateu.uidl.data.SummaryBands``, the same rule in every backend:

* one line per distinct value of ``by`` (as text, ``String.valueOf``), ordered case-insensitively;
  a blank ``by`` = one line with no label;
* one value per ``Aggregate()`` column in declaration order: label = the column label
  (``Label()``, else the field name humanized), value = sum/avg/min/max over the numeric values as
  a decimal, count of the non-None values as an integer;
* dataType = ``integer`` for a count, ``money`` for a ``Money()`` column, ``integer`` for an int
  field (``number`` for its average), else ``number``.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from mateu_ui.uidl import Aggregate, AggregateFunction, Label, Money
from mateu_ui.uidl.listing import ListingSummaryBand

from .naming import humanize
from .reflection import view_fields


def declared(row_type) -> tuple[str, Any] | None:
    """The ``(by, position)`` of the row class's ``@summary``, or None."""
    return getattr(row_type, "__mateu_summary__", None) if row_type is not None else None


def _aggregates(row_type) -> list:
    return [f for f in view_fields(row_type) if f.has(Aggregate)]


def _aggregate_over(rows: list, fields: list) -> dict:
    out: dict[str, Any] = {}
    for f in fields:
        function = f.marker(Aggregate).function
        values = [v for v in (_read(row, f.name) for row in rows) if v is not None]
        if function is AggregateFunction.count:
            out[f.name] = len(values)
            continue
        numbers = [
            float(v) for v in values if isinstance(v, (int, float, Decimal)) and not isinstance(v, bool)
        ]
        if not numbers:
            continue
        if function is AggregateFunction.sum:
            out[f.name] = sum(numbers)
        elif function is AggregateFunction.avg:
            out[f.name] = sum(numbers) / len(numbers)
        elif function is AggregateFunction.min:
            out[f.name] = min(numbers)
        elif function is AggregateFunction.max:
            out[f.name] = max(numbers)
    return out


def _read(row, name: str):
    if isinstance(row, dict):
        return row.get(name)
    return getattr(row, name, None)


def _data_type(f) -> str:
    function = f.marker(Aggregate).function
    if function is AggregateFunction.count:
        return "integer"
    if f.has(Money):
        return "money"
    t = f.type
    if t is int:
        return "number" if function is AggregateFunction.avg else "integer"
    return "number"


def _line(label: str | None, fields: list, values: dict) -> dict:
    out_values = []
    for f in fields:
        value: dict[str, Any] = {"label": f.marker(Label).value if f.has(Label) else humanize(f.name)}
        if values.get(f.name) is not None:
            value["value"] = values[f.name]
        value["dataType"] = _data_type(f)
        out_values.append(value)
    line: dict[str, Any] = {}
    if label is not None:
        line["label"] = label
    line["values"] = out_values
    return line


def from_rows(row_type, rows: list, text: Any = None) -> dict | None:
    """The band (wire dict) computed over ``rows`` — the whole filtered set of a crud, the returned
    rows of a custom listing — or None when the row class declares no ``@summary``."""
    spec = declared(row_type)
    if spec is None:
        return None
    from .sync_handler.search import group_value

    by = spec[0]
    fields = _aggregates(row_type)
    if not by:
        return {"lines": [_line(None, fields, _aggregate_over(rows, fields))]}
    groups: dict[str, list] = {}
    for row in rows:
        groups.setdefault((text or group_value)(_read(row, by)), []).append(row)
    return {
        "lines": [
            _line(key, fields, _aggregate_over(groups[key], fields))
            for key in sorted(groups, key=str.casefold)
        ]
    }


def to_wire(band: ListingSummaryBand) -> dict:
    """A band a listing computed itself (``ListingData(summary=...)``) as wire JSON."""
    lines = []
    for line in band.lines:
        values = []
        for v in line.values:
            out: dict[str, Any] = {"label": v.label}
            if v.value is not None:
                out["value"] = v.value
            if v.data_type:
                out["dataType"] = v.data_type
            if v.tone:
                out["tone"] = v.tone
            values.append(out)
        lines.append({**({"label": line.label} if line.label is not None else {}), "values": values})
    return {"lines": lines}
