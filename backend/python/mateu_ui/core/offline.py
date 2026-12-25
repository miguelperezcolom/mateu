"""Offline operation + sync — the server side (Java's ``io.mateu.core.infra.offline``; EXPERIMENTAL).

The four app-level actions of design/offline/protocol.md §2, answered in the first fragment's
``data``:

- ``_offline-manifest`` → ``_offline_manifest``: the datasets the caller may hold and the
  offline-capable routes;
- ``_offline-pack {route}`` → ``_offline_pack``: what a device needs to answer that route's screens
  itself (the listing and record pages as templates, the filters, the actions, the lookups);
- ``_offline-pull {dataset, cursor, limit}`` → ``_offline_pull``: one page of records, each as a
  listing row (fields the caller may not read never leave);
- ``_offline-push {dataset, change}`` → ``_offline_push``: one change made on a device, checked like
  an online save before the dataset's source applies it.

The RESOLVED manifest of an app merges, by dataset name and screen route, the later winning:
the decorated :class:`SyncSource` classes, the :class:`OfflineDatasetSupplier` classes and the
``@offline`` screens the app's menu reaches (the derived half), the app class's
``OfflineManifestSupplier.offline()``, and any ``type: Offline`` file under the specs directory
whose ``mount`` is the app's or blank (``specs/ui/offline.yaml``; the authored half, which wins).
With an authored manifest only its datasets plus the derived ones its screens name travel.

Logs carry dataset names, keys and counts only, never values.
"""

from __future__ import annotations


from mateu_ui.core.yaml_text import safe_load as _yaml_safe_load

import copy
import hashlib
import logging
import os
import re
import threading
import types
import uuid
from dataclasses import dataclass, field, replace
from datetime import date, datetime, time
from decimal import Decimal
from enum import Enum
from pathlib import Path
from typing import Any, Union, get_args, get_origin, get_type_hints

from mateu_ui.uidl.messages import UserFacingException
from mateu_ui.uidl.offline import (
    Accepted,
    ChangeOp,
    ConflictPolicy,
    Conflict,
    OfflineDatasetDefinition,
    OfflineDatasetSupplier,
    OfflineManifest,
    OfflineManifestSupplier,
    OfflineScreen,
    Preload,
    PushOutcome,
    RecordChange,
    Rejected,
    SyncDirection,
    SyncPage,
    SyncSource,
)

log = logging.getLogger("mateu.offline")

PREFIX = "_offline-"
MANIFEST = PREFIX + "manifest"
PACK = PREFIX + "pack"
PULL = PREFIX + "pull"
PUSH = PREFIX + "push"
UPLOAD_TICKET = PREFIX + "upload-ticket"
ACTIONS = (MANIFEST, PACK, PULL, PUSH, UPLOAD_TICKET)
KEYS = {
    MANIFEST: "_offline_manifest",
    PACK: "_offline_pack",
    PULL: "_offline_pull",
    PUSH: "_offline_push",
    UPLOAD_TICKET: "_offline_upload_ticket",
}

#: The key of the template record a pack's view/edit templates are drawn for.
TEMPLATE_ID = "__mateu_offline_record__"
#: The text a change to a record that is no longer there is rejected with.
GONE = "This record no longer exists."
#: What a device is answered for a change of a record whose address is closed to its user.
NOT_ALLOWED = "You are not allowed to do this."
#: The text a create of a key that is already stored is rejected with.
EXISTS = "A record with this key already exists."
#: The text of a pack for a route that does not work offline.
NOT_OFFLINE = "This screen does not work offline."
#: The text of a validation refusal (Java's ServerConstraintCheck.TITLE).
VALIDATION_TITLE = "There are validation errors"
#: The error text when no store takes a file field's files (protocol.md §6).
FILES_NOT_AVAILABLE = "Files cannot be uploaded here."
#: The field error of a file field whose value is not a stored file.
FILE_NOT_UPLOADED = "This file has not been uploaded."

DEFAULT_LIMIT = 500
MAX_PAGE_SIZE_ENV = "MATEU_OFFLINE_MAX_PAGE_SIZE"

_WARNED: set[str] = set()
_WARN_LOCK = threading.Lock()
_SHORT = re.compile(r"(\d+)\s*([dhms])")
_ISO = re.compile(
    r"^P(?:(?P<w>\d+)W)?(?:(?P<d>\d+)D)?(?:T(?:(?P<h>\d+)H)?(?:(?P<m>\d+)M)?(?:(?P<s>\d+(?:\.\d+)?)S)?)?$"
)

#: Set while a pack draws its record templates: a crud asked for TEMPLATE_ID answers an empty record.
from contextvars import ContextVar  # noqa: E402

_template: ContextVar[bool] = ContextVar("mateu_offline_template", default=False)
#: The handler of the offline request in flight (CrudSyncSource binds values with it).
_handler: ContextVar[Any] = ContextVar("mateu_offline_handler", default=None)

#: Whether a record is closed to the caller of the pull in flight; None when none is.
_closed: ContextVar[Any] = ContextVar("mateu_offline_closed", default=None)
#: The changed fields the source in flight was given, and the same as the device sent them (:func:`_as_sent`).
_sent: ContextVar[tuple[dict, dict] | None] = ContextVar("mateu_offline_sent", default=None)


def is_offline_action(action_id: str | None) -> bool:
    """Whether ``action_id`` is one of the offline actions."""
    return action_id in ACTIONS


def is_template(id_) -> bool:
    """Whether ``id_`` is the template record of a pack's sub-request."""
    return _template.get() and str(id_) == TEMPLATE_ID


def warn_once(key: str, message: str, *args) -> None:
    with _WARN_LOCK:
        if key in _WARNED:
            return
        _WARNED.add(key)
    log.warning(message, *args)


def reset() -> None:
    """Forgets the one-time warnings (tests)."""
    with _WARN_LOCK:
        _WARNED.clear()


def seconds(keep_for: str | None) -> int | None:
    """A ``keep_for`` in seconds: ISO-8601 (``PT12H``, ``P7D``) or ``7d``/``12h``/``30m``/``45s``;
    None when blank or unreadable (no limit)."""
    if keep_for is None or not str(keep_for).strip():
        return None
    text = str(keep_for).strip()
    short = _SHORT.fullmatch(text.lower())
    if short:
        n = int(short.group(1))
        return {"d": 86400, "h": 3600, "m": 60, "s": 1}[short.group(2)] * n
    iso = _ISO.match(text.upper())
    if not iso or not any(iso.groupdict().values()):
        return None
    g = {k: float(v) if v else 0 for k, v in iso.groupdict().items()}
    return int(g["w"] * 604800 + g["d"] * 86400 + g["h"] * 3600 + g["m"] * 60 + g["s"])


def enum_of(enum_type, value):
    """An enum member by its wire spelling (``wifiOnly``) or its Java/Python name (``WIFI_ONLY``)."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, enum_type):
        return value
    wanted = str(value).replace("_", "").replace("-", "").lower()
    for member in enum_type:
        if member.name.replace("_", "").lower() == wanted or str(member.value).lower() == wanted:
            return member
    return None


def normalise(route: str | None) -> str:
    """``/x/y`` form: a leading slash, no trailing one; ``/`` for the root."""
    if route is None or not str(route).strip():
        return "/"
    trimmed = str(route).strip().rstrip("/")
    if not trimmed:
        return "/"
    return trimmed if trimmed.startswith("/") else "/" + trimmed


def _camel(name: str) -> str:
    from .naming import camel_case

    return camel_case(name)


def _fields(cls) -> list:
    if not isinstance(cls, type):
        return []
    from .reflection import view_fields

    try:
        return view_fields(cls)
    except Exception:  # noqa: BLE001 - a type that cannot be reflected has no fields here
        return []


def _field_named(cls, name: str):
    for f in _fields(cls):
        if f.name == name or _camel(f.name) == name:
            return f
    return None


def sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# ------------------------------------------------------------------------------------------ datasets


@dataclass(frozen=True)
class Dataset:
    """One dataset, with what Mateu derives from its record type."""

    definition: OfflineDatasetDefinition
    source: Any
    type_: Any
    key_field: str
    version_field: str | None
    can_create_offline: bool
    schema: str
    origin: str
    bound_crud: Any = None

    @property
    def name(self) -> str:
        return self.definition.name

    def pulls(self) -> bool:
        return self.definition.direction != SyncDirection.UP

    def pushes(self) -> bool:
        return self.definition.direction != SyncDirection.DOWN

    def may_be_held_by(self, mapper) -> bool:
        """Whether the caller may hold it: the source class's ``@eyes_only``, if any, admits them."""
        gate = getattr(type(self.source), "__mateu_eyes_only__", None)
        return gate is None or mapper.authorized(gate)


