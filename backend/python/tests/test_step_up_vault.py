"""TOTP secrets are encrypted at rest, bound to their user, and need a key outside demos; PINs are
stored as PBKDF2 hashes and compared in constant time (mirrors Java's StepUpSecretVaultTest and
StepUpPinsTest)."""
import base64
import hashlib
import logging
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

pytest.importorskip("cryptography")

from cryptography.hazmat.primitives.ciphers.aead import AESGCM  # noqa: E402

from mateu_ui.core import step_up as gate  # noqa: E402
from mateu_ui.core import step_up_verifiers as verifiers  # noqa: E402
from mateu_ui.core.step_up_verifiers import StepUpSecretVault  # noqa: E402
from mateu_ui.uidl import InMemoryStepUpSecretRepository, StepUpEnrolment, StepUpPins, StepUpSecretRepository  # noqa: E402

KEY = "a long random key for the tests 0123456789"


class MapRepository(StepUpSecretRepository):
    """A repository of the app's own (not the demo one)."""

    def __init__(self):
        self.values = {}

    def load(self, key):
        return self.values.get(key)

    def save(self, key, value):
        self.values[key] = value

    def delete(self, key):
        self.values.pop(key, None)


@pytest.fixture(autouse=True)
def _settings():
    gate.settings = {}
    yield
    gate.settings = {}


def test_the_repository_never_sees_the_secret():
    gate.settings[gate.SECRET_STORE_KEY] = KEY
    repository = MapRepository()
    vault = StepUpSecretVault(repository)
    secret = vault.start_enrolment("Ana")
    assert vault.pending("ana") == secret
    vault.confirm("ana", secret)
    assert vault.confirmed(" ANA ") == secret
    assert vault.pending("ana") is None
    assert list(repository.values) == ["totp:ana"]
    assert secret not in repository.values["totp:ana"]


def test_the_stored_value_is_javas_layout():
    # base64(0x01 · nonce[12] · ciphertext+tag), AAD = the repository key, key = SHA-256(setting):
    # what Java's StepUpSecretVault writes and reads
    gate.settings[gate.SECRET_STORE_KEY] = KEY
    repository = MapRepository()
    StepUpSecretVault(repository).confirm("ana", "JBSWY3DPEHPK3PXP")
    raw = base64.b64decode(repository.values["totp:ana"])
    assert raw[0] == 1 and len(raw) == 1 + 12 + len("JBSWY3DPEHPK3PXP") + 16
    key = hashlib.sha256(KEY.encode()).digest()
    assert AESGCM(key).decrypt(raw[1:13], raw[13:], b"totp:ana") == b"JBSWY3DPEHPK3PXP"
    # and a value sealed the same way elsewhere is read back
    nonce = bytes(range(12))
    sealed = AESGCM(key).encrypt(nonce, b"GEZDGNBVGY3TQOJQ", b"totp:bob")
    repository.values["totp:bob"] = base64.b64encode(b"\x01" + nonce + sealed).decode()
    assert StepUpSecretVault(repository).confirmed("bob") == "GEZDGNBVGY3TQOJQ"


def test_a_value_copied_under_another_user_does_not_decrypt():
    gate.settings[gate.SECRET_STORE_KEY] = KEY
    repository = MapRepository()
    vault = StepUpSecretVault(repository)
    vault.confirm("ana", gate.totp_new_secret())
    repository.values["totp:mallory"] = repository.values["totp:ana"]
    assert vault.confirmed("mallory") is None


def test_another_key_or_a_tampered_value_decrypts_nothing(caplog):
    gate.settings[gate.SECRET_STORE_KEY] = "first key 0123456789 0123456789 012345"
    repository = MapRepository()
    StepUpSecretVault(repository).confirm("ana", gate.totp_new_secret())
    gate.settings[gate.SECRET_STORE_KEY] = "second key 0123456789 0123456789 01234"
    with caplog.at_level(logging.WARNING, logger="mateu_ui.step_up"):
        assert StepUpSecretVault(repository).confirmed("ana") is None
    assert repository.values["totp:ana"] not in caplog.text
    repository.values["totp:ana"] = "not base64 !"
    assert StepUpSecretVault(repository).confirmed("ana") is None
    repository.values["totp:ana"] = base64.b64encode(b"\x02" + bytes(40)).decode()
    assert StepUpSecretVault(repository).confirmed("ana") is None


