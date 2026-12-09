using System.ComponentModel.DataAnnotations;
using Mateu.Uidl;

namespace Mateu.OfflineFixtures;

// The fixture app of conformance/offline/sync.json (Java: core test OfflineFixtures): a
// technician's jobs, parts and readings. Declaration order is the manifest's order.

public enum JobStatus
{
    OPEN,
    IN_PROGRESS,
    DONE,
}

public class Job
{
    public string Id { get; set; } = "";
    [Required] public string? Title { get; set; }
    public string? Customer { get; set; }
    public JobStatus Status { get; set; }
    public int? Priority { get; set; }
    [EyesOnly(Roles = ["manager"])] public string? InternalNote { get; set; }
    [ReadOnly] public string? CreatedBy { get; set; }
    [Version] public int Version { get; set; }
}

public class Part
{
    public string Id { get; set; } = "";
    public string? Name { get; set; }
    public double Price { get; set; }
}

/// <summary>A record keyed by a server-assigned number: cannot be created offline.</summary>
public class Reading
{
    public long? Id { get; set; }
    public string? Value { get; set; }
}

/// <summary>An inspection made on site, with a photo taken offline (protocol.md §6).</summary>
public class Inspection
{
    public string Id { get; set; } = "";
    public string? JobId { get; set; }
    public string? Notes { get; set; }
    [FileUpload("image/*", MaxBytes = 5_000_000)] public string? Photo { get; set; }
    [FileUpload(Storage = "elsewhere")] public string? Sketch { get; set; }
}

/// <summary>A store that keeps nothing: what the fixture's uploads go to.</summary>
public class PhotoStorage : IFileStorage
{
    public Task<StoredFile> StoreAsync(IncomingFile file, IncomingRequest request) =>
        Task.FromResult(new StoredFile("f1", file.Name, file.ContentType, 0));
}

public static class FieldStore
{
    public const string J1 = "0190a8a8-0000-7000-8000-000000000001";
    public const string J2 = "0190a8a8-0000-7000-8000-000000000002";
    public const string J3 = "0190a8a8-0000-7000-8000-000000000003";

    public static readonly List<Job> Jobs = [];
    public static readonly List<Part> Parts = [];
    public static readonly List<Reading> Readings = [];
    public static readonly List<Inspection> Inspections = [];

    public static void Reset()
    {
        Jobs.Clear();
        Jobs.Add(new Job { Id = J1, Title = "Fix pump", Customer = "Acme", Status = JobStatus.OPEN, Priority = 2, InternalNote = "Owes us money", CreatedBy = "ana", Version = 3 });
        Jobs.Add(new Job { Id = J2, Title = "Replace filter", Customer = "Globex", Status = JobStatus.IN_PROGRESS, Priority = 1, CreatedBy = "ana", Version = 0 });
        Jobs.Add(new Job { Id = J3, Title = "Inspect boiler", Customer = "Initech", Status = JobStatus.DONE, Priority = 3, CreatedBy = "bob", Version = 1 });
        Parts.Clear();
        Parts.Add(new Part { Id = "p1", Name = "Valve", Price = 12.5 });
        Parts.Add(new Part { Id = "p2", Name = "Filter", Price = 4 });
        Readings.Clear();
        Inspections.Clear();
    }

    /// <summary>Stores <paramref name="entity"/> in place of the record with its key, else at the end.</summary>
    public static void Put<T>(List<T> list, T entity, Func<T, string?> key)
    {
        var at = list.FindIndex(e => key(e) == key(entity));
        if (at >= 0) list[at] = entity;
        else list.Add(entity);
    }
}

[UI("jobs"), Title("Jobs"), Offline("jobs")]
public class Jobs : Crud<Job>
{
    public override IEnumerable<Job> Fetch(string? search) => FieldStore.Jobs.ToList();
    public override void Save(Job entity) => FieldStore.Put(FieldStore.Jobs, entity, j => j.Id);
    public override void Delete(string id) => FieldStore.Jobs.RemoveAll(j => j.Id == id);
}

