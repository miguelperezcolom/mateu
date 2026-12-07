"""YAML access keys — the data twin of EyesOnly/ReadOnlyUnless/DisabledUnless, enforced on the
server per request (the Python mirror of Java's YamlAccessSyncTest): a route with ``access:`` answers
403 (sub-routes too), a component ``eyesOnly:`` is removed, ``readOnlyUnless:`` locks fields (and
their client values are dropped), ``disabledUnless:`` disables a button, and a declared action with
``access:`` disables the buttons naming it and is refused when invoked."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuForbiddenException, MateuRegistry, RunActionRq, SyncHandler  # noqa: E402
from mateu_ui.core import yaml_access  # noqa: E402
from mateu_ui.core.route_registry import RouteRegistry  # noqa: E402
from mateu_ui.core.yaml_spec_loader import YamlSpecLoader  # noqa: E402
from mateu_ui.uidl import Access, Identity  # noqa: E402

MODULE = sys.modules[__name__]

PAGE = """
actions:
  - id: delete
    access: {roles: [manager]}
layout:
  type: VerticalLayout
  content:
    - {type: Text, text: "Everybody"}
    - {type: Text, text: "Secret salary band", eyesOnly: {roles: [hr]}}
    - {type: FormField, id: salary, label: Salary, readOnlyUnless: {roles: [hr]}}
    - {type: FormField, id: name, label: Name}
    - {type: Button, label: Approve, actionId: approve, disabledUnless: [manager]}
    - {type: Button, label: Delete, actionId: delete}
