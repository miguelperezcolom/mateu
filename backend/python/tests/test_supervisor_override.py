"""Supervisor override (mirrors Java's SupervisorOverrideSyncTest and .NET's
SupervisorOverrideTests): another user approves a ``@step_up`` action with their own id and PIN;
the action receives who approved and the audit trail hears it; a caller holding the authority is
not asked."""
import hmac
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, observability, type_name  # noqa: E402
from mateu_ui.core import step_up as gate  # noqa: E402
from mateu_ui.core.request_context import MateuRequest, bound_request  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Identity,
    Message,
    StepUpApproval,
    StepUpInput,
    StepUpProvider,
    button,
    step_up,
    ui,
)

RECEIVED: dict = {}


@ui("override-price")
class OverridePrice:
    order: str = "O-1"
    price: int = 80

    @button()
    @step_up(method="supervisor", permissions="prices.override")
    def override_price(self, approval: StepUpApproval):
        RECEIVED["approval"] = approval
        return Message(f"Price {self.price}" + (f" approved by {approval.user_id}" if approval else ""))


class Supervisors(StepUpProvider):
    method = "supervisor"
    input = StepUpInput.credentials
    USERS = {
        "ana": ("4321", Identity(roles=("supervisor",), permissions=("prices.override",), name="ana")),
        "bob": ("1111", Identity(roles=("clerk",), name="bob")),
        "clerk": ("0000", Identity(roles=("clerk",), name="clerk")),
    }

    def approve(self, user_id, secret, caller):
        found = self.USERS.get(user_id or "")
        if found is None or not hmac.compare_digest(found[0].encode(), secret.encode()):
            return None
        return found[1]


MODULE = sys.modules[__name__]


@pytest.fixture(autouse=True)
def _reset():
    gate.reset()
    RECEIVED.clear()
    yield
    gate.clock = lambda: int(time.time())


def run(user, rq, proof=None, identity=None):
    headers = {gate.HEADER.lower(): proof} if proof else {}
    h = SyncHandler(
        MateuRegistry(MODULE),
        identity_provider=lambda: identity or Identity(roles=("clerk",), name=user),
    )
    h.step_up_providers = [Supervisors()]
    with bound_request(MateuRequest(headers=headers)):
        return h.handle(rq, "")


def override():
    return RunActionRq(
        route="override-price", consumed_route="override-price", action_id="overridePrice",
        server_side_type=type_name(OverridePrice), initiator_component_id="cmp-1",
        component_state={"order": "O-1", "price": 80},
    )


def challenge_of(increment):
    return next(c for c in increment.commands if c.type == "StepUpRequired").data


def verify(caller, challenge, user, pin):
    parameters = {"challenge": challenge["challenge"], "response": pin}
    if user is not None:
        parameters["user"] = user
    increment = run(caller, RunActionRq(
        route="override-price", action_id=gate.VERIFY_ACTION, server_side_type=type_name(OverridePrice),
        parameters=parameters,
    ))
    return increment.fragments[0].data["_stepUp"]


def test_a_supervisor_approves_and_the_action_receives_and_audits_the_approval():
    challenge = challenge_of(run("c-ok", override()))
    assert (challenge["method"], challenge["input"]) == ("supervisor", "credentials")
    proof = verify("c-ok", challenge, "ana", "4321")["proof"]
    assert "4321" not in proof
    observation, token = observability.begin("override-price", "overridePrice", None, None)
    try:
        answer = run("c-ok", override(), proof)
    finally:
        observability.release(token)
    assert [m.text for m in answer.messages] == ["Price 80 approved by ana"]
    approval = RECEIVED["approval"]
    assert (approval.user_id, approval.name, approval.method, approval.override) == ("ana", "ana", "supervisor", True)
    assert observation.approval == approval


def test_a_caller_holding_the_permission_runs_without_being_asked():
    boss = Identity(roles=("clerk",), permissions=("prices.override",), name="boss")
    answer = run("boss", override(), identity=boss)
    assert not [c for c in answer.commands if c.type == "StepUpRequired"]
    assert [m.text for m in answer.messages] == ["Price 80"]
    assert RECEIVED["approval"] is None


def test_wrong_pin_unknown_user_and_an_approver_without_the_permission_are_told_the_same():
    challenge = challenge_of(run("c-wrong", override()))
    for user, pin in (("ana", "9999"), ("nobody", "9999"), ("bob", "1111"), (None, "4321")):
        assert verify("c-wrong", challenge, user, pin) == {"error": gate.WRONG_CREDENTIALS}


def test_the_caller_cannot_approve_themselves():
    challenge = challenge_of(run("clerk", override()))
    assert verify("clerk", challenge, " CLERK ", "0000") == {"error": gate.SELF_APPROVAL}


def test_failed_overrides_are_rate_limited():
    challenge = challenge_of(run("c-limit", override()))
    for _ in range(gate.MAX_FAILURES):
        assert verify("c-limit", challenge, "ana", "0000") == {"error": gate.WRONG_CREDENTIALS}
    assert verify("c-limit", challenge, "ana", "4321") == {"error": gate.TOO_MANY}