def _record_type(source):
    try:
        return source.type()
    except Exception:  # noqa: BLE001 - a source that names no type
        return None


def _version_field_of(type_) -> str | None:
    from mateu_ui.uidl import Version

    for f in _fields(type_):
        if f.has(Version):
            return f.name
    return None


def schema_of(type_) -> str:
    """A hash of the record type's field names and types: a device's copy of another shape resets."""
    if not isinstance(type_, type):
        return ""
    names = sorted(f"{f.name}:{getattr(f.type, '__name__', str(f.type))}" for f in _fields(type_))
    return sha256(",".join(names))


def put(out: dict, definition: OfflineDatasetDefinition, origin: str, bound_crud=None) -> None:
    """Adds ``definition`` (declared at ``origin``) to ``out``, replacing its name."""
    if definition is None or not definition.name or not str(definition.name).strip():
        return
    source = definition.source
    if source is None:
        return
    type_ = _record_type(source)
    key_field = definition.key.strip() if definition.key and definition.key.strip() else "id"
    key = _field_named(type_, key_field)
    key_type = key.type if key is not None else None
    can_create = definition.direction != SyncDirection.DOWN and key_type in (str, uuid.UUID)
    if definition.direction != SyncDirection.DOWN and not can_create:
        warn_once(
            "key:" + definition.name,
            "Offline dataset %s (%s) cannot create records offline: its key is not a UUID (a str or"
            " UUID field)",
            definition.name,
            origin,
        )
    out[definition.name] = Dataset(
        definition=definition,
        source=source,
        type_=type_,
        key_field=key_field,
        version_field=_version_field_of(type_),
        can_create_offline=can_create,
        schema=schema_of(type_),
        origin=origin,
        bound_crud=bound_crud,
    )


def _instance(cls):
    try:
        return cls()
    except Exception as e:  # noqa: BLE001 - a class that cannot be built declares nothing
        warn_once("new:" + cls.__qualname__, "Offline: %s could not be instantiated (%s)", cls.__qualname__, e)
        return None


def _source_of(handler, value, origin: str, name: str):
    """A manifest entry's ``source`` as ``(SyncSource, bound crud class | None)``: an instance, a
    SyncSource class, a Crud class (served by :class:`CrudSyncSource`), or the name of one of them
    (a registered class by full or decapitalised simple name, else an importable class)."""
    from mateu_ui.uidl import Crud

    if isinstance(value, SyncSource):
        return value, None
    if isinstance(value, str) and value.strip():
        wanted = value.strip()
        for cls in getattr(handler.registry, "classes", []):
            if not isinstance(cls, type):
                continue
            from .registry import type_name

            simple = cls.__name__[:1].lower() + cls.__name__[1:]
            if (issubclass(cls, SyncSource) or issubclass(cls, Crud)) and wanted in (
                type_name(cls), cls.__qualname__, simple,
            ):
                value = cls
                break
        else:
            value = handler.registry.authored_type(wanted)
    if isinstance(value, type) and issubclass(value, SyncSource):
        return _instance(value), None
    if isinstance(value, type) and issubclass(value, Crud):
        return CrudSyncSource(value), value
    warn_once(
        f"{origin}:{name}",
        "Offline dataset %s (%s): its source is no SyncSource nor Crud class: ignored",
        name,
        origin,
    )
    return None, None


def derived(handler) -> dict:
    """The derived half: every decorated :class:`SyncSource` class among the registered ones (in
    registration order), then the :class:`OfflineDatasetSupplier` classes' definitions."""
    out: dict = {}
    classes = [c for c in getattr(handler.registry, "classes", []) if isinstance(c, type)]
    for cls in classes:
        definition = getattr(cls, "__mateu_offline_dataset__", None)
        if (
            isinstance(definition, OfflineDatasetDefinition)
            and issubclass(cls, SyncSource)
        ):
            source = _instance(cls)
            if source is not None:
                put(out, replace(definition, source=source), f"@offline_dataset on {cls.__qualname__}")
    for cls in classes:
        if issubclass(cls, OfflineDatasetSupplier) and cls is not OfflineDatasetSupplier:
            supplier = _instance(cls)
            try:
                definitions = list(supplier.datasets() or []) if supplier is not None else []
            except Exception as e:  # noqa: BLE001 - logged, not fatal
                warn_once("supplier:" + cls.__qualname__, "%s.datasets() failed: %s", cls.__qualname__, e)
                definitions = []
            origin = f"{cls.__qualname__}.datasets()"
            for definition in definitions:
                source, crud = _source_of(handler, definition.source, origin, definition.name)
                if source is not None:
                    put(out, replace(definition, source=source), origin, crud)
    return out


# ------------------------------------------------------------------------------------------ routes


@dataclass(frozen=True)
class OfflineRoute:
    """An offline-capable route: the dataset it works on and the screen's class (None if unknown)."""

    route: str
    dataset: str
    screen: Any = None


def derived_routes(handler, app_cls, mount: str) -> list[OfflineRoute]:
    """The ``@offline`` screens the app reaches: its ``@menu_item`` entries (the entry's route, as
    the menu spells it: the view's own ``@ui`` route, else ``/<method>``), the app itself, and any
    registered ``@ui`` class under the app's mount."""
    from .reflection import methods_with, return_type
    from .registry import normalize

    found: dict[str, OfflineRoute] = {}
    if isinstance(app_cls, type):
        own = getattr(app_cls, "__mateu_offline__", None)
        if own and "__mateu_offline__" in app_cls.__dict__:
            found.setdefault("/", OfflineRoute("/", own, app_cls))
        for name, fn in methods_with(app_cls, "__mateu_menu_item__"):
            target = return_type(fn)
            dataset = getattr(target, "__mateu_offline__", None) if isinstance(target, type) else None
            if not dataset:
                continue
            ui = getattr(target, "__mateu_ui__", None)
            route = normalise("/" + normalize(ui) if ui is not None else "/" + name)
            found.setdefault(route, OfflineRoute(route, dataset, target))
    mount_path = normalise(mount)
    for cls in getattr(handler.registry, "classes", []):
        if not isinstance(cls, type) or cls is app_cls:
            continue
        dataset = cls.__dict__.get("__mateu_offline__")
        ui = cls.__dict__.get("__mateu_ui__")
        if not dataset or ui is None:
            continue
        route = normalise(ui)
        if mount_path == "/" or route.startswith(mount_path + "/"):
            relative = route if mount_path == "/" else route[len(mount_path):]
            found.setdefault(relative, OfflineRoute(relative, dataset, cls))
    return list(found.values())


# ------------------------------------------------------------------------------------------ manifest


@dataclass(frozen=True)
class Resolved:
    """An app's resolved manifest."""

    datasets: dict
    routes: list

    def route(self, route: str | None) -> OfflineRoute | None:
        wanted = normalise(route)
        for candidate in self.routes:
            if normalise(candidate.route) == wanted:
                return candidate
        return None


def specs_dir() -> Path:
    return Path(os.environ.get("MATEU_SPECS_DIR") or Path("specs") / "ui")


