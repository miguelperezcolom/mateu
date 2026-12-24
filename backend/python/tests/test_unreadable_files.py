"""A definition that cannot be read may have been closing something: what depends on it is refused, with
the file and the line in the log, and the rest of the application works."""

from __future__ import annotations

import json
import logging
import os
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.requests import Request

from mateu_ui.fastapi import add_mateu
from mateu_ui.uidl import Identity, Message, button, ui


class UnPage:
    open: str = "OPENVAL"
    own: str = "HUSH-own"

    @button
    def act(self):
        return Message("HUSH-acted")


@ui("p-ui")
class UnUi:
    own: str = "HUSH-ui"

    @button
    def act(self):
        return Message("HUSH-acted")


@ui("un-shown")
class UnShown:
    @button
    def act(self):
        return Message("ACTED")


NAME = f"{__name__}.UnPage"
OWN = "{type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}"
FILES = {
    "routes.yaml": f"""type: Routes
routes:
  - {{route: p-layout, viewModel: {NAME}, layout: lay.yaml}}
  - {{route: p-only, layout: only.yaml}}
  - {{route: p-part, viewModel: {NAME}, layout: part.yaml}}
  - {{route: p-act, viewModel: {NAME}, layout: act.yaml}}
  - {{route: p-src, layout: src.yaml}}
  - {{route: p-ui, viewModel: {__name__}.UnUi, access: {{roles: [boss]}}}}
  - {{route: p-fine, layout: fine.yaml}}
""",
    "lay.yaml": f"layout: {OWN}\n",
    "only.yaml": "layout: {type: Text, text: HUSH-only, eyesOnly: {roles: [boss]}}\n",
    "part.yaml": "layout: {type: VerticalLayout, content: [{type: Partial, ref: bit}]}\n",
    "partials/bit.yaml": f"type: Partial\ncontent:\n  - {OWN}\n",
    "act.yaml": f"layout: {{type: VerticalLayout, content: [{{type: Button, label: Act, actionId: act}}, {OWN}]}}\n",
    "actions.yaml": "type: Actions\nactions:\n  - {id: act, access: {roles: [boss]}, steps: [{type: Navigate, route: p-only}]}\n",
    "src.yaml": "layout: {type: FormField, id: pick, dataType: string, optionsSource: {ref: src}}\n",
    "sources.yaml": "type: Sources\nsources:\n  - {name: src, stepUp: true, source: {url: 'http://127.0.0.1:9/x', proxy: true}}\n",
    "fine.yaml": "layout: {type: Text, text: FINE}\n",
}
PAGES = ["/p-layout", "/p-only", "/p-part", "/p-act", "/p-src", "/p-ui", "/p-fine"]


@pytest.fixture
def app(tmp_path, monkeypatch):
    def make(file: str | None = None, how: str = "syntax", **changed: str):
        for name, text in {**FILES, **changed}.items():
            if name == file and how == "missing":
                continue
            path = tmp_path / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(f"{text}\n  : [unclosed {{\n" if name == file and how == "syntax" else text)
            if name == file and how == "locked":
                path.chmod(0)
        monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
        api = FastAPI()

        @api.middleware("http")
        async def who(request: Request, call_next):
            request.state.mateu_identity = Identity(name="staff", roles=("staff",))
            return await call_next(request)

        add_mateu(api, sys.modules[__name__], uploads_secret="s3cret")
        client = TestClient(api, raise_server_exceptions=False)

        def ask(route: str, type_: str = "", action: str = "") -> str:
            return client.post(
                f"/mateu/v3/sync{route}",
                content=json.dumps({
                    "route": route, "consumedRoute": "_empty", "serverSideType": type_, "actionId": action,
                    "componentState": {}, "appState": {}, "parameters": {}, "initiatorComponentId": "x",
                }),
                headers={"content-type": "application/json"},
            ).text

        return ask

    return make


