"""The fixture app of conformance/offline/sync.json (Java: core OfflineFixtures): a technician's
jobs (BOTH, over a Crud), parts (DOWN), readings (UP, keyed by a number), inspections (UP, with
file fields) and payroll (DOWN, managers only)."""

from __future__ import annotations

from enum import Enum
from typing import Annotated

from mateu_ui.core.offline import CrudSyncSource
from mateu_ui.uidl import (
    Crud,
    EyesOnly,
    FileStorage,
    FileUpload,
    StoredFile,
    PushOutcome,
    ReadOnly,
    Required,
    SyncDirection,
    SyncPage,
    SyncSource,
    ConflictPolicy,
    Version,
    app,
    eyes_only,
    menu_item,
    offline,
    offline_dataset,
    title,
    ui,
)


class Status(Enum):
    OPEN = "OPEN"
    IN_PROGRESS = "IN_PROGRESS"
    DONE = "DONE"


class Job:
    id: str | None = None
    title: Annotated[str | None, Required()] = None
    customer: str | None = None
    status: Status | None = None
    priority: int | None = None
    internal_note: Annotated[str | None, EyesOnly(roles=("manager",))] = None
    created_by: Annotated[str | None, ReadOnly()] = None
    version: Annotated[int, Version()] = 0


class Part:
    id: str | None = None
    name: str | None = None
    price: float = 0.0


class Reading:
    """A record keyed by a server-assigned number: cannot be created offline."""

    id: int | None = None
    value: str | None = None


class Inspection:
    """An inspection made on site, with a photo taken offline (protocol.md §6)."""

    id: str | None = None
    job_id: str | None = None
    notes: str | None = None
    photo: Annotated[str | None, FileUpload(accept="image/*", max_bytes=5_000_000)] = None
    sketch: Annotated[str | None, FileUpload(storage="elsewhere")] = None


class PhotoStorage(FileStorage):
    """A store that keeps nothing: what the fixture's uploads go to."""

    async def store(self, file, request):
        return StoredFile(id="f1", name=file.name, content_type=file.content_type, size=0)


JOBS: dict[str, Job] = {}
PARTS: dict[str, Part] = {}
READINGS: list = []
INSPECTIONS: list = []

J1 = "0190a8a8-0000-7000-8000-000000000001"
J2 = "0190a8a8-0000-7000-8000-000000000002"
J3 = "0190a8a8-0000-7000-8000-000000000003"


def _job(id_, title_, customer, status, priority, note, created_by, version) -> Job:
    j = Job()
    j.id, j.title, j.customer, j.status, j.priority = id_, title_, customer, status, priority
    j.internal_note, j.created_by, j.version = note, created_by, version
    return j


def _part(id_, name, price) -> Part:
    p = Part()
    p.id, p.name, p.price = id_, name, price
    return p


def reset() -> None:
    JOBS.clear()
    JOBS[J1] = _job(J1, "Fix pump", "Acme", Status.OPEN, 2, "Owes us money", "ana", 3)
    JOBS[J2] = _job(J2, "Replace filter", "Globex", Status.IN_PROGRESS, 1, None, "ana", 0)
    JOBS[J3] = _job(J3, "Inspect boiler", "Initech", Status.DONE, 3, None, "bob", 1)
    PARTS.clear()
    PARTS["p1"] = _part("p1", "Valve", 12.5)
    PARTS["p2"] = _part("p2", "Filter", 4.0)
    READINGS.clear()
    INSPECTIONS.clear()


@ui("jobs")
@title("Jobs")
@offline(dataset="jobs")
class Jobs(Crud[Job]):
    def fetch(self, search):
        return list(JOBS.values())

    def get(self, id_):
        return JOBS.get(id_)

    def save(self, entity):
        JOBS[entity.id] = entity

    def delete(self, id_):
        JOBS.pop(id_, None)


@ui("parts")
@title("Parts")
@offline(dataset="parts")
class Parts(Crud[Part]):
    def fetch(self, search):
        return list(PARTS.values())

    def get(self, id_):
        return PARTS.get(id_)

    def save(self, entity):
        PARTS[entity.id] = entity


@ui("")
@app("Field service")
class Shell:
    @menu_item
    def jobs(self) -> Jobs:
        return Jobs()

    @menu_item
    def parts(self) -> Parts:
        return Parts()


@offline_dataset(name="jobs", direction=SyncDirection.BOTH, keep_for="7d")
class JobsSync(CrudSyncSource):
    def __init__(self):
        super().__init__(Jobs)


@offline_dataset(name="parts", direction=SyncDirection.DOWN)
class PartsSync(CrudSyncSource):
    def __init__(self):
        super().__init__(Parts)


@offline_dataset(name="readings", direction=SyncDirection.UP, conflicts=ConflictPolicy.SERVER_WINS)
class ReadingsSync(SyncSource):
    record_type = Reading

    def push(self, change):
        READINGS.append(change.record)
        return PushOutcome.accepted(None, change.record)


@offline_dataset(name="inspections", direction=SyncDirection.UP, file_fields=("photo", "sketch"))
class InspectionsSync(SyncSource):
    record_type = Inspection

    def push(self, change):
        INSPECTIONS.append(change.record)
        return PushOutcome.accepted(None, change.record)


@eyes_only(roles=["manager"])
@offline_dataset(name="payroll", direction=SyncDirection.DOWN)
class PayrollSync(SyncSource):
    """Only managers may hold it."""

    record_type = Part

    def pull(self, cursor, limit):
        return SyncPage.full([_part("x", "Salary", 1000)], "c")


#: registration order = the manifest's dataset order (Java's bean order)
SOURCES = [Shell, Jobs, Parts, JobsSync, PartsSync, ReadingsSync, InspectionsSync, PayrollSync, PhotoStorage]
