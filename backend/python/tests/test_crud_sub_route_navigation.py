"""A page overriding a crud's sub-screen through an authored route answers instead of the crud and gets the
crud's navigation (Java's ``CrudSubRouteNavigation``)."""

from __future__ import annotations

import json
from dataclasses import dataclass

import pytest

from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.core.registry import MateuRegistry, type_name
from mateu_ui.uidl.components import Markdown
from mateu_ui.core.sync_handler import RunActionRq, SyncHandler
from mateu_ui.core.yaml_access import Access
from mateu_ui.uidl import (
    Crud, ItemOverview, Message, app, button, menu_item, no_crud_navigation, read_only, title, toolbar, ui,
)


@dataclass
class Student:
    id: str = ""
    name: str = ""


class Base(Crud[Student]):
    def fetch(self, search=None):
        return [Student("s1", "Ada")]

    def get(self, id):
        return Student("s1", "Ada") if id == "s1" else None

    def save(self, item):
        return item.id

    def delete(self, ids):
        pass


@ui("/students")
@title("Students")
class Students(Base):
    pass


@ui("/read-only-students")
@title("Read only")
@read_only
class ReadOnlyStudents(Base):
    pass


class StudentPage(ItemOverview):
    body: Markdown = Markdown("the authored student page")

    @toolbar()
    def ping(self):
        return Message("pinged")


class Plain:
    id: str = ""
    name: str = "authored"


class StudentEditor(Plain):
    pass


class StudentCreator(Plain):
    @button()
    def keep(self):
        return Message("kept")


class ReadOnlyStudentPage(Plain):
    pass


@no_crud_navigation
class CustomStudentPage(Plain):
    pass


class OwnEditStudentPage(Plain):
    @toolbar()
    def edit(self):
        return Message("my own edit")


class Routes(RouteEntrySupplier):
    def routes(self):
        return [
            RouteEntry(route=route, view_model=type_name(cls))
            for route, cls in (
                ("students/new", StudentCreator), ("students/:id", StudentPage),
                ("students/:id/edit", StudentEditor), ("read-only-students/:id", ReadOnlyStudentPage),
                ("students/:id/custom", CustomStudentPage),
            )
        ]


class CustomRoutes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route="students/:id", view_model=type_name(CustomStudentPage))]


class OwnRoutes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route="students/:id", view_model=type_name(OwnEditStudentPage))]


def run(route, cls=None, action_id="", routes=Routes, state=None):
    handler = SyncHandler(MateuRegistry(Students, ReadOnlyStudents, routes))
    return json.loads(handler.handle(RunActionRq(
        route=route, consumed_route="_empty", server_side_type=type_name(cls) if cls else None,
        action_id=action_id, component_state=state or {}, parameters={},
    )).model_dump_json(by_alias=True))


def page(answer):
    found = []

    def walk(node):
        if isinstance(node, dict):
            if node.get("type") == "Page":
                found.append(node)
            for child in node.values():
                walk(child)
        elif isinstance(node, list):
            for child in node:
                walk(child)

    walk(answer["fragments"])
    return found[0] if found else {}


def ids(answer, where):
    return [b["actionId"] for b in page(answer).get(where) or []]


def labels(answer, where):
    return [b["label"] for b in page(answer).get(where) or []]


def actions(answer):
    return [a["id"] for a in answer["fragments"][0]["component"]["actions"]]


def navigated(answer):
    return [c["data"] for c in answer["commands"] if c["type"] == "NavigateTo"]


def test_the_authored_pages_answer_instead_of_the_crud():
    for route, cls in (("students/s1", StudentPage), ("students/s1/edit", StudentEditor),
                       ("students/new", StudentCreator)):
        assert run(route)["fragments"][0]["component"]["serverSideType"] == type_name(cls)
        assert run(route, Students)["fragments"][0]["component"]["serverSideType"] == type_name(cls)


def test_the_record_page_gets_back_to_list_and_edit_beside_its_own_toolbar():
    answer = run("students/s1")
    assert ids(answer, "toolbar") == ["ping", "cancel-view", "edit"]
    assert labels(answer, "toolbar")[1:] == ["Back to list", "Edit"]
    assert {"ping", "cancel-view", "edit"} <= set(actions(answer))


def test_the_editor_and_the_creation_page_get_cancel():
    assert ids(run("students/s1/edit"), "buttons") == ["cancel-edit"]
    creator = run("students/new")
    assert ids(creator, "buttons") == ["keep", "cancel-new"]
    assert labels(creator, "buttons")[-1] == "Cancel"


@pytest.mark.parametrize("route,cls,action,target", [
    ("students/s1", StudentPage, "cancel-view", "/students"),
    ("students/s1", StudentPage, "edit", "/students/s1/edit"),
    ("students/s1/edit", StudentEditor, "cancel-edit", "/students/s1"),
    ("students/new", StudentCreator, "cancel-new", "/students"),
])
def test_the_injected_actions_navigate(route, cls, action, target):
    assert navigated(run(route, cls, action)) == [target]


