using System.Text;

namespace Mateu.Core;

/// <summary>A small, dependency-free QR Code encoder (ISO/IEC 18004), byte mode only — what step-up
/// enrolment needs to show an <c>otpauth://</c> URI for an authenticator app to scan. A line-for-line
/// port of Java's <c>io.mateu.core.infra.security.stepup.QrCode</c> (itself a port of the web lib's
/// <c>qrEncoder.ts</c>), pinned to the same golden symbols (<c>stepup/qr-golden.json</c>) by
/// <c>QrCodeTests</c>.
///
/// <para>Scope: byte mode (UTF-8), versions 1–40, the four error-correction levels, the eight masks
/// with the standard penalty rules.</para></summary>
internal sealed class QrCode
{
    /// <summary>Error-correction level (the order indexes the tables below, as Java's ordinal).</summary>
    internal enum Ecc { L, M, Q, H }

    // the format bits of each level, in Ecc's order (Java keeps them on the enum)
    private static readonly int[] FormatBitsOf = [1, 0, 3, 2];

    // Error-correction codewords per block and number of blocks, indexed [level][version].
    private static readonly int[][] EccPerBlock =
    [
        [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30,
            30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
        [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28,
            28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
        [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30,
            30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
        [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24,
            30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    ];

    private static readonly int[][] Blocks =
    [
        [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13,
            14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
        [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23,
            25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
        [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29,
            34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
        [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35,
            37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
    ];

    internal int Version { get; }
    internal int Size { get; }

    /// <summary><c>Modules[y][x]</c>, true = dark.</summary>
    internal bool[][] Modules { get; }

    private readonly bool[][] _isFunction;

    private QrCode(int version)
    {
        Version = version;
        Size = version * 4 + 17;
        Modules = new bool[Size][];
        _isFunction = new bool[Size][];
        for (var i = 0; i < Size; i++)
        {
            Modules[i] = new bool[Size];
            _isFunction[i] = new bool[Size];
        }
    }

    /// <summary>Encodes <paramref name="text"/> (as UTF-8 bytes) in the smallest version that holds it
    /// at <paramref name="ecc"/>, with the mask of lowest penalty.</summary>
    /// <exception cref="ArgumentException">the text does not fit a version-40 symbol</exception>
    internal static QrCode Encode(string text, Ecc ecc)
    {
        var bytes = Encoding.UTF8.GetBytes(text);
        var version = 1;
        for (; version <= 40; version++)
        {
            var headerBits = 4 + (version <= 9 ? 8 : 16);
            if (headerBits + bytes.Length * 8 <= DataCodewords(version, ecc) * 8) break;
        }
        if (version > 40) throw new ArgumentException("Text too long for a QR code");
        var codewords = WithErrorCorrection(DataCodewordsFor(bytes, version, ecc), version, ecc);
        QrCode? best = null;
        var bestScore = int.MaxValue;
        for (var mask = 0; mask < 8; mask++)
        {
            var m = new QrCode(version);
            m.DrawFunctionPatterns();
            m.DrawCodewords(codewords);
            m.ApplyMask(mask);
            m.DrawFormatBits(ecc, mask);
            var score = Penalty(m.Modules);
            if (score < bestScore)
            {
                bestScore = score;
                best = m;
            }
        }
        return best!;
    }

    /// <summary>Modules available for data + ECC in a version (everything but the function patterns).</summary>
    internal static int RawDataModules(int version)
    {
        var result = (16 * version + 128) * version + 64;
        if (version >= 2)
        {
            var numAlign = version / 7 + 2;
            result -= (25 * numAlign - 10) * numAlign - 55;
            if (version >= 7) result -= 36;
        }
        return result;
    }

    /// <summary>Data codewords a version holds at an error-correction level.</summary>
    internal static int DataCodewords(int version, Ecc ecc) =>
        RawDataModules(version) / 8 - EccPerBlock[(int)ecc][version] * Blocks[(int)ecc][version];

    // ---- GF(256) Reed–Solomon ----

    private static int GfMul(int x, int y)
    {
        var z = 0;
        for (var i = 7; i >= 0; i--)
        {
            z = (z << 1) ^ ((z >>> 7) * 0x11d);
            z ^= ((y >>> i) & 1) * x;
        }
        return z & 0xff;
    }

    private static int[] RsDivisor(int degree)
    {
        var result = new int[degree];
        result[degree - 1] = 1;
        var root = 1;
        for (var i = 0; i < degree; i++)
        {
            for (var j = 0; j < degree; j++)
            {
                result[j] = GfMul(result[j], root);
                if (j + 1 < degree) result[j] ^= result[j + 1];
            }
            root = GfMul(root, 0x02);
        }
        return result;
    }

    private static int[] RsRemainder(int[] data, int[] divisor)
    {
        var result = new int[divisor.Length];
        foreach (var b in data)
        {
            var factor = b ^ result[0];
            Array.Copy(result, 1, result, 0, result.Length - 1);
            result[^1] = 0;
            for (var i = 0; i < divisor.Length; i++) result[i] ^= GfMul(divisor[i], factor);
        }
        return result;
    }

    // ---- encoding ----

    private static void AppendBits(List<int> bits, int value, int length)
    {
        for (var i = length - 1; i >= 0; i--) bits.Add((value >>> i) & 1);
    }

    /// <summary>The data codewords (mode, count, payload, terminator, padding) for a version.</summary>
    private static int[] DataCodewordsFor(byte[] bytes, int version, Ecc ecc)
    {
        var capacityBits = DataCodewords(version, ecc) * 8;
        var bits = new List<int>();
        AppendBits(bits, 0b0100, 4); // byte mode
        AppendBits(bits, bytes.Length, version <= 9 ? 8 : 16);
        foreach (var b in bytes) AppendBits(bits, b, 8);
        AppendBits(bits, 0, Math.Min(4, capacityBits - bits.Count));
        AppendBits(bits, 0, (8 - bits.Count % 8) % 8);
        for (var pad = 0xec; bits.Count < capacityBits; pad ^= 0xec ^ 0x11) AppendBits(bits, pad, 8);
        var output = new int[bits.Count / 8];
        for (var i = 0; i < bits.Count; i += 8)
        {
            var value = 0;
            for (var j = 0; j < 8; j++) value = (value << 1) | bits[i + j];
            output[i / 8] = value;
        }
        return output;
    }

    /// <summary>Splits into blocks, appends each block's ECC and interleaves (the final codeword sequence).</summary>
    private static int[] WithErrorCorrection(int[] data, int version, Ecc ecc)
    {
        var numBlocks = Blocks[(int)ecc][version];
        var blockEccLen = EccPerBlock[(int)ecc][version];
        var rawCodewords = RawDataModules(version) / 8;
        var numShortBlocks = numBlocks - rawCodewords % numBlocks;
        var shortBlockLen = rawCodewords / numBlocks;
        var divisor = RsDivisor(blockEccLen);
        var blocks = new List<int[]>();
        for (int i = 0, k = 0; i < numBlocks; i++)
        {
            var len = shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1);
            var dat = data[k..(k + len)];
            k += len;
            var eccBytes = RsRemainder(dat, divisor);
            var block = new int[shortBlockLen + 1];
            Array.Copy(dat, 0, block, 0, dat.Length);
            // a short block carries a padding 0 where a long one has its last data byte (skipped below)
            Array.Copy(eccBytes, 0, block, i < numShortBlocks ? dat.Length + 1 : dat.Length, eccBytes.Length);
            blocks.Add(block);
        }
        var result = new int[rawCodewords];
        var n = 0;
        for (var i = 0; i < blocks[0].Length; i++)
            for (var j = 0; j < blocks.Count; j++)
                if (i != shortBlockLen - blockEccLen || j >= numShortBlocks)
                    result[n++] = blocks[j][i];
        return result;
    }

    // ---- the matrix ----

    private static int[] AlignmentPositions(int version, int size)
    {
        if (version == 1) return [];
        var numAlign = version / 7 + 2;
        var step = version == 32 ? 26 : (int)Math.Ceiling((version * 4 + 4) / (double)(numAlign * 2 - 2)) * 2;
        var result = new List<int> { 6 };
        for (var pos = size - 7; result.Count < numAlign; pos -= step) result.Insert(1, pos);
        return result.ToArray();
    }

    private static bool Mask(int mask, int x, int y) => mask switch
    {
        0 => (x + y) % 2 == 0,
        1 => y % 2 == 0,
        2 => x % 3 == 0,
        3 => (x + y) % 3 == 0,
        4 => (x / 3 + y / 2) % 2 == 0,
        5 => (x * y) % 2 + (x * y) % 3 == 0,
        6 => ((x * y) % 2 + (x * y) % 3) % 2 == 0,
        _ => ((x + y) % 2 + (x * y) % 3) % 2 == 0,
    };

    private void SetFunction(int x, int y, bool dark)
    {
        Modules[y][x] = dark;
        _isFunction[y][x] = true;
    }

    private void DrawFunctionPatterns()
    {
        for (var i = 0; i < Size; i++)
        {
            SetFunction(6, i, i % 2 == 0);
            SetFunction(i, 6, i % 2 == 0);
        }
        int[][] finders = [[3, 3], [Size - 4, 3], [3, Size - 4]];
        foreach (var c in finders)
            for (var dy = -4; dy <= 4; dy++)
                for (var dx = -4; dx <= 4; dx++)
                {
                    var dist = Math.Max(Math.Abs(dx), Math.Abs(dy));
                    int x = c[0] + dx, y = c[1] + dy;
                    if (x >= 0 && x < Size && y >= 0 && y < Size) SetFunction(x, y, dist != 2 && dist != 4);
                }
        var align = AlignmentPositions(Version, Size);
        var n = align.Length;
        for (var i = 0; i < n; i++)
            for (var j = 0; j < n; j++)
            {
                if ((i == 0 && j == 0) || (i == 0 && j == n - 1) || (i == n - 1 && j == 0)) continue;
                for (var dy = -2; dy <= 2; dy++)
                    for (var dx = -2; dx <= 2; dx++)
                        SetFunction(align[i] + dx, align[j] + dy, Math.Max(Math.Abs(dx), Math.Abs(dy)) != 1);
            }
        DrawFormatBits(Ecc.M, 0); // reserves the area; redrawn with the real values later
        if (Version >= 7)
        {
            var rem = Version;
            for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
            var bits = (Version << 12) | rem;
            for (var i = 0; i < 18; i++)
            {
                var bit = ((bits >>> i) & 1) != 0;
                int a = Size - 11 + i % 3, b = i / 3;
                SetFunction(a, b, bit);
                SetFunction(b, a, bit);
            }
        }
    }

    private void DrawFormatBits(Ecc ecc, int mask)
    {
        var data = (FormatBitsOf[(int)ecc] << 3) | mask;
        var rem = data;
        for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
        var bits = ((data << 10) | rem) ^ 0x5412;
        for (var i = 0; i <= 5; i++) SetFunction(8, i, Bit(bits, i));
        SetFunction(8, 7, Bit(bits, 6));
        SetFunction(8, 8, Bit(bits, 7));
        SetFunction(7, 8, Bit(bits, 8));
        for (var i = 9; i < 15; i++) SetFunction(14 - i, 8, Bit(bits, i));
        for (var i = 0; i < 8; i++) SetFunction(Size - 1 - i, 8, Bit(bits, i));
        for (var i = 8; i < 15; i++) SetFunction(8, Size - 15 + i, Bit(bits, i));
        SetFunction(8, Size - 8, true); // the dark module
    }

    private static bool Bit(int bits, int i) => ((bits >>> i) & 1) != 0;

    private void DrawCodewords(int[] codewords)
    {
        var i = 0;
        for (var right = Size - 1; right >= 1; right -= 2)
        {
            if (right == 6) right = 5;
            for (var vert = 0; vert < Size; vert++)
                for (var j = 0; j < 2; j++)
                {
                    var x = right - j;
                    var upward = ((right + 1) & 2) == 0;
                    var y = upward ? Size - 1 - vert : vert;
                    if (!_isFunction[y][x] && i < codewords.Length * 8)
                    {
                        Modules[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) != 0;
                        i++;
                    }
                }
        }
    }

    private void ApplyMask(int mask)
    {
        for (var y = 0; y < Size; y++)
            for (var x = 0; x < Size; x++)
                if (!_isFunction[y][x] && Mask(mask, x, y))
                    Modules[y][x] = !Modules[y][x];
    }

    /// <summary>The standard penalty score (rules N1–N4): lower is easier to read.</summary>
    internal static int Penalty(bool[][] modules)
    {
        var size = modules.Length;
        var score = 0;
        var cells = new bool[size];
        for (var line = 0; line < size * 2; line++)
        {
            for (var i = 0; i < size; i++) cells[i] = line < size ? modules[line][i] : modules[i][line - size];
            var run = 1;
            for (var i = 1; i < size; i++)
            {
                if (cells[i] == cells[i - 1])
                {
                    run++;
                    if (run == 5) score += 3;
                    else if (run > 5) score++;
                }
                else run = 1;
            }
            // N3: 1:1:3:1:1 finder-like pattern with 4 light modules on either side
            for (var i = 0; i + 6 < size; i++)
            {
                if (cells[i] && !cells[i + 1] && cells[i + 2] && cells[i + 3] && cells[i + 4] && !cells[i + 5] && cells[i + 6])
                {
                    var lightBefore = true;
                    for (var k = 1; k <= 4; k++) lightBefore &= i - k < 0 || !cells[i - k];
                    var lightAfter = true;
                    for (var k = 7; k <= 10; k++) lightAfter &= i + k >= size || !cells[i + k];
                    if (lightBefore || lightAfter) score += 40;
                }
            }
        }
        for (var y = 0; y + 1 < size; y++)
            for (var x = 0; x + 1 < size; x++)
            {
                var c = modules[y][x];
                if (c == modules[y][x + 1] && c == modules[y + 1][x] && c == modules[y + 1][x + 1]) score += 3;
            }
        var dark = 0;
        foreach (var row in modules)
            foreach (var cell in row)
                if (cell) dark++;
        var total = size * size;
        score += (int)Math.Ceiling(Math.Abs(dark * 20 - total * 10) / (double)total - 1) * 10;
        return score;
    }

    /// <summary>The symbol as an SVG <c>data:</c> URL — dark modules on white, a quiet zone of
    /// <paramref name="border"/> modules, one path — for an <c>&lt;img&gt;</c> (CSP <c>img-src data:</c>).
    /// The same bytes as Java's.</summary>
    internal string ToSvgDataUrl(int border)
    {
        var dim = Size + border * 2;
        var path = new StringBuilder();
        for (var y = 0; y < Size; y++)
            for (var x = 0; x < Size; x++)
                if (Modules[y][x])
                    path.Append('M').Append(x + border).Append(',').Append(y + border).Append("h1v1h-1z");
        var svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + dim + " " + dim
                  + "\" shape-rendering=\"crispEdges\"><rect width=\"100%\" height=\"100%\""
                  + " fill=\"#fff\"/><path fill=\"#000\" d=\"" + path + "\"/></svg>";
        return "data:image/svg+xml;base64," + Convert.ToBase64String(Encoding.UTF8.GetBytes(svg));
    }

    internal bool Dark(int x, int y) => x >= 0 && y >= 0 && x < Size && y < Size && Modules[y][x];
}