def offline_files(directory: Path | None = None) -> list[tuple[str, dict]]:
    """Every ``type: Offline`` file of the specs directory (``offline.yaml`` with no ``type`` too),
    as ``(relative path, parsed document)``, in path order."""
    import yaml

    root_dir = directory or specs_dir()
    out: list[tuple[str, dict]] = []
    if not root_dir.is_dir():
        return out
    for file in sorted(root_dir.rglob("*")):
        if file.suffix not in (".yaml", ".yml") or not file.is_file():
            continue
        relative = file.relative_to(root_dir).as_posix()
        try:
            text = file.read_text(encoding="utf-8")
        except OSError:
            continue
        if "Offline" not in text and relative not in ("offline.yaml", "offline.yml"):
            continue
        try:
            doc = _yaml_safe_load(text)
        except Exception as e:  # noqa: BLE001 - logged once, not fatal
            warn_once("yaml:" + relative, "Failed to read %s: %s", relative, e)
            continue
        if not isinstance(doc, dict):
            continue
        kind = doc.get("type")
        if kind == OfflineManifest.TYPE or (not kind and relative in ("offline.yaml", "offline.yml")):
            out.append((relative, doc))
    return out


def _strings(value) -> tuple:
    if isinstance(value, (list, tuple)):
        return tuple(str(v) for v in value)
    if isinstance(value, str) and value:
        return (value,)
    return ()


def manifest_of(doc: dict) -> OfflineManifest:
    """The manifest a parsed ``type: Offline`` document describes (keys = the record components;
    sources and covers stay names, resolved against the app)."""
    builder = OfflineManifest.builder().mount(str(doc.get("mount") or ""))
    for node in doc.get("datasets") or []:
        if not isinstance(node, dict):
            continue
        max_records = node.get("maxRecords")
        builder.dataset(
            OfflineDatasetDefinition(
                name=str(node.get("name") or ""),
                direction=enum_of(SyncDirection, node.get("direction")),
                source=node.get("source"),
                key=str(node.get("key") or ""),
                conflicts=enum_of(ConflictPolicy, node.get("conflicts")) or ConflictPolicy.ASK,
                keep_for=str(node.get("keepFor") or ""),
                refuse_stale=bool(node.get("refuseStale", False)),
                keep_after_push=bool(node.get("keepAfterPush", False)),
                wipe_on_sign_out=bool(node.get("wipeOnSignOut", False)),
                max_records=int(max_records) if isinstance(max_records, (int, float)) and max_records > 0 else 10000,
                file_fields=_strings(node.get("fileFields")),
                preload=enum_of(Preload, node.get("preload")) or Preload.ALWAYS,
                covers=_strings(node.get("covers")),
            )
        )
    for node in doc.get("screens") or []:
        if isinstance(node, dict):
            route, dataset = node.get("route"), node.get("dataset")
            if route is not None and dataset is not None:  # a screen naming neither is never served
                builder.screen(str(route), str(dataset))
    return builder.build()


def _supplied(app_cls) -> OfflineManifest | None:
    if not (isinstance(app_cls, type) and issubclass(app_cls, OfflineManifestSupplier)):
        return None
    try:
        return app_cls().offline()
    except Exception as e:  # noqa: BLE001 - logged, not fatal
        warn_once("app:" + app_cls.__qualname__, "%s.offline() failed: %s", app_cls.__qualname__, e)
        return None


def _resolve_covers(handler, covers) -> tuple:
    out = []
    for cover in covers or ():
        if isinstance(cover, type):
            out.append(cover)
        elif isinstance(cover, str) and cover.strip():
            found = next(
                (c for c in getattr(handler.registry, "classes", []) if isinstance(c, type)
                 and cover in (c.__qualname__, c.__name__, f"{c.__module__}.{c.__qualname__}")),
                None,
            ) or handler.registry.authored_type(cover)
            if found is None:
                warn_once("cover:" + cover, "Offline dataset covers %s, which is no class", cover)
            else:
                out.append(found)
    return tuple(out)


def app_mount(app_cls) -> str:
    """The app's mount: its ``@app(route)`` / ``@ui`` route."""
    if not isinstance(app_cls, type):
        return "/"
    return normalise(app_cls.__dict__.get("__mateu_app_route__") or app_cls.__dict__.get("__mateu_ui__") or "")


def resolve(handler, app_cls, mount: str | None = None) -> Resolved:
    """The resolved manifest of ``app_cls`` served at ``mount``; cached on the handler (dropped by
    dev mode's spec watcher and :func:`invalidate`)."""
    mount = normalise(mount if mount is not None else app_mount(app_cls))
    cache = handler.__dict__.setdefault("_offline_cache", {})
    key = (app_cls, mount)
    from . import dev_specs

    if not dev_specs.enabled() and key in cache:
        return cache[key]
    resolved = _resolve(handler, app_cls, mount)
    cache[key] = resolved
    return resolved


def invalidate(handler) -> None:
    handler.__dict__.pop("_offline_cache", None)


def _resolve(handler, app_cls, mount: str) -> Resolved:
    datasets = derived(handler)
    routes: dict[str, OfflineRoute] = {
        normalise(r.route): r for r in derived_routes(handler, app_cls, mount)
    }
    manifests: list[tuple[str, OfflineManifest]] = []
    supplied = _supplied(app_cls)
    if supplied is not None:
        manifests.append((f"{app_cls.__qualname__}.offline()", supplied))
    for path, doc in offline_files():
        manifest = manifest_of(doc)
        if not manifest.mount.strip() or normalise(manifest.mount) == mount:
            manifests.append((path, manifest))
    authored: set[str] = set()
    for origin, manifest in manifests:
        for definition in manifest.datasets:
            if not definition.name or not str(definition.name).strip():
                warn_once(origin + ":noname", "An offline dataset in %s has no name: ignored", origin)
                continue
            if definition.direction is None:
                warn_once(origin + ":" + definition.name, "Offline dataset %s (%s) has no direction: ignored",
                          definition.name, origin)
                continue
            source, crud = _source_of(handler, definition.source, origin, definition.name)
            if source is None:
                continue
            put(datasets, replace(definition, source=source, covers=_resolve_covers(handler, definition.covers)),
                origin, crud)
            authored.add(definition.name)
        for screen in manifest.screens:
            if not screen.route or not screen.dataset:
                continue
            route = normalise(screen.route)
            previous = routes.get(route)
            routes[route] = OfflineRoute(route, screen.dataset, previous.screen if previous else None)
    named = {r.dataset for r in routes.values()}
    out: dict = {}
    for dataset in datasets.values():
        if not manifests or dataset.name in authored or dataset.name in named:
            out[dataset.name] = dataset
    screens = []
    for r in routes.values():
        if r.dataset in out:
            screens.append(r)
        else:
            warn_once(
                "screen:" + r.route,
                "Offline screen %s names the dataset %s, which no producer declares: it is left out",
                r.route,
                r.dataset,
            )
    resolved = Resolved(out, screens)
    _check_coverage(resolved)
    return resolved


def lookups(type_, resolved: Resolved) -> dict:
    """Each field of ``type_`` whose options come from elsewhere → the dataset answering it on the
    device, or None: a ``Lookup()`` (covered by a pulled dataset that ``covers`` the field's type,
    or whose record type is the field's type) and a ``RestOptions(source=X)`` (the pulled dataset
    named X)."""
    from mateu_ui.uidl import Lookup, RestOptions

    out: dict = {}
    for f in _fields(type_):
        lookup = f.marker(Lookup)
        rest = f.marker(RestOptions)
        if lookup is None and (rest is None or not rest.source):
            continue
        covering = None
        for dataset in resolved.datasets.values():
            if not dataset.pulls():
                continue
            if lookup is not None and (
                f.type in dataset.definition.covers or (dataset.type_ is not None and dataset.type_ is f.type)
            ):
                covering = dataset.name
                break
            if lookup is None and rest is not None and dataset.name == rest.source:
                covering = dataset.name
                break
        out[f.name] = covering
    return out


def _check_coverage(resolved: Resolved) -> None:
    for r in resolved.routes:
        dataset = resolved.datasets.get(r.dataset)
        if dataset is None or dataset.type_ is None:
            continue
        for name, covering in lookups(dataset.type_, resolved).items():
            if covering is None:
                warn_once(
                    f"lookup:{r.route}:{name}",
                    "Offline screen %s: the options of %s (a lookup or a REST options source) come from"
                    " no offline dataset, so they are empty without connection. Declare their data as"
                    " a DOWN dataset that covers the lookup (or is named like the source).",
                    r.route,
                    name,
                )