def test_the_page_s_own_methods_still_run():
    assert run("students/s1", StudentPage, "ping")["messages"][0]["text"] == "pinged"
    assert run("students/new", StudentCreator, "keep")["messages"][0]["text"] == "kept"


def test_a_read_only_crud_offers_no_edit():
    answer = run("read-only-students/s1")
    assert ids(answer, "toolbar") == ["cancel-view"]
    assert navigated(run("read-only-students/s1", ReadOnlyStudentPage, "cancel-view")) == ["/read-only-students"]
    with pytest.raises(MateuForbiddenException):
        run("read-only-students/s1", ReadOnlyStudentPage, "edit")


def test_a_page_may_opt_out_and_still_overrides():
    answer = run("students/s1", routes=CustomRoutes)
    assert answer["fragments"][0]["component"]["serverSideType"] == type_name(CustomStudentPage)
    assert "cancel-view" not in json.dumps(answer)


def test_the_page_s_own_edit_wins():
    assert ids(run("students/s1", routes=OwnRoutes), "toolbar") == ["edit", "cancel-view"]
    answer = run("students/s1", OwnEditStudentPage, "edit", routes=OwnRoutes)
    assert navigated(answer) == [] and answer["messages"][0]["text"] == "my own edit"


def test_without_an_authored_page_the_crud_answers():
    assert run("students/s1/edit", Students, routes=CustomRoutes)["fragments"][0]["component"][
        "serverSideType"] == type_name(Students)


@app("School")
class School:
    @menu_item("Students")
    def students(self) -> "Students":
        return Students()


@app("Academy")
@ui("/academy")
class Academy:
    @menu_item("Pupils", group="Office")
    def pupils(self) -> "Pupils":
        return Pupils()


@ui("/academy/office/pupils")
class Pupils(Base):
    pass


class PupilPage(Plain):
    pass


class MountedRoutes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route="academy/office/pupils/:id", view_model=type_name(PupilPage))]


@pytest.mark.parametrize("sent_as", [None, "app"])
@pytest.mark.parametrize("app_type,crud,routes,route,view", [
    (School, Students, Routes, "students/s1", StudentPage),
    (Academy, Pupils, MountedRoutes, "academy/office/pupils/s1", PupilPage),
])
def test_under_an_app_too(sent_as, app_type, crud, routes, route, view):
    handler = SyncHandler(MateuRegistry(app_type, crud, routes))
    answer = json.loads(handler.handle(RunActionRq(
        route=route, consumed_route="", server_side_type=type_name(app_type) if sent_as else None,
        component_state={}, parameters={},
    )).model_dump_json(by_alias=True))
    assert answer["fragments"][0]["component"]["serverSideType"] == type_name(view)
    assert "cancel-view" in ids(answer, "toolbar")


@ui("/other-students")
class OtherStudents(Base):
    pass


def test_a_list_inside_the_page_loads_itself():
    handler = SyncHandler(MateuRegistry(Students, OtherStudents, Routes))
    answer = json.loads(handler.handle(RunActionRq(
        route="students/s1", consumed_route="", server_side_type=type_name(OtherStudents), component_state={},
        parameters={},
    )).model_dump_json(by_alias=True))
    assert answer["fragments"][0]["component"]["serverSideType"] == type_name(OtherStudents)


@ui("/numbered")
class Numbered(Base):
    def get(self, id):
        return Student(str(int(id)), "Ada") if id.isdigit() else None


class NumberedPage(Plain):
    @button()
    def hit(self):
        return Message("hit")


class ClosedRecordRoutes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route="numbered/:id", view_model=type_name(NumberedPage)),
                RouteEntry(route="numbered/7", access=Access(roles=("boss",)))]


@pytest.mark.parametrize("action", ["", "hit"])
def test_a_record_closed_in_the_crud_is_closed_in_the_page(action):
    handler = SyncHandler(MateuRegistry(Numbered, ClosedRecordRoutes))

    def ask(route):
        return handler.handle(RunActionRq(
            route=route, consumed_route="", server_side_type=type_name(NumberedPage) if action else None,
            action_id=action, component_state={}, parameters={}))

    ask("numbered/8")
    for closed in ("numbered/7", "numbered/07"):
        with pytest.raises(MateuForbiddenException):
            ask(closed)


@ui("/yard/rooms")
class YardRooms(Base):
    pass


class ClosedCreationRoutes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route="yard/rooms/new", view_model=type_name(NumberedPage)),
                RouteEntry(route="yard/:what/new", access=Access(roles=("boss",)))]


@pytest.mark.parametrize("action", ["", "hit"])
def test_a_creation_closed_in_the_crud_is_closed_in_the_page(action):
    handler = SyncHandler(MateuRegistry(YardRooms, ClosedCreationRoutes))
    with pytest.raises(MateuForbiddenException):
        handler.handle(RunActionRq(
            route="yard/rooms/new", consumed_route="", server_side_type=type_name(NumberedPage) if action else None,
            action_id=action, component_state={}, parameters={}))
