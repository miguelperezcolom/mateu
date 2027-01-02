"""What the cases added in Java (ports 4): a listing class that scrolls without end, a component that a rule hides,
the option a context selector starts with, a Kanban column's limit and the Code viewer."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import ComponentTreeSupplier, Editable, Hidden, Listing, ListingData, Navigable, action, app, app_context, ui
from mateu_ui.uidl import components as fl


@dataclass
class Row:
    id: str = ""
    guest: str = ""


class Rows(Listing[Row]):
    def search(self, request, http=None):
        return ListingData.of([Row("1", "Ann")])


@ui("c5-plain")
class Plain(Rows):
    pass


@ui("c5-feed")
class Feed(Rows):
    def infinite_scrolling(self):
        return True


@ui("c5-asks")
class Asks(Rows):
    def searches_on_opening(self):
        return False


@ui("c5-opens")
class Opens(Rows, Navigable[Row, str]):
    def view(self, id):
        return Row(id)

    def infinite_scrolling(self):
        return True

    def bulk_bar(self):
        return True

    def searches_on_opening(self):
        return False


@ui("c5-edits")
class Edits(Rows, Editable[Row, str]):
    def infinite_scrolling(self):
        return True

    def searches_on_opening(self):
        return False


@ui("c5-holder")
class Holder:
    show: bool = False
    ruled: Annotated[fl.Component, Hidden("!state.show")] = fl.Text("ruled content")
    plain: fl.Component = fl.Text("plain content")


def wire(cls):
    registry = MateuRegistry([sys_module()])
    return SyncHandler(registry).handle(
        RunActionRq(server_side_type=type_name(cls), route=cls.__mateu_ui__)
    ).model_dump(by_alias=True, mode="json")


def sys_module():
    import sys

    return sys.modules[__name__]


def walk(node):
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from walk(value)
    elif isinstance(node, list):
        for value in node:
            yield from walk(value)


def crud_of(answer):
    return next(n for n in walk(answer) if n.get("type") == "Crud")


def opening(answer):
    return [n for n in walk(answer) if n.get("type") == "OnLoad" and n.get("actionId") == "search"]


def test_a_listing_class_scrolls_without_end_when_it_says_so():
    assert crud_of(wire(Plain))["infiniteScrolling"] is False
    assert crud_of(wire(Feed))["infiniteScrolling"] is True


def test_a_listing_that_waits_for_the_query_does_not_search_as_it_opens():
    assert opening(wire(Plain))
    assert not opening(wire(Asks))


def test_a_navigable_or_editable_listing_keeps_what_its_class_says():
    opens = wire(Opens)
    assert crud_of(opens)["infiniteScrolling"] is True
    assert crud_of(opens)["bulkBar"] is True
    assert not opening(opens)
    assert crud_of(wire(Edits))["infiniteScrolling"] is True
    assert not opening(wire(Edits))


def test_a_component_with_a_rule_carries_the_name_the_rule_says():
    holders = [n["id"] for n in walk(wire(Holder)) if (n.get("metadata") or {}).get("type") == "CustomField"]
    assert holders == ["ruled", "fieldId"]


@ui("c5-app")
@app("Selectors")
class SelectorApp:
    @app_context("City", default_value="madrid")
    def city(self):
        return [("palma", "Palma"), ("madrid", "Madrid")]

    @app_context("Hotel")
    def hotel(self):
        return [("one", "One")]


def test_a_context_selector_says_its_default_only_when_it_has_one():
    selectors = next(n for n in walk(wire(SelectorApp)) if "contextSelectors" in n)["contextSelectors"]
    assert selectors[0]["defaultValue"] == "madrid"
    assert "defaultValue" not in selectors[1]


SOURCE = 'if (a) {\n\tb = "${state.x} <b>";\n}\n'


@ui("c5-code")
class CodePage:
    file: fl.Component = fl.Code(id="file", code=SOURCE, before="", file_name="A.java", line_action_id="comment")
    bare: fl.Component = fl.Code(code=None, first_line=1)
    board: fl.Component = fl.Kanban(columns=[fl.KanbanColumn("a", "A", limit=5), fl.KanbanColumn("b", "B")])

    @action()
    def comment(self):
        return None


def test_the_code_travels_untouched_and_its_line_action_is_advertised():
    answer = wire(CodePage)
    codes = [n for n in walk(answer) if n.get("type") == "Code"]
    assert codes == [
        {"type": "Code", "code": SOURCE, "before": "", "fileName": "A.java", "lineActionId": "comment"},
        {"type": "Code", "code": ""},
    ]
    assert "comment" in [a["id"] for a in answer["fragments"][0]["component"]["actions"]]
    columns = next(n for n in walk(answer) if n.get("type") == "Kanban")["columns"]
    assert columns[0]["limit"] == 5 and "limit" not in columns[1]


@ui("c5-review")
class ReviewPage(ComponentTreeSupplier):
    """A form under a line of the code: its field is the page's and its button runs an action of the page."""

    comment: str = ""
    said: str = ""

    def component(self):
        return fl.Code(
            code="a", before="b", side_by_side=True, notes=[fl.CodeNote(line=1, content=fl.VerticalLayout(content=(
                fl.FormField(id="comment", field_id="comment", data_type="string"),
                fl.Button(label="Say", action_id="say"),
                fl.Text(self.said),
            )))])

    @action()
    def say(self):
        self.said = "Said: " + self.comment
        return self


def test_a_note_holds_a_form_whose_field_and_action_are_the_pages():
    first = wire(ReviewPage)
    code = next(n for n in walk(first) if n.get("type") == "Code")
    assert code["sideBySide"] is True
    assert code["notes"][0]["line"] == 1 and "endLine" not in code["notes"][0]
    assert [n["fieldId"] for n in walk(code["notes"]) if n.get("type") == "FormField"] == ["comment"]
    assert "say" in [a["id"] for a in first["fragments"][0]["component"]["actions"]]
    registry = MateuRegistry([sys_module()])
    answer = SyncHandler(registry).handle(RunActionRq(
        server_side_type=type_name(ReviewPage), route="c5-review", action_id="say",
        component_state={"comment": "Why?"},
    )).model_dump(by_alias=True, mode="json")
    assert any(n.get("text") == "Said: Why?" for n in walk(answer))
