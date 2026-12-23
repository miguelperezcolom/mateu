"""Offline operation + sync — the authoring surface (Java's ``io.mateu.uidl.offline``; EXPERIMENTAL).

A device downloads the DATASETS an app declares and works on them without a connection; the
changes it makes travel back one by one when it is online again. The contract every backend
implements is ``design/offline/protocol.md``.

- :func:`offline_dataset` on a :class:`SyncSource` subclass declares one dataset (name, direction,
  conflict policy, …); :class:`CrudSyncSource` (``mateu_ui.core.offline``) serves a ``Crud`` with no
  code.
- :func:`offline` on a crud / listing / view says its screen works offline on a dataset.
- :class:`OfflineManifestSupplier` on the APP class (``offline()``), or ``specs/ui/offline.yaml``
  (``type: Offline``), is the app's one authored list; :class:`OfflineDatasetSupplier` classes add
  datasets in code. Precedence by name: YAML > the app's supplier > dataset suppliers > decorated
  sources.

Not to be confused with :class:`OfflinePolicy` (``action_options(offline=...)``), the send QUEUE of
one action.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from typing import Any, Generic, TypeVar

T = TypeVar("T")


class SyncDirection(Enum):
    """Which way a dataset's records travel (``down|up|both`` on the wire)."""

    DOWN = "down"
    UP = "up"
    BOTH = "both"


class ConflictPolicy(Enum):
    """What the device does when a change it sends meets a newer server version."""

    ASK = "ask"
    SERVER_WINS = "serverWins"
    CLIENT_WINS = "clientWins"
    MERGE_FIELDS = "mergeFields"


class Preload(Enum):
    """When the device downloads a dataset: always, on an unmetered network, or on demand."""

    ALWAYS = "always"
    WIFI_ONLY = "wifiOnly"
    ON_DEMAND = "onDemand"


class ChangeOp(Enum):
    """What one change made on a device does."""

    CREATE = "create"
    UPDATE = "update"
    DELETE = "delete"


@dataclass(frozen=True)
class SyncPage:
    """One page of a pull: the records to store, the keys to drop, where the next page starts,
    whether more pages follow and whether the device must REPLACE its copy (``reset_required``)."""

    upserts: list = field(default_factory=list)
    deleted_keys: list = field(default_factory=list)
    next_cursor: str | None = None
    more: bool = False
    reset_required: bool = False

    @staticmethod
    def full(records, cursor: str | None) -> "SyncPage":
        """Every record, replacing the device's copy."""
        return SyncPage(list(records), [], cursor, False, True)

    @staticmethod
    def unchanged(cursor: str | None) -> "SyncPage":
        """Nothing changed since ``cursor``."""
        return SyncPage([], [], cursor, False, False)


@dataclass(frozen=True)
class RecordChange(Generic[T]):
    """One change made on a device: the record's key, what it does, the record (create/update),
    the fields the update changed, the version it was made from, when and its id.

    ``changed_fields`` has no value the user may not write. One limit, for a source of your own: a changed list comes
    with all its rows, and only you know which ones you had. In those, keep what a row says only when it is new (a
    ``GeneratedValue()``, an ``EditableOnlyWhenCreating()``, a ``HiddenInEditor()``)."""

    key: str
    op: ChangeOp
    record: Any = None
    changed_fields: dict = field(default_factory=dict)
    base_version: Any = None
    made_at: datetime | None = None
    change_id: str | None = None


class PushOutcome:
    """What a dataset's source answers a change: :class:`Accepted`, :class:`Rejected` or
    :class:`Conflict` (Java's sealed ``PushOutcome``)."""

    @staticmethod
    def accepted(new_version=None, stored=None) -> "Accepted":
        return Accepted(new_version, stored)

    @staticmethod
    def rejected(message: str, field_errors: dict | None = None) -> "Rejected":
        return Rejected(message, dict(field_errors or {}))

    @staticmethod
    def conflict(current, current_version) -> "Conflict":
        return Conflict(current, current_version)


@dataclass(frozen=True)
class Accepted(PushOutcome):
    """The change is stored: the record's new version and the record as stored."""

    new_version: Any = None
    stored: Any = None


@dataclass(frozen=True)
class Rejected(PushOutcome):
    """The change is refused, with a message and the errors per field."""

    message: str = ""
    field_errors: dict = field(default_factory=dict)


@dataclass(frozen=True)
class Conflict(PushOutcome):
    """The record changed on the server since the change was made: its current state and version."""

    current: Any = None
    current_version: Any = None


PushOutcome.Accepted = Accepted  # type: ignore[attr-defined]
PushOutcome.Rejected = Rejected  # type: ignore[attr-defined]
PushOutcome.Conflict = Conflict  # type: ignore[attr-defined]


class SyncSource(Generic[T]):
    """Where a dataset's records come from and where its changes go. ``record_type`` (or an
    override of :meth:`type`) names the record class. A DOWN/BOTH dataset answers :meth:`pull`, an
    UP/BOTH one :meth:`push`; :meth:`estimate` is an optional hint of how many records it holds."""

    record_type: type | None = None

    def type(self):  # noqa: A003 - the Java/.NET name
        return self.record_type

    def pull(self, cursor: str | None, limit: int) -> SyncPage:
        raise NotImplementedError(f"{type(self).__name__} takes no pulls")

    def push(self, change: RecordChange) -> PushOutcome:
        raise NotImplementedError(f"{type(self).__name__} takes no changes")

    def estimate(self) -> int | None:
        return None