"""


def specs(tmp_path: Path) -> Path:
    (tmp_path / "routes.yaml").write_text(
        "routes:\n"
        "  - route: people\n    layout: people.yaml\n"
        "  - route: admin/users\n    layout: users.yaml\n    access: {roles: [admin]}\n"
        "    children:\n      - route: audit\n        layout: users.yaml\n"
    )
    (tmp_path / "people.yaml").write_text(PAGE)
    (tmp_path / "users.yaml").write_text("type: Text\ntext: Users\n")
    return tmp_path


def handler(directory: Path, roles=()) -> SyncHandler:
    h = SyncHandler(
        MateuRegistry(MODULE),
        identity_provider=(lambda: Identity(roles=tuple(roles))) if roles is not None else None,
    )
    h.routes = RouteRegistry(str(directory))
    h.yaml_specs = YamlSpecLoader(str(directory), h.routes)
    return h


def wire(h: SyncHandler, route: str, **kw) -> str:
    return json.dumps(h.handle(RunActionRq(route=route, **kw)).model_dump(by_alias=True, mode="json"))


def test_access_shorthands_parse_to_roles():
    assert yaml_access.access_of("admin") == Access(roles=("admin",))
    assert yaml_access.access_of(["a", "b"]) == Access(roles=("a", "b"))
    assert yaml_access.access_of({"scopes": ["x"]}) == Access(scopes=("x",))
    assert yaml_access.access_of({}) is None


def test_a_restricted_route_is_refused_with_403_and_so_are_its_children(tmp_path):
    h = handler(specs(tmp_path), roles=("viewer",))
    with pytest.raises(MateuForbiddenException):
        h.handle(RunActionRq(route="/admin/users"))
    with pytest.raises(MateuForbiddenException):
        h.handle(RunActionRq(route="/admin/users/audit"))
    with pytest.raises(MateuForbiddenException):
        h.handle(RunActionRq(route="/admin/users/new"))  # a sub-path of the restricted entry


def test_a_restricted_route_is_served_to_an_authorized_caller(tmp_path):
    assert "Users" in wire(handler(specs(tmp_path), roles=("admin",)), "/admin/users")


def test_no_identity_is_denied(tmp_path):
    with pytest.raises(MateuForbiddenException):
        handler(specs(tmp_path), roles=None).handle(RunActionRq(route="/admin/users"))


def test_components_follow_the_callers_identity(tmp_path):
    out = wire(handler(specs(tmp_path), roles=("viewer",)), "/people")
    assert "Everybody" in out
    assert "Secret salary band" not in out
    assert "eyesOnly" not in out and "readOnlyUnless" not in out
    payload = json.loads(out)
    fields = list(_walk(payload, lambda n: n.get("type") == "FormField"))
    salary = next(f for f in fields if f.get("fieldId") == "salary")
    name = next(f for f in fields if f.get("fieldId") == "name")
    assert salary.get("readOnly") is True
    assert not name.get("readOnly")
    buttons = {b.get("actionId"): b for b in _walk(payload, lambda n: n.get("type") == "Button")}
    assert buttons["approve"].get("disabled") is True
    assert buttons["delete"].get("disabled") is True  # names an action the caller may not run


def test_an_authorized_caller_sees_everything_enabled(tmp_path):
    out = wire(handler(specs(tmp_path), roles=("hr", "manager")), "/people")
    payload = json.loads(out)
    assert "Secret salary band" in out
    salary = next(
        f for f in _walk(payload, lambda n: n.get("type") == "FormField") if f.get("fieldId") == "salary"
    )
    assert not salary.get("readOnly")
    buttons = {b.get("actionId"): b for b in _walk(payload, lambda n: n.get("type") == "Button")}
    assert not buttons["approve"].get("disabled")
    assert not buttons["delete"].get("disabled")


def test_a_refused_declared_action_is_403_when_invoked(tmp_path):
    h = handler(specs(tmp_path), roles=("viewer",))
    with pytest.raises(MateuForbiddenException):
        h.handle(RunActionRq(route="/people", action_id="delete"))
    with pytest.raises(MateuForbiddenException):
        h.handle(
            RunActionRq(route="/people", action_id="__restfetch__", parameters={"_sourceId": "delete"})
        )


def test_locked_field_values_are_dropped_from_the_incoming_state(tmp_path):
    h = handler(specs(tmp_path), roles=("viewer",))
    rq = h._guard_yaml_access(
        RunActionRq(route="/people", action_id="save", component_state={"salary": 1, "name": "Ann"})
    )
    assert rq.component_state == {"name": "Ann"}
    hr = handler(specs(tmp_path), roles=("hr",))
    rq = hr._guard_yaml_access(
        RunActionRq(route="/people", action_id="save", component_state={"salary": 1, "name": "Ann"})
    )
    assert rq.component_state == {"salary": 1, "name": "Ann"}


def test_menu_items_and_links_to_refused_routes_are_removed():
    tree = {
        "type": "AppShell",
        "menu": [
            {"type": "RouteLink", "label": "Home", "route": "home"},
            {"type": "RouteLink", "label": "Users", "route": "admin/users"},
            {"type": "RouteLink", "label": "Reports", "route": "reports", "access": "boss"},
            {"type": "Menu", "label": "Admin", "submenu": [{"type": "RouteLink", "route": "x", "access": "boss"}]},
        ],
    }
    applied = yaml_access.apply(tree, lambda gate: False, lambda route: route != "admin/users")
    labels = [i.get("label") for i in applied.tree["menu"]]
    assert labels == ["Home"]


def _walk(node, pred):
    if isinstance(node, dict):
        if pred(node):
            yield node
        for v in node.values():
            yield from _walk(v, pred)
    elif isinstance(node, list):
        for v in node:
            yield from _walk(v, pred)


CATALOGUE = """
type: Actions
actions:
  - id: purge
    access: {roles: [admin]}
    steps: [{type: Navigate, route: /purged}]
  - id: refresh
    steps: [{type: Navigate, route: /people}]
  - id: own
    access: {roles: [admin]}
    steps: [{type: Navigate, route: /x}]
"""

CATALOGUE_PAGE = """
actions:
  - id: own
    steps: [{type: Navigate, route: /mine}]
layout:
  type: VerticalLayout
  content:
    - {type: Button, label: Purge, actionId: purge}
    - {type: Button, label: Refresh, actionId: refresh}
    - {type: Button, label: Own, actionId: own}
