"""A flood of abandoned bff sign-ins does not lock everyone out. Starting a sign-in is a plain GET
anyone can send; the in-memory store keeps at most 10 000 in progress and, when full, DROPPED the
new one: after 10 000 logins nobody finished, every real sign-in came back "expired" for the next
ten minutes. The oldest now make room (Java's InMemoryBffSessionStore)."""

from mateu_ui.core.bff_auth import BffPendingLogin, InMemoryBffSessionStore


def login(n: int) -> BffPendingLogin:
    return BffPendingLogin("sso", f"n{n}", "v", "https://app/cb", "/", 1_000)


def test_when_the_store_is_full_the_oldest_sign_ins_in_progress_make_room_for_the_new_one():
    store = InMemoryBffSessionStore(lambda: 1_000)
    for i in range(10_000):
        store.save_pending(f"flood-{i}", login(i))
    store.save_pending("real", login(-1))
    real = store.take_pending("real")
    assert real is not None and real.nonce == "n-1"
    # the oldest went, the newest of the flood are still there: the store did not grow
    assert store.take_pending("flood-0") is None
    assert store.take_pending("flood-9999") is not None