def app_of(handler, type_):
    """The app class a request is aimed at: the type it resolved to when that is an app, else the
    registry's app."""
    if isinstance(type_, type) and "__mateu_app__" in type_.__dict__:
        return type_
    return getattr(handler.registry, "app_type", None) or type_


def any_held_by(handler, app_cls) -> bool:
    """Whether the app has a dataset the caller may hold (``AppMetadata.offline``)."""
    try:
        resolved = resolve(handler, app_cls)
    except Exception as e:  # noqa: BLE001 - a broken manifest never breaks the app shell
        warn_once("resolve", "Offline manifest could not be resolved: %s", e)
        return False
    return any(d.may_be_held_by(handler.mapper) for d in resolved.datasets.values())


# ------------------------------------------------------------------------------------------ crud source


class CrudSyncSource(SyncSource):
    """A :class:`SyncSource` over a ``Crud`` — zero code for the simple case (Java's
    ``CrudStoreSyncSource``):

    - **pull** answers the whole ``fetch(None)`` as one page the device REPLACES its copy with
      (``reset_required``), keyed by a hash of the content: a device whose cursor is that hash is
      answered "unchanged" with nothing. Fine for reference data up to a few thousand records.
    - **push** stores a create, lays an update's changed fields over the stored record (the fields
      the device could not write keep the stored values) and deletes — with the ``Version()`` check:
      a change made from an older version than the stored one answers a conflict.

    ``crud`` is the ``Crud`` subclass (or an instance of it)."""

    def __init__(self, crud, record_type: type | None = None):
        from .mapper._common import crud_element_type

        self._crud = crud
        crud_type = crud if isinstance(crud, type) else type(crud)
        self.record_type = record_type or crud_element_type(crud_type)

    def crud(self):
        """The crud it reads and writes (a fresh instance per call when built from the class)."""
        return self._crud() if isinstance(self._crud, type) else self._crud

    def pull(self, cursor, limit):
        records = _open_ones(self.crud().fetch(None) or [])
        digest = self._content_hash(records)
        if digest == cursor:
            return SyncPage.unchanged(cursor)
        return SyncPage.full(records, digest)

    def push(self, change: RecordChange):
        crud = self.crud()
        stored = crud.get(change.key) if change.key is not None else None
        version = _version_field_of(self.record_type)
        if change.op == ChangeOp.CREATE:
            own = _attr(change.record, "id")
            if stored is not None or (own not in (None, "", change.key) and crud.get(str(own)) is not None):
                return PushOutcome.rejected(EXISTS)
            crud.save(change.record)
            return PushOutcome.accepted(_attr(change.record, version), change.record)
        if change.op == ChangeOp.DELETE:
            if stored is None:
                return PushOutcome.accepted(None, None)  # already gone: the device's wish holds
            if _stale(stored, version, change.base_version):
                return PushOutcome.conflict(stored, _attr(stored, version))
            crud.delete(change.key)
            return PushOutcome.accepted(None, None)
        if stored is None:
            return PushOutcome.rejected(GONE)
        if _stale(stored, version, change.base_version):
            return PushOutcome.conflict(stored, _attr(stored, version))
        entity = copy.deepcopy(stored)
        try:
            _bind(entity, _as_sent(dict(change.changed_fields or {})), crud)
        except UserFacingException as refused:
            # as an online save says it: what came can't be laid over what is stored
            return PushOutcome.rejected(str(refused))
        if version is not None:
            current = _attr(stored, version)
            setattr(entity, version, (current if isinstance(current, int) else 0) + 1)
        crud.save(entity)
        return PushOutcome.accepted(_attr(entity, version) if version else None, entity)

    def _content_hash(self, records) -> str:
        # of what the caller is sent and nothing else: the cursor is theirs to look at
        handler = _handler.get()
        lines = []
        for record in records:
            row = row_of(handler, record) if handler is not None else vars(record)
            lines.append(repr(sorted(row.items(), key=lambda e: e[0])))
        return sha256("\n".join(lines))


def _attr(record, name):
    if record is None or name is None:
        return None
    if isinstance(record, dict):
        return record.get(name, record.get(_camel(name)))
    return getattr(record, name, None)


def _stale(stored, version, base_version) -> bool:
    if version is None or base_version is None:
        return False
    current = _attr(stored, version)
    if current is None:
        return False
    if isinstance(current, (int, float)) and isinstance(base_version, (int, float)) and not isinstance(base_version, bool):
        return int(current) > int(base_version)
    return str(current) != str(base_version)


def _as_sent(changed: dict) -> dict:
    """The changed fields as the device sent them, which is what a save lays over the stored record (its rows say
    which one each is); one that the application's source changed on its way here, as it left it."""
    given, sent = _sent.get() or ({}, {})
    out = {}
    for name, value in changed.items():
        if name in given and given[name] == value:
            out.update({k: v for k, v in sent.items() if k.split("-", 1)[0] == name})
        else:
            out[name] = value
    return out


def _bind(entity, values: dict, crud=None) -> None:
    """Writes ``values`` (wire keys) into ``entity``, a copy of the stored record, the way an online save binds."""
    if isinstance(entity, dict):
        entity.update(values)
        return
    handler = _handler.get()
    if handler is not None:
        handler.bind_state(entity, values, record=True, creating=False, by=crud)
        return
    for key, value in values.items():
        f = _field_named(type(entity), key)
        if f is not None:
            setattr(entity, f.name, value)


# ------------------------------------------------------------------------------------------ rows


def row_of(handler, record):
    """A record as a listing row: the fields the caller may read, keys sorted."""
    if record is None:
        return None
    if isinstance(record, dict):
        return {str(k): record[k] for k in sorted(record, key=str)}
    fields = _fields(type(record))
    if not fields:
        return {k: v for k, v in sorted(vars(record).items()) if not k.startswith("_")}
    row = {}
    for f in fields:
        if not handler.mapper._permitted(f):
            continue
        row[_camel(f.name)] = handler.cell_value(handler.mapper.readable(getattr(record, f.name, None)))
    return {k: row[k] for k in sorted(row)}


# ------------------------------------------------------------------------------------------ the actions


def answer(handler, type_, rq):
    """The answer to one of the four actions (raises MateuForbiddenException for a refusal)."""
    from mateu_ui.dtos import UIFragment, UIIncrement

    token = _handler.set(handler)
    try:
        app_cls = app_of(handler, type_)
        resolved = resolve(handler, app_cls)
        parameters = rq.parameters or {}
        action = rq.action_id
        if action == MANIFEST:
            value = manifest(handler, resolved)
        elif action == PULL:
            value = pull(handler, resolved, parameters)
        elif action == PUSH:
            value = push(handler, resolved, parameters)
        elif action == UPLOAD_TICKET:
            value = upload_ticket(handler, resolved, parameters)
        else:
            value = pack(handler, resolved, rq, parameters)
        data = {KEYS[action]: value}
        return UIIncrement.of(
            fragments=[UIFragment(target_component_id=rq.initiator_component_id or "", data=data, action="Replace")]
        )
    finally:
        _handler.reset(token)


def _refused(action: str, dataset, why: str):
    from .action_guard import MateuForbiddenException

    log.warning("Refused %s of offline dataset %s: %s", action, dataset, why)
    return MateuForbiddenException(f"{action}: {why}")


def _is_signed_in(handler) -> bool:
    provider = getattr(handler.mapper, "identity_provider", None)
    return provider is not None and provider() is not None


def _until_signed_in(action: str, dataset):
    """The device keeps the change as it is and asks its user to sign in."""
    from .action_guard import MateuForbiddenException

    log.info("%s of offline dataset %s waits for its user to sign in", action, dataset)
    refusal = MateuForbiddenException(f"{action}: not signed in")
    refusal.status = 401
    return refusal


