"""The enrolment QR code: the same symbols as the web lib's and Java's encoders (mirrors Java's
QrCodeTest; ``stepup/qr-golden.json`` is a copy of backend/shared/core's test resource)."""
import base64
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mateu_ui.core.qr_code import Ecc, QrCode  # noqa: E402

GOLDEN = Path(__file__).parent / "stepup" / "qr-golden.json"


def rows(qr):
    return ["".join("1" if cell else "0" for cell in row) for row in qr.modules]


def test_every_symbol_matches_the_web_encoder():
    cases = json.loads(GOLDEN.read_text())["cases"]
    assert cases
    for case in cases:
        qr = QrCode.encode(case["text"], Ecc[case["ecc"]])
        assert qr.version == case["version"], case["text"]
        assert rows(qr) == case["rows"], case["text"]


def test_the_golden_file_is_the_java_one():
    java = Path(__file__).resolve().parents[2] / "shared/core/src/test/resources/stepup/qr-golden.json"
    if not java.exists():  # an sdist / a wheel check has no Java tree around it
        pytest.skip("no Java tree")
    assert GOLDEN.read_bytes() == java.read_bytes()


def test_the_svg_draws_every_dark_module_inside_a_quiet_zone():
    qr = QrCode.encode("otpauth://totp/Mateu:ana?secret=JBSWY3DPEHPK3PXP", Ecc.M)
    url = qr.to_svg_data_url(4)
    assert url.startswith("data:image/svg+xml;base64,")
    svg = base64.b64decode(url[url.index(",") + 1:]).decode("utf-8")
    dim = qr.size + 8
    assert f'viewBox="0 0 {dim} {dim}"' in svg
    dark = sum(1 for row in qr.modules for cell in row if cell)
    assert svg.count("h1v1h-1z") == dark
    # the top-left finder pattern starts at the quiet zone's edge
    assert "M4,4h1v1h-1z" in svg


def test_every_level_and_a_large_version_encode_and_too_long_a_text_does_not():
    for ecc in Ecc:
        assert QrCode.encode("x" * 300, ecc).version >= 7  # version info + several blocks
    assert QrCode.encode("x" * 1500, Ecc.L).version == 28  # v28-L holds 1528 bytes
    with pytest.raises(ValueError):
        QrCode.encode("x" * 4000, Ecc.H)
