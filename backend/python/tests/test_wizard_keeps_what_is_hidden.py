"""The ``wizard`` cases of conformance/who-sees-what/places.json: a wizard keeps what its page put in it and its user is
not shown or may not change, and no answer says it."""

import copy
import dataclasses
import json
from pathlib import Path
from typing import Annotated

import pytest

from mateu_ui.uidl import EyesOnly, Message, ReadOnlyUnless, Step, Wizard, ui, wizard_completion_action, wizard_layout

from . import test_untouched_saves as saves

TABLE = json.loads((Path(__file__).resolve().parents[3] / "conformance/who-sees-what/places.json").read_text())["wizard"]


@dataclasses.dataclass
class WizHeld:
    open: str = ""
    own: str = "own-new"
    fixed: str = "fixed-new"


@dataclasses.dataclass
class WizNamed(WizHeld):
    own: Annotated[str, EyesOnly(roles="boss")] = "own-7"

    def __str__(self) -> str:
        return "Named n7"


@dataclasses.dataclass
class WizCodedHeld:
    open: str = ""
    own: Annotated[str, EyesOnly(roles="boss")] = "own-new"
    fixed: Annotated[str, ReadOnlyUnless(roles="boss")] = "fixed-new"


class _Finishes(Wizard):
    def __init__(self):
        self.held = type(self).HELD("o7", "own-7", "fixed-7")
        self.named = WizNamed()

    @wizard_completion_action()
    def finish(self):
        return Message(f"finished {self.mark}|{self.held.open}/{self.held.own}/{self.held.fixed}.")


@ui("w-files-steps")
class WizFiled(_Finishes):
    HELD = WizHeld
    name: Annotated[str, Step(1)] = "one"
    mark: Annotated[str, Step(1)] = "mark-7"
    held: Annotated[WizHeld, Step(1)] = None
    named: Annotated[WizNamed, Step(1)] = None
    more: Annotated[str, Step(2)] = "more"
    thanks: Annotated[str, Step(3)] = "thanks"


@ui("w-files-accumulative")
@wizard_layout("accumulative")
class WizFiledSoFar(WizFiled):
    pass


@ui("w-code-steps")
class WizCoded(_Finishes):
    HELD = WizCodedHeld
    name: Annotated[str, Step(1)] = "one"
    mark: Annotated[str, Step(1), EyesOnly(roles="boss")] = "mark-7"
    held: Annotated[WizCodedHeld, Step(1)] = None
    named: Annotated[WizNamed, Step(1)] = None
    more: Annotated[str, Step(2)] = "more"
    thanks: Annotated[str, Step(3)] = "thanks"


@ui("w-code-accumulative")
@wizard_layout("accumulative")
class WizCodedSoFar(WizCoded):
    pass


PAGES = {("files", "STEPS"): WizFiled, ("files", "ACCUMULATIVE"): WizFiledSoFar,
         ("code", "STEPS"): WizCoded, ("code", "ACCUMULATIVE"): WizCodedSoFar}


def _take(answer, state: dict) -> None:
    for node in answer.values() if isinstance(answer, dict) else answer if isinstance(answer, list) else ():
        _take(node, state)
    if isinstance(answer, dict):
        for key in ("initialData", "state"):
            if isinstance(answer.get(key), dict) and "__step" in answer[key]:
                state.clear()
                state.update(copy.deepcopy(answer[key]))


def _say(state: dict, name: str, value: str) -> None:
    for at in ("held", "named"):
        if isinstance(state.get(at), dict):
            state[at][name] = value
    state[f"held-{name}"] = value
    if name == "own":
        state["mark"] = value


@pytest.mark.parametrize("case", TABLE["cases"], ids=lambda c: c["case"])
@pytest.mark.parametrize("role", ["staff", "boss"])
@pytest.mark.parametrize("layout", TABLE["layouts"])
@pytest.mark.parametrize("where", ["files", "code"])
def test_a_wizard_keeps_what_its_user_is_not_shown(tmp_path, monkeypatch, where, layout, role, case):
    if role == "boss" and case.get("forged"):
        pytest.skip("what the boss says is what they write")
    page = PAGES[(where, layout)]
    files = {} if where == "code" else {
        name: text.replace("{step}", f"{__name__}.{page.__name__}").replace("{held}", f"{__name__}.WizHeld")
        for name, text in TABLE["files"].items()
    }
    monkeypatch.setattr(saves, "__name__", __name__)
    ask = saves._server(tmp_path, monkeypatch, {"class": "page", "files": files}, page.__name__)
    route = f"/w-{where}-{layout.lower()}"
    state: dict = {}
    answer = ask(role, route, "", {})
    _take(answer, state)
    assert "__step" in state, answer
    if "changes" in case:
        _say(state, "open", case["changes"])
    for action in case["walk"]:
        if role == "staff":
            for hidden in TABLE["hidden"]:
                assert hidden not in json.dumps(answer), f"before {action}"
        if case.get("forged"):
            _say(state, "own", "forged")
            _say(state, "fixed", "forged")
        answer = ask(role, route, action, state)
        _take(answer, state)
        if layout == "ACCUMULATIVE" and action == "next":
            assert "Named n7" in json.dumps(answer)
            if role == "boss":
                assert "mark-7" in json.dumps(answer) and "own='own-7', fixed='fixed-7'" in json.dumps(answer)
    assert [m["text"] for m in answer["messages"]] == [f"finished {case['finished']}."]
