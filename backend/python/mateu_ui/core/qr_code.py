"""A small, dependency-free QR Code encoder (ISO/IEC 18004), byte mode only — what step-up
enrolment needs to show an ``otpauth://`` URI for an authenticator app to scan.

A line-for-line port of Java's ``io.mateu.core.infra.security.stepup.QrCode`` (itself a port of
the web lib's ``qrEncoder.ts``), pinned to the same golden symbols by ``tests/test_qr_code.py``
(``tests/stepup/qr-golden.json`` is a copy of the Java test resource): the three backends draw the
same QR code for the same text.

Scope: byte mode (UTF-8), versions 1–40, the four error-correction levels, the eight masks with the
standard penalty rules.
"""

from __future__ import annotations

import base64
import math
from enum import Enum

__all__ = ["Ecc", "QrCode"]


class Ecc(Enum):
    """Error-correction level; the value is the level's format bits. The ORDER (L, M, Q, H) indexes
    the tables below, as Java's ordinal does."""

    L = 1
    M = 0
    Q = 3
    H = 2


_ORDINAL = {Ecc.L: 0, Ecc.M: 1, Ecc.Q: 2, Ecc.H: 3}

# Error-correction codewords per block and number of blocks, indexed [level][version].
_ECC_PER_BLOCK = (
    (-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30,
     30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30),
    (-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28,
     28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28),
    (-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30,
     30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30),
    (-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24,
     30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30),
)
_BLOCKS = (
    (-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13,
     14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25),
    (-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23,
     25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49),
    (-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29,
     34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68),
    (-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35,
     37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81),
)


def raw_data_modules(version: int) -> int:
    """Modules available for data + ECC in a version (everything but the function patterns)."""
    result = (16 * version + 128) * version + 64
    if version >= 2:
        num_align = version // 7 + 2
        result -= (25 * num_align - 10) * num_align - 55
        if version >= 7:
            result -= 36
    return result


def data_codewords(version: int, ecc: Ecc) -> int:
    """Data codewords a version holds at an error-correction level."""
    o = _ORDINAL[ecc]
    return raw_data_modules(version) // 8 - _ECC_PER_BLOCK[o][version] * _BLOCKS[o][version]


# ---- GF(256) Reed–Solomon ----


def _gf_mul(x: int, y: int) -> int:
    z = 0
    for i in range(7, -1, -1):
        z = (z << 1) ^ ((z >> 7) * 0x11D)
        z ^= ((y >> i) & 1) * x
    return z & 0xFF


def _rs_divisor(degree: int) -> list[int]:
    result = [0] * degree
    result[degree - 1] = 1
    root = 1
    for _ in range(degree):
        for j in range(degree):
            result[j] = _gf_mul(result[j], root)
            if j + 1 < degree:
                result[j] ^= result[j + 1]
        root = _gf_mul(root, 0x02)
    return result


def _rs_remainder(data: list[int], divisor: list[int]) -> list[int]:
    result = [0] * len(divisor)
    for b in data:
        factor = b ^ result[0]
        result = result[1:] + [0]
        for i, d in enumerate(divisor):
            result[i] ^= _gf_mul(d, factor)
    return result


# ---- encoding ----


def _append_bits(bits: list[int], value: int, length: int) -> None:
    for i in range(length - 1, -1, -1):
        bits.append((value >> i) & 1)


def _data_codewords_for(data: bytes, version: int, ecc: Ecc) -> list[int]:
    """The data codewords (mode, count, payload, terminator, padding) for a version."""
    capacity_bits = data_codewords(version, ecc) * 8
    bits: list[int] = []
    _append_bits(bits, 0b0100, 4)  # byte mode
    _append_bits(bits, len(data), 8 if version <= 9 else 16)
    for b in data:
        _append_bits(bits, b, 8)
    _append_bits(bits, 0, min(4, capacity_bits - len(bits)))
    _append_bits(bits, 0, (8 - len(bits) % 8) % 8)
    pad = 0xEC
    while len(bits) < capacity_bits:
        _append_bits(bits, pad, 8)
        pad ^= 0xEC ^ 0x11
    out = []
    for i in range(0, len(bits), 8):
        value = 0
        for j in range(8):
            value = (value << 1) | bits[i + j]
        out.append(value)
    return out