@pytest.mark.parametrize(
    ("file", "how", "pages"),
    [
        ("lay.yaml", "syntax", ["/p-layout"]),
        ("lay.yaml", "missing", ["/p-layout"]),
        ("only.yaml", "syntax", ["/p-only"]),
        ("only.yaml", "missing", ["/p-only"]),
        ("partials/bit.yaml", "syntax", ["/p-part"]),
        ("partials/bit.yaml", "missing", ["/p-part"]),
        ("actions.yaml", "syntax", ["/p-act"]),
        ("sources.yaml", "syntax", ["/p-src"]),
        ("routes.yaml", "syntax", PAGES),
    ],
)
def test_what_depends_on_it_is_refused_and_only_that(app, caplog, file, how, pages):
    ask = app(file, how)
    caplog.clear()
    with caplog.at_level(logging.ERROR):
        answers = {p: ask(p) for p in PAGES}
    assert not [p for p, a in answers.items() if "HUSH" in a]
    assert [p for p, a in answers.items() if "This page is not available." in a] == pages
    said = [r.getMessage() for r in caplog.records if "Refused request" in r.getMessage()]
    assert said and all((f"{file}, line " if how == "syntax" else file) in m for m in said)


@pytest.mark.skipif(not hasattr(os, "getuid") or os.getuid() == 0, reason="the user reads every file")
@pytest.mark.parametrize(("file", "pages"), [("lay.yaml", ["/p-layout"]), ("routes.yaml", PAGES), ("table.yaml", PAGES)])
def test_one_the_process_may_not_read_is_no_different(app, file, pages):
    ask = app(file, "locked", **{"table.yaml": "type: Routes\nroutes: []\n"})
    answers = {p: ask(p) for p in PAGES}
    assert not [p for p, a in answers.items() if "HUSH" in a]
    assert [p for p, a in answers.items() if "This page is not available." in a] == pages


@pytest.mark.parametrize("text", ["type: UI\nbasePath: /shop\nroutes: [inner.yaml]\n: [", "type: UI\nroutes: [inner.yaml]\n"])
def test_a_mount_or_a_file_only_a_mount_lists_declares_routes_too(app, text):
    ask = app(**{"shop.yaml": text, "inner.yaml": "- {route: x, layout: fine.yaml}\n" + ("- [" if text.endswith("]\n") else "")})
    assert "This page is not available." in ask("/p-fine")


@pytest.mark.parametrize(
    ("file", "route", "type_"),
    [("actions.yaml", "/p-act", NAME), ("lay.yaml", "/p-fine", NAME), ("routes.yaml", "/p-ui", f"{__name__}.UnUi")],
)
def test_the_actions_of_those_pages_do_not_run_either(app, file, route, type_):
    assert "HUSH" not in app(file)(route, type_, "act")


def test_the_answer_names_the_file_only_in_development_mode(app, monkeypatch):
    assert "lay.yaml" not in app("lay.yaml")("/p-layout")
    monkeypatch.setattr("mateu_ui.core.dev_specs.enabled", lambda: True)
    answer = app("lay.yaml")("/p-layout")
    assert "lay.yaml, line " in answer
    assert "HUSH" not in answer


def test_an_entry_of_the_catalogue_with_nothing_to_run_still_says_who_may_run_its_id(app):
    ask = app(**{"actions.yaml": "type: Actions\nactions:\n  - {id: act, access: {roles: [boss]}, steps: []}\n"})
    assert "HUSH" not in ask("/p-act", NAME, "act")


def test_one_that_is_yaml_but_no_page_is_no_different(app):
    assert "HUSH" not in app(**{"lay.yaml": "layout: {type: NoSuchThing, id: own, eyesOnly: {roles: [boss]}}\n"})("/p-layout")


FORMS = ['"type": Routes', "type : Routes", "type: !!str Routes", "{type: Routes, routes: [", "  type: Routes", "\ufefftype: Routes", "'type': 'UI'", "- one"]


