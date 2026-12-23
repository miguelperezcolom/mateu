"""Field rules by scope: a FieldOverrideStore holds required / visible / read-only overrides per
scope, the app's FieldRuleScopes says the request's chain (here from the ``region`` and ``site`` app
contexts), and the most specific scope wins — on render, in the client validations and rules, in the
server's own check and in what the client may write (Java's FieldRulesByScopeSyncTest)."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Annotated

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core import field_rules  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Crud,
    FieldOverride,
    FieldOverrideStore,
    FieldRuleScopes,
    Hidden,
    Identity,
    InMemoryFieldOverrideStore,
    Message,
    ReadOnly,
    Required,
    VisibilitySupplier,
    button,
    rule,
    ui,
)


@ui("/scoped-customer")
class ScopedCustomer(VisibilitySupplier):
    name: str | None = None
    tax_id: str | None = None
    email: Annotated[str | None, Required()] = None
    loyalty_number: str | None = None
    code: Annotated[str, ReadOnly()] = "C-1"
    discount: str = "0"
    internal_note: Annotated[str | None, Hidden()] = None
    #: hidden by the view's VisibilitySupplier
    vip_note: str | None = None
    #: hidden by a client rule while the state says so; required
    company_name: Annotated[str | None, Required(), Hidden("!state.company")] = None
    company: bool = False

    def is_hidden(self, field_name: str) -> bool:
        return field_name == "vip_note"

    @button
    def save(self):
        return Message(f"saved {self.discount}/{self.loyalty_number}")


@ui("/scoped-ruled")
@rule("true", "SetDataValue", field_name="taxId", field_attribute="required", expression="state.company === true")
class ScopedRuled:
    company: bool = False
    tax_id: str | None = None


class Store(InMemoryFieldOverrideStore):
    def __init__(self):
        super().__init__()
        (
            self.read_only(FieldRuleScopes.GLOBAL, "ScopedCustomer", "discount", True)
            .visible("region:NORTH", "ScopedCustomer", "loyaltyNumber", False)
            .required("region:NORTH", "ScopedCustomer", "email", False)
            .required("site:BCN", "ScopedCustomer", "taxId", True)
            .visible("site:BCN", "ScopedCustomer", "loyaltyNumber", True)
            .read_only("site:BCN", "ScopedCustomer", "code", False)
            .visible("site:BCN", "ScopedCustomer", "internalNote", True)
            .visible("site:BCN", "ScopedCustomer", "vipNote", True)
            .visible("site:BCN", "ScopedCustomer", "companyName", True)
            .required("site:BCN", "ScopedRuled", "taxId", True)
            .read_only("user:ann", "ScopedCustomer", "name", True)
        )


class Scopes(FieldRuleScopes):
    def scope_chain(self, app_state, user):
        return FieldRuleScopes.from_app_context(app_state, user, "region", "site")


def handler(identity: Identity | None = None) -> SyncHandler:
    return SyncHandler(
        MateuRegistry(ScopedCustomer, ScopedRuled, Store, Scopes),
        identity_provider=(lambda: identity) if identity is not None else None,
    )


def run(route, cls, app_state, action_id="", state=None, identity=None) -> dict:
    """The increment — a refused action through the error boundary, as the adapters answer it."""
    from mateu_ui.core import error_boundary

    try:
        inc = handler(identity).handle(
            RunActionRq(
                route=route,
                action_id=action_id,
                server_side_type=type_name(cls),
                initiator_component_id="app",
                component_state=state or {},
                app_state=app_state,
            )
        )
    except Exception as e:  # noqa: BLE001 - the boundary decides what is shown
        return {"messages": [error_boundary.describe(e, action_id)]}
    return inc.model_dump(by_alias=True, mode="json")


def component(increment) -> dict:
    return increment["fragments"][0]["component"]


def fields(increment) -> dict[str, dict]:
    out: dict[str, dict] = {}

    def walk(node):
        if isinstance(node, dict):
            meta = node.get("metadata")
            if isinstance(meta, dict) and meta.get("type") == "FormField":
                out[meta["fieldId"]] = meta
            for v in node.values():
                walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)

    walk(component(increment))
    return out


def validated(increment) -> list[str]:
    return [v["fieldId"] for v in component(increment).get("validations") or []]


def customer() -> dict:
    return {
        "name": "Ada", "email": "ada@example.com", "taxId": "", "loyaltyNumber": "L-9", "discount": "99",
        "companyName": "Acme",
    }


def message(increment) -> dict:
    assert len(increment["messages"]) == 1
    return increment["messages"][0]


def test_the_global_scope_applies_with_no_context():
    increment = run("/scoped-customer", ScopedCustomer, {})
    f = fields(increment)
    assert f["discount"]["readOnly"] is True
    assert not f["taxId"].get("required")
    assert f["email"]["required"] is True
    assert "loyaltyNumber" in f
    assert "internalNote" not in f and "vipNote" not in f
    assert f["code"]["readOnly"] is True
    assert validated(increment) == ["email", "companyName"]


def test_a_region_hides_a_field_and_relaxes_a_required_one():
    increment = run("/scoped-customer", ScopedCustomer, {"region": "NORTH"})
    f = fields(increment)
    assert "loyaltyNumber" not in f
    assert not f["email"].get("required")
    assert "email" not in validated(increment)
    # inherited from global
    assert f["discount"]["readOnly"] is True


def test_the_most_specific_scope_wins():
    increment = run("/scoped-customer", ScopedCustomer, {"region": "NORTH", "site": "BCN"})
    f = fields(increment)
    # the site shows what the region hides, and requires taxId
    assert "loyaltyNumber" in f
    assert f["taxId"]["required"] is True
    assert "taxId" in validated(increment) and "email" not in validated(increment)
    tax_id = next(v for v in component(increment)["validations"] if v["fieldId"] == "taxId")
    assert tax_id["message"] == "Cannot be empty"
    # the site lifts ReadOnly(), Hidden() and the VisibilitySupplier
    assert not f["code"].get("readOnly")
    assert "internalNote" in f and "vipNote" in f
    # still inherited: the region's email relaxation and the global read-only discount
    assert not f["email"].get("required")
    assert f["discount"]["readOnly"] is True


def test_a_shown_field_is_no_longer_relaxed_by_its_hidden_expression():
    relaxed = run("/scoped-customer", ScopedCustomer, {})
    pinned = run("/scoped-customer", ScopedCustomer, {"site": "BCN"})

    def company_condition(increment):
        return next(v for v in component(increment)["validations"] if v["fieldId"] == "companyName")["condition"]

    assert company_condition(relaxed).startswith("(!state.company) || (")
    assert not company_condition(pinned).startswith("(!state.company)")
    # and the override pins itself over the Hidden(expr) rule
    rules = component(pinned)["rules"]
    assert rules[-1]["fieldName"] == "companyName"
    assert rules[-1]["fieldAttribute"] == "hidden"
    assert rules[-1]["expression"] == "false"


def test_the_server_enforces_a_required_override():
    refused = message(run("/scoped-customer", ScopedCustomer, {"site": "BCN"}, "save", customer()))
    assert refused["title"] == "There are validation errors"
    assert "• Tax id: Cannot be empty" in refused["text"]
    # elsewhere taxId is optional
    assert message(run("/scoped-customer", ScopedCustomer, {}, "save", customer()))["text"].startswith("saved")


def test_the_server_honours_a_relaxed_required_field():
    state = customer()
    state["email"] = ""
    assert "Email: Cannot be empty" in message(run("/scoped-customer", ScopedCustomer, {}, "save", state))["text"]
    assert message(run("/scoped-customer", ScopedCustomer, {"region": "NORTH"}, "save", state))["text"].startswith(
        "saved"
    )


def test_the_client_cannot_write_a_read_only_or_hidden_field():
    # discount is read-only everywhere, loyaltyNumber hidden in NORTH: the posted values are dropped
    assert message(run("/scoped-customer", ScopedCustomer, {"region": "NORTH"}, "save", customer()))[
        "text"
    ] == "saved 0/None"
    # in BCN loyaltyNumber is shown again: it is an input, so it is written
    state = customer()
    state["taxId"] = "B123"
    assert message(
        run("/scoped-customer", ScopedCustomer, {"region": "NORTH", "site": "BCN"}, "save", state)
    )["text"] == "saved 0/L-9"


def test_an_override_pins_itself_over_a_competing_client_rule():
    assert len(component(run("/scoped-ruled", ScopedRuled, {}))["rules"]) == 1
    rules = component(run("/scoped-ruled", ScopedRuled, {"site": "BCN"}))["rules"]
    assert len(rules) == 2
    pin = rules[1]
    assert (pin["fieldName"], pin["fieldAttribute"], pin["expression"]) == ("taxId", "required", "true")


def test_the_default_chain_ends_with_the_caller():
    ann = Identity(name="ann")
    assert fields(run("/scoped-customer", ScopedCustomer, {}, identity=ann))["name"]["readOnly"] is True
    assert not fields(run("/scoped-customer", ScopedCustomer, {}, identity=Identity(name="bob")))["name"].get(
        "readOnly"
    )


def test_each_attribute_is_inherited_on_its_own():
    class Answers(FieldOverrideStore):
        def overrides(self, view_id, scope_chain):
            return [
                FieldOverride("global", "f", True, False, None),
                FieldOverride("site:A", "f", None, True, None),
                FieldOverride("user:ann", "f", False, None, True),
                FieldOverride("site:OTHER", "f", None, None, False),
            ]

    resolved = field_rules.resolve([Answers()], "V", ["global", "site:A"])["f"]
    assert resolved.required is True
    assert resolved.visible is True
    assert resolved.visible_scope == "site:A"
    assert resolved.read_only is None

    for_ann = field_rules.resolve([Answers()], "V", ["global", "site:A", "user:ann"])["f"]
    assert for_ann.required is False
    assert for_ann.read_only is True
    assert for_ann.required_scope == "user:ann"


def test_several_stores_are_merged_and_a_failing_one_is_skipped():
    class One(FieldOverrideStore):
        def overrides(self, view_id, scope_chain):
            return [FieldOverride("global", "a", required=True)]

    class Broken(FieldOverrideStore):
        def overrides(self, view_id, scope_chain):
            raise RuntimeError("down")

    class Two(FieldOverrideStore):
        def overrides(self, view_id, scope_chain):
            return [FieldOverride("site:X", "a", visible=False)]

    resolved = field_rules.resolve([One(), Broken(), Two()], "V", ["global", "site:X"])["a"]
    assert (resolved.required, resolved.visible) == (True, False)


def test_from_app_context_leaves_out_the_contexts_with_no_value():
    assert FieldRuleScopes.from_app_context({"region": "NORTH", "site": " "}, None, "region", "site") == [
        "global",
        "region:NORTH",
    ]
    assert FieldRuleScopes.from_app_context({}, "ann", "region") == ["global", "user:ann"]


def test_the_in_memory_store_clears():
    store = InMemoryFieldOverrideStore().required("global", "V", "a", True).visible("global", "V", "a", False)
    assert store.overrides("V", ["global"]) == [FieldOverride("global", "a", required=True, visible=False)]
    assert store.overrides("V", ["site:X"]) == []
    store.clear("global", "V", "a")
    assert store.overrides("V", ["global"]) == []
    store.required("global", "V", "b", True).clear_all()
    assert store.overrides("V", ["global"]) == []


# --- a crud editor: the same rules on its record form and its save ---------------------------------


class Contact:
    id: str = ""
    name: str = ""
    phone: str = ""
    notes: Annotated[str, ReadOnly()] = ""

    def __init__(self, id="", name="", phone="", notes=""):
        self.id, self.name, self.phone, self.notes = id, name, phone, notes


CONTACTS: dict[str, Contact] = {}


@ui("/scoped-contacts")
class ScopedContacts(Crud[Contact]):
    def search(self, request, http=None):
        from mateu_ui.uidl import ListingData

        rows = list(CONTACTS.values())
        return ListingData(rows, total_elements=len(rows), page_size=len(rows) or 1)

    def get(self, id_):
        return CONTACTS.get(id_)

    def save(self, entity):
        CONTACTS[entity.id] = entity
        return entity.id

    def delete(self, id_):
        CONTACTS.pop(id_, None)


class ContactRules(FieldOverrideStore):
    def overrides(self, view_id, scope_chain):
        if view_id != "Contact":
            return []
        return [
            FieldOverride("site:BCN", "phone", required=True),
            FieldOverride("global", "name", read_only=True),
            FieldOverride("global", "notes", read_only=False),
        ]


def test_a_crud_save_keeps_the_stored_value_of_an_override_locked_field_and_checks_required():
    CONTACTS.clear()
    CONTACTS["1"] = Contact("1", "Ada", "", "old")
    registry = MateuRegistry(ScopedContacts, ContactRules, Scopes)
    h = SyncHandler(registry)

    def save(app_state, state):
        inc = h.handle(
            RunActionRq(
                route="/scoped-contacts/1/edit",
                action_id="save",
                server_side_type=type_name(ScopedContacts),
                component_state={"id": "1", **state},
                app_state=app_state,
            )
        )
        return inc.model_dump(by_alias=True, mode="json")

    out = save({"site": "BCN"}, {"name": "Eve", "phone": "", "notes": "new"})
    assert "Phone" in str(out["messages"]), out["messages"]
    assert CONTACTS["1"].name == "Ada"

    save({}, {"name": "Eve", "phone": "", "notes": "new"})
    # name is read-only by the rule: the stored value stands; notes' ReadOnly() is lifted: written
    assert (CONTACTS["1"].name, CONTACTS["1"].notes) == ("Ada", "new")