def _with_error_correction(data: list[int], version: int, ecc: Ecc) -> list[int]:
    """Splits into blocks, appends each block's ECC and interleaves (the final codeword sequence)."""
    o = _ORDINAL[ecc]
    num_blocks = _BLOCKS[o][version]
    block_ecc_len = _ECC_PER_BLOCK[o][version]
    raw_codewords = raw_data_modules(version) // 8
    num_short_blocks = num_blocks - raw_codewords % num_blocks
    short_block_len = raw_codewords // num_blocks
    divisor = _rs_divisor(block_ecc_len)
    blocks = []
    k = 0
    for i in range(num_blocks):
        length = short_block_len - block_ecc_len + (0 if i < num_short_blocks else 1)
        dat = data[k : k + length]
        k += length
        ecc_bytes = _rs_remainder(dat, divisor)
        block = [0] * (short_block_len + 1)
        block[: len(dat)] = dat
        # a short block carries a padding 0 where a long one has its last data byte (skipped below)
        start = len(dat) + 1 if i < num_short_blocks else len(dat)
        block[start : start + len(ecc_bytes)] = ecc_bytes
        blocks.append(block)
    result = []
    for i in range(len(blocks[0])):
        for j, block in enumerate(blocks):
            if i != short_block_len - block_ecc_len or j >= num_short_blocks:
                result.append(block[i])
    return result


def _alignment_positions(version: int, size: int) -> list[int]:
    if version == 1:
        return []
    num_align = version // 7 + 2
    step = 26 if version == 32 else math.ceil((version * 4 + 4) / (num_align * 2 - 2)) * 2
    result = [6]
    pos = size - 7
    while len(result) < num_align:
        result.insert(1, pos)
        pos -= step
    return result