def test_an_app_repository_needs_a_key(caplog):
    vault = StepUpSecretVault(MapRepository())
    with caplog.at_level(logging.ERROR, logger="mateu_ui.step_up"):
        verifiers._warned.discard("key")
        assert not vault.usable()
    assert gate.SECRET_STORE_KEY in caplog.text
    with pytest.raises(RuntimeError):
        vault.start_enrolment("ana")
    assert vault.confirmed("ana") is None
    # the demo repository works without one (a random key of the process)
    demo = StepUpSecretVault(InMemoryStepUpSecretRepository())
    assert demo.usable()
    demo.confirm("ana", "JBSWY3DPEHPK3PXP")
    assert demo.confirmed("ana") == "JBSWY3DPEHPK3PXP"


def test_without_cryptography_the_vault_refuses_and_says_why(monkeypatch, caplog):
    monkeypatch.setattr(verifiers, "AESGCM", None)
    verifiers._warned.discard("cryptography")
    with caplog.at_level(logging.ERROR, logger="mateu_ui.step_up"):
        assert not StepUpSecretVault(InMemoryStepUpSecretRepository()).usable()
    assert 'pip install "mateu-ui[step-up]"' in caplog.text


def test_a_pending_enrolment_expires():
    gate.settings[gate.SECRET_STORE_KEY] = KEY
    repository = MapRepository()
    vault = StepUpSecretVault(repository)
    gate.clock = lambda: 1_000
    try:
        vault.start_enrolment("ana")
        gate.clock = lambda: 1_000 + StepUpSecretVault.PENDING_TTL_SECONDS + 1
        assert vault.pending("ana") is None
        assert repository.values == {}
    finally:
        gate.clock = lambda: int(__import__("time").time())


def test_the_enrolment_never_prints_its_secret():
    enrolment = StepUpEnrolment("otpauth://totp/Mateu:ana?secret=JBSWY3DPEHPK3PXP", "JBSWY3DPEHPK3PXP")
    assert "JBSWY3DPEHPK3PXP" not in repr(enrolment) and "JBSWY3DPEHPK3PXP" not in str(enrolment)


# ── PINs ──────────────────────────────────────────────────────────────────────────────────────


def test_a_pin_matches_its_hash_only():
    stored = StepUpPins.hash("4321", 1_000)
    assert stored.startswith("pbkdf2-sha256$1000$") and "4321" not in stored
    assert StepUpPins.matches(stored, "4321")
    assert not StepUpPins.matches(stored, "4322")
    assert StepUpPins.hash("4321", 1_000) != stored


def test_the_hash_is_javas_format():
    # pbkdf2-sha256$<iterations>$<b64 salt, no padding>$<b64 PBKDF2-HMAC-SHA256, 32 bytes, no padding>
    _, iterations, salt, digest = StepUpPins.hash("4321", 1_000).split("$")
    assert iterations == "1000" and len(salt) == 22 and len(digest) == 43 and "=" not in salt + digest
    raw_salt = base64.b64decode(salt + "==")
    assert base64.b64decode(digest + "=") == hashlib.pbkdf2_hmac("sha256", b"4321", raw_salt, 1_000, 32)
    # a hash written by Java's StepUpPins.hash("2468", 1000) with this salt reads back
    java = "pbkdf2-sha256$1000$AAECAwQFBgcICQoLDA0ODw$" + base64.b64encode(
        hashlib.pbkdf2_hmac("sha256", b"2468", bytes(range(16)), 1_000, 32)).decode().rstrip("=")
    assert StepUpPins.matches(java, "2468")


def test_malformed_hashes_match_nothing():
    assert not StepUpPins.matches(None, "4321")
    assert not StepUpPins.matches("4321", "4321")
    assert not StepUpPins.matches("pbkdf2-sha256$x$y$z", "4321")
    assert not StepUpPins.matches("pbkdf2-sha256$0$AAAA$AAAA", "4321")
    assert not StepUpPins.matches("pbkdf2-sha256$1000$!!$AAAA", "4321")
    assert not StepUpPins.matches("md5$1$a$b", "4321")
    assert not StepUpPins.matches(StepUpPins.hash("1", 1_000), "")
    with pytest.raises(ValueError):
        StepUpPins.hash("")


def test_the_unknown_user_hash_is_well_formed_and_matches_nothing():
    assert len(StepUpPins.unknown_user_hash().split("$")) == 4
    assert not StepUpPins.matches(StepUpPins.unknown_user_hash(), "0000")