"""


def catalogue_handler(tmp_path: Path, roles) -> SyncHandler:
    from mateu_ui.core.action_registry import ActionRegistry

    (tmp_path / "routes.yaml").write_text("routes:\n  - route: tools\n    layout: tools.yaml\n")
    (tmp_path / "tools.yaml").write_text(CATALOGUE_PAGE)
    (tmp_path / "catalogue.yaml").write_text(CATALOGUE)
    h = handler(tmp_path, roles=roles)
    h.action_catalog = ActionRegistry(str(tmp_path))
    h.mapper.action_catalog = h.action_catalog
    h.yaml_specs.action_catalog = h.action_catalog
    return h


def test_a_restricted_catalogue_action_is_enforced_like_a_page_action(tmp_path):
    h = catalogue_handler(tmp_path, roles=("viewer",))
    # the catalogue shipped on the wire leaves it out for this caller…
    assert [a.id for a in h.action_catalog.wire(h.mapper.authorized)] == ["refresh"]
    referenced = h.action_catalog.referenced_by(["purge", "refresh"], set(), h.mapper.authorized)
    assert [e.id for e in referenced] == ["refresh"]
    # …buttons naming it are disabled (OWNER FIRST: `own` is the page's, not the catalogue's)…
    payload = json.loads(wire(h, "/tools"))
    buttons = {b.get("actionId"): b for b in _walk(payload, lambda n: n.get("type") == "Button")}
    assert buttons["purge"].get("disabled") is True
    assert not buttons["refresh"].get("disabled")
    assert not buttons["own"].get("disabled")
    # …and a call that reaches the server anyway is refused (dispatched or proxied by source id).
    with pytest.raises(MateuForbiddenException):
        h.handle(RunActionRq(route="/tools", action_id="purge"))
    with pytest.raises(MateuForbiddenException):
        h.handle(
            RunActionRq(route="/tools", action_id="__restfetch__", parameters={"_sourceId": "purge"})
        )
    h._guard_yaml_access(RunActionRq(route="/tools", action_id="own"))  # the page's own: allowed


def test_an_authorized_caller_gets_the_restricted_catalogue_action(tmp_path):
    h = catalogue_handler(tmp_path, roles=("admin",))
    assert {a.id for a in h.action_catalog.wire(h.mapper.authorized)} == {"purge", "refresh", "own"}
    payload = json.loads(wire(h, "/tools"))
    buttons = {b.get("actionId"): b for b in _walk(payload, lambda n: n.get("type") == "Button")}
    assert not buttons["purge"].get("disabled")
    h._guard_yaml_access(RunActionRq(route="/tools", action_id="purge"))


def test_a_guarded_section_in_a_partial_is_applied_like_an_inline_one(tmp_path):
    # the access keys and i18n texts of a partial are the page's: inlined as source before the
    # per-caller passes (Java YamlPartials), never lost by building the partial first
    (tmp_path / "routes.yaml").write_text("routes:\n  - route: staff\n    layout: staff.yaml\n")
    (tmp_path / "staff.yaml").write_text(
        "layout:\n  type: VerticalLayout\n  content:\n"
        "    - {type: Text, text: Public text}\n"
        "    - {type: Partial, ref: payroll}\n"
    )
    (tmp_path / "partials").mkdir()
    (tmp_path / "partials" / "payroll.yaml").write_text(
        "content:\n  - {type: Text, text: Secret salary table, eyesOnly: {roles: [hr]}}\n"
    )
    anonymous = wire(handler(tmp_path, roles=()), "/staff")
    assert "Public text" in anonymous
    assert "Secret salary table" not in anonymous
    assert "Secret salary table" in wire(handler(tmp_path, roles=("hr",)), "/staff")


class StaffView:
    """A CODE view model a YAML layout is drawn inside (the parity case of Java's
    JavaPagePartialAccessSyncTest: YAML embedded in a code page keeps its access keys)."""

    bonus: float = 0


def test_a_guarded_partial_drawn_inside_a_code_page_is_applied_for_the_caller(tmp_path):
    from mateu_ui.core import type_name

    (tmp_path / "routes.yaml").write_text(
        "routes:\n  - route: staff-code\n    layout: staff-code.yaml\n"
        f"    viewModel: {type_name(StaffView)}\n"
    )
    (tmp_path / "staff-code.yaml").write_text(
        "layout:\n  type: VerticalLayout\n  content:\n"
        "    - {type: Text, text: Public text}\n"
        "    - {type: Partial, ref: payroll}\n"
    )
    (tmp_path / "partials").mkdir()
    (tmp_path / "partials" / "payroll.yaml").write_text(
        "content:\n"
        "  - {type: Text, text: Secret salary table, eyesOnly: {roles: [hr]}}\n"
        "  - {type: FormField, id: bonus, label: Bonus, dataType: number,"
        " readOnlyUnless: {roles: [hr]}}\n"
    )
    guest = wire(handler(tmp_path, roles=()), "/staff-code")
    assert "Public text" in guest
    assert "Secret salary table" not in guest
    assert "eyesOnly" not in guest and "readOnlyUnless" not in guest
    assert "Secret salary table" in wire(handler(tmp_path, roles=("hr",)), "/staff-code")



def _typed_root_partial_specs(tmp_path: Path, partial: str) -> Path:
    (tmp_path / "routes.yaml").write_text("routes:\n  - route: vault\n    layout: vault.yaml\n")
    (tmp_path / "vault.yaml").write_text(
        "layout:\n  type: VerticalLayout\n  content:\n"
        "    - {type: Text, text: Public text}\n"
        "    - {type: Partial, ref: secret-card}\n"
    )
    (tmp_path / "partials").mkdir()
    (tmp_path / "partials" / "secret-card.yaml").write_text(partial)
    return tmp_path


# The reported shape: a partial whose ROOT is a typed component with a `content:` list. The Card
# and its access keys ARE the partial — only a type-less `content:` document is a list to splice.
REPORTED_PARTIAL = (
    "type: Card\ntitle: Secret\neyesOnly: ADMIN\ncontent:\n  - type: Text\n    text: confidential\n"
)

# The same defect on a container whose `content:` list is valid for its type.
GUARDED_LAYOUT_PARTIAL = (
    "type: VerticalLayout\nid: vault-box\nstyle: 'gap: 1rem'\neyesOnly: ADMIN\ncontent:\n"
    "  - {type: Text, text: Secret}\n"
    "  - {type: Text, text: confidential}\n"
)


def _types(payload: str) -> list[str]:
    return [n.get("type") for n in _walk(json.loads(payload), lambda n: isinstance(n.get("type"), str))]


def test_a_typed_partial_root_keeps_its_access_keys_reported_card(tmp_path):
    directory = _typed_root_partial_specs(tmp_path, REPORTED_PARTIAL)
    guest = wire(handler(directory, roles=()), "/vault")
    assert "Public text" in guest
    assert "confidential" not in guest
    assert "Card" not in _types(guest)
    admin = wire(handler(directory, roles=("ADMIN",)), "/vault")
    # the Card survives composition (its list `content:` is not a valid Card slot, so the builder
    # draws it empty — but it is never dissolved into unguarded children)
    assert "Card" in _types(admin)


def test_a_typed_partial_root_keeps_its_access_keys_and_metadata(tmp_path):
    directory = _typed_root_partial_specs(tmp_path, GUARDED_LAYOUT_PARTIAL)
    guest = wire(handler(directory, roles=()), "/vault")
    assert "Public text" in guest
    assert "confidential" not in guest and "vault-box" not in guest
    admin = wire(handler(directory, roles=("ADMIN",)), "/vault")
    assert "confidential" in admin
    boxes = list(_walk(json.loads(admin), lambda n: n.get("id") == "vault-box"))
    assert boxes and boxes[0].get("style") == "gap: 1rem"


def _vault_with_ref(tmp_path: Path, partial: str, ref: str) -> Path:
    directory = _typed_root_partial_specs(tmp_path, partial)
    (directory / "vault.yaml").write_text(
        "layout:\n  type: VerticalLayout\n  content:\n"
        "    - {type: Text, text: Public text}\n"
        f"    - {ref}\n"
    )
    return directory


@pytest.mark.parametrize(
    "partial",
    [
        "type: Partial\neyesOnly: ADMIN\ncontent:\n  - {type: Text, text: confidential}\n",
        "eyesOnly: ADMIN\ncontent:\n  - {type: Text, text: confidential}\n",
    ],
    ids=["partial-header", "typeless"],
)
def test_a_partial_documents_own_access_keys_guard_what_it_holds(tmp_path, partial):
    directory = _vault_with_ref(tmp_path, partial, "{type: Partial, ref: secret-card}")
    guest = wire(handler(directory, roles=()), "/vault")
    assert "Public text" in guest and "confidential" not in guest
    assert "confidential" in wire(handler(directory, roles=("ADMIN",)), "/vault")


@pytest.mark.parametrize(
    "partial",
    ["content:\n  - {type: Text, text: confidential}\n", "type: Text\ntext: confidential\n"],
    ids=["document", "single"],
)
def test_the_access_keys_of_the_partial_reference_guard_what_it_stands_for(tmp_path, partial):
    directory = _vault_with_ref(
        tmp_path, partial, "{type: Partial, ref: secret-card, eyesOnly: ADMIN}"
    )
    guest = wire(handler(directory, roles=()), "/vault")
    assert "Public text" in guest and "confidential" not in guest
    assert "confidential" in wire(handler(directory, roles=("ADMIN",)), "/vault")


# A ``type: Partial`` inside a ``type: AppShell`` (a menu entry, a header widget) is the shell's own
# source like a page's: its access keys and ``${i18n.…}`` texts are applied per caller (the mirror of
# Java's YamlShellPartialAccessSyncTest).


def shell_specs(tmp_path: Path) -> Path:
    files = {
        "routes.yaml": 'routes:\n  - route: ""\n    layout: shell.yaml\n  - route: home\n    layout: home.yaml\n',
        "shell.yaml": (
            "type: AppShell\ntitle: Staff\nvariant: MENU_ON_TOP\nhomeRoute: home\nmenu:\n"
            "  - type: RouteLink\n    label: Home\n    route: home\n"
            "  - type: Partial\n    ref: hr-menu\n"
            "widgets:\n  - type: Partial\n    ref: hr-widget\n  - type: Partial\n    ref: greeting\n"
        ),
        "home.yaml": 'layout:\n  type: VerticalLayout\n  content:\n    - {type: Text, text: "Home"}\n',
        "partials/hr-menu.yaml": (
            "content:\n  - type: RouteLink\n    label: Payroll menu\n    route: home\n"
            "    eyesOnly: {roles: [hr]}\n"
        ),
        "partials/greeting.yaml": 'type: Text\ntext: "${i18n.greeting}"\n',
        "translations/en.yaml": "messages:\n  greeting: Hello there\n",
        "partials/hr-widget.yaml": 'type: Text\ntext: "Payroll widget"\neyesOnly: {roles: [hr]}\n',
    }
    for name, text in files.items():
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / name).write_text(text)
    return tmp_path


def shell_wire(directory: Path, roles, accept_language: str | None = None) -> str:
    from mateu_ui.core.request_context import MateuRequest, bound_request
    from mateu_ui.core.translations import TranslationRegistry

    translations = TranslationRegistry(str(directory))
    h = SyncHandler(
        MateuRegistry(MODULE),
        identity_provider=(lambda: Identity(roles=tuple(roles))) if roles is not None else None,
        translations=translations,
    )
    h.routes = RouteRegistry(str(directory))
    h.yaml_specs = YamlSpecLoader(str(directory), h.routes, translations=translations)
    headers = {"accept-language": accept_language} if accept_language else {}
    with bound_request(MateuRequest(headers=headers)):
        return wire(h, "/", consumed_route="_empty")


def test_a_guarded_menu_entry_and_widget_in_a_shell_partial_are_removed_for_a_caller_who_may_not_see_them(tmp_path):
    out = shell_wire(shell_specs(tmp_path), roles=())
    assert "Home" in out
    assert "Payroll menu" not in out
    assert "Payroll widget" not in out


def test_a_shell_partials_texts_are_translated(tmp_path):
    out = shell_wire(shell_specs(tmp_path), roles=(), accept_language="en")
    assert "Hello there" in out
    assert "i18n.greeting" not in out


def test_shell_partials_reach_a_caller_who_may(tmp_path):
    out = shell_wire(shell_specs(tmp_path), roles=("hr",))
    assert "Payroll menu" in out and "Payroll widget" in out
