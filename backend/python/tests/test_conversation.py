"""``MessageList`` as a whole conversation, and an action that streams the view, then only the state,
then the view (the assistant of the manual)."""

from __future__ import annotations

import asyncio
import sys
from dataclasses import dataclass, field
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.uidl import ActionRequest, ComponentTreeSupplier, State, action, ui  # noqa: E402
from mateu_ui.uidl import components as fl  # noqa: E402

MODULE = sys.modules[__name__]


@dataclass
class Said:
    mine: bool = False
    text: str = ""


@ui("assistant")
class Assistant(ComponentTreeSupplier):
    said: list[Said] = field(default_factory=list)
    answer: str = ""
    busy: bool = False

    def __init__(self):
        self.said = []

    def component(self):
        items = [
            fl.MessageListItem(mine=each.mine, user_name="You" if each.mine else "Assistant", text=each.text)
            for each in self.said
        ]
        if self.busy:
            items.append(fl.MessageListItem(user_name="Assistant", text="${state.answer}", writing=True))
        return fl.MessageList(
            items=tuple(items),
            empty_text="Ask about a booking, a rate or a guest.",
            input=fl.MessageInput(action_id="send", placeholder="Ask the assistant", busy=self.busy),
        )

    @action
    async def send(self, request: ActionRequest):
        self.said = [*self.said, Said(True, request.parameters["message"])]
        self.answer = ""
        self.busy = True
        yield self  # the question, and the answer's place
        for piece in ("There are ", "three rooms ", "left."):
            await asyncio.sleep(0.01)
            self.answer += piece
            yield State(self)  # only the text: the page is not drawn again
        self.said.append(Said(False, self.answer))
        self.busy = False
        yield self


def _rq(**extra) -> RunActionRq:
    return RunActionRq(server_side_type=type_name(Assistant), action_id="send",
                       parameters={"message": "Any room?"}, **extra)


def _dump(increment):
    return increment.model_dump(by_alias=True, mode="json")


def test_the_view_then_only_the_state_then_the_view():
    handler = SyncHandler(MateuRegistry(MODULE))
    doc = _dump(handler.handle(_rq()))  # the sync endpoint runs it to the end
    fragments = doc["fragments"]
    assert [f["action"] for f in fragments] == ["Replace"] + ["ReplaceKeepData"] * 3 + ["Replace"]
    for state_only in fragments[1:4]:
        assert state_only["component"] is None
    assert [f["state"]["answer"] for f in fragments[1:4]] == [
        "There are ", "There are three rooms ", "There are three rooms left."]
    asked = fragments[0]["component"]
    assert fragments[0]["state"]["busy"] is True
    assert "${state.answer}" in str(asked)
    assert fragments[4]["state"]["said"][1]["text"] == "There are three rooms left."
    assert fragments[4]["state"]["busy"] is False


def test_the_stream_is_served_an_increment_at_a_time():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from mateu_ui.fastapi import add_mateu

    app = FastAPI()
    add_mateu(app, MODULE)
    response = TestClient(app).post("/mateu/v3/sse/assistant", json={
        "route": "assistant", "actionId": "send", "serverSideType": type_name(Assistant),
        "parameters": {"message": "Any room?"}})
    events = [line for line in response.text.split("\n\n") if line.startswith("data:")]
    assert len(events) == 5
    assert '"ReplaceKeepData"' in events[1]


def test_the_view_advertises_the_streamed_action():
    doc = _dump(SyncHandler(MateuRegistry(MODULE)).handle(
        RunActionRq(server_side_type=type_name(Assistant), action_id="")))
    text = str(doc)
    assert "'sse': True" in text


def test_what_was_said_is_kept_for_the_next_message():
    handler = SyncHandler(MateuRegistry(MODULE))
    first = _dump(handler.handle(_rq()))["fragments"][-1]["state"]
    again = _dump(handler.handle(_rq(component_state=first)))["fragments"][-1]["state"]
    assert [s["text"] for s in again["said"]] == ["Any room?", "There are three rooms left."] * 2
