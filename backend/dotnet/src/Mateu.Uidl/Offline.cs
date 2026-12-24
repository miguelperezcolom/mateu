using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Mateu.Uidl;

// Offline operation + sync (design/offline/protocol.md) — the C# twin of io.mateu.uidl.offline.
// A DATASET is what a device downloads (DOWN), uploads (UP) or both, served by an ISyncSource; an
// offline SCREEN is a route that works on a dataset without connection. EXPERIMENTAL (3.x).

/// <summary>Which way a dataset's records travel. On the wire (and in offline.yaml) in lower camel
/// case: <c>down</c>, <c>up</c>, <c>both</c>. EXPERIMENTAL.</summary>
public enum SyncDirection
{
    /// <summary>The device downloads it and never changes it (reference data).</summary>
    Down,
    /// <summary>The device creates records and uploads them (readings, inspections).</summary>
    Up,
    /// <summary>Downloaded, changed on the device, the changes uploaded.</summary>
    Both,
}

/// <summary>What a device does when a change it made meets a newer server version: <c>ask</c>,
/// <c>serverWins</c>, <c>clientWins</c>, <c>mergeFields</c>. EXPERIMENTAL.</summary>
public enum ConflictPolicy
{
    Ask,
    ServerWins,
    ClientWins,
    MergeFields,
}

/// <summary>When a device downloads a dataset: <c>always</c> (its first online open of the UI and
/// every sync), <c>wifiOnly</c> (an unmetered network), <c>onDemand</c> (the first time one of its
/// screens is opened online). EXPERIMENTAL.</summary>
public enum Preload
{
    Always,
    WifiOnly,
    OnDemand,
}

/// <summary>What a change made on a device does. EXPERIMENTAL.</summary>
public enum ChangeOp
{
    Create,
    Update,
    Delete,
}

/// <summary>Declares an offline dataset served by the <see cref="ISyncSource{T}"/> class it marks —
/// <c>[OfflineDataset("work-orders", SyncDirection.Both, KeepFor = "7d")]</c>. The class needs a
/// parameterless constructor (it is found by scanning the app's assemblies). The key is
/// <see cref="Key"/>, else the record's <c>[Id]</c> property, else <c>id</c>; a dataset that
/// creates records offline needs a <c>string</c> or <c>Guid</c> key (a UUID the device makes).
/// A class-level <c>[EyesOnly]</c> on the source limits who may hold it. (Java's @OfflineDataset.)
/// EXPERIMENTAL.</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class OfflineDatasetAttribute(string name, SyncDirection direction) : Attribute
{
    public string Name { get; } = name;
    public SyncDirection Direction { get; } = direction;

    /// <summary>The key property's camelCase name; "" = <c>[Id]</c>, else <c>id</c>.</summary>
    public string Key { get; set; } = "";

    public ConflictPolicy Conflicts { get; set; } = ConflictPolicy.Ask;

    /// <summary>How long a device may keep the records: an ISO-8601 duration (<c>P7D</c>) or a short
    /// form (<c>7d</c>, <c>12h</c>, <c>30m</c>, <c>45s</c>); "" = no limit.</summary>
    public string KeepFor { get; set; } = "";

    public bool RefuseStale { get; set; }

    /// <summary>UP only: the device keeps a record once its upload was accepted.</summary>
    public bool KeepAfterPush { get; set; }

    public bool WipeOnSignOut { get; set; }

    public int MaxRecords { get; set; } = 10000;

    /// <summary>UP/BOTH: the string fields holding <c>mateu-file:</c> values.</summary>
    public string[] FileFields { get; set; } = [];

    public Preload Preload { get; set; } = Preload.Always;

    /// <summary>The record types / lookup classes whose lookups this dataset answers offline.</summary>
    public Type[] Covers { get; set; } = [];
}

/// <summary>Marks a crud, listing or view as an offline screen working on <paramref name="dataset"/>:
/// the app's menu entries leading to it are offline routes. (Java's @Offline.) EXPERIMENTAL.</summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class OfflineAttribute(string dataset) : Attribute
{
    public string Dataset { get; } = dataset;
}

/// <summary>One page of a pull: the records to upsert, the keys deleted since the cursor, the next
/// cursor, whether more pages follow and whether the device must REPLACE its copy (a full page).
/// EXPERIMENTAL.</summary>
public sealed record SyncPage<T>(
    IReadOnlyList<T> Upserts, IReadOnlyList<string> DeletedKeys, string? NextCursor, bool More, bool ResetRequired)
{
    /// <summary>Nothing changed since <paramref name="cursor"/>.</summary>
    public static SyncPage<T> Unchanged(string? cursor) => new([], [], cursor, false, false);

    /// <summary>Every record, the device replacing its copy with them.</summary>
    public static SyncPage<T> Full(IReadOnlyList<T> records, string? cursor) => new(records, [], cursor, false, true);
}