def _dataset_for(handler, resolved: Resolved, parameters: dict) -> Dataset:
    name = parameters.get("dataset")
    dataset = resolved.datasets.get(str(name)) if name is not None else None
    if dataset is None or not dataset.may_be_held_by(handler.mapper):
        if dataset is not None and not _is_signed_in(handler):
            raise _until_signed_in("offline", dataset.name)
        # an unknown dataset and one the caller may not hold are answered alike
        raise _refused("offline", name, "no dataset the caller may hold")
    return dataset


def _estimate(dataset: Dataset):
    try:
        return dataset.source.estimate()
    except Exception:  # noqa: BLE001 - only a hint
        return None


def manifest(handler, resolved: Resolved) -> dict:
    datasets = []
    held = set()
    for dataset in resolved.datasets.values():
        if not dataset.may_be_held_by(handler.mapper):
            continue
        held.add(dataset.name)
        d = dataset.definition
        datasets.append({
            "name": dataset.name,
            "direction": d.direction.value,
            "key": dataset.key_field,
            "conflicts": (d.conflicts or ConflictPolicy.ASK).value,
            "preload": (d.preload or Preload.ALWAYS).value,
            "estimatedRecords": _estimate(dataset),
            "keepForSeconds": seconds(d.keep_for),
            "refuseStale": bool(d.refuse_stale),
            "keepAfterPush": bool(d.keep_after_push),
            "wipeOnSignOut": bool(d.wipe_on_sign_out),
            "maxRecords": d.max_records,
            "canCreateOffline": dataset.can_create_offline,
            "fileFields": list(d.file_fields or ()),
            "versionField": dataset.version_field,
            "schema": dataset.schema,
        })
    routes = [{"route": r.route, "dataset": r.dataset} for r in resolved.routes if r.dataset in held]
    answer: dict[str, Any] = {"datasets": datasets, "routes": routes}
    if len(held) < len(resolved.datasets) and not _is_signed_in(handler):
        # what the device holds of the ones left out waits for its user to sign in
        answer["signedOut"] = True
    return answer


def _max_page_size() -> int:
    try:
        value = int(float(os.environ.get(MAX_PAGE_SIZE_ENV, "") or 1000))
    except ValueError:
        value = 1000
    return max(1, value)


def _limit_of(value) -> int:
    try:
        limit = int(float(value)) if value is not None else DEFAULT_LIMIT
    except (TypeError, ValueError):
        limit = DEFAULT_LIMIT
    if limit <= 0:
        limit = DEFAULT_LIMIT
    return min(limit, _max_page_size())


_MARK = re.compile("~[0-9a-f]{12}~")
#: The cursor of a copy with nothing in it; another caller's own starts again from it.
_NOTHING = "~000000000000~"


def _says_who_holds_it(dataset) -> bool:
    return getattr(type(dataset.source), "__mateu_eyes_only__", None) is not None


def _is_open(handler, dataset) -> bool:
    """Whether one of the lists of a dataset is for the caller. When none is, the dataset is still offered, with
    nothing in it, so that a device that has changes to send shows them to whoever made them. One whose source says
    who may hold it, or that no list shows, goes by itself."""
    lists = [] if _says_who_holds_it(dataset) else _lists_of(handler, dataset)
    return not lists or any(map(handler.is_for_the_caller, lists))


def _lists_of(handler, dataset) -> list[type]:
    """The lists of a dataset, by name: those its offline screens show in any of the apps, and the one it is served
    from. Which app is asked for the dataset says nothing of them. One whose class is not for the caller says
    nothing, unless none is."""
    from mateu_ui.uidl import Crud

    from .action_guard import class_access_granted
    from .registry import type_name

    served = dataset.bound_crud or getattr(dataset.source, "_crud", None)
    if served is not None and not isinstance(served, type):
        served = type(served)
    classes = [c for c in getattr(handler.registry, "classes", []) if isinstance(c, type)]
    tied = {c for c in classes if c.__dict__.get("__mateu_offline__") == dataset.name}
    for app_cls in classes:
        if "__mateu_app__" not in app_cls.__dict__:
            continue
        mount = app_mount(app_cls)
        for r in resolve(handler, app_cls).routes:
            if r.dataset == dataset.name:
                tied.add(r.screen or _screen_at(handler, app_cls, mount, r.route))
    lists = {c for c in (*tied, served) if isinstance(c, type) and issubclass(c, Crud)}
    lists = {c for c in lists if handler.shown(c)} or lists  # nobody opens a record in one that is shown nowhere
    theirs = [c for c in lists if class_access_granted(handler.mapper, c)]
    return sorted(theirs or lists, key=type_name)


def _screen_at(handler, app_cls, mount: str, route: str):
    """The class of an offline screen that only a manifest names."""
    from .reflection import methods_with, return_type

    for name, fn in methods_with(app_cls, "__mateu_menu_item__"):
        if normalise("/" + name) == normalise(route):
            return return_type(fn)
    address = normalise(mount.rstrip("/") + normalise(route))
    match = handler.routes.match(address)
    return handler.registry.resolve(None, address) or handler.registry.authored_type(match.entry.view_model if match else None)


def _may_change(handler, list_type: type, key: str, op) -> bool:
    from .action_guard import MateuForbiddenException
    from .sync_handler.crud import _id_of, _real_id

    def id_found(id_: str):
        crud = list_type()
        return _id_of(crud, crud.get(id_))

    if not handler.is_for_the_caller(list_type):
        return False
    try:
        if op == ChangeOp.CREATE:
            handler.ensure_may_create(list_type, "")
        else:
            handler.ensure_record_reachable(list_type, "", key, edits=op == ChangeOp.UPDATE, real_id=_real_id(id_found))
        return True
    except MateuForbiddenException:
        return False


def _closed_records(handler, dataset):
    """The addresses closed to the caller among those of the dataset's records, and whether the one of a record
    (or of its key) is in every list of the dataset; None when one of them has nothing closed."""
    from .registry import type_name

    said: list[str] = []
    opened = []
    for list_type in [] if _says_who_holds_it(dataset) else _lists_of(handler, dataset):
        # the address for editing one, or for a new one, closes none of them
        addresses = [e for e in handler.closed_addresses_of(list_type)
                     if e.route.strip("/").split("/")[-1] not in ("edit", "new")]
        if not addresses:
            return None
        said += [type_name(list_type), *(e.route for e in addresses)]
        opened.append(handler.open_records_of(list_type, "", addresses))
    if not opened:
        return None

    def closed(record) -> bool:
        key = record if isinstance(record, str) else _attr(record, dataset.key_field)
        return key is None or not any(may_open(str(key)) for may_open in opened)

    return said, closed


def _open_ones(records, closed=None) -> list:
    closed = closed or _closed.get()
    return list(records) if closed is None else [r for r in records if r is not None and not closed(r)]


def pull(handler, resolved: Resolved, parameters: dict) -> dict:
    dataset = _dataset_for(handler, resolved, parameters)
    if not dataset.pulls():
        raise _refused(PULL, dataset.name, "the dataset is not pulled (UP)")
    cursor = parameters.get("cursor")
    cursor = None if cursor is None else str(cursor)
    if not _is_open(handler, dataset):
        # the copy goes, once; but not while its user is not signed in: who they are may give it back
        next_ = _NOTHING if _is_signed_in(handler) else cursor
        return {"upserts": [], "deletedKeys": [], "nextCursor": next_, "more": False,
                "resetRequired": cursor != next_, "versionField": dataset.version_field}
    closed = _closed_records(handler, dataset)
    # what is closed to the caller, in the cursor: when it changes, the device's copy is sent again, whole
    mark = f"~{sha256(chr(10).join(closed[0]))[:12]}~" if closed else ""
    sent = _MARK.match(cursor or "")
    again = (sent.group() if sent else "") != mark
    cursor = None if again or cursor is None else cursor[len(mark):] or None
    token = _closed.set(closed[1] if closed else None)
    try:
        page = dataset.source.pull(cursor, _limit_of(parameters.get("limit"))) or SyncPage.unchanged(cursor)
    finally:
        _closed.reset(token)
    upserts = list(page.upserts or [])
    deleted_keys = [str(k) for k in page.deleted_keys or []]
    if closed:
        upserts = _open_ones(upserts, closed[1])
        deleted_keys = [k for k in deleted_keys if not closed[1](k)]
    more = bool(page.more)
    cap = max(0, dataset.definition.max_records)
    if len(upserts) > cap:
        warn_once(
            "cap:" + dataset.name,
            "Offline dataset %s: its source answered %d records, more than its maxRecords (%d): the"
            " rest are not sent",
            dataset.name,
            len(upserts),
            cap,
        )
        upserts = upserts[:cap]
        more = False
    rows = [row_of(handler, r) for r in upserts if r is not None]
    log.info("Offline pull of %s: %d records, %d deleted, more=%s", dataset.name, len(rows),
             len(deleted_keys), more)
    return {
        "upserts": rows,
        "deletedKeys": deleted_keys,
        "nextCursor": mark + (page.next_cursor or "") if mark else page.next_cursor,
        "more": more,
        "resetRequired": again or bool(page.reset_required),
        "versionField": dataset.version_field,
    }