[UI("parts"), Title("Parts"), Offline("parts")]
public class Parts : Crud<Part>
{
    public override IEnumerable<Part> Fetch(string? search) => FieldStore.Parts.ToList();
    public override void Save(Part entity) => FieldStore.Put(FieldStore.Parts, entity, p => p.Id);
    public override void Delete(string id) => FieldStore.Parts.RemoveAll(p => p.Id == id);
}

[UI("offline-field"), App("Field service")]
public class FieldShell
{
    [MenuItem] public Jobs Jobs() => new();
    [MenuItem] public Parts Parts() => new();
}

[OfflineDataset("jobs", SyncDirection.Both, KeepFor = "7d")]
public class JobsSync() : CrudSyncSource<Job>(new Jobs());

[OfflineDataset("parts", SyncDirection.Down)]
public class PartsSync() : CrudSyncSource<Part>(new Parts());

[OfflineDataset("readings", SyncDirection.Up, Conflicts = ConflictPolicy.ServerWins)]
public class ReadingsSync : ISyncSource<Reading>
{
    public PushOutcome Push(RecordChange<Reading> change)
    {
        FieldStore.Readings.Add(change.Record!);
        return PushOutcome.Accept(null, change.Record);
    }
}

[OfflineDataset("inspections", SyncDirection.Up, FileFields = ["photo", "sketch"])]
public class InspectionsSync : ISyncSource<Inspection>
{
    public PushOutcome Push(RecordChange<Inspection> change)
    {
        FieldStore.Inspections.Add(change.Record!);
        return PushOutcome.Accept(null, change.Record);
    }
}

/// <summary>Only managers may hold it.</summary>
[EyesOnly(Roles = ["manager"])]
[OfflineDataset("payroll", SyncDirection.Down)]
public class PayrollSync : ISyncSource<Part>
{
    public SyncPage<Part> Pull(string? cursor, int limit) =>
        SyncPage<Part>.Full([new Part { Id = "x", Name = "Salary", Price = 1000 }], "c");
}

// ---- for the authoring tests (no [OfflineDataset]: named by an authored manifest only) ----

/// <summary>An undeclared source an authored manifest names by class.</summary>
public class ProductsSync : ISyncSource<Part>
{
    public SyncPage<Part> Pull(string? cursor, int limit) =>
        SyncPage<Part>.Full([new Part { Id = "k1", Name = "Kit", Price = 1 }], "products-1");

    public long? Estimate() => 1;
}

/// <summary>An app whose manifest is written in code: only its datasets (and those its screens
/// name) travel, never the [OfflineDataset] ones of the other app.</summary>
[UI("offline-code"), App("Coded")]
public class CodedShell : IOfflineManifestSupplier
{
    public OfflineManifest Offline() => OfflineManifest.Create()
        .Add(OfflineManifest.Dataset.Down("products", typeof(ProductsSync)) with { Preload = Preload.WifiOnly })
        .Add(OfflineManifest.Dataset.Both("work", typeof(Jobs)) with { KeepFor = "12h" })
        .Add(OfflineManifest.Dataset.Both("visits", typeof(Visits)))
        .Screen("/products", "products")
        .Screen("/work", "work")
        .Screen("/visits", "visits")
        .Build();
}

/// <summary>A visit: its part is chosen from the products the device holds, its customer from a
/// lookup no dataset answers (warned at startup).</summary>
public class Visit
{
    public string Id { get; set; } = "";
    [Lookup] public string? CustomerId { get; set; }
    [RestOptions(Source = "products")] public string? PartId { get; set; }
}

[UI("offline-code/visits"), Offline("visits")]
public class Visits : Crud<Visit>
{
    public static readonly List<Visit> Stored = [];
    public override IEnumerable<Visit> Fetch(string? search) => Stored.ToList();
    public override void Save(Visit entity) => FieldStore.Put(Stored, entity, v => v.Id);
    public override void Delete(string id) => Stored.RemoveAll(v => v.Id == id);
}