/// <summary>One change made on a device, as the source receives it: <see cref="Record"/> holds only
/// what the caller could have written (plus the key), <see cref="ChangedFields"/> the fields an
/// update changed (camelCase names, values of the property types). EXPERIMENTAL.</summary>
public sealed record RecordChange<T>(
    string Key, ChangeOp Op, T? Record, IReadOnlyDictionary<string, object?> ChangedFields,
    object? BaseVersion, DateTimeOffset? MadeAt, string? ChangeId);

/// <summary>What a source answers a pushed change. (Java's PushOutcome.) EXPERIMENTAL.</summary>
public abstract record PushOutcome
{
    private PushOutcome() { }

    /// <summary>Stored: its new version (null without one) and the stored record.</summary>
    public sealed record Accepted(object? NewVersion, object? Stored) : PushOutcome;

    /// <summary>Refused with a message and, per field, what is wrong.</summary>
    public sealed record Rejected(string Message, IReadOnlyDictionary<string, string> FieldErrors) : PushOutcome;

    /// <summary>The change was made from an older version: the current record and version.</summary>
    public sealed record Conflict(object? Current, object? CurrentVersion) : PushOutcome;

    public static PushOutcome Accept(object? newVersion, object? stored) => new Accepted(newVersion, stored);

    public static PushOutcome Reject(string message) => new Rejected(message, new Dictionary<string, string>());

    public static PushOutcome Conflicting(object? current, object? currentVersion) => new Conflict(current, currentVersion);
}

/// <summary>Where a dataset's records come from and where a device's changes go. Implement
/// <see cref="Pull"/> for a DOWN/BOTH dataset and <see cref="Push"/> for an UP/BOTH one.
/// (Java's SyncSource.) EXPERIMENTAL.</summary>
public interface ISyncSource<T>
{
    /// <summary>One page of records from <paramref name="cursor"/> (null = from the start).</summary>
    SyncPage<T> Pull(string? cursor, int limit) =>
        throw new NotSupportedException(GetType().Name + " does not pull (an UP dataset)");

    /// <summary>Applies one change made on a device.</summary>
    PushOutcome Push(RecordChange<T> change) =>
        throw new NotSupportedException(GetType().Name + " takes no changes (a DOWN dataset)");

    /// <summary>An optional hint of how many records a device will hold.</summary>
    long? Estimate() => null;
}

/// <summary>A dataset declared in code (an <see cref="IOfflineDatasetSupplier"/>): the attribute's
/// options and the source instance. EXPERIMENTAL.</summary>
public sealed record OfflineDatasetDefinition(string Name, SyncDirection Direction, object Source)
{
    public string Key { get; init; } = "";
    public ConflictPolicy Conflicts { get; init; } = ConflictPolicy.Ask;
    public string KeepFor { get; init; } = "";
    public bool RefuseStale { get; init; }
    public bool KeepAfterPush { get; init; }
    public bool WipeOnSignOut { get; init; }
    public int MaxRecords { get; init; } = 10000;
    public IReadOnlyList<string> FileFields { get; init; } = [];
    public Preload Preload { get; init; } = Preload.Always;
    public IReadOnlyList<Type> Covers { get; init; } = [];

    /// <summary>The definition an <see cref="OfflineDatasetAttribute"/> on <paramref name="source"/> declares.</summary>
    public static OfflineDatasetDefinition Of(OfflineDatasetAttribute attribute, object source) =>
        new(attribute.Name, attribute.Direction, source)
        {
            Key = attribute.Key,
            Conflicts = attribute.Conflicts,
            KeepFor = attribute.KeepFor,
            RefuseStale = attribute.RefuseStale,
            KeepAfterPush = attribute.KeepAfterPush,
            WipeOnSignOut = attribute.WipeOnSignOut,
            MaxRecords = attribute.MaxRecords,
            FileFields = attribute.FileFields,
            Preload = attribute.Preload,
            Covers = attribute.Covers,
        };
}

/// <summary>Datasets declared in code — found by scanning (parameterless constructor). A name also
/// declared by an <see cref="OfflineDatasetAttribute"/> is the supplier's. EXPERIMENTAL.</summary>
public interface IOfflineDatasetSupplier
{
    IReadOnlyList<OfflineDatasetDefinition> Datasets();
}

/// <summary>An app's offline manifest in code — implemented by the app class (the code twin of
/// <c>specs/ui/offline.yaml</c>, which wins over it). EXPERIMENTAL.</summary>
public interface IOfflineManifestSupplier
{
    OfflineManifest Offline();
}

