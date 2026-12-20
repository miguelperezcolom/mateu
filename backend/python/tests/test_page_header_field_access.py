"""A page header says nothing of a field the caller may not read (Java's
PageHeaderFieldAccessSyncTest): the KPI, the timestamp and the header badge of an ``EyesOnly``
field were read from the view into the page's metadata, past the rule that keeps the field out of
the form and of the state."""

import sys
from typing import Annotated

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name
from mateu_ui.uidl import EyesOnly, HeaderBadge, Identity, Timestamp, kpi, ui


@ui("header-acl")
class Account:
    name: str = "Ana"
    visits: Annotated[str, kpi()] = "12"
    revenue: Annotated[str, EyesOnly(roles=["hr"]), kpi()] = "KPI-SECRET"
    paid_at: Annotated[str, EyesOnly(roles=["hr"]), Timestamp("Paid")] = "TIMESTAMP-SECRET"
    grade: Annotated[str, EyesOnly(roles=["hr"]), HeaderBadge()] = "BADGE-SECRET"


def load(*roles):
    handler = SyncHandler(MateuRegistry(sys.modules[__name__]), identity_provider=lambda: Identity(roles=tuple(roles), name="u"))
    return handler.handle(RunActionRq(
        route="/header-acl", consumed_route="/header-acl", server_side_type=type_name(Account), action_id="",
        initiator_component_id="x", component_state={},
    )).model_dump_json()


def test_the_kpi_of_a_hidden_field_is_not_sent():
    assert '"text":"12"' in load() and "KPI-SECRET" not in load()
    assert "KPI-SECRET" in load("hr")


def test_the_timestamp_of_a_hidden_field_is_not_sent():
    assert "TIMESTAMP-SECRET" not in load()
    assert "Paid TIMESTAMP-SECRET" in load("hr")


def test_the_header_badge_of_a_hidden_field_is_not_drawn():
    assert "BADGE-SECRET" not in load()
    assert "BADGE-SECRET" in load("hr")