def _mask(mask: int, x: int, y: int) -> bool:
    if mask == 0:
        return (x + y) % 2 == 0
    if mask == 1:
        return y % 2 == 0
    if mask == 2:
        return x % 3 == 0
    if mask == 3:
        return (x + y) % 3 == 0
    if mask == 4:
        return (x // 3 + y // 2) % 2 == 0
    if mask == 5:
        return (x * y) % 2 + (x * y) % 3 == 0
    if mask == 6:
        return ((x * y) % 2 + (x * y) % 3) % 2 == 0
    return ((x + y) % 2 + (x * y) % 3) % 2 == 0


def penalty(modules: list[list[bool]]) -> int:
    """The standard penalty score (rules N1–N4): lower is easier to read."""
    size = len(modules)
    score = 0
    for line in range(size * 2):
        cells = modules[line] if line < size else [modules[i][line - size] for i in range(size)]
        run = 1
        for i in range(1, size):
            if cells[i] == cells[i - 1]:
                run += 1
                if run == 5:
                    score += 3
                elif run > 5:
                    score += 1
            else:
                run = 1
        # N3: 1:1:3:1:1 finder-like pattern with 4 light modules on either side
        for i in range(size - 6):
            if (cells[i] and not cells[i + 1] and cells[i + 2] and cells[i + 3] and cells[i + 4]
                    and not cells[i + 5] and cells[i + 6]):
                light_before = all(i - k < 0 or not cells[i - k] for k in range(1, 5))
                light_after = all(i + k >= size or not cells[i + k] for k in range(7, 11))
                if light_before or light_after:
                    score += 40
    for y in range(size - 1):
        for x in range(size - 1):
            c = modules[y][x]
            if c == modules[y][x + 1] and c == modules[y + 1][x] and c == modules[y + 1][x + 1]:
                score += 3
    dark = sum(1 for row in modules for cell in row if cell)
    total = size * size
    score += int(math.ceil(abs(dark * 20 - total * 10) / total - 1)) * 10
    return score


class QrCode:
    """One QR symbol: ``modules[y][x]``, True = dark."""

    def __init__(self, version: int):
        self.version = version
        self.size = version * 4 + 17
        self.modules = [[False] * self.size for _ in range(self.size)]
        self._is_function = [[False] * self.size for _ in range(self.size)]

    @staticmethod
    def encode(text: str, ecc: Ecc = Ecc.M) -> "QrCode":
        """Encodes ``text`` (as UTF-8 bytes) in the smallest version that holds it at ``ecc``,
        with the mask of lowest penalty. ValueError when it does not fit a version-40 symbol."""
        data = text.encode("utf-8")
        version = 1
        while version <= 40:
            header_bits = 4 + (8 if version <= 9 else 16)
            if header_bits + len(data) * 8 <= data_codewords(version, ecc) * 8:
                break
            version += 1
        if version > 40:
            raise ValueError("Text too long for a QR code")
        codewords = _with_error_correction(_data_codewords_for(data, version, ecc), version, ecc)
        best: QrCode | None = None
        best_score = None
        for mask in range(8):
            m = QrCode(version)
            m._draw_function_patterns()
            m._draw_codewords(codewords)
            m._apply_mask(mask)
            m._draw_format_bits(ecc, mask)
            score = penalty(m.modules)
            if best_score is None or score < best_score:
                best_score = score
                best = m
        assert best is not None
        return best

    def _set_function(self, x: int, y: int, dark: bool) -> None:
        self.modules[y][x] = dark
        self._is_function[y][x] = True

    def _draw_function_patterns(self) -> None:
        size = self.size
        for i in range(size):
            self._set_function(6, i, i % 2 == 0)
            self._set_function(i, 6, i % 2 == 0)
        for cx, cy in ((3, 3), (size - 4, 3), (3, size - 4)):
            for dy in range(-4, 5):
                for dx in range(-4, 5):
                    dist = max(abs(dx), abs(dy))
                    x, y = cx + dx, cy + dy
                    if 0 <= x < size and 0 <= y < size:
                        self._set_function(x, y, dist != 2 and dist != 4)
        align = _alignment_positions(self.version, size)
        n = len(align)
        for i in range(n):
            for j in range(n):
                if (i == 0 and j == 0) or (i == 0 and j == n - 1) or (i == n - 1 and j == 0):
                    continue
                for dy in range(-2, 3):
                    for dx in range(-2, 3):
                        self._set_function(align[i] + dx, align[j] + dy, max(abs(dx), abs(dy)) != 1)
        self._draw_format_bits(Ecc.M, 0)  # reserves the area; redrawn with the real values later
        if self.version >= 7:
            rem = self.version
            for _ in range(12):
                rem = (rem << 1) ^ ((rem >> 11) * 0x1F25)
            bits = (self.version << 12) | rem
            for i in range(18):
                bit = ((bits >> i) & 1) != 0
                a = size - 11 + i % 3
                b = i // 3
                self._set_function(a, b, bit)
                self._set_function(b, a, bit)

    def _draw_format_bits(self, ecc: Ecc, mask: int) -> None:
        data = (ecc.value << 3) | mask
        rem = data
        for _ in range(10):
            rem = (rem << 1) ^ ((rem >> 9) * 0x537)
        bits = ((data << 10) | rem) ^ 0x5412

        def bit(i: int) -> bool:
            return ((bits >> i) & 1) != 0

        size = self.size
        for i in range(6):
            self._set_function(8, i, bit(i))
        self._set_function(8, 7, bit(6))
        self._set_function(8, 8, bit(7))
        self._set_function(7, 8, bit(8))
        for i in range(9, 15):
            self._set_function(14 - i, 8, bit(i))
        for i in range(8):
            self._set_function(size - 1 - i, 8, bit(i))
        for i in range(8, 15):
            self._set_function(8, size - 15 + i, bit(i))
        self._set_function(8, size - 8, True)  # the dark module

    def _draw_codewords(self, codewords: list[int]) -> None:
        size = self.size
        total = len(codewords) * 8
        i = 0
        right = size - 1
        while right >= 1:
            if right == 6:
                right = 5
            upward = ((right + 1) & 2) == 0
            for vert in range(size):
                y = size - 1 - vert if upward else vert
                for j in range(2):
                    x = right - j
                    if not self._is_function[y][x] and i < total:
                        self.modules[y][x] = ((codewords[i >> 3] >> (7 - (i & 7))) & 1) != 0
                        i += 1
            right -= 2

    def _apply_mask(self, mask: int) -> None:
        for y in range(self.size):
            for x in range(self.size):
                if not self._is_function[y][x] and _mask(mask, x, y):
                    self.modules[y][x] = not self.modules[y][x]

    def to_svg_data_url(self, border: int = 4) -> str:
        """The symbol as an SVG ``data:`` URL — dark modules on white, a quiet zone of ``border``
        modules, one path — for an ``<img>`` (CSP ``img-src data:``). Byte-equal to Java's."""
        dim = self.size + border * 2
        path = "".join(
            f"M{x + border},{y + border}h1v1h-1z"
            for y in range(self.size)
            for x in range(self.size)
            if self.modules[y][x]
        )
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {dim} {dim}" shape-rendering="crispEdges">'
            f'<rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="{path}"/></svg>'
        )
        return "data:image/svg+xml;base64," + base64.b64encode(svg.encode("utf-8")).decode("ascii")
