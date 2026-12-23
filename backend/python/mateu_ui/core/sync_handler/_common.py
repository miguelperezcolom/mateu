"""Shared imports and helpers of :mod:`sync_handler` (split from the former sync_handler.py).

Handles a single POST /mateu/v3/sync/{route} call -> a UIIncrement. Port of C#'s SyncHandler.
"""

from __future__ import annotations

import base64
import logging
from contextvars import ContextVar
import hashlib
import inspect
import json
import os
import re
import urllib.error
import urllib.request
from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any, get_args, get_origin

from mateu_ui.dtos import (
    Action,
    Banner as BannerDto,
    ButtonMetadata,
    ClientSideComponent,
    CustomEventRecord,
    FormFieldMetadata,
    DialogMetadata,
    DrawerMetadata,
    HorizontalLayoutMetadata,
    Message as MessageDto,
    RestAction,
    RestDataSource,
    ServerSideComponent,
    TextMetadata,
    Trigger,
    UICommand,
    UIFragment,
    UIIncrement,
    VerticalLayoutMetadata,
)
from mateu_ui.uidl import (
    AppSupplier,
    DataManagement,
    GanttPage,
    Aggregate,
    ComponentTreeSupplier,
    AggregateFunction,
    CalendarPage,
    Creatable,
    DateRange,
    Deletable,
    Editable,
    Filterable,
    GlobalSearchSupplier,
    GroupBy,
    Label,
    ListingData,
    LookupLabelSupplier,
    Lookup,
    Message,
    Navigable,
    NotificationsSupplier,
    NumberRange,
    PageBanner,
    Pageable,
    Required,
    Searchable,
    SearchRequest,
    Selector,
    SortSpec,
    Step,
    FlowStep,
    TodoList,
    Version,
    Wizard,
)
from mateu_ui.uidl import components as fluent
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from .. import action_guard
from ..action_guard import MateuForbiddenException  # noqa: F401 - re-exported for adapters
from ..mapper import (
    ReflectionMapper,
    capability_class,
    crud_element_type,
    enum_set_element_type,
    is_enum,
    listing_types,
    set_current_audience,
)
from .. import capabilities
from ..naming import camel_case, humanize
from ..reflection import view_fields
from ..registry import MateuRegistry, normalize, type_name
from ..route_registry import RouteRegistry
from ..yaml_spec_loader import YamlSpecLoader


def _whole(value, default: int) -> int:
    """A page number or page size as the wire sent it: a number, a numeric text — and the default
    for anything else (absent, null, blank, ``"abc"``, a list, NaN, 0). A size that is not a number
    used to raise ``ValueError`` and the search answered an error; .NET and TypeScript answer the
    default page."""
    if isinstance(value, bool):
        return default
    try:
        number = int(value) if isinstance(value, (int, float)) else int(str(value).strip())
    except (TypeError, ValueError, OverflowError):
        return default
    return number or default


def _by_attr(name: str):
    """A sort key reading attribute ``name`` of each item (None-safe, mixed-type-safe)."""

    def key(item):
        return _sort_key(getattr(item, name, None))

    return key


def _sort_key(value):
    """None-safe, type-stable sort key: (is_none, coerced) so None sorts first and mixed
    numeric/string columns never raise a TypeError."""
    if value is None:
        return (0, 0.0, "")
    if isinstance(value, bool):
        return (1, float(value), "")
    if isinstance(value, (int, float)):
        return (1, float(value), "")
    return (1, 0.0, str(value).lower())


def version_field(entity_class):
    """The entity's ``Version()`` field (walks base classes via ``view_fields``); None when the
    entity declares none — every optimistic-locking step is then a no-op (mirrors Java's
    ``OptimisticLock.versionField``)."""
    return next((f for f in view_fields(entity_class) if f.has(Version)), None)


