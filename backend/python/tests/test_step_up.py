"""Step-up authentication (mirrors Java's StepUpSyncTest and .NET's StepUpTests): a ``@step_up``
action never runs without a proof the server issued for exactly that caller, view, action and
payload — the server answers a challenge, the user confirms through ``_step-up-verify`` and the
repeated request runs once."""
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core import step_up as gate  # noqa: E402
from mateu_ui.core.action_guard import MateuForbiddenException  # noqa: E402
from mateu_ui.core.request_context import MateuRequest, bound_request  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Identity,
    Message,
    TotpSecrets,
    UserFacingException,
    button,
    step_up,
    ui,
)

SECRET = "JBSWY3DPEHPK3PXP"
RUNS = {"n": 0}


@ui("stepup-transfer")
class StepUpTransfer:
    to: str = "ES12"
    amount: int = 100

    @button()
    @step_up(method="totp")
    def transfer(self):
        RUNS["n"] += 1
        return Message(f"Sent {self.amount} to {self.to} ({RUNS['n']})")

    @button()
    @step_up(method="sms")
    def via_sms(self):
        RUNS["n"] += 1
        return Message("sms")

    @button()
    def other(self):
        return Message("Other")


class Secrets(TotpSecrets):
    def secret_for(self, caller):
        return SECRET


MODULE = sys.modules[__name__]


@pytest.fixture(autouse=True)
def _reset():
    gate.reset()
    RUNS["n"] = 0
    yield
    gate.clock = lambda: int(time.time())


def handler(user):
    h = SyncHandler(
        MateuRegistry(MODULE),
        identity_provider=(lambda: Identity(roles=(user,), name=user)) if user else None,
    )
    h.step_up_providers = gate.providers_of([], Secrets())
    return h


def run(user, rq, proof=None):
    headers = {gate.HEADER.lower(): proof} if proof else {}
    with bound_request(MateuRequest(headers=headers)):
        return handler(user).handle(rq, "")


def transfer(amount=100, action_id="transfer"):
    return RunActionRq(
        route="stepup-transfer", consumed_route="stepup-transfer", action_id=action_id,
        server_side_type=type_name(StepUpTransfer), initiator_component_id="cmp-1",
        component_state={"to": "ES12", "amount": amount},
    )


def challenge_of(increment):
    command = next(c for c in increment.commands if c.type == "StepUpRequired")
    return command.data


def verify(user, challenge, code):
    increment = run(user, RunActionRq(
        route="stepup-transfer", action_id=gate.VERIFY_ACTION, server_side_type=type_name(StepUpTransfer),
        parameters={"challenge": challenge["challenge"], "response": code},
    ))
    return increment.fragments[0].data["_stepUp"]


def now_code():
    return gate.totp_code(SECRET, int(time.time()))


def confirm(user, challenge):
    return verify(user, challenge, now_code())["proof"]


def test_without_a_proof_the_action_does_not_run_and_a_challenge_is_answered():
    answer = run("u-none", transfer())
    assert RUNS["n"] == 0
    challenge = challenge_of(answer)
    assert (challenge["method"], challenge["input"], challenge["actionId"]) == ("totp", "code", "transfer")
    assert [m.text for m in answer.messages] == [gate.REQUIRED_TEXT]


def test_a_valid_proof_runs_the_action_once():
    proof = confirm("u-valid", challenge_of(run("u-valid", transfer())))
    answer = run("u-valid", transfer(), proof)
    assert RUNS["n"] == 1
    assert [m.text for m in answer.messages] == ["Sent 100 to ES12 (1)"]
    # single use
    challenge_of(run("u-valid", transfer(), proof))
    assert RUNS["n"] == 1


def test_a_proof_for_another_payload_action_or_caller_is_refused():
    proof = confirm("u-bound", challenge_of(run("u-bound", transfer())))
    challenge_of(run("u-bound", transfer(9_999), proof))
    challenge_of(run("u-thief", transfer(), proof))
    assert RUNS["n"] == 0
    with pytest.raises(UserFacingException) as refused:
        run("u-bound", transfer(action_id="viaSms"), proof)
    assert refused.value.message == gate.UNAVAILABLE_TEXT
    assert RUNS["n"] == 0


def test_an_expired_or_forged_proof_is_refused():
    proof = confirm("u-expired", challenge_of(run("u-expired", transfer())))
    later = int(time.time()) + 301
    gate.clock = lambda: later
    challenge_of(run("u-expired", transfer(), proof))
    gate.clock = lambda: int(time.time())
    challenge_of(run("u-expired", transfer(), "eyJ2MSJ9.AAAA"))
    assert RUNS["n"] == 0


def test_wrong_codes_give_no_proof_and_too_many_are_refused():
    challenge = challenge_of(run("u-wrong", transfer()))
    for _ in range(gate.MAX_FAILURES):
        assert verify("u-wrong", challenge, "000000") == {"error": gate.WRONG}
    assert verify("u-wrong", challenge, now_code()) == {"error": gate.TOO_MANY}
    assert verify("u-other", challenge, now_code()) == {"error": gate.EXPIRED}


def test_an_anonymous_caller_is_refused_and_an_unprotected_action_runs_as_before():
    with pytest.raises(MateuForbiddenException):
        run(None, transfer())
    assert [m.text for m in run("u-plain", transfer(action_id="other")).messages] == ["Other"]


def test_totp_matches_the_rfc_6238_vector():
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    assert gate.totp_code(secret, 59) == "287082"
    assert gate.totp_matching_step(secret, "287082", 89) == 1
    assert gate.totp_matching_step(secret, "287082", 119) == -1
    assert gate.totp_matching_step("not base32 !", "287082", 59) == -1


def test_a_step_up_source_is_always_proxied():
    from mateu_ui.uidl import RestDataSource
    from mateu_ui.uidl.rest_sources import RestSourceEntry
    from mateu_ui.uidl.step_up import StepUpPolicy

    entry = RestSourceEntry(name="payees", source=RestDataSource(url="https://x/payees"), step_up=StepUpPolicy())
    assert entry.source.proxy is True


class StoredAccount:
    id: str = ""
    name: str = ""

    def __init__(self, id="", name=""):
        self.id, self.name = id, name


ACCOUNTS: dict[str, StoredAccount] = {}


from mateu_ui.uidl import Crud  # noqa: E402


@ui("stepup-accounts")
@step_up(actions=["delete"])
class StepUpAccounts(Crud[StoredAccount]):
    def fetch(self, search):
        return list(ACCOUNTS.values())

    def delete(self, id):
        ACCOUNTS.pop(id, None)


def test_a_class_level_step_up_holds_the_crud_actions_it_names():
    ACCOUNTS.clear()
    ACCOUNTS["a1"] = StoredAccount("a1", "Savings")

    def delete():
        return RunActionRq(
            route="/stepup-accounts", consumed_route="/stepup-accounts", action_id="delete",
            server_side_type=type_name(StepUpAccounts), initiator_component_id="c1",
            component_state={"crud_selected_items": [{"id": "a1"}]},
        )

    held = run("u-crud", delete())
    assert "a1" in ACCOUNTS
    proof = confirm("u-crud", challenge_of(held))
    run("u-crud", delete(), proof)
    assert ACCOUNTS == {}
