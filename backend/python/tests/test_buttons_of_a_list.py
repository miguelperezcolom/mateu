"""What the buttons of a list say they answer goes with the list: whoever can't open the list can't open it either.
What closes only the records leaves it open, but for the buttons that the list puts on the page of a record. Java and .NET
have the same test (ButtonsOfAList); TypeScript's methods don't say what they answer."""

import pytest

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.core.action_guard import MateuForbiddenException
from mateu_ui.uidl import (
    AdaptedView, ComponentAdapter, Identity, Listing, Navigable, PostHydrationHandler, button, eyes_only, group_action,
    list_toolbar_button, ui, view_toolbar_button,
)

READS: list[str] = []


class Loads(PostHydrationHandler):
    id: str = ""

    def on_hydrated(self):
        READS.append(self.id)

    @button
    def ring(self):
        pass


class Within(Loads): pass


class OfTheToolbar(Loads):
    held: Within = None


class OfThePage(Loads): pass
class OfAGroup(Loads): pass
class OfARow(Loads): pass
class OfTheRecord(Loads): pass
class Detail(Loads): pass


FORMS = [OfTheToolbar, Within, OfThePage, OfAGroup, OfARow, OfTheRecord]


def adapter(cls):
    class Adapter(ComponentAdapter[cls]):
        def type(self):
            return cls

        def adapt(self, form):
            return AdaptedView(components=[], state={"id": form.id}, actions=["ring"])

        def deserialize(self, state):
            form = cls()
            form.id = state.get("id", "")
            form.on_hydrated()
            return form

    return Adapter


ADAPTERS = [adapter(cls) for cls in FORMS]


class Plain(Listing[Detail], Navigable[Detail, str]):
    def search(self, request, http=None):
        return [Detail()]

    def view(self, id, http=None):
        return Detail()


class Buttons(Plain):
    @list_toolbar_button
    def on_the_ticked(self, rows) -> OfTheToolbar:
        return OfTheToolbar()

    @button
    def on_the_page(self) -> OfThePage:
        return OfThePage()

    @group_action(label="Group")
    def on_a_group(self, value) -> OfAGroup:
        return OfAGroup()

    def on_a_row(self, row) -> OfARow:  # a column names it
        return OfARow()

    @view_toolbar_button
    def on_the_record(self) -> OfTheRecord:
        return OfTheRecord()


@ui("/buttons")
class Bare(Buttons): pass


@ui("/buttons")
@eyes_only(roles=["boss"])
class ForTheBoss(Buttons): pass


@ui("/holds")
class HoldsIt:
    form: OfTheToolbar = None
    name: str = ""


@ui("/answers")
class AnswersIt:
    name: str = ""

    @button
    def open(self) -> OfTheToolbar:
        return OfTheToolbar()


@ui("/open-list")
class OpenList(Plain):
    @list_toolbar_button
    def open(self, rows) -> OfTheToolbar:
        return OfTheToolbar()


class OtherDetail(Loads):
    @button
    def open(self) -> OfTheToolbar:
        return OfTheToolbar()


@ui("/open-records")
class OpenRecords(Listing[Detail], Navigable[OtherDetail, str]):
    def search(self, request, http=None):
        return [Detail()]

    def view(self, id, http=None):
        return OtherDetail()


@ui("/anyone")
class Anyone:
    name: str = ""


def answers(monkeypatch, tmp_path, pages, closed, role="staff"):
    """Whether each form opens, and its button runs: 'refused' always means that nothing was read."""
    rules = "".join(f"  - {{route: '{at}', access: {{roles: [boss]}}}}\n" for at in closed)
    (tmp_path / "routes.yaml").write_text("type: Routes\nroutes:\n" + rules if closed else "type: Routes\nroutes: []\n", encoding="utf-8")
    monkeypatch.setenv("MATEU_SPECS_DIR", str(tmp_path))
    handler = SyncHandler(MateuRegistry(*pages, Anyone, *ADAPTERS), identity_provider=lambda: Identity(name=role, roles=(role,)))
    out = {}
    for form in FORMS:
        said = set()
        for action in ("", "ring"):
            READS.clear()
            try:
                handler.handle(RunActionRq(
                    route="", consumed_route="_empty", server_side_type=type_name(form), action_id=action,
                    initiator_component_id="x", component_state={"id": "7"}, parameters={}))
                said.add("opens" if READS else "nothing")
            except MateuForbiddenException:
                said.add("read" if READS else "refused")
        out[form.__name__] = said.pop() if len(said) == 1 else sorted(said)
    return out


ALL = {form.__name__: "opens" for form in FORMS}
NONE = {form.__name__: "refused" for form in FORMS}


@pytest.mark.parametrize("page, closed, staff", [
    (ForTheBoss, [], NONE),
    (Bare, ["buttons"], NONE),
    (Bare, ["buttons/:id"], {**ALL, "OfTheRecord": "refused"}),
    (Bare, [], ALL),
])
def test_what_the_buttons_of_a_list_answer_goes_with_it(page, closed, staff, monkeypatch, tmp_path):
    assert answers(monkeypatch, tmp_path, [page], closed) == staff
    assert answers(monkeypatch, tmp_path, [page], closed, "boss") == ALL


@pytest.mark.parametrize("closed", [[], ["open-list/:id"]])
@pytest.mark.parametrize("other", [HoldsIt, AnswersIt, OpenList, OpenRecords])
def test_what_an_open_page_shows_too_stays_open(other, closed, monkeypatch, tmp_path):
    staff = answers(monkeypatch, tmp_path, [ForTheBoss, other], closed)
    assert staff == {**NONE, "OfTheToolbar": "opens", "Within": "opens"}