@pytest.mark.parametrize("head", FORMS)
def test_a_file_of_routes_is_one_however_its_type_is_written(app, head):
    ask = app(**{"more.yaml": f"{head}\n: [unclosed {{\n"})
    assert "This page is not available." in ask("/p-fine")


@pytest.mark.skipif(not hasattr(os, "getuid") or os.getuid() == 0, reason="the user reads every file")
@pytest.mark.parametrize(("folder", "page", "mode"), [("partials", "/p-part", 0), ("partials", "/p-part", 0o444), ("more", "/p-fine", 0)])
def test_a_folder_the_process_may_not_list_or_enter_is_no_different(app, tmp_path, folder, page, mode):
    (tmp_path / folder).mkdir(exist_ok=True)
    ask = app()
    (tmp_path / folder).chmod(mode)
    try:
        assert "This page is not available." in ask(page)
    finally:
        (tmp_path / folder).chmod(0o755)


@pytest.mark.skipif(sys.version_info >= (3, 14), reason="runs on Python 3.11 to 3.13")
@pytest.mark.skipif(not hasattr(os, "getuid") or os.getuid() == 0, reason="the user reads every file")
@pytest.mark.parametrize("mode", [0, 0o444])
def test_a_routes_file_that_a_mount_lists_beside_the_specs(app, tmp_path, mode):
    folder = tmp_path.parent / f"{tmp_path.name}-beside"
    folder.mkdir()
    (folder / "shop.yaml").write_text(
        "type: Routes\nroutes:\n  - {route: un-shown, access: {roles: [boss]}}\n  - {route: fine, access: {roles: [boss]}}\n"
    )
    ask = app(**{"app.yaml": f"type: UI\nbasePath: /\nroutes: [../{folder.name}/shop.yaml]\n"})
    folder.chmod(mode)
    try:
        answers = [ask("/un-shown"), ask("/un-shown", f"{__name__}.UnShown", "act"), ask("/fine")]
    finally:
        folder.chmod(0o755)
    assert not [a for a in answers if "ACTED" in a or "FINE" in a or "UnShown" in a]


def test_a_file_known_by_its_name_not_to_be_one_of_routes_closes_nothing(app):
    ask = app(**{"offline.yaml": "datasets: [unclosed\n: {\n"})
    assert "This page is not available." not in ask("/p-fine")


TABLE = json.loads((Path(__file__).resolve().parents[3] / "conformance/client/unreadable-files.json").read_text(encoding="utf-8"))
NOT_AVAILABLE = "This page is not available."


@pytest.mark.parametrize("one", TABLE["files"], ids=lambda one: repr(one["text"]))
def test_it_closes_what_depends_on_its_kind_and_only_that(app, one):
    uses = "layout: {type: VerticalLayout, content: [{type: ComponentRef, ref: bit}]}\n"
    components = "type: Components\ncomponents:\n  - {id: bit, name: bit, component: {type: VerticalLayout, content: [{type: Button, label: Act, actionId: act}, {type: FormField, id: pick, dataType: string, optionsSource: {ref: src}}]}}\n"
    ask = app("more.yaml", **{"more.yaml": one["text"], "uses-component.yaml": uses, "components.yaml": components})
    asked = [*PAGES, "/uses-component"]
    assert [p for p in asked if NOT_AVAILABLE in ask(p)] == (asked if one["refused"] == ["all"] else one["refused"])


@pytest.mark.parametrize("one", TABLE["views"], ids=lambda one: repr(one["text"]))
def test_the_view_it_names_waits_for_it_however_it_is_named(app, one):
    name = f"{__name__}.UnShown"
    answer = app("shown.yaml", **{"shown.yaml": one["text"].replace("{VIEW}", name) + "\nlayout: {"})("/un-shown", name, "act")
    assert (NOT_AVAILABLE if one["binds"] else "ACTED") in answer