def _op_of(op) -> ChangeOp:
    from mateu_ui.uidl import UserFacingException

    if op is None:
        raise UserFacingException("The change says nothing of what it does.")
    found = enum_of(ChangeOp, str(op).strip())
    if found is None:
        raise UserFacingException(f"Unknown change: {op}")
    return found


def _made_at(value):
    if value is None:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def _crud_may(handler, crud_type):
    from .mapper.crud import _capable
    from .reflection import class_flag

    crud = crud_type()
    display = handler.mapper._crud_display(crud_type, crud)
    read_only = bool(class_flag(crud_type, "__mateu_read_only__", False))
    allowed = {
        ChangeOp.CREATE: not read_only and display.create.enabled() and _capable(crud, "can_create"),
        ChangeOp.UPDATE: not read_only and _capable(crud, "can_edit"),
        ChangeOp.DELETE: not read_only and display.delete.enabled() and _capable(crud, "can_delete"),
    }
    return allowed, crud


def _writable(handler, type_, values: dict, creating: bool) -> dict:
    """What the device may write of ``values``: the fields the caller could have written in the
    editor (not read-only, hidden or locked for them; Java's ClientWritableFields). A field of an
    object may come by its own name, ``<field>-<key>``."""
    from .action_guard import may_write
    from .mapper.crud_modes import without_hidden_inputs
    from .nested_forms import is_nested_form_field

    out = {}
    for key, value in without_hidden_inputs(type_, dict(values), creating).items():
        name, dash, inner = str(key).partition("-")
        f = _field_named(type_, name)
        if f is None or not may_write(handler.mapper, f, type_) or (dash and not (inner and is_nested_form_field(f))):
            continue
        out[_camel(f.name) + dash + inner] = value
    return out


def _changes(handler, type_, sent: dict, creating: bool) -> dict:
    """The changed fields a source is given: ``sent`` (:func:`_writable`) by the fields of the record, an object with
    what was said of it, and without what the caller may not write inside objects and rows."""
    from mateu_ui.uidl import Lookup

    from .nested_forms import nested_state_of

    out: dict = {}
    for key in sent:
        name = key.split("-", 1)[0]
        if name not in out:
            f = _field_named(type_, name)
            said = nested_state_of(sent, name)
            out[name] = copy.deepcopy(_inside(
                handler.mapper, f.type, sent.get(name) if said is None else said, creating, chosen=f.has(Lookup)))
    return out


def _inside(mapper, hint, value, creating: bool, row: bool = False, chosen: bool = False):
    """``value`` without what the caller may not write inside. ``row``: one of many, and whether it is new is for who
    has the others to say, so it loses only what neither a new one nor an old one takes. ``chosen``: an object
    picked among others comes whole."""
    from mateu_ui.uidl import Lookup

    from . import held_values
    from .mapper.crud_modes import fixed
    from .nested_forms import is_nested_form_type, nested_state_of

    if isinstance(value, list):
        inner = get_args(hint)
        return [_inside(mapper, inner[0] if inner else None, v, creating, True, chosen) for v in value]
    if not isinstance(value, dict):
        return value
    if get_origin(hint) is dict:
        return {k: _inside(mapper, get_args(hint)[1], v, creating, True, chosen) for k, v in value.items()}
    classes = [cls for cls in held_values._types_in(hint) if is_nested_form_type(cls)]
    if not classes:
        return value
    out: dict = {}
    shut: set = set()
    for cls in classes:
        for f in held_values.fields_of(cls):
            name = _camel(f.name)
            kept = not chosen and fixed(f, cls, creating) and (not row or creating or fixed(f, cls, True))
            if kept or not held_values.theirs(mapper, f, cls):
                shut.add(name)
                continue
            said = nested_state_of(value, name) if is_nested_form_type(f.type) else None
            if said is not None or name in value:
                out[name] = _inside(
                    mapper, f.type, value[name] if said is None else said, creating, row, chosen or f.has(Lookup))
    return {k: v for k, v in out.items() if k not in shut}


def _field_errors(handler, candidate, type_, creating: bool) -> dict:
    """field → first message of every constraint the record breaks (the server-side check of an
    online save; an inline nested field as ``parent-child``)."""
    from .mapper.crud_modes import crud_form_mode
    from .validation import _inline_nested, field_violations, validated_fields

    errors: dict = {}

    def walk(cls, instance, prefix: str, depth: int) -> None:
        for f in validated_fields(handler.mapper, cls):
            if _inline_nested(f):
                nested = getattr(instance, f.name, None)
                if nested is not None and depth < 8:
                    walk(type(nested), nested, prefix + _camel(f.name) + "-", depth + 1)
                continue
            problems = field_violations(f, getattr(instance, f.name, None))
            if problems:
                errors.setdefault(prefix + _camel(f.name), handler.mapper.T(problems[0]))

    with crud_form_mode("new" if creating else "edit"):
        walk(type_, candidate, "", 0)
    return errors


def _new(type_):
    try:
        return type_()
    except TypeError:
        return None