/// <summary>What one app takes offline: its datasets and the screens that work on them — the shape
/// of a <c>type: Offline</c> file. <c>Mount</c> names the app it serves (blank = any). EXPERIMENTAL.</summary>
public sealed record OfflineManifest(string Mount, IReadOnlyList<OfflineManifest.Dataset> Datasets,
    IReadOnlyList<OfflineManifest.Screen> Screens)
{
    /// <summary>The <c>type:</c> of an offline manifest file.</summary>
    public const string Type = "Offline";

    /// <summary>The conventional file under the specs directory.</summary>
    public const string FileName = "offline.yaml";

    public static Builder Create() => new();

    /// <summary>One dataset of a manifest: <see cref="Source"/> names an
    /// <see cref="ISyncSource{T}"/> class (full name, or its simple name in camelCase) or a
    /// <see cref="Crud{T}"/> class (served by a <see cref="CrudSyncSource{T}"/> over it).</summary>
    public sealed record Dataset(string Name, SyncDirection Direction, string Source)
    {
        public string Key { get; init; } = "";
        public ConflictPolicy Conflicts { get; init; } = ConflictPolicy.Ask;
        public string KeepFor { get; init; } = "";
        public bool RefuseStale { get; init; }
        public bool KeepAfterPush { get; init; }
        public bool WipeOnSignOut { get; init; }
        public int MaxRecords { get; init; } = 10000;
        public IReadOnlyList<string> FileFields { get; init; } = [];
        public Preload Preload { get; init; } = Preload.Always;

        /// <summary>Full names of the types whose lookups it answers.</summary>
        public IReadOnlyList<string> Covers { get; init; } = [];

        public static Dataset Down(string name, System.Type source) => new(name, SyncDirection.Down, source.FullName!);
        public static Dataset Up(string name, System.Type source) => new(name, SyncDirection.Up, source.FullName!);
        public static Dataset Both(string name, System.Type source) => new(name, SyncDirection.Both, source.FullName!);
    }

    /// <summary>A route (mount-relative) that works offline on a dataset.</summary>
    public sealed record Screen(string Route, string Dataset);

    public sealed class Builder
    {
        private string _mount = "";
        private readonly List<Dataset> _datasets = [];
        private readonly List<Screen> _screens = [];

        public Builder Mount(string mount)
        {
            _mount = mount ?? "";
            return this;
        }

        public Builder Add(Dataset dataset)
        {
            _datasets.Add(dataset);
            return this;
        }

        public Builder Screen(string route, string dataset)
        {
            _screens.Add(new Screen(route, dataset));
            return this;
        }

        public OfflineManifest Build() => new(_mount, _datasets.ToList(), _screens.ToList());
    }
}

/// <summary>A source that says what it has stored: what a change made offline is laid over.</summary>
internal interface IStoredRecords
{
    object? Stored(string key);

    /// <summary>The list whose records they are.</summary>
    Type List { get; }

    /// <summary>The conflict of a change made from <paramref name="baseVersion"/>; null when there is none.</summary>
    PushOutcome? Conflict(string key, object? baseVersion);
}

/// <summary>What the caller of the pull in flight is sent of a record.</summary>
internal static class SentRecords
{
    internal static readonly AsyncLocal<Func<object, object?>?> Of = new();

    /// <summary>Whether the caller is sent a record; null when they are sent every one.</summary>
    internal static readonly AsyncLocal<Func<object?, bool>?> Open = new();
}

/// <summary>An <see cref="ISyncSource{T}"/> over a <see cref="Crud{T}"/> — zero code for the simple
/// case. <b>Pull</b> answers every record (<c>Fetch(null)</c>) as one page the device REPLACES its
/// copy with, keyed by a hash of the content: a device whose cursor is that hash is answered
/// "unchanged". <b>Push</b> stores a create, lays an update's changed fields over the stored record
/// (what the device could not write keeps the stored value) and deletes — with the
/// <c>[Version]</c> check: a change made from an older version answers a conflict. (Java's
/// CrudStoreSyncSource.) EXPERIMENTAL.</summary>
public class CrudSyncSource<T>(Crud<T> crud) : ISyncSource<T>, IStoredRecords where T : class, new()
{
    /// <summary>The text a change to a record that is no longer there is rejected with.</summary>
    public const string Gone = "This record no longer exists.";

    /// <summary>The text a create of a key that is already stored is rejected with.</summary>
    public const string Exists = "A record with this key already exists.";

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    /// <summary>The crud it reads and writes.</summary>
    public Crud<T> Crud { get; } = crud;

    object? IStoredRecords.Stored(string key) => Crud.Get(key);

