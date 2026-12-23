"""What a user may not see or change of a row's class doesn't come from their CSV either."""

import sys
from pathlib import Path
from typing import Annotated

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402

from mateu_ui.core import ImportWizard, MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core.route_registry import RouteRegistry  # noqa: E402
from mateu_ui.core.yaml_spec_loader import YamlSpecLoader  # noqa: E402
from mateu_ui.uidl import EyesOnly, Hidden, Identity, Max, ReadOnly, ReadOnlyUnless, Required, ui  # noqa: E402

BOSS = ("boss",)


class Good:
    name: str | None = None
    secret: Annotated[str | None, EyesOnly(roles=BOSS)] = None
    lock: Annotated[str | None, ReadOnlyUnless(roles=BOSS)] = "as new"
    ro: Annotated[str | None, ReadOnly()] = None
    hid: Annotated[str | None, Hidden()] = None


class Strict:
    name: str | None = None
    secret: Annotated[str | None, EyesOnly(roles=BOSS), Required()] = None


class Capped:
    name: str | None = None
    secret: Annotated[int, EyesOnly(roles=BOSS), Max(5)] = 987654


class Locked:
    name: str | None = None
    lock: Annotated[str | None, ReadOnlyUnless(roles=BOSS), Required()] = None


class Filed:
    name: str | None = None
    price: str | None = None
    cost: str | None = None


class Taking:
    got: list = []

    def import_rows(self, rows):
        Taking.got = rows


@ui("roles-good")
class GoodImport(Taking, ImportWizard[Good]):
    pass


@ui("roles-strict")
class StrictImport(Taking, ImportWizard[Strict]):
    pass


@ui("roles-capped")
class CappedImport(Taking, ImportWizard[Capped]):
    pass


@ui("roles-locked")
class LockedImport(Taking, ImportWizard[Locked]):
    pass


@ui("roles-filed")
class FiledImport(Taking, ImportWizard[Filed]):
    pass


MODULE = sys.modules[__name__]
CSV = "name,secret,lock,ro,hid\nAna,FS,FL,FR,FH\n"


class Run:
    """The wizard as a browser goes through it."""

    def __init__(self, wizard, csv, role="staff", specs=None, mapping=None):
        Taking.got = []
        self.handler = SyncHandler(MateuRegistry(MODULE), identity_provider=lambda: Identity(name=role, roles=(role,)))
        if specs is not None:
            self.handler.routes = RouteRegistry(str(specs))
            self.handler.yaml_specs = YamlSpecLoader(str(specs), self.handler.routes)
        self.wizard = wizard
        start = self.ask({}, "")
        self.mapped = self.ask({**start, "pasted": csv}, "next")
        self.offered = self.said
        self.targets = [m["targetField"] for m in self.mapped["mappings"]]
        for column, target in (mapping or {}).items():
            next(m for m in self.mapped["mappings"] if m["csvColumn"] == column)["targetField"] = target
        self.report = self.ask(self.mapped, "next")
        self.reported = self.said
        self.ask(self.report, "doImport")
        self.rows = Taking.got

    def ask(self, state, action):
        answer = self.handler.handle(
            RunActionRq(action_id=action, server_side_type=type_name(self.wizard), component_state=state)
        ).model_dump(by_alias=True, mode="json")
        self.said = str(answer)
        return answer["fragments"][0]["component"]["initialData"]

    @property
    def issues(self):
        return [(i["column"], i["value"], i["problem"]) for i in self.report["issues"]]


def values(row):
    return (row.name, row.secret, row.lock, row.ro, row.hid)


def test_a_restricted_field_is_neither_offered_nor_mapped_nor_assigned():
    run = Run(GoodImport, CSV)
    assert run.targets == ["name", "", "", "ro", "hid"]
    assert "'value': 'secret'" not in run.offered and "'value': 'lock'" not in run.offered
    assert [values(r) for r in run.rows] == [("Ana", None, "as new", "FR", "FH")]
    assert run.report["columnsLeftOut"] == 2 and "Columns left out" in run.reported


def test_who_has_the_role_imports_them_all():
    run = Run(GoodImport, CSV, role="boss")
    assert "'value': 'secret'" in run.offered
    assert [values(r) for r in run.rows] == [("Ana", "FS", "FL", "FR", "FH")]
    assert run.report["columnsLeftOut"] == 0


@pytest.mark.parametrize("target", ["secret", "lock"])
def test_a_mapping_that_names_one_is_answered_as_one_that_doesnt_exist(target):
    forged, unknown = (Run(GoodImport, CSV, mapping={"secret": t}) for t in (target, "nothing"))
    assert forged.rows == [] and forged.issues == [("secret", target, "Unknown target field")]
    assert unknown.issues == [("secret", "nothing", "Unknown target field")]
    assert forged.report["columnsLeftOut"] == unknown.report["columnsLeftOut"] == 2


def test_the_count_doesnt_say_which_columns_are_fields():
    guessed, invented = Run(GoodImport, "name,secret\nAna,x\n"), Run(GoodImport, "name,zzz\nAna,x\n")
    assert guessed.report["columnsLeftOut"] == invented.report["columnsLeftOut"] == 1
    assert guessed.targets == invented.targets == ["name", ""]
    assert Run(GoodImport, "name,name\nAna,Eva\n").report["columnsLeftOut"] == 1


def test_a_csv_without_those_columns():
    run = Run(GoodImport, "name\nAna\n")
    assert [values(r) for r in run.rows] == [("Ana", None, "as new", None, None)] and run.report["columnsLeftOut"] == 0


def test_a_row_that_needs_a_value_the_user_cant_give():
    hidden = ("", "", "This row needs a value that you can't give")
    for wizard in (StrictImport, CappedImport):
        run = Run(wizard, "name,secret\nAna,3\n")
        assert run.rows == [] and run.issues == [hidden]
        assert "987654" not in run.reported
        assert len(Run(wizard, "name,secret\nAna,3\n", role="boss").rows) == 1
    seen = Run(LockedImport, "name,lock\nAna,x\n")
    assert seen.rows == [] and seen.issues == [("lock", "", "Must not be empty")]


def test_the_roles_a_definition_file_of_the_class_says(tmp_path):
    (tmp_path / "routes.yaml").write_text(
        f"type: Routes\nroutes:\n  - {{route: filed, viewModel: '{__name__}.Filed', layout: filed.yaml}}\n")
    (tmp_path / "filed.yaml").write_text(
        "layout:\n  type: VerticalLayout\n  content:\n    - {type: FormField, id: name}\n"
        "    - {type: FormField, id: price, eyesOnly: boss}\n    - {type: FormField, id: cost, readOnlyUnless: boss}\n")
    csv = "name,price,cost\nAna,1,2\n"
    run = Run(FiledImport, csv, specs=tmp_path)
    assert run.targets == ["name", "", ""] and [(r.name, r.price, r.cost) for r in run.rows] == [("Ana", None, None)]
    boss = Run(FiledImport, csv, specs=tmp_path, role="boss")
    assert [(r.name, r.price, r.cost) for r in boss.rows] == [("Ana", "1", "2")]


def test_outside_a_request_nobody_has_a_role():
    wizard = GoodImport()
    assert [value for value, _ in wizard.options("targetField")] == ["", "name", "ro", "hid"]
