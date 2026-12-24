using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Mateu.Uidl;

namespace Mateu.Core;

/// <summary>The server half of uploads through the <see cref="IFileStorage"/> port
/// (design/uploads/file-uploads-contract.md): which store a field uses, the signed tickets the mapper
/// hands an editable upload field and the endpoints verify, the size text and the accept rule.
/// EXPERIMENTAL.</summary>
internal sealed class FileUploads
{
    /// <summary>Where a client uploads (root path, whatever the mount).</summary>
    public const string UploadPath = "/mateu/v3/upload";

    /// <summary>Where a client asks a pre-signed target.</summary>
    public const string TargetPath = "/mateu/v3/upload/target";

    /// <summary>The header the ticket travels in.</summary>
    public const string TicketHeader = "X-Mateu-Upload-Ticket";

    /// <summary>The header the (percent-encoded) file name travels in.</summary>
    public const string FileNameHeader = "X-Mateu-File-Name";

    /// <summary>The setting the ticket secret is read from when no option names one.</summary>
    public const string SecretEnv = "MATEU_UPLOADS_SECRET";

    /// <summary>The largest file of a field declaring no <c>MaxBytes</c> (100 MB).</summary>
    public const long DefaultMaxBytes = 100L * 1024 * 1024;

    /// <summary>How long a ticket is valid.</summary>
    public static readonly TimeSpan TicketLifetime = TimeSpan.FromHours(8);

    /// <summary>The secret of a process whose deployment configured none (fine for one instance).</summary>
    private static readonly byte[] ProcessSecret = RandomNumberGenerator.GetBytes(32);

    private static readonly AsyncLocal<FileUploads?> CurrentLocal = new();

    private readonly IReadOnlyList<IFileStorage> _storages;
    private readonly byte[] _secret;

    public FileUploads(IEnumerable<IFileStorage> storages, string? secret = null, Func<string>? caller = null)
    {
        _storages = storages.ToList();
        var configured = string.IsNullOrEmpty(secret) ? Environment.GetEnvironmentVariable(SecretEnv) : secret;
        _secret = string.IsNullOrEmpty(configured) ? ProcessSecret : Encoding.UTF8.GetBytes(configured);
        Caller = caller ?? (() => CallerHash(null, null));
    }

    /// <summary>The caller hash of the request being handled (the adapter reads its HttpContext).</summary>
    public Func<string> Caller { get; }

    /// <summary>Whether any store is registered.</summary>
    public bool Any => _storages.Count > 0;

    /// <summary>The uploads of the request being handled (AsyncLocal: the handler is a singleton).</summary>
    public static FileUploads? Current => CurrentLocal.Value;

    internal static void SetCurrent(FileUploads? uploads) => CurrentLocal.Value = uploads;

    /// <summary>The store <paramref name="name"/> names: blank → the one named <c>""</c>, else the only
    /// one registered; null when none matches.</summary>
    public IFileStorage? Find(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
            return _storages.FirstOrDefault(s => string.IsNullOrEmpty(s.Name))
                   ?? (_storages.Count == 1 ? _storages[0] : null);
        return _storages.FirstOrDefault(s => s.Name == name);
    }

    /// <summary>Files a ticket of a SINGLE-file field may send: the file and a few replacements of it.</summary>
    public const int SingleFileUses = 10;

    /// <summary>Files a ticket of a MULTIPLE field may send (env <c>MATEU_UPLOADS_MAX_FILES_PER_TICKET</c>,
    /// Java's <c>mateu.uploads.max-files-per-ticket</c>; default 100).</summary>
    public static int MaxFilesPerTicket { get; set; } =
        int.TryParse(Environment.GetEnvironmentVariable("MATEU_UPLOADS_MAX_FILES_PER_TICKET"), out var n) && n > 0 ? n : 100;

    /// <summary>Tickets seen (the SHA-256 of their text) and how many files each sent: bounded LRU.
    /// Per instance (= per app): a ticket is deterministic (secret, field, caller, expiry to the
    /// second), so two apps in one process would otherwise spend each other's share.</summary>
    private readonly Dictionary<string, (int Count, long Touched)> Uses = new();
    private long _usesClock;
    private const int MaxTicketsCounted = 10_000;