    Type IStoredRecords.List => Crud.GetType();

    PushOutcome? IStoredRecords.Conflict(string key, object? baseVersion) =>
        Crud.Get(key) is { } stored && VersionProperty() is { } version && IsStale(stored, version, baseVersion)
            ? PushOutcome.Conflicting(stored, version.GetValue(stored)) : null;

    public virtual SyncPage<T> Pull(string? cursor, int limit)
    {
        var all = Crud.Fetch(null).Where(r => SentRecords.Open.Value?.Invoke(r) != false).ToList();
        var hash = ContentHash(all);
        return hash == cursor ? SyncPage<T>.Unchanged(cursor) : SyncPage<T>.Full(all, hash);
    }

    public virtual PushOutcome Push(RecordChange<T> change)
    {
        var stored = Crud.Get(change.Key);
        var version = VersionProperty();
        switch (change.Op)
        {
            case ChangeOp.Create:
                if (stored is not null || OfAnother(change)) return PushOutcome.Reject(Exists);
                Crud.Save(change.Record!);
                return PushOutcome.Accept(version?.GetValue(change.Record), change.Record);
            case ChangeOp.Delete:
                if (stored is null) return PushOutcome.Accept(null, null); // already gone: the wish holds
                if (IsStale(stored, version, change.BaseVersion))
                    return PushOutcome.Conflicting(stored, version!.GetValue(stored));
                Crud.Delete(change.Key);
                return PushOutcome.Accept(null, null);
            default:
                if (stored is null) return PushOutcome.Reject(Gone);
                if (IsStale(stored, version, change.BaseVersion))
                    return PushOutcome.Conflicting(stored, version!.GetValue(stored));
                // a detached copy: an in-memory Get may hand out the stored instance itself
                var entity = (T)typeof(object).GetMethod("MemberwiseClone", BindingFlags.NonPublic | BindingFlags.Instance)!
                    .Invoke(stored, null)!;
                foreach (var (name, value) in change.ChangedFields)
                {
                    var property = PropertyNamed(name);
                    // which record it is, the key says
                    if (property is { CanWrite: true } && property != version && property != EntityIds.PropertyOf(typeof(T))) property.SetValue(entity, value);
                }
                if (version is not null) version.SetValue(entity, NextVersion(version.GetValue(stored), version.PropertyType));
                Crud.Save(entity);
                return PushOutcome.Accept(version?.GetValue(entity), entity);
        }
    }

    /// <summary>Whether a new record comes with the id of one that is stored (its dataset may have another key).</summary>
    private bool OfAnother(RecordChange<T> change) =>
        change.Record is { } record && EntityIds.PropertyOf(typeof(T))?.GetValue(record)?.ToString() is { Length: > 0 } id
        && id != change.Key && Crud.Get(id) is not null;

    private static PropertyInfo? VersionProperty() =>
        typeof(T).GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .FirstOrDefault(p => p.GetCustomAttribute<VersionAttribute>(inherit: true) is not null);

    private static PropertyInfo? PropertyNamed(string camelName) =>
        typeof(T).GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .FirstOrDefault(p => string.Equals(p.Name, camelName, StringComparison.OrdinalIgnoreCase));

    private static bool IsStale(T stored, PropertyInfo? version, object? baseVersion)
    {
        if (version is null || baseVersion is null) return false;
        var current = version.GetValue(stored);
        if (current is null) return false;
        if (AsLong(current) is { } a && AsLong(baseVersion) is { } b) return a > b;
        return current.ToString() != baseVersion.ToString();
    }

    private static long? AsLong(object value) => value switch
    {
        JsonElement { ValueKind: JsonValueKind.Number } e when e.TryGetInt64(out var n) => n,
        JsonElement { ValueKind: JsonValueKind.Number } e => (long)e.GetDouble(),
        sbyte or byte or short or ushort or int or uint or long => Convert.ToInt64(value),
        float or double or decimal => (long)Convert.ToDouble(value),
        _ => null,
    };

    private static object NextVersion(object? current, Type type)
    {
        var next = (current is null ? 0 : AsLong(current) ?? 0) + 1;
        var target = Nullable.GetUnderlyingType(type) ?? type;
        return Convert.ChangeType(next, target, System.Globalization.CultureInfo.InvariantCulture);
    }

    /// <summary>A hash of what the caller is sent of every record, and of nothing else: the cursor of a full page.</summary>
    protected virtual string ContentHash(IReadOnlyList<T> records)
    {
        var text = new StringBuilder();
        foreach (var record in records)
        {
            var sent = SentRecords.Of.Value is { } of ? of(record) : record;
            text.Append(JsonSerializer.Serialize(sent, Web)).Append('\n');
        }
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }
}
