"""Parallel step-up guesses share the caller's attempts. ``_step-up-verify`` limits a caller to
MAX_FAILURES failed confirmations per window, but it looked at the count before asking the
provider and added to it afterwards: every guess sent while another one was being checked passed
the limit, so a burst of N parallel requests got N answers from the provider. The attempt is
counted before the provider is asked and given back only when it confirms (Java's
StepUpVerifyActionRunner)."""
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import MateuRegistry, RunActionRq, SyncHandler, type_name  # noqa: E402
from mateu_ui.core import step_up as gate  # noqa: E402
from mateu_ui.core.request_context import MateuRequest, bound_request  # noqa: E402
from mateu_ui.uidl import Identity, Message, StepUpProvider, button, step_up, ui  # noqa: E402


@ui("stepup-slow")
class StepUpSlow:
    @button()
    @step_up(method="slow")
    def pay(self):
        return Message("paid")


class SlowProvider(StepUpProvider):
    """A provider that takes its time (an HTTP call to an IdP, a password hash): what it is asked
    while it is still answering is what a burst of parallel guesses gets."""

    method = "slow"

    def __init__(self):
        self.asked = 0
        self._lock = threading.Lock()

    def verify(self, response, caller):
        with self._lock:
            self.asked += 1
        time.sleep(0.2)
        return response == "right"


MODULE = sys.modules[__name__]


@pytest.fixture(autouse=True)
def _reset():
    gate.reset()
    yield
    gate.reset()


def run(provider, user, rq):
    h = SyncHandler(MateuRegistry(MODULE), identity_provider=lambda: Identity(roles=(user,), name=user))
    h.step_up_providers = [provider]
    with bound_request(MateuRequest(headers={})):
        return h.handle(rq, "")


def challenge_of(provider, user):
    increment = run(provider, user, RunActionRq(
        route="stepup-slow", consumed_route="stepup-slow", action_id="pay",
        server_side_type=type_name(StepUpSlow), initiator_component_id="cmp-1", component_state={},
    ))
    return next(c for c in increment.commands if c.type == "StepUpRequired").data["challenge"]


def verify(provider, user, challenge, response):
    increment = run(provider, user, RunActionRq(
        route="stepup-slow", action_id=gate.VERIFY_ACTION, server_side_type=type_name(StepUpSlow),
        parameters={"challenge": challenge, "response": response},
    ))
    return increment.fragments[0].data["_stepUp"]


def test_a_burst_of_parallel_guesses_gets_no_more_answers_than_the_limit():
    provider = SlowProvider()
    challenge = challenge_of(provider, "u-burst")
    with ThreadPoolExecutor(max_workers=20) as pool:
        answers = list(pool.map(lambda i: verify(provider, "u-burst", challenge, f"guess-{i}"), range(20)))
    assert provider.asked == gate.MAX_FAILURES
    assert sum(a == {"error": gate.WRONG} for a in answers) == gate.MAX_FAILURES
    assert sum(a == {"error": gate.TOO_MANY} for a in answers) == 20 - gate.MAX_FAILURES


def test_a_confirmed_attempt_is_given_back():
    provider = SlowProvider()
    challenge = challenge_of(provider, "u-right")
    # more right answers than the limit, one after another: none of them is a failure
    for _ in range(gate.MAX_FAILURES + 2):
        assert "proof" in verify(provider, "u-right", challenge, "right")
    for _ in range(gate.MAX_FAILURES):
        assert verify(provider, "u-right", challenge, "wrong") == {"error": gate.WRONG}
    assert verify(provider, "u-right", challenge, "right") == {"error": gate.TOO_MANY}
