"""``UploadEnabled``: the Import button of a listing and its ``process-import`` action (Java's UploadEnabled)."""

from __future__ import annotations

import json

import pytest

from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.uidl import Crud, Listing, Message, UploadEnabled, eyes_only, title, ui

IMPORTED: list = []


class Item:
    id: str = ""


@ui("/imports/crud")
@title("Crud")
class ImportingCrud(Crud[Item], UploadEnabled):
    def fetch(self, search):
        return []

    def process_upload(self, file_id, request=None):
        IMPORTED.append(file_id)
        return Message.success("imported " + file_id)


@ui("/imports/listing")
@title("Listing")
class ImportingListing(Listing[Item], UploadEnabled):
    def search(self, request, http=None):
        return []

    def process_upload(self, file_id, request=None):
        IMPORTED.append(file_id)


@ui("/imports/form")
class ImportingForm(UploadEnabled):
    name: str = ""

    def process_upload(self, file_id, request=None):
        IMPORTED.append(file_id)


@ui("/imports/guarded")
class GuardedCrud(ImportingCrud):
    @eyes_only("admin")
    def process_upload(self, file_id, request=None):
        IMPORTED.append(file_id)


@ui("/imports/none")
class NoImport(Listing[Item]):
    def search(self, request, http=None):
        return []


CLASSES: tuple = (ImportingCrud, ImportingListing, ImportingForm, GuardedCrud, NoImport)


def run(cls, action="", parameters=None):
    handler = SyncHandler(MateuRegistry(*CLASSES))
    route = "/" + cls.__mateu_ui__.strip("/")
    return json.loads(handler.handle(RunActionRq(
        route=route, consumed_route=route, server_side_type=type_name(cls), action_id=action,
        initiator_component_id="c", parameters=parameters or {},
    )).model_dump_json(by_alias=True))


def find(tree, key, value):
    found = []
    if isinstance(tree, dict):
        if tree.get(key) == value:
            found.append(tree)
        tree = list(tree.values())
    if isinstance(tree, list):
        for child in tree:
            found += find(child, key, value)
    return found


@pytest.fixture(autouse=True)
def clean():
    IMPORTED.clear()


@pytest.mark.parametrize("cls", [ImportingCrud, ImportingListing], ids=["crud", "listing"])
def test_the_listing_offers_import_and_runs_it(cls):
    page = run(cls)
    assert [b["label"] for b in find(page, "actionId", "import")][0] == "Import"
    advertised = json.dumps(page)
    assert '"process-import"' in advertised
    run(cls, "process-import", {"fileId": "f-1"})
    assert IMPORTED == ["f-1"]


def test_what_the_upload_answers_reaches_the_user():
    answer = run(ImportingCrud, "process-import", {"fileId": "f-2"})
    assert answer["messages"][0]["text"] == "imported f-2"


def test_a_view_that_is_no_listing_runs_it_too():
    run(ImportingForm, "process-import", {"fileId": "f-3"})
    assert IMPORTED == ["f-3"]


def test_it_is_refused_where_the_upload_is_not_for_the_caller():
    assert not find(run(GuardedCrud), "actionId", "import")
    with pytest.raises(MateuForbiddenException):
        run(GuardedCrud, "process-import", {"fileId": "f-4"})
    assert IMPORTED == []


def test_a_listing_that_is_not_upload_enabled_has_no_import():
    assert not find(run(NoImport), "actionId", "import")
    with pytest.raises(MateuForbiddenException):
        run(NoImport, "process-import", {"fileId": "f-5"})


@ui("/imports/short")
class ShortImport(ImportingCrud):
    def process_upload(self, file_id):
        IMPORTED.append(file_id)


CLASSES += (ShortImport,)


def test_an_upload_that_takes_no_request_runs():
    run(ShortImport, "process-import", {"fileId": "f-6"})
    assert IMPORTED == ["f-6"]