def push(handler, resolved: Resolved, parameters: dict) -> dict:
    from mateu_ui.uidl import UserFacingException

    from . import idempotency_keys

    dataset = _dataset_for(handler, resolved, parameters)
    if not dataset.pushes():
        raise _refused(PUSH, dataset.name, "the dataset takes no changes (DOWN)")
    change = parameters.get("change")
    if not isinstance(change, dict):
        raise UserFacingException("Which change?")
    op = _op_of(change.get("op"))
    key = change.get("key")
    if key is None or not str(key).strip():
        raise UserFacingException("The change names no record.")
    key = str(key)
    # one of its lists has to take the change
    lists = _lists_of(handler, dataset)
    taking = [c for c in lists if _crud_may(handler, c)[0][op]]
    if lists and not taking:
        raise _refused(PUSH, dataset.name, f"{op.value} not allowed by {lists[0].__name__}")
    if op == ChangeOp.CREATE and not dataset.can_create_offline:
        raise _refused(PUSH, dataset.name, "its key is not a UUID")
    creating = op == ChangeOp.CREATE
    # the address of the record is closed to the caller: this change alone is refused, the device keeps it and says so
    if taking and not _says_who_holds_it(dataset):
        taking = [c for c in taking if _may_change(handler, c, key, op)]
        if not taking and not _is_signed_in(handler):
            raise _until_signed_in(PUSH, dataset.name)
        if not taking:
            return {"result": "rejected", "message": NOT_ALLOWED, "fieldErrors": {}}
    posted_record = change.get("record")
    posted: dict = dict(posted_record) if isinstance(posted_record, dict) else {}
    changed_fields = change.get("changedFields")
    changed: dict | None = dict(changed_fields) if isinstance(changed_fields, dict) else None
    type_ = dataset.type_
    record: Any = None
    writable_changed: dict = {}
    sent: dict = {}
    # which record it is, the key says: neither it nor the record's id is ever one of the changes
    own = {dataset.key_field, _camel(dataset.key_field), "id"}
    if op != ChangeOp.DELETE:
        # a file field holds a stored file: never the device's own reference, which the server
        # cannot read (the device uploads it at sync time, protocol.md §6)
        not_uploaded = _not_uploaded(dataset.definition.file_fields, posted, changed)
        if not_uploaded:
            log.info("Offline push to %s refused: key %s, %d file field(s) not uploaded",
                     dataset.name, key, len(not_uploaded))
            return {"result": "rejected", "message": VALIDATION_TITLE, "fieldErrors": not_uploaded}
        if isinstance(type_, type) and not issubclass(type_, dict) and _new(type_) is not None:
            writable = _writable(handler, type_, posted, creating)
            writable[_camel(dataset.key_field)] = key
            sent = {k: v for k, v in (_writable(handler, type_, changed, creating) if changed else writable).items()
                    if k not in own}
            writable_changed = _changes(handler, type_, sent, creating)
            # bean validation, as an online save: refused with the field errors, the source never
            # called (and never remembered: no checkpoint reached)
            candidate = _new(type_)
            handler.bind_state(candidate, {**posted, _camel(dataset.key_field): key}, record=True)
            errors = _field_errors(handler, candidate, type_, creating)
            if errors:
                log.info("Offline push to %s refused by validation: key %s, %d field(s)",
                         dataset.name, key, len(errors))
                return {"result": "rejected", "message": VALIDATION_TITLE, "fieldErrors": errors}
            record = _new(type_)
            handler.bind_state(
                record, writable, record=True, creating=creating, by=taking[0]() if taking else None)
        else:
            posted[dataset.key_field] = key
            record = posted
            sent = writable_changed = {k: v for k, v in (changed or {}).items() if k not in own}
    record_change: RecordChange[Any] = RecordChange(
        key=key,
        op=op,
        record=record,
        changed_fields=writable_changed,
        base_version=change.get("baseVersion"),
        made_at=_made_at(change.get("madeAt")),
        change_id=None if change.get("changeId") is None else str(change.get("changeId")),
    )
    # every check passed: a repeat of this change id answers the first run's result
    idempotency_keys.checkpoint()
    token = _sent.set((copy.deepcopy(writable_changed), sent))
    try:
        outcome = dataset.source.push(record_change)
    finally:
        _sent.reset(token)
    if isinstance(outcome, Accepted):
        out = {"result": "accepted", "newVersion": outcome.new_version, "stored": row_of(handler, outcome.stored)}
    elif isinstance(outcome, Rejected):
        out = {"result": "rejected", "message": outcome.message,
               "fieldErrors": {k: outcome.field_errors[k] for k in sorted(outcome.field_errors or {})}}
    elif isinstance(outcome, Conflict):
        out = {"result": "conflict", "current": row_of(handler, outcome.current),
               "currentVersion": outcome.current_version}
    else:
        raise RuntimeError(f"The dataset {dataset.name} answered no outcome")
    log.info("Offline push to %s: %s %s -> %s", dataset.name, op.value, key, out["result"])
    return out


# ------------------------------------------------------------------------------------------ files


def _holds_stored_files(value) -> bool:
    from mateu_ui.uidl.uploads import VALUE_PREFIX

    if value is None:
        return True
    if isinstance(value, (list, tuple)):
        return all(_holds_stored_files(v) for v in value)
    text = str(value)
    return not text.strip() or text.startswith(VALUE_PREFIX)


def _not_uploaded(file_fields, posted: dict, changed: dict | None) -> dict:
    """The field errors of the file fields whose value is not a stored file (``mateu-file:``),
    None or blank, in the record or the changed fields."""
    errors = {}
    for field in file_fields or ():
        if not _holds_stored_files(posted.get(field)) or not _holds_stored_files((changed or {}).get(field)):
            errors[field] = FILE_NOT_UPLOADED
    return {k: errors[k] for k in sorted(errors)}


def upload_ticket(handler, resolved: Resolved, parameters: dict) -> dict:
    """``_offline-upload-ticket {dataset, field, count}``: an upload ticket asked at sync time for one
    of a dataset's file fields, bound to the caller (protocol.md §6)."""
    from mateu_ui.uidl import FileUpload, UserFacingException

    from .uploads import INLINE_STORAGE, UPLOAD_PATH

    dataset = _dataset_for(handler, resolved, parameters)
    if not dataset.pushes():
        raise _refused(UPLOAD_TICKET, dataset.name, "the dataset takes no changes (DOWN)")
    if not _is_open(handler, dataset):
        if not _is_signed_in(handler):
            raise _until_signed_in(UPLOAD_TICKET, dataset.name)
        raise _refused(UPLOAD_TICKET, dataset.name, "its lists are not for the caller")
    field = parameters.get("field")
    if field is None or str(field) not in tuple(dataset.definition.file_fields or ()):
        raise _refused(UPLOAD_TICKET, dataset.name, "not one of its file fields")
    field = str(field)
    try:
        count = max(1, int(float(parameters.get("count") or 1)))
    except (TypeError, ValueError):
        count = 1
    f = None
    if isinstance(dataset.type_, type) and not issubclass(dataset.type_, dict):
        f = _field_named(dataset.type_, field)
    marker = f.marker(FileUpload) if f is not None and hasattr(f, "marker") else None
    storage = (getattr(marker, "storage", "") or "") if marker is not None else ""
    mapper = handler.mapper
    uploads = getattr(mapper, "uploads", None)
    store = None if storage.strip() == INLINE_STORAGE or uploads is None else uploads.store_for(storage)
    if store is None or uploads is None:
        raise UserFacingException(FILES_NOT_AVAILABLE)
    declared = int(getattr(marker, "max_bytes", 0) or 0) if marker is not None else 0
    max_bytes = declared if declared > 0 else uploads.default_max_bytes
    accept = (getattr(marker, "accept", "") or "") if marker is not None else ""
    identity = mapper.identity_provider() if getattr(mapper, "identity_provider", None) else None
    log.info("Offline upload ticket for %s.%s (%d file(s))", dataset.name, field, count)
    return {
        "uploadUrl": UPLOAD_PATH,
        "ticket": uploads.issue(getattr(store, "name", "") or "", field, max_bytes, accept, count > 1, identity),
        "maxBytes": max_bytes,
        "accept": accept,
        "direct": bool(getattr(store, "direct_uploads", False)),
    }


# ------------------------------------------------------------------------------------------ pack


def _load(handler, rq, route: str, template: bool):
    """The answer that DRAWS ``route``'s screen (the wire JSON), or None when it fails: a load,
    following a crud's MEDIATOR shell to the screen it opens, at most 3 hops."""
    from .sync_handler._common import RunActionRq

    consumed, server_side_type = "", None
    state: dict[str, Any] = {}
    token = _template.set(template)
    try:
        for _ in range(4):
            sub = RunActionRq(
                route=route, consumed_route=consumed, action_id="", server_side_type=server_side_type,
                component_state=state, app_state=dict(rq.app_state or {}),
                initiator_component_id=rq.initiator_component_id,
            )
            try:
                increment = handler.handle(sub, _base_url())
            except Exception as failure:  # noqa: BLE001 - no template for this screen
                log.info("Offline pack: no template for %s (%s)", route, failure)
                return None
            answer = increment.model_dump(by_alias=True, mode="json")
            home = _mediator_home(answer)
            if home is not None:
                route = home.get("homeRoute")
                consumed = home.get("homeConsumedRoute") or ""
                server_side_type = home.get("homeServerSideType")
                state = home.get("_state") or {}
                continue
            if any(isinstance(m, dict) and m.get("variant") == "error" for m in answer.get("messages") or []):
                return None
            return answer
        return None
    finally:
        _template.reset(token)


def _base_url() -> str:
    from .request_context import current_request

    request = current_request()
    return getattr(request, "base_url", "") if request is not None else ""


