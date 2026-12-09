using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

namespace Mateu.OfflineFixtures;

// The edges of offline resolution and the actions: broken producers, odd sources and an authored
// manifest that names what does not exist. Every supplier here declares NOTHING unless
// EdgeSwitch.On — a supplier joins the manifest of every app of the assembly, and the corpus app
// (FieldShell) must keep its four datasets.

public static class EdgeSwitch
{
    public static bool On;
}

/// <summary>Pages by its cursor and answers more than its dataset's maxRecords.</summary>
public class PagedSource : ISyncSource<Part>
{
    public static readonly List<(string? Cursor, int Limit)> Calls = [];

    public SyncPage<Part> Pull(string? cursor, int limit)
    {
        Calls.Add((cursor, limit));
        if (cursor == "end") return null!; // nothing to say: answered as unchanged
        var parts = Enumerable.Range(0, 5).Select(i => new Part { Id = "q" + i, Name = "Q" + i, Price = i }).ToList();
        return new SyncPage<Part>(parts, ["gone-1"], "end", true, false);
    }

    public long? Estimate() => throw new InvalidOperationException("no idea");
}

public class NumberedSource : ISyncSource<Reading>
{
    public PushOutcome Push(RecordChange<Reading> change) => PushOutcome.Reject("nope");
}

public class MapSource : ISyncSource<Dictionary<string, object?>>
{
    public static RecordChange<Dictionary<string, object?>>? Last;

    public PushOutcome Push(RecordChange<Dictionary<string, object?>> change)
    {
        Last = change;
        return PushOutcome.Conflicting(new Dictionary<string, object?> { ["id"] = change.Key, ["b"] = 2, ["a"] = 1 }, 9);
    }
}

public class SilentSource : ISyncSource<Dictionary<string, object?>>
{
    public PushOutcome Push(RecordChange<Dictionary<string, object?>> change) => null!;
}

public class EdgeSupplier : IOfflineDatasetSupplier
{
    public IReadOnlyList<OfflineDatasetDefinition> Datasets() => !EdgeSwitch.On ? [] :
    [
        new OfflineDatasetDefinition("paged", SyncDirection.Down, new PagedSource()) { MaxRecords = 3 },
        new OfflineDatasetDefinition("numbered", SyncDirection.Up, new NumberedSource()),
        new OfflineDatasetDefinition("maps", SyncDirection.Both, new MapSource()) { Key = "id" },
        new OfflineDatasetDefinition("silent", SyncDirection.Both, new SilentSource()),
        new OfflineDatasetDefinition("not-a-source", SyncDirection.Down, new object()),
        new OfflineDatasetDefinition("", SyncDirection.Down, new PagedSource()),
    ];
}

public class FailingSupplier : IOfflineDatasetSupplier
{
    public IReadOnlyList<OfflineDatasetDefinition> Datasets() =>
        EdgeSwitch.On ? throw new InvalidOperationException("supplier down") : [];
}

public class UnbuildableSupplier : IOfflineDatasetSupplier
{
    public UnbuildableSupplier()
    {
        if (EdgeSwitch.On) throw new InvalidOperationException("cannot be built");
    }

    public IReadOnlyList<OfflineDatasetDefinition> Datasets() => [];
}

/// <summary>A source an authored manifest names by its simple name.</summary>
public class LookupPartsSync : ISyncSource<Part>
{
    public SyncPage<Part> Pull(string? cursor, int limit) => SyncPage<Part>.Full([], "lp");
}

/// <summary>An app whose own manifest fails: the derived half still travels.</summary>
[UI("offline-broken"), App("Broken")]
public class BrokenManifestApp : IOfflineManifestSupplier
{
    public OfflineManifest Offline() => throw new InvalidOperationException("manifest down");
}

/// <summary>An app whose manifest names things that do not exist.</summary>
[UI("offline-authored"), App("Authored")]
public class AuthoredEdgeApp : IOfflineManifestSupplier
{
    public OfflineManifest Offline() => OfflineManifest.Create()
        .Mount(null!)
        .Add(new OfflineManifest.Dataset("", SyncDirection.Down, "pagedSource"))
        .Add(new OfflineManifest.Dataset("nowhere", SyncDirection.Down, "No.Such.Source"))
        .Add(new OfflineManifest.Dataset("blank", SyncDirection.Down, ""))
        .Add(OfflineManifest.Dataset.Both("visits", typeof(Visits)) with { Covers = ["Part", "NoSuchType"] })
        .Add(OfflineManifest.Dataset.Down("products", typeof(LookupPartsSync)))
        .Add(new OfflineManifest.Dataset("parts-by-name", SyncDirection.Down, "Parts"))
        .Screen("/visits", "visits")
        .Screen("/ghost", "ghost")
        .Screen("", "visits")
        .Build();
}

[UI("offline-authored/inside"), Offline("products")]
public class InsideAuthored;

/// <summary>A read-only crud: no offline write is let through, and its pack offers none.</summary>
[UI("offline-ro"), ReadOnly, Offline("ro")]
public class ReadOnlyVisits : Crud<Visit>
{
    public override IEnumerable<Visit> Fetch(string? search) => [];
}

[UI("offline-roapp"), App("RO")]
public class ReadOnlyApp : IOfflineManifestSupplier
{
    public OfflineManifest Offline() => OfflineManifest.Create()
        .Add(OfflineManifest.Dataset.Both("ro", typeof(ReadOnlyVisits)))
        .Screen("/ro", "ro")
        .Build();
}

/// <summary>A record with an [Inline] nested object whose own field is required.</summary>
public class Address
{
    [Required] public string? Street { get; set; }
}

public class Customer
{
    public string Id { get; set; } = "";
    [Required] public string? Name { get; set; }
    [Inline] public Address Address { get; set; } = new();
}

[UI("offline-customers"), Offline("customers")]
public class Customers : Crud<Customer>
{
    public static readonly List<Customer> Stored = [];
    public override IEnumerable<Customer> Fetch(string? search) => Stored.ToList();
    public override void Save(Customer entity) => FieldStore.Put(Stored, entity, c => c.Id);
}

[UI("offline-customerapp"), App("Customers")]
public class CustomersApp : IOfflineManifestSupplier
{
    public OfflineManifest Offline() => OfflineManifest.Create()
        .Add(OfflineManifest.Dataset.Both("customers", typeof(Customers)))
        .Screen("/customers", "customers")
        .Build();
}

/// <summary>Records whose version is a nullable long, for the crud adapter's version arithmetic.</summary>
public class OfflineNote
{
    public string Id { get; set; } = "";
    public string? Text { get; set; }
    [Version] public long? Rev { get; set; }
}

public class OfflineNotes : Crud<OfflineNote>
{
    public readonly List<OfflineNote> Stored = [];
    public override IEnumerable<OfflineNote> Fetch(string? search) => Stored.ToList();
    public override void Save(OfflineNote entity) => FieldStore.Put(Stored, entity, n => n.Id);
    public override void Delete(string id) => Stored.RemoveAll(n => n.Id == id);
}

/// <summary>Records with no version at all.</summary>
public class UnversionedRecord
{
    public string Id { get; set; } = "";
    public string? Text { get; set; }
}

public class UnversionedRecords : Crud<UnversionedRecord>
{
    public readonly List<UnversionedRecord> Stored = [];
    public override IEnumerable<UnversionedRecord> Fetch(string? search) => Stored.ToList();
    public override void Save(UnversionedRecord entity) => FieldStore.Put(Stored, entity, n => n.Id);
    public override void Delete(string id) => Stored.RemoveAll(n => n.Id == id);
}
