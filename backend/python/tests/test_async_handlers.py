"""A view's method written ``async def`` runs, and its answer is the action's answer. The sync
handler is synchronous, so the call handed back a coroutine nobody awaited: an action answered an
empty 200 without running, and an ``async def save`` / ``delete`` on a Crud answered "Saved" /
"Deleted" having done nothing — in a framework served by FastAPI, where ``async def`` is the
habit."""

import asyncio
import sys
import warnings
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import Crud, Message, UserFacingException, button, ui  # noqa: E402

CALLS: list[str] = []


@ui("async-form")
class AsyncForm:
    name: str = ""

    @button()
    async def greet(self):
        await asyncio.sleep(0)
        CALLS.append(f"greet {self.name}")
        return Message(f"Hello {self.name}")

    @button()
    async def refuse(self):
        await asyncio.sleep(0)
        raise UserFacingException("Not today")


class Note:
    id: str = ""
    text: str = ""

    def __init__(self, id="", text=""):
        self.id, self.text = id, text


STORE: dict[str, Note] = {}


@ui("async-notes")
class AsyncNotes(Crud[Note]):
    async def fetch(self, search):
        await asyncio.sleep(0)
        return list(STORE.values())

    async def get(self, id):
        await asyncio.sleep(0)
        return STORE.get(id)

    async def save(self, entity):
        await asyncio.sleep(0)
        STORE[entity.id] = entity

    async def delete(self, id):
        await asyncio.sleep(0)
        STORE.pop(id, None)


MODULE = sys.modules[__name__]


@pytest.fixture(autouse=True)
def _seed():
    CALLS.clear()
    STORE.clear()
    STORE["n1"] = Note("n1", "first")
    with warnings.catch_warnings():
        warnings.simplefilter("error", RuntimeWarning)  # "coroutine … was never awaited"
        yield


def run(type_, route, action, state=None, parameters=None):
    return SyncHandler(MateuRegistry(MODULE)).handle(
        RunActionRq(
            route=route, consumed_route=route, server_side_type=type_name(type_), action_id=action,
            initiator_component_id="c1", component_state=state or {}, parameters=parameters or {},
        )
    )


def test_an_async_action_runs_and_its_answer_is_the_response():
    response = run(AsyncForm, "/async-form", "greet", {"name": "Ada"})
    assert CALLS == ["greet Ada"]
    assert [m.text for m in response.messages] == ["Hello Ada"]


def test_an_async_actions_error_is_the_actions_error():
    with pytest.raises(UserFacingException, match="Not today"):
        run(AsyncForm, "/async-form", "refuse")


def test_an_async_crud_lists_its_rows():
    response = run(AsyncNotes, "/async-notes", "search")
    assert "first" in response.model_dump_json()


def test_an_async_crud_saves_what_it_says_it_saved():
    run(AsyncNotes, "/async-notes/n1/edit", "save", {"id": "n1", "text": "edited"})
    assert STORE["n1"].text == "edited"


def test_an_async_crud_deletes_what_it_says_it_deleted():
    run(AsyncNotes, "/async-notes/n1", "delete")
    assert "n1" not in STORE


def test_an_async_action_runs_when_the_handler_is_called_from_a_running_loop():
    async def from_a_loop():
        return run(AsyncForm, "/async-form", "greet", {"name": "Bo"})

    response = asyncio.run(from_a_loop())
    assert [m.text for m in response.messages] == ["Hello Bo"]