def _mediator_home(answer):
    for fragment in answer.get("fragments") or []:
        component = fragment.get("component") if isinstance(fragment, dict) else None
        if not isinstance(component, dict):
            continue
        for child in component.get("children") or []:
            metadata = child.get("metadata") if isinstance(child, dict) else None
            if (
                isinstance(metadata, dict)
                and metadata.get("type") == "App"
                and metadata.get("variant") == "MEDIATOR"
                and isinstance(metadata.get("homeRoute"), str)
            ):
                home = dict(metadata)
                if isinstance(fragment.get("state"), dict):
                    home["_state"] = fragment["state"]
                return home
    return None


def _strip_rows(node, depth: int = 0) -> None:
    if depth > 40:
        return
    if isinstance(node, dict):
        page = node.get("page")
        if isinstance(page, dict) and "content" in page:
            page["content"] = []
            page["totalElements"] = 0
        for value in node.values():
            _strip_rows(value, depth + 1)
    elif isinstance(node, list):
        for value in node:
            _strip_rows(value, depth + 1)


def _filters_of(node, depth: int = 0):
    if depth > 60:
        return None
    if isinstance(node, dict):
        if node.get("type") == "Crud" and isinstance(node.get("filters"), list):
            return list(node["filters"])
        for value in node.values():
            found = _filters_of(value, depth + 1)
            if found is not None:
                return found
    elif isinstance(node, list):
        for value in node:
            found = _filters_of(value, depth + 1)
            if found is not None:
                return found
    return None


def _index_fields(filters: list) -> list:
    out: list = []
    for f in filters:
        if isinstance(f, dict) and isinstance(f.get("fieldId"), str):
            name = re.sub(r"_(from|to)$", "", f["fieldId"])
            if name not in out:
                out.append(name)
    return out


def _is_number(t) -> bool:
    return isinstance(t, type) and issubclass(t, (int, float, Decimal)) and not issubclass(t, bool)


def searchable_fields(handler, type_) -> list:
    """The fields the default search reads: the record's plain values the caller may read."""
    from mateu_ui.uidl import EyesOnly

    out = []
    for f in _fields(type_):
        if f.has(EyesOnly) or not handler.mapper._permitted(f):
            continue
        t = f.type
        if isinstance(t, type) and (
            t is str or issubclass(t, Enum) or _is_number(t) or issubclass(t, (date, datetime, time))
        ):
            out.append(_camel(f.name))
    return out


def label_field_of(dataset: Dataset) -> str:
    """The field a lookup shows of a record of ``dataset``: the first of name/title/label/
    description, else the first str field that is not the key."""
    strings = [f.name for f in _fields(dataset.type_) if f.type is str]
    for preferred in ("name", "title", "label", "description"):
        if preferred in strings:
            return preferred
    for name in strings:
        if name != dataset.key_field:
            return _camel(name)
    return dataset.key_field


def _optional(hint) -> bool:
    from typing import Annotated

    if get_origin(hint) is Annotated:
        hint = get_args(hint)[0]
    return get_origin(hint) in (Union, getattr(types, "UnionType", ())) and type(None) in get_args(hint)


def corpus_type(f, owner) -> str:
    """A field's type in the search corpus' names (protocol.md §3). Python has no primitives: a
    number/bool field that is not Optional and whose class default is not None is the corpus'
    ``…Primitive`` (its ``0``/``False`` filter is unset, as Java's ``int``/``boolean``)."""
    t = f.type
    try:
        raw = get_type_hints(owner, include_extras=True).get(f.name)
    except Exception:  # noqa: BLE001 - unresolvable: read as not optional
        raw = None
    primitive = raw is not None and not _optional(raw) and getattr(owner, f.name, None) is not None
    if not isinstance(t, type):
        origin = get_origin(t)
        return "array" if origin in (list, tuple, set, frozenset) else "object"
    if t is str or t is uuid.UUID:
        return "string"
    if issubclass(t, bool):
        return "booleanPrimitive" if primitive else "boolean"
    if issubclass(t, int):
        return "integerPrimitive" if primitive else "integer"
    if issubclass(t, (float, Decimal)):
        return "numberPrimitive" if primitive else "number"
    if issubclass(t, Enum):
        return "enum"
    if issubclass(t, datetime):
        return "dateTime"
    if issubclass(t, date):
        return "date"
    if issubclass(t, time):
        return "time"
    if issubclass(t, (list, tuple, set, frozenset)):
        return "array"
    return "object"


def field_types_of(handler, type_) -> dict:
    """Every field the caller may read → its corpus type name."""
    return {
        _camel(f.name): corpus_type(f, type_) for f in _fields(type_) if handler.mapper._permitted(f)
    }


def _offline_actions(create: bool, edit: bool, delete: bool) -> list:
    out = ["search", "view"]
    if create:
        out += ["new", "create", "cancel-new"]
    if edit:
        out += ["edit", "save", "cancel-edit"]
    if delete:
        out.append("delete")
    return out


def _build_id(handler) -> str:
    provider = getattr(handler, "build_id_provider", None)
    if provider is not None:
        try:
            return provider()
        except Exception:  # noqa: BLE001 - fall back to computing it
            pass
    from .version_skew import compute_build_id

    return compute_build_id(getattr(handler.registry, "registered_types", []))


def pack(handler, resolved: Resolved, rq, parameters: dict) -> dict:
    from mateu_ui.uidl import UserFacingException

    route_text = parameters.get("route")
    route = resolved.route(str(route_text)) if route_text is not None else None
    if route is None:
        raise UserFacingException(NOT_OFFLINE)
    dataset = resolved.datasets.get(route.dataset)
    if dataset is None or not dataset.may_be_held_by(handler.mapper) or not _is_open(handler, dataset):
        raise _refused(PACK, route.dataset, "not a dataset the caller may hold")
    path = route.route
    base = path if path.endswith("/") else path + "/"
    may_create = dataset.pushes() and dataset.can_create_offline
    may_edit = dataset.pushes()
    may_delete = dataset.pushes()
    # what the buttons of this screen say; the change itself is judged when it comes
    from mateu_ui.uidl import Crud

    own = isinstance(route.screen, type) and issubclass(route.screen, Crud)
    allowed = [_crud_may(handler, c)[0] for c in ([route.screen] if own else _lists_of(handler, dataset))]
    if allowed:
        may_create = may_create and any(a[ChangeOp.CREATE] for a in allowed)
        may_edit = may_edit and any(a[ChangeOp.UPDATE] for a in allowed)
        may_delete = may_delete and any(a[ChangeOp.DELETE] for a in allowed)
    listing = _load(handler, rq, path, False)
    if listing is not None:
        _strip_rows(listing)
    view = _load(handler, rq, base + TEMPLATE_ID, True)
    edit = _load(handler, rq, base + TEMPLATE_ID + "/edit", True) if may_edit else None
    create = _load(handler, rq, base + "new", True) if may_create else None
    filters = _filters_of(listing) or []
    covered = {}
    if dataset.type_ is not None:
        for name, covering in lookups(dataset.type_, resolved).items():
            answering = resolved.datasets.get(covering) if covering else None
            if answering is not None:
                covered[_camel(name)] = {
                    "dataset": covering,
                    "labelField": label_field_of(answering),
                    "searchable": searchable_fields(handler, answering.type_),
                }
    log.info("Offline pack of %s (%s)", path, dataset.name)
    return {
        "route": path,
        "dataset": dataset.name,
        "build": _build_id(handler),
        "list": listing,
        "view": view,
        "edit": edit,
        "create": create,
        "templateId": TEMPLATE_ID,
        "searchable": searchable_fields(handler, dataset.type_),
        "filters": filters,
        "offlineActions": _offline_actions(may_create, may_edit, may_delete),
        "indexFields": _index_fields(filters),
        "lookups": covered,
        "fieldTypes": field_types_of(handler, dataset.type_),
    }


__all__ = [
    "ACTIONS",
    "CrudSyncSource",
    "Dataset",
    "EXISTS",
    "GONE",
    "OfflineRoute",
    "Resolved",
    "TEMPLATE_ID",
    "answer",
    "any_held_by",
    "is_offline_action",
    "is_template",
    "manifest_of",
    "resolve",
    "seconds",
]
