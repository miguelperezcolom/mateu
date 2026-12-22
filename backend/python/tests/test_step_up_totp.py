"""RFC 6238 time-based one-time codes, the secrets and the enrolment URI (mirrors Java's TotpTest)."""
import base64
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core import step_up as gate  # noqa: E402

#: RFC 6238 Appendix B, SHA-1, key "12345678901234567890": time → 8-digit code.
RFC_6238_SHA1 = [
    (59, "94287082"),
    (1111111109, "07081804"),
    (1111111111, "14050471"),
    (1234567890, "89005924"),
    (2000000000, "69279037"),
    (20000000000, "65353130"),
]


def test_the_rfc_6238_test_vectors_give_their_codes():
    secret = gate.base32_encode(b"12345678901234567890")
    assert secret == "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    for time, eight in RFC_6238_SHA1:
        # a 6-digit code is the same truncation modulo 10^6: the vector's last six digits
        assert gate.totp_code(secret, time) == eight[2:], time
        assert gate.totp_matching_step(secret, eight[2:], time, 0) == time // 30


def test_the_skew_window_accepts_neighbouring_steps_only():
    secret = gate.totp_new_secret()
    now = 1_700_000_000
    previous, two_back = gate.totp_code(secret, now - 30), gate.totp_code(secret, now - 60)
    assert gate.totp_matching_step(secret, previous, now, 1) == now // 30 - 1
    assert gate.totp_matching_step(secret, previous, now, 0) == -1
    assert gate.totp_matching_step(secret, two_back, now, 1) == -1
    assert gate.totp_matching_step(secret, two_back, now, 2) == now // 30 - 2


def test_malformed_answers_match_nothing():
    secret = gate.totp_new_secret()
    assert gate.totp_matching_step(secret, "12345", 0, 1) == -1
    assert gate.totp_matching_step(secret, "abcdef", 0, 1) == -1
    assert gate.totp_matching_step(secret, None, 0, 1) == -1
    assert gate.totp_matching_step("not base32!", "123456", 0, 1) == -1


def test_a_new_secret_is_160_bits_of_base32():
    secret = gate.totp_new_secret()
    assert len(secret) == 32 and set(secret) <= set("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")
    assert len(base64.b32decode(secret)) == 20
    assert gate.totp_new_secret() != secret


def test_the_enrolment_uri_is_what_authenticator_apps_read():
    assert gate.otpauth_uri("Demo Bank", "ana@example.com", "JBSWY3DPEHPK3PXP") == (
        "otpauth://totp/Demo%20Bank:ana%40example.com?secret=JBSWY3DPEHPK3PXP"
        "&issuer=Demo%20Bank&algorithm=SHA1&digits=6&period=30"
    )


def test_a_code_is_accepted_once_per_user_and_older_ones_never():
    assert gate.totp_accept("ana", 10)
    assert not gate.totp_accept("ana", 10)
    assert not gate.totp_accept("ana", 9)
    assert gate.totp_accept("ana", 11)
    assert gate.totp_accept("bob", 10)
    gate.reset()
    assert gate.totp_accept("ana", 10)