class ActionOrigin(BaseModel):
    """Where an action came from, as the client tells it: how it was set off (``click``,
    ``shortcut``, ``trigger``, ``event``, ``agent``, ``system``), the control that fired it and the
    field it belongs to (mirrors io.mateu.dtos.ActionOriginDto). Client data: informative, never an
    authorisation input. EXPERIMENTAL."""

    model_config = ConfigDict(populate_by_name=True, alias_generator=to_camel, extra="ignore")

    kind: str | None = None
    control_id: str | None = None
    field_id: str | None = None

    _KNOWN = ("click", "shortcut", "trigger", "event", "agent", "system")

    @property
    def trigger(self) -> str:
        """The kind, normalised; anything not known (or nothing) is ``unknown``."""
        kind = (self.kind or "").strip().lower()
        return kind if kind in self._KNOWN else "unknown"


class RunActionRq(BaseModel):
    """Inbound request (mirrors io.mateu.dtos.RunActionRqDto / the C# RunActionRqDto)."""

    model_config = ConfigDict(populate_by_name=True, alias_generator=to_camel, extra="ignore")

    component_state: dict[str, Any] = Field(default_factory=dict)
    app_state: dict[str, Any] = Field(default_factory=dict)
    parameters: dict[str, Any] = Field(default_factory=dict)
    initiator_component_id: str | None = None
    consumed_route: str | None = None
    action_id: str | None = None
    route: str | None = None
    server_side_type: str | None = None
    server_side_component_route: str | None = None
    #: The structure hash (ETag) the client already holds for this route (phase b of the client
    #: structure cache). When it matches the hash of the structure the server would send, the
    #: server omits the component and replies with only state/data. None = full structure
    #: (mirrors io.mateu.dtos.RunActionRqDto.knownStructureHash).
    known_structure_hash: str | None = None
    #: Set (``NONE``/``COMPACT``/``PAGE``) when the request comes from a micro frontend EMBEDDED in
    #: another page: the answer carries no window commands (mirrors RunActionRqDto.embeddedChrome).
    embedded_chrome: str | None = None
    #: Where the request came from (mirrors RunActionRqDto.origin); None for older clients.
    origin: ActionOrigin | None = None

    def embedded(self) -> bool:
        """Whether the request comes from an embedded micro frontend."""
        return bool(self.embedded_chrome and self.embedded_chrome.strip())

    def selected_rows(self, field: str, row_type: type | None = None) -> list:
        """The rows selected in the grid ``field`` (Java's ``HttpRequest.getSelectedRows``). A
        nested form's action reads its OWN grid's selection by the grid's own name: under the
        level's path first (``conditions-prices-rates_selected_items``), then the bare name. With
        ``row_type`` each row is rebuilt as that class (its fields named like the row's keys)."""
        from .. import action_guard, nested_forms, page_scope

        raw = nested_forms.selected_rows_state(self.component_state or {}, field)
        rows = [r for r in raw if isinstance(r, dict)] if isinstance(raw, list) else []
        if row_type is None:
            return rows
        from ..naming import camel_case
        from ..reflection import view_fields

        asked = page_scope.current()
        out = []
        for raw_row in rows:
            row = row_type()
            for f in view_fields(row_type):
                key = camel_case(f.name)
                # what the caller may not change is not theirs to say of a selected row either
                if key in raw_row and (asked is None or action_guard.may_write(asked.mapper, f, row_type)):
                    setattr(row, f.name, raw_row[key])
            out.append(row)
        return out


# The event the edit_in_drawer drawer emits on save: the listing refreshes by re-running its
# search (mirrors Java's Crud.SAVED_IN_DRAWER_EVENT).
SAVED_IN_DRAWER_EVENT = "mateu-crud:saved-in-drawer"

# The state key of a create/edit drawer's form naming the component the drawer was opened from
# (the listing): the save's refresh runs THERE, with the listing's own state and filters.
DRAWER_HOST_KEY = "_drawerHost"

log = logging.getLogger("mateu.sync")

#: The routes.yaml entry matched for the request in flight. Per REQUEST, so it lives in a
#: ContextVar rather than on the (shared, singleton) handler: two concurrent requests must never
#: read each other's route seed.
_route_seed: ContextVar[Any] = ContextVar("mateu_route_seed", default=None)
