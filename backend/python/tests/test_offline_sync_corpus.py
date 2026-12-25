"""conformance/offline/sync.json replayed against this port (Java's OfflineProtocolCorpusTest is the
reference, .NET's OfflineProtocolCorpusTests the twin): the requests a device sends
(``_offline-manifest|pack|pull|push``) over the real sync endpoint, and what the server answers,
normalised — opaque hashes as ``<name>``, a refusal as ``{status: 403}`` (401: nobody signed in), an error message as
``{error}``; a ``keysOnly`` step compares the answer's top-level keys, a ``member`` step one member."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import offline_fixtures as fx  # noqa: E402
from mateu_ui.core import idempotency_keys, offline, type_name  # noqa: E402
from mateu_ui.fastapi import add_mateu  # noqa: E402
from mateu_ui.uidl import Identity  # noqa: E402

CORPUS = Path(__file__).resolve().parents[3] / "conformance" / "offline" / "sync.json"

_CALLER: dict = {"identity": None}


def _client() -> TestClient:
    app = FastAPI()
    add_mateu(app, fx.SOURCES, identity_provider=lambda: _CALLER["identity"])
    return TestClient(app)


def normalised(node):
    if isinstance(node, dict):
        return {
            k: (f"<{k}>" if k in ("nextCursor", "schema", "build", "ticket") and isinstance(v, str) else normalised(v))
            for k, v in node.items()
        }
    if isinstance(node, list):
        return [normalised(v) for v in node]
    return node


def same(a, b) -> bool:
    """JSON equality with numbers compared by value (4.0 == 4) and objects regardless of order."""
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b if isinstance(a, bool) and isinstance(b, bool) else False
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return float(a) == float(b)
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    return a == b


def answer(client: TestClient, step: dict):
    _CALLER["identity"] = Identity(name=step["as"], roles=(step["as"],)) if step.get("as") else None
    headers = {idempotency_keys.HEADER: step["idempotencyKey"]} if step.get("idempotencyKey") else {}
    response = client.post(
        "/mateu/v3/sync/",
        json={
            "route": "", "consumedRoute": "", "serverSideType": type_name(fx.Shell),
            "actionId": step["action"], "initiatorComponentId": "app", "componentState": {},
            "parameters": step.get("parameters") or {},
        },
        headers=headers,
    )
    if response.status_code in (401, 403):
        return {"status": response.status_code}
    assert response.status_code == 200, response.text
    body = response.json()
    fragments = body.get("fragments") or []
    if not fragments:
        messages = body.get("messages") or []
        return {"error": messages[0].get("text") if messages else ""}
    value = next(iter(fragments[0]["data"].values()))
    if step.get("keysOnly"):
        return {"keys": list(value.keys())}
    if step.get("member"):
        return normalised(value.get(step["member"]))
    return normalised(value)


def test_the_scenario_answers_what_the_java_reference_answers():
    fx.reset()
    offline.reset()
    idempotency_keys.clear()
    client = _client()
    corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
    failures = []
    for step in corpus["scenario"]:
        actual = answer(client, step)
        if not same(actual, step["expect"]):
            failures.append(f"{step['name']}: Python answers {json.dumps(actual)}")
    idempotency_keys.clear()
    assert not failures, "\n".join(failures)


def test_a_validation_refusal_is_not_remembered_under_its_change_id():
    fx.reset()
    offline.reset()
    idempotency_keys.clear()
    client = _client()
    key = "0190a8a8-0000-7000-8000-0000000000ee"

    def create(record):
        return answer(client, {
            "action": "_offline-push", "idempotencyKey": "chg-0100-create",
            "parameters": {"dataset": "jobs", "change": {"key": key, "op": "create", "record": record,
                                                         "changeId": "chg-0100-create"}},
        })

    assert create({"id": key})["result"] == "rejected"
    assert create({"id": key, "title": "Fixed"})["result"] == "accepted"
    assert fx.JOBS[key].title == "Fixed"
    # once accepted, the same change id answers that result without running the push again
    del fx.JOBS[key]
    assert create({"id": key, "title": "Fixed"})["result"] == "accepted"
    assert key not in fx.JOBS
    idempotency_keys.clear()
