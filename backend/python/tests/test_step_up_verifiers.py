"""Mateu's own step-up verifiers, end to end (mirrors Java's StepUpVerifiersSyncTest): TOTP with
enrolment by QR code, the supervisor override with an authenticator code or a PIN (with lock-out),
the app-wide default method, and the audit of every answer."""
import logging
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

pytest.importorskip("cryptography")

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core import step_up as gate  # noqa: E402
from mateu_ui.core.request_context import MateuRequest, bound_request  # noqa: E402
from mateu_ui.core.step_up_verifiers import StepUpSecretVault  # noqa: E402
from mateu_ui.uidl import (  # noqa: E402
    Identity,
    InMemoryStepUpSecretRepository,
    Message,
    StepUpApproval,
    StepUpAuditListener,
    StepUpDirectory,
    StepUpInput,
    StepUpOutcome,
    StepUpPins,
    StepUpProvider,
    button,
    step_up,
    ui,
)

RECEIVED: dict = {}
AUDIT: list = []
T0 = 1_800_000_000


@ui("verifiers")
class Desk:
    amount: int = 100

    @button()
    @step_up(method="totp")
    def transfer(self, approval: StepUpApproval):
        RECEIVED["approval"] = approval
        return Message(f"Transferred {self.amount}")

    @button()
    @step_up(method="supervisor-totp", roles="supervisor")
    def waive(self, approval: StepUpApproval):
        RECEIVED["approval"] = approval
        return Message(f"Waived by {approval.user_id}")

    @button()
    @step_up(method="supervisor-pin", roles="supervisor")
    def refund(self, approval: StepUpApproval):
        RECEIVED["approval"] = approval
        return Message(f"Refunded by {approval.user_id}")

    @button()
    @step_up()
    def by_default(self):
        return Message("Done")


PINS = {
    "lucia": StepUpPins.hash("2468", 1_000),
    "pau": StepUpPins.hash("1357", 1_000),
    "clerk": StepUpPins.hash("0000", 1_000),
}


class Directory(StepUpDirectory):
    def find(self, user_id):
        if user_id in ("lucia", "pau"):
            return Identity(roles=("supervisor",), name=user_id)
        if user_id == "clerk":
            return Identity(roles=("clerk",), name="clerk")
        return None


class Pins(StepUpPins):
    def pin_hash_for(self, user_id):
        return PINS.get(user_id)


class Audit(StepUpAuditListener):
    def on_step_up(self, event):
        AUDIT.append(event)


class Failing(StepUpAuditListener):
    def on_step_up(self, event):
        raise RuntimeError("the audit store is down")


MODULE = sys.modules[__name__]
STATE: dict = {}


@pytest.fixture(autouse=True)
def _reset():
    gate.reset()
    RECEIVED.clear()
    AUDIT.clear()
    gate.settings = {}
    STATE["secrets"] = InMemoryStepUpSecretRepository()
    STATE["providers"] = gate.providers_of([], None, STATE["secrets"], Directory(), Pins())
    gate.audit_listeners = [Audit(), Failing()]
    at(T0)
    yield
    gate.clock = lambda: int(time.time())
    gate.settings = {}
    gate.audit_listeners = []


def at(epoch_second):
    gate.clock = lambda: epoch_second


def run(user, rq, proof=None):
    headers = {gate.HEADER.lower(): proof} if proof else {}
    h = SyncHandler(MateuRegistry(MODULE), identity_provider=lambda: Identity(roles=("clerk",), name=user))
    h.step_up_providers = STATE["providers"]
    with bound_request(MateuRequest(headers=headers)):
        return h.handle(rq, "")


def rq(action_id):
    return RunActionRq(
        route="verifiers", consumed_route="verifiers", action_id=action_id, server_side_type=type_name(Desk),
        initiator_component_id="cmp-1", component_state={"amount": 100},
    )


def challenge_of(increment):
    return next(c for c in increment.commands if c.type == "StepUpRequired").data


def verify(caller, challenge, user, response):
    parameters = {"challenge": challenge["challenge"], "response": response}
    if user is not None:
        parameters["user"] = user
    increment = run(caller, RunActionRq(
        route="verifiers", action_id=gate.VERIFY_ACTION, server_side_type=type_name(Desk), parameters=parameters,
    ))
    return increment.fragments[0].data["_stepUp"]


def texts(increment):
    return [m.text for m in increment.messages]