    /// <summary>Counts one file against <paramref name="ticketText"/>: false once it sent its share —
    /// <see cref="SingleFileUses"/> for a single-file field, <see cref="MaxFilesPerTicket"/> for a
    /// multiple one. A ticket is valid for hours and an anonymous one is the same for every anonymous
    /// caller: without a count it allowed unlimited storage use (GA review S11; Java's
    /// UploadTickets.consume).</summary>
    public bool Consume(string? ticketText, Ticket granted)
    {
        var cap = granted.Multiple ? MaxFilesPerTicket : Math.Min(SingleFileUses, MaxFilesPerTicket);
        var key = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes("uses|" + ticketText)));
        lock (Uses)
        {
            var count = Uses.TryGetValue(key, out var seen) ? seen.Count : 0;
            if (count >= cap) return false;
            Uses[key] = (count + 1, ++_usesClock);
            if (Uses.Count > MaxTicketsCounted) Uses.Remove(Uses.MinBy(e => e.Value.Touched).Key);
            return true;
        }
    }

    /// <summary>What a ticket grants.</summary>
    public sealed record Ticket(string Storage, string FieldId, long MaxBytes, string Accept, bool Multiple,
        string CallerHash, long ExpiresEpochSeconds);

    /// <summary>A ticket for one field, for the current caller, valid <see cref="TicketLifetime"/>.</summary>
    public string Issue(string storage, string fieldId, long maxBytes, string accept, bool multiple,
        string callerHash, DateTimeOffset? now = null)
    {
        var expires = (now ?? DateTimeOffset.UtcNow).Add(TicketLifetime).ToUnixTimeSeconds();
        var payload = string.Join("|", "v1", StoredFile.Encode(storage), StoredFile.Encode(fieldId),
            maxBytes.ToString(CultureInfo.InvariantCulture), StoredFile.Encode(accept), multiple ? "1" : "0",
            callerHash, expires.ToString(CultureInfo.InvariantCulture));
        var encoded = Base64Url(Encoding.UTF8.GetBytes(payload));
        return encoded + "." + Base64Url(Sign(encoded));
    }

    /// <summary>What <paramref name="ticket"/> grants <paramref name="callerHash"/>, or null when it is
    /// missing, malformed, not signed by this backend, expired or another caller's.</summary>
    public Ticket? Verify(string? ticket, string callerHash, DateTimeOffset? now = null)
    {
        if (string.IsNullOrEmpty(ticket)) return null;
        var dot = ticket.IndexOf('.');
        if (dot <= 0 || dot != ticket.LastIndexOf('.')) return null;
        var encoded = ticket[..dot];
        // the signature is compared as TEXT, against the one spelling this server writes: Base64
        // decodes several texts to the same bytes (unread bits of the last character, "=" padding),
        // and a ticket's share of files is counted by its text — each other spelling had its own
        if (!CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(ticket[(dot + 1)..]), Encoding.UTF8.GetBytes(Base64Url(Sign(encoded))))) return null;
        var raw = FromBase64Url(encoded);
        if (raw is null) return null;
        string[] parts;
        try { parts = Encoding.UTF8.GetString(raw).Split('|'); }
        catch (ArgumentException) { return null; }
        if (parts.Length != 8 || parts[0] != "v1") return null;
        if (!long.TryParse(parts[3], NumberStyles.None, CultureInfo.InvariantCulture, out var maxBytes)) return null;
        if (!long.TryParse(parts[7], NumberStyles.None, CultureInfo.InvariantCulture, out var expires)) return null;
        if (expires < (now ?? DateTimeOffset.UtcNow).ToUnixTimeSeconds()) return null;
        if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(parts[6]), Encoding.UTF8.GetBytes(callerHash)))
            return null;
        return new Ticket(StoredFile.Decode(parts[1]), StoredFile.Decode(parts[2]), maxBytes,
            StoredFile.Decode(parts[4]), parts[5] == "1", parts[6], expires);
    }

    /// <summary>What a page fixed for a list it embeds (<see cref="ScopeSeals"/>).</summary>
    public sealed record Seal(string IslandType, string Origin, IReadOnlyDictionary<string, object?> Scope,
        string CallerHash, long ExpiresEpochSeconds);

    // A seal is signed for its own purpose: a ticket never passes for a seal, nor a seal for a ticket.
    private const string SealVersion = "s1";
    // a seal with a seventh part: the values its caller may not read, encrypted
    private const string SealVersionHiding = "s2";
    // in an opened seal's scope: the names that came encrypted, so the next seal hides them too
    internal const string HiddenMark = "_hidden";
    private const string SealPurpose = "seal|";

    /// <summary>The seal of what a page fixes for a list it embeds: signed with the tickets' secret,
    /// bound to the list's type, where the page embeds it, the caller and <see cref="TicketLifetime"/>.</summary>
    public string IssueSeal(string islandType, string origin, IReadOnlyDictionary<string, object?> scope,
        string callerHash, DateTimeOffset? now = null, IEnumerable<string>? unreadable = null)
    {
        // a seal travels through the browser: what the caller may not read of it goes encrypted
        var names = new HashSet<string>(unreadable ?? []);
        if (scope.TryGetValue(HiddenMark, out var before) && before is IEnumerable<string> already) names.UnionWith(already);
        var hiding = scope.Where(e => names.Contains(e.Key)).ToDictionary(e => e.Key, e => e.Value);
        scope = scope.Where(e => !names.Contains(e.Key) && e.Key != HiddenMark).ToDictionary(e => e.Key, e => e.Value);
        var expires = (now ?? DateTimeOffset.UtcNow).Add(TicketLifetime).ToUnixTimeSeconds();
        var values = System.Text.Json.JsonSerializer.Serialize(
            new SortedDictionary<string, object?>(scope.ToDictionary(e => e.Key, e => e.Value), StringComparer.Ordinal));
        var payload = string.Join("|", hiding.Count == 0 ? SealVersion : SealVersionHiding, StoredFile.Encode(islandType), StoredFile.Encode(origin),
            StoredFile.Encode(values), callerHash, expires.ToString(CultureInfo.InvariantCulture));
        if (hiding.Count > 0) payload += "|" + Conceal(System.Text.Json.JsonSerializer.Serialize(hiding), payload);
        var encoded = Base64Url(Encoding.UTF8.GetBytes(payload));
        return encoded + "." + Base64Url(Sign(SealPurpose + encoded));
    }

    /// <summary>What <paramref name="seal"/> fixes, or null when it is missing, malformed, not signed
    /// by this backend, expired or another caller's.</summary>
    public Seal? OpenSeal(string? seal, string callerHash, DateTimeOffset? now = null)
    {
        if (string.IsNullOrEmpty(seal)) return null;
        var dot = seal.IndexOf('.');
        if (dot <= 0 || dot != seal.LastIndexOf('.')) return null;
        var encoded = seal[..dot];
        if (!CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(seal[(dot + 1)..]), Encoding.UTF8.GetBytes(Base64Url(Sign(SealPurpose + encoded))))) return null;
        var raw = FromBase64Url(encoded);
        if (raw is null) return null;
        string[] parts;
        try { parts = Encoding.UTF8.GetString(raw).Split('|'); }
        catch (ArgumentException) { return null; }
        var hides = parts[0] == SealVersionHiding;
        if (parts.Length != (hides ? 7 : 6) || !(hides || parts[0] == SealVersion)) return null;
        if (!long.TryParse(parts[5], NumberStyles.None, CultureInfo.InvariantCulture, out var expires)) return null;
        if (expires <= (now ?? DateTimeOffset.UtcNow).ToUnixTimeSeconds()) return null;
        if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(parts[4]), Encoding.UTF8.GetBytes(callerHash)))
            return null;
        Dictionary<string, object?> scope;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(StoredFile.Decode(parts[3]));
            if (doc.RootElement.ValueKind != System.Text.Json.JsonValueKind.Object) return null;
            scope = doc.RootElement.EnumerateObject().ToDictionary(e => e.Name, e => (object?)e.Value.Clone());
            if (hides)
            {
                using var hidden = System.Text.Json.JsonDocument.Parse(Reveal(parts[6], string.Join("|", parts[..6])));
                foreach (var e in hidden.RootElement.EnumerateObject()) scope[e.Name] = e.Value.Clone();
                scope[HiddenMark] = hidden.RootElement.EnumerateObject().Select(e => e.Name).ToArray();
            }
        }
        catch (Exception e) when (e is System.Text.Json.JsonException or CryptographicException) { return null; }
        return new Seal(StoredFile.Decode(parts[1]), StoredFile.Decode(parts[2]), scope, parts[4], expires);
    }

    /// <summary>AES-GCM with a nonce of its own, under a key derived from the secret for nothing else.
    /// <paramref name="about"/> is the rest of the seal (list, place, readable values, caller, expiry): the
    /// values open with it and with no other.</summary>
    private string Conceal(string values, string about)
    {
        // filled up with blanks, which JSON ignores, to the next block: what is encrypted keeps its length,
        // and a yes or a no would be told by it
        var bytes = Encoding.UTF8.GetBytes(values);
        var plain = new byte[(bytes.Length / 256 + 1) * 256];
        Array.Fill(plain, (byte)' ');
        bytes.CopyTo(plain, 0);
        var nonce = RandomNumberGenerator.GetBytes(12);
        var hidden = new byte[plain.Length];
        var tag = new byte[16];
        using var aes = new AesGcm(Derived("seal-key|"), 16);
        aes.Encrypt(nonce, plain, hidden, tag, Encoding.UTF8.GetBytes(about));
        return Base64Url([.. nonce, .. hidden, .. tag]);
    }

    private string Reveal(string concealed, string about)
    {
        if (FromBase64Url(concealed) is not { Length: >= 28 } bytes) throw new CryptographicException("not a seal's values");
        var plain = new byte[bytes.Length - 28];
        using var aes = new AesGcm(Derived("seal-key|"), 16);
        aes.Decrypt(bytes.AsSpan(0, 12), bytes.AsSpan(12, plain.Length), bytes.AsSpan(bytes.Length - 16), plain,
            Encoding.UTF8.GetBytes(about));
        return Encoding.UTF8.GetString(plain);
    }

    private byte[] Derived(string use) => HMACSHA256.HashData(_secret, Encoding.UTF8.GetBytes(use));

    private byte[] Sign(string encodedPayload) => HMACSHA256.HashData(_secret, Encoding.ASCII.GetBytes(encodedPayload));

    /// <summary>Hex SHA-256 of <c>name \u0001 roles \u0001 groups \u0001 scopes \u0001 permissions</c>
    /// (each list sorted, comma-joined; anonymous = name <c>null</c>, empty lists). Without a name, the identity's own.</summary>
    public static string CallerHash(string? name, Identity? identity)
    {
        static string Joined(IReadOnlyList<string>? items) =>
            string.Join(",", (items ?? []).OrderBy(i => i, StringComparer.Ordinal));
        var text = string.Join("\u0001", name ?? identity?.Name ?? "null", Joined(identity?.Roles), Joined(identity?.Groups),
            Joined(identity?.Scopes), Joined(identity?.Permissions));
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text))).ToLowerInvariant();
    }

    /// <summary><c>N bytes</c>, <c>N KB</c>, <c>N MB</c>, <c>N GB</c> (1024 base; an integer when exact,
    /// else one decimal).</summary>
    public static string SizeText(long bytes)
    {
        string[] units = ["KB", "MB", "GB"];
        if (bytes < 1024) return bytes.ToString(CultureInfo.InvariantCulture) + " bytes";
        double value = bytes;
        var unit = -1;
        while (unit < units.Length - 1 && value >= 1024)
        {
            value /= 1024;
            unit++;
        }
        var text = value == Math.Floor(value)
            ? ((long)value).ToString(CultureInfo.InvariantCulture)
            : value.ToString("0.0", CultureInfo.InvariantCulture);
        return text + " " + units[unit];
    }

    /// <summary>A bare file name, what the store is handed (Java's UploadEndpoint.fileName): no path
    /// (a client may send <c>../x</c> or <c>C:\x</c>), no control characters, never blank, never
    /// <c>.</c> or <c>..</c> — else <c>file</c>.</summary>
    public static string BareFileName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return "file";
        var bare = name.Replace('\\', '/');
        bare = new string(bare[(bare.LastIndexOf('/') + 1)..].Where(c => !char.IsControl(c)).ToArray()).Trim();
        return bare.Length == 0 || bare is "." or ".." ? "file" : bare;
    }

    /// <summary>The type of a file known by its extension alone (see <see cref="StoredType"/>).</summary>
    public static readonly IReadOnlyDictionary<string, string> ExtensionTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        ["png"] = "image/png",
        ["jpg"] = "image/jpeg",
        ["jpeg"] = "image/jpeg",
        ["gif"] = "image/gif",
        ["webp"] = "image/webp",
        ["bmp"] = "image/bmp",
        ["svg"] = "image/svg+xml",
        ["ico"] = "image/x-icon",
        ["tif"] = "image/tiff",
        ["tiff"] = "image/tiff",
        ["pdf"] = "application/pdf",
        ["txt"] = "text/plain",
        ["csv"] = "text/csv",
        ["json"] = "application/json",
        ["xml"] = "application/xml",
        ["html"] = "text/html",
        ["htm"] = "text/html",
        ["css"] = "text/css",
        ["js"] = "text/javascript",
        ["md"] = "text/markdown",
        ["zip"] = "application/zip",
        ["gz"] = "application/gzip",
        ["tar"] = "application/x-tar",
        ["doc"] = "application/msword",
        ["docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ["xls"] = "application/vnd.ms-excel",
        ["xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ["ppt"] = "application/vnd.ms-powerpoint",
        ["pptx"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ["mp3"] = "audio/mpeg",
        ["wav"] = "audio/wav",
        ["mp4"] = "video/mp4",
        ["webm"] = "video/webm",
        ["mov"] = "video/quicktime",
    };

    /// <summary>The media type a file the accept rule allowed is STORED under. An entry that names a type
    /// (image/*, application/pdf) checked the type the client declared, so that one is kept. A file
    /// allowed by its extension alone was accepted on its NAME: the declared type was never checked
    /// (a.png declared as text/html passed accept=".png"), and a store that serves a file under its
    /// stored type would serve that one as a page. Such a file is stored as the type of its extension, or
    /// as plain bytes when the server knows none for it. A field that accepts anything declares nothing
    /// to hold the client to. (Java's UploadEndpoint.Accept.storedType.)</summary>
    public static string StoredType(string? accept, string? name, string contentType)
    {
        if (string.IsNullOrWhiteSpace(accept)) return contentType;
        var byType = string.Join(",", accept.Split(',').Where(e => e.Trim().Length > 0 && !e.Trim().StartsWith('.')));
        if (byType.Length > 0 && Accepts(byType, null, contentType)) return contentType;
        var file = name ?? "";
        var dot = file.LastIndexOf('.');
        return dot >= 0 && ExtensionTypes.TryGetValue(file[(dot + 1)..], out var known) ? known : "application/octet-stream";
    }

    /// <summary>Whether a file of <paramref name="name"/> / <paramref name="contentType"/> passes
    /// <paramref name="accept"/>: <c>.ext</c> matches the extension (case-insensitive), <c>type/*</c> the
    /// content type's prefix, anything else the exact content type (parameters dropped); empty = anything.</summary>
    public static bool Accepts(string? accept, string? name, string? contentType)
    {
        var entries = (accept ?? "").Split(',').Select(e => e.Trim()).Where(e => e.Length > 0).ToList();
        if (entries.Count == 0) return true;
        var type = MediaType(contentType);
        foreach (var entry in entries)
        {
            if (entry.StartsWith('.'))
            {
                if ((name ?? "").EndsWith(entry, StringComparison.OrdinalIgnoreCase)) return true;
            }
            else if (entry.EndsWith("/*", StringComparison.Ordinal))
            {
                if (type.StartsWith(entry[..^1], StringComparison.OrdinalIgnoreCase)) return true;
            }
            else if (string.Equals(MediaType(entry), type, StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
    }

    private static string MediaType(string? contentType)
    {
        var text = contentType ?? "";
        var semi = text.IndexOf(';');
        return (semi >= 0 ? text[..semi] : text).Trim();
    }

    private static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[]? FromBase64Url(string text)
    {
        var s = text.Replace('-', '+').Replace('_', '/');
        switch (s.Length % 4)
        {
            case 2: s += "=="; break;
            case 3: s += "="; break;
            case 1: return null;
        }
        try { return Convert.FromBase64String(s); }
        catch (FormatException) { return null; }
    }
}

/// <summary>A body that refuses to be read past <see cref="Limit"/> bytes: the stream a store reads
/// an upload from, so an oversized file is aborted while it streams (413), never stored whole.</summary>
internal sealed class LimitedStream(Stream inner, long limit) : Stream
{
    /// <summary>The bytes allowed.</summary>
    public long Limit { get; } = limit;

    /// <summary>The bytes read so far.</summary>
    public long BytesRead { get; private set; }

    public override bool CanRead => true;
    public override bool CanSeek => false;
    public override bool CanWrite => false;
    public override long Length => throw new NotSupportedException();
    public override long Position { get => BytesRead; set => throw new NotSupportedException(); }
    public override void Flush() { }
    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
    public override void SetLength(long value) => throw new NotSupportedException();
    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    public override int Read(byte[] buffer, int offset, int count) => Count(inner.Read(buffer, offset, count));

    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
        Count(await inner.ReadAsync(buffer, cancellationToken));

    public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) =>
        ReadAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

    private int Count(int n)
    {
        BytesRead += n;
        if (BytesRead > Limit) throw new FileTooLargeException(Limit);
        return n;
    }
}

/// <summary>An upload went past its field's limit.</summary>
internal sealed class FileTooLargeException(long limit)
    : IOException("The file is larger than " + limit + " bytes")
{
    public long Limit { get; } = limit;
}
