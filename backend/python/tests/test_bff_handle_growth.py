"""A bff session refreshed without end is revoked, not remembered handle by handle forever. Every
refresh rotates the handle and the in-memory store keeps each retired one for the session's life
(presenting it is a reuse); nothing bounded how many: a signed-in client calling POST refresh in a
loop made the store hold one more entry per request. A session that has had more than 10 000
handles is revoked WHOLE — never trimmed, which would let a stolen handle pass for an unknown one
(Java's InMemoryBffSessionStore.MAX_HANDLES_PER_SESSION)."""

from mateu_ui.core.bff_auth import BffSession, InMemoryBffSessionStore


def session(n: int, family: str = "fam", prefix: str = "h") -> BffSession:
    return BffSession(family, "sso", f"{prefix}{n}", f"{prefix}{n - 1}" if n else None, 0, "a", 10_000, "r", None, 0, 10_000)


def test_a_session_that_has_had_more_than_10_000_handles_is_revoked_whole():
    store = InMemoryBffSessionStore(lambda: 1_000)
    for n in range(10_000):
        store.save(session(n))
    assert store.by_handle("h9999") is not None
    assert store.by_handle("h0") is not None  # a retired handle is still told as this session's
    store.save(session(10_000))
    assert len(store) == 0
    for handle in ("h0", "h5000", "h9999", "h10000"):
        assert store.by_handle(handle) is None, handle
    # the user signs in again
    store.save(session(0, "fam2", "x"))
    assert store.by_handle("x0") is not None