def outcomes():
    return [e.outcome for e in AUDIT]


# ── TOTP with enrolment ─────────────────────────────────────────────────────────────────────


def test_a_caller_with_no_authenticator_enrols_one_by_qr_code_and_the_first_code_confirms():
    challenge = challenge_of(run("nora", rq("transfer")))
    assert challenge["input"] == "code" and challenge["digits"] == 6
    enrolment = challenge["enrolment"]
    assert enrolment["uri"].startswith("otpauth://totp/Mateu:nora?secret=" + enrolment["secret"])
    assert enrolment["qr"].startswith("data:image/svg+xml;base64,")
    assert "url" not in challenge

    # asked again before confirming: the same secret (the QR the user is scanning stays valid)
    assert challenge_of(run("nora", rq("transfer")))["enrolment"]["secret"] == enrolment["secret"]

    code = gate.totp_code(enrolment["secret"], T0)
    proof = verify("nora", challenge, None, code)["proof"]
    assert texts(run("nora", rq("transfer"), proof)) == ["Transferred 100"]
    assert outcomes() == [StepUpOutcome.enrolled, StepUpOutcome.confirmed]
    assert AUDIT[0].action_id == "transfer" and AUDIT[0].approver == "nora"

    # enrolled: the next challenge shows no QR, and the same code cannot be used again
    at(T0 + 10)
    following = challenge_of(run("nora", rq("transfer")))
    assert "enrolment" not in following
    assert verify("nora", following, None, code) == {"error": gate.WRONG}
    at(T0 + 30)
    assert "proof" in verify("nora", following, None, gate.totp_code(enrolment["secret"], T0 + 30))


def test_a_wrong_first_code_enrols_nothing():
    challenge = challenge_of(run("omar", rq("transfer")))
    wrong = gate.totp_code(challenge["enrolment"]["secret"], T0 + 300)
    assert verify("omar", challenge, None, wrong) == {"error": gate.WRONG}
    assert StepUpSecretVault(STATE["secrets"]).confirmed("omar") is None
    assert outcomes() == [StepUpOutcome.refused]


def test_enrolment_at_the_prompt_can_be_turned_off():
    gate.settings[gate.TOTP_ENROL_ON_FIRST_USE] = "false"
    assert "enrolment" not in challenge_of(run("pia", rq("transfer")))


# ── supervisor override with an authenticator code ──────────────────────────────────────────


def test_a_supervisor_approves_with_their_authenticator_code():
    secret = gate.totp_new_secret()
    StepUpSecretVault(STATE["secrets"]).confirm("lucia", secret)
    challenge = challenge_of(run("clerk", rq("waive")))
    assert challenge["input"] == "credentials" and challenge["digits"] == 6 and "enrolment" not in challenge
    proof = verify("clerk", challenge, "lucia", gate.totp_code(secret, T0))["proof"]
    assert texts(run("clerk", rq("waive"), proof)) == ["Waived by lucia"]
    assert RECEIVED["approval"].override and RECEIVED["approval"].method == "supervisor-totp"
    confirmed = AUDIT[-1]
    assert (confirmed.outcome, confirmed.caller, confirmed.approver, confirmed.input) == (
        StepUpOutcome.confirmed, "clerk", "lucia", "credentials")
    # the same code is not accepted twice
    again = challenge_of(run("clerk", rq("waive")))
    assert verify("clerk", again, "lucia", gate.totp_code(secret, T0)) == {"error": gate.WRONG_CREDENTIALS}


def test_an_approver_with_no_authenticator_approves_nothing():
    challenge = challenge_of(run("clerk", rq("waive")))
    assert verify("clerk", challenge, "pau", "123456") == {"error": gate.WRONG_CREDENTIALS}
    assert verify("clerk", challenge, "nobody", "123456") == {"error": gate.WRONG_CREDENTIALS}


# ── supervisor override with a PIN, lock-out ────────────────────────────────────────────────


def test_a_supervisor_approves_with_their_pin():
    challenge = challenge_of(run("clerk", rq("refund")))
    assert "digits" not in challenge
    proof = verify("clerk", challenge, "pau", "1357")["proof"]
    assert texts(run("clerk", rq("refund"), proof)) == ["Refunded by pau"]


def test_an_approver_without_the_role_is_refused_and_counts_towards_the_lock_out():
    challenge = challenge_of(run("ana", rq("refund")))
    assert verify("ana", challenge, "clerk", "0000") == {"error": gate.WRONG_CREDENTIALS}
    assert AUDIT[-1].outcome == StepUpOutcome.refused and AUDIT[-1].approver is None