@dataclass(frozen=True)
class OfflineDatasetDefinition:
    """One dataset, as code declares it (``offline_dataset``, a supplier, a manifest). ``source`` is
    a :class:`SyncSource` (instance or class), a ``Crud`` class, or — in a manifest — the name of
    one of them."""

    name: str
    direction: SyncDirection
    source: Any = None
    key: str = ""
    conflicts: ConflictPolicy = ConflictPolicy.ASK
    keep_for: str = ""
    refuse_stale: bool = False
    keep_after_push: bool = False
    wipe_on_sign_out: bool = False
    max_records: int = 10000
    file_fields: tuple = ()
    preload: Preload = Preload.ALWAYS
    covers: tuple = ()

    @staticmethod
    def down(name: str, source, **options) -> "OfflineDatasetDefinition":
        return OfflineDatasetDefinition(name, SyncDirection.DOWN, source, **options)

    @staticmethod
    def up(name: str, source, **options) -> "OfflineDatasetDefinition":
        return OfflineDatasetDefinition(name, SyncDirection.UP, source, **options)

    @staticmethod
    def both(name: str, source, **options) -> "OfflineDatasetDefinition":
        return OfflineDatasetDefinition(name, SyncDirection.BOTH, source, **options)


def offline_dataset(
    name: str,
    direction: SyncDirection,
    key: str = "",
    conflicts: ConflictPolicy = ConflictPolicy.ASK,
    keep_for: str = "",
    refuse_stale: bool = False,
    keep_after_push: bool = False,
    wipe_on_sign_out: bool = False,
    max_records: int = 10000,
    file_fields=(),
    preload: Preload = Preload.ALWAYS,
    covers=(),
):
    """Declares the decorated :class:`SyncSource` subclass as an offline dataset (Java's
    ``@OfflineDataset``). ``key`` = the record's key field ("" = ``id``); ``keep_for`` an ISO-8601
    duration or ``7d``/``12h``; ``covers`` the record types / lookup classes whose lookups it
    answers offline."""
    if not isinstance(direction, SyncDirection):
        raise TypeError("offline_dataset(direction=) takes a SyncDirection")

    def deco(cls):
        cls.__mateu_offline_dataset__ = OfflineDatasetDefinition(
            name=name, direction=direction, source=None, key=key, conflicts=conflicts,
            keep_for=keep_for, refuse_stale=refuse_stale, keep_after_push=keep_after_push,
            wipe_on_sign_out=wipe_on_sign_out, max_records=max_records,
            file_fields=tuple(file_fields or ()), preload=preload, covers=tuple(covers or ()),
        )
        return cls

    return deco


def offline(dataset: str):
    """The decorated crud / listing / view works offline on ``dataset`` (Java's ``@Offline``)."""

    def deco(cls):
        cls.__mateu_offline__ = dataset
        return cls

    return deco


@dataclass(frozen=True)
class OfflineScreen:
    """A route that works offline and the dataset it works on."""

    route: str
    dataset: str


@dataclass(frozen=True)
class OfflineManifest:
    """An app's authored offline list: the datasets its devices download and the screens that work
    without a connection. ``mount`` names the app it belongs to ("" = the only one)."""

    mount: str = ""
    datasets: tuple = ()
    screens: tuple = ()

    #: the ``type:`` of an offline.yaml file
    TYPE = "Offline"

    @staticmethod
    def builder() -> "OfflineManifestBuilder":
        return OfflineManifestBuilder()


class OfflineManifestBuilder:
    """Fluent builder of an :class:`OfflineManifest`."""

    def __init__(self) -> None:
        self._mount = ""
        self._datasets: list = []
        self._screens: list = []

    def mount(self, mount: str) -> "OfflineManifestBuilder":
        self._mount = mount or ""
        return self

    def dataset(self, definition: OfflineDatasetDefinition) -> "OfflineManifestBuilder":
        self._datasets.append(definition)
        return self

    def screen(self, route: str, dataset: str) -> "OfflineManifestBuilder":
        self._screens.append(OfflineScreen(route, dataset))
        return self

    def build(self) -> OfflineManifest:
        return OfflineManifest(self._mount, tuple(self._datasets), tuple(self._screens))


class OfflineManifestSupplier:
    """On the APP class: :meth:`offline` answers its offline manifest (the code twin of
    ``specs/ui/offline.yaml``, which wins over it)."""

    def offline(self) -> OfflineManifest:
        raise NotImplementedError


class OfflineDatasetSupplier:
    """A class that declares datasets in code (instantiated with no arguments, the port's idiom)."""

    def datasets(self) -> list:
        raise NotImplementedError


__all__ = [
    "Accepted",
    "ChangeOp",
    "Conflict",
    "ConflictPolicy",
    "OfflineDatasetDefinition",
    "OfflineDatasetSupplier",
    "OfflineManifest",
    "OfflineManifestBuilder",
    "OfflineManifestSupplier",
    "OfflineScreen",
    "Preload",
    "PushOutcome",
    "RecordChange",
    "Rejected",
    "SyncDirection",
    "SyncPage",
    "SyncSource",
    "offline",
    "offline_dataset",
]