def test_an_approver_whose_id_fails_repeatedly_is_locked_out_whoever_asks():
    # five failures from five different clerks: each within its own attempt limit
    for i in range(5):
        challenge = challenge_of(run(f"clerk-{i}", rq("refund")))
        assert verify(f"clerk-{i}", challenge, "lucia", "9999") == {"error": gate.WRONG_CREDENTIALS}
    challenge = challenge_of(run("clerk-x", rq("refund")))
    # even the right PIN: locked
    assert verify("clerk-x", challenge, "lucia", "2468") == {"error": gate.LOCKED_OUT}
    assert AUDIT[-1].outcome == StepUpOutcome.locked_out
    # another approver is not affected
    assert "proof" in verify("clerk-x", challenge, "pau", "1357")
    # the lock lifts after the lock-out period
    at(T0 + 16 * 60)
    later = challenge_of(run("clerk-x", rq("refund")))
    assert "proof" in verify("clerk-x", later, "lucia", "2468")


def test_the_audit_of_a_refusal_never_carries_what_was_typed():
    challenge = challenge_of(run("clerk", rq("refund")))
    verify("clerk", challenge, "lucia-typo", "2468")
    refused = AUDIT[-1]
    assert refused.outcome == StepUpOutcome.refused and refused.approver is None
    assert "lucia-typo" not in repr(refused) and "2468" not in repr(refused)
    assert (refused.method, refused.action_id) == ("supervisor-pin", "refund")


def test_self_approval_and_rate_limits_are_audited():
    challenge = challenge_of(run("clerk", rq("refund")))
    assert verify("clerk", challenge, "Clerk", "0000") == {"error": gate.SELF_APPROVAL}
    assert AUDIT[-1].outcome == StepUpOutcome.self_approval
    for _ in range(gate.MAX_FAILURES):
        verify("clerk", challenge, f"nobody-{_}", "0")
    assert verify("clerk", challenge, "pau", "1357") == {"error": gate.TOO_MANY}
    assert AUDIT[-1].outcome == StepUpOutcome.rate_limited


# ── picking the verifier ────────────────────────────────────────────────────────────────────


def test_the_app_picks_the_default_verifier():
    gate.settings[gate.DEFAULT_METHOD] = "supervisor-pin"
    challenge = challenge_of(run("clerk", rq("byDefault")))
    assert (challenge["method"], challenge["input"]) == ("supervisor-pin", "credentials")


def test_the_default_verifier_also_comes_from_the_environment(monkeypatch):
    monkeypatch.setenv("MATEU_STEP_UP_DEFAULT_METHOD", "pin")
    challenge = challenge_of(run("clerk", rq("byDefault")))
    assert (challenge["method"], challenge["input"]) == ("pin", "password")
    # the caller's own PIN
    assert "proof" in verify("clerk", challenge, None, "0000")


def test_an_apps_own_provider_replaces_mateus_and_a_failing_one_confirms_nothing(caplog):
    class Broken(StepUpProvider):
        method = "totp"
        input = StepUpInput.code

        def enrolment(self, caller):
            raise RuntimeError("boom")

        def verify(self, response, caller):
            raise RuntimeError("the typed " + response)

    STATE["providers"] = gate.providers_of([Broken()], None, STATE["secrets"], Directory(), Pins())
    assert [p.method for p in STATE["providers"]] == ["totp", "supervisor-totp", "pin", "supervisor-pin"]
    with caplog.at_level(logging.ERROR, logger="mateu_ui.step_up"):
        challenge = challenge_of(run("nora", rq("transfer")))
        assert "enrolment" not in challenge and "digits" not in challenge
        assert verify("nora", challenge, None, "424242") == {"error": gate.WRONG}
    assert "424242" not in caplog.text
    assert AUDIT[-1].outcome == StepUpOutcome.refused


def test_totp_secrets_still_activate_totp_without_enrolment():
    class Secrets:
        def secret_for(self, caller):
            return "JBSWY3DPEHPK3PXP"

    providers = gate.providers_of([], Secrets())
    assert [p.method for p in providers] == ["totp"]
    assert providers[0].enrolment(Identity(name="ana")) is None
    assert providers[0].verify(gate.totp_code("JBSWY3DPEHPK3PXP", T0), Identity(name="ana"))
