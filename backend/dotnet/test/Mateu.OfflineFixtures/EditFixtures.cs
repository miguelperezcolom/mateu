using Mateu.Uidl;

namespace Mateu.OfflineFixtures;

// An order with values that only a boss sees or changes, in itself, in its objects and in its rows.

public class EditAddress
{
    public string? City { get; set; } = "c0";
    [EyesOnly(Roles = ["boss"])] public string? Secret { get; set; } = "s0";
    [ReadOnlyUnless(Roles = ["boss"])] public string? Lock { get; set; } = "l0";
    [ReadOnly] public string? Ro { get; set; } = "r0";
    public override string ToString() => $"{City}/{Secret}/{Lock}/{Ro}";
}

public class EditLine
{
    public string? Id { get; set; }
    public string? What { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string? Secret { get; set; } = "s0";
    [ReadOnlyUnless(Roles = ["boss"])] public string? Lock { get; set; } = "l0";
    [ReadOnly] public string? Price { get; set; } = "p0";
    public override string ToString() => $"{Id}:{What}/{Secret}/{Lock}/{Price}";
}

public class EditStop
{
    public string? Place { get; set; }
    [EyesOnly(Roles = ["boss"])] public string? Secret { get; set; } = "s0";
    public override string ToString() => $"{Place}/{Secret}";
}

public class EditCustomer
{
    public string? Id { get; set; }
    public string? Name { get; set; }
}

public class EditOrder
{
    public string? Id { get; set; }
    public string? Title { get; set; } = "t";
    [EyesOnly(Roles = ["boss"])] public string? Note { get; set; } = "n0";
    [ReadOnlyUnless(Roles = ["boss"])] public string? Lock { get; set; } = "k0";
    [ReadOnly] public string? Ro { get; set; } = "r0";
    [Hidden] public string? Hid { get; set; } = "h0";
    public EditAddress? Addr { get; set; }
    public List<EditLine>? Lines { get; set; }
    public List<EditStop>? Stops { get; set; }
    [Lookup] public string? CustomerId { get; set; }
    [Lookup] public EditCustomer? Customer { get; set; }
    [Version] public int Version { get; set; }

    public static EditOrder Made(string id, int n) => new()
    {
        Id = id, Title = "T" + n, Note = "NOTE" + n, Lock = "LOCK" + n, Ro = "RO" + n, Hid = "HID" + n, Version = 3,
        Addr = new() { City = "C" + n, Secret = "AS" + n, Lock = "AL" + n, Ro = "AR" + n },
        Lines = [.. new[] { n + "1", n + "2" }.Select(i => new EditLine { Id = "L" + i, What = "w" + i, Secret = "S" + i, Lock = "K" + i, Price = "P" + i })],
        CustomerId = "c1", Customer = new() { Id = "c1", Name = "Acme" },
    };
}

[UI("offline-edits/orders"), Title("Orders"), Offline("screened")]
public class EditOrders : Crud<EditOrder>
{
    public static readonly Dictionary<string, EditOrder> Db = [];
    public override IEnumerable<EditOrder> Fetch(string? search) => Db.Values.ToList();
    public override EditOrder? Get(string id) => Db.GetValueOrDefault(id);
    public override void Save(EditOrder entity) => Db[entity.Id!] = entity;
    public override void Delete(string id) => Db.Remove(id);
}

public class EditOrdersSync() : CrudSyncSource<EditOrder>(new EditOrders());

/// <summary>A source the application writes.</summary>
public class EditOwnSync : ISyncSource<EditOrder>
{
    public static readonly List<RecordChange<EditOrder>> Seen = [];

    public PushOutcome Push(RecordChange<EditOrder> change)
    {
        Seen.Add(change);
        return PushOutcome.Accept(null, change.Record);
    }
}

/// <summary>Another, whose dataset has a screen.</summary>
public class EditScreenedSync : EditOwnSync;

/// <summary>A record whose dataset has another key than its id.</summary>
public class EditCoded
{
    public string? Code { get; set; }
    public string? Id { get; set; }
    public string? Name { get; set; }
}

public class EditCodedCrud : Crud<EditCoded>
{
    public static readonly List<string> Saved = [];
    public override IEnumerable<EditCoded> Fetch(string? search) =>
        [new() { Code = "a", Id = "1", Name = "A" }, new() { Code = "b", Id = "2", Name = "B" }];
    public override EditCoded? Get(string id) => Fetch(null).FirstOrDefault(c => c.Code == id);
    public override void Save(EditCoded entity) => Saved.Add($"{entity.Code} {entity.Id} {entity.Name}");
    public override void Delete(string id) { }
}

[UI("offline-edits"), App("Edits")]
public class EditShell : IOfflineManifestSupplier
{
    public OfflineManifest Offline() => OfflineManifest.Create()
        .Add(OfflineManifest.Dataset.Both("orders", typeof(EditOrdersSync)))
        .Add(OfflineManifest.Dataset.Both("own", typeof(EditOwnSync)))
        .Add(OfflineManifest.Dataset.Both("screened", typeof(EditScreenedSync)))
        .Add(OfflineManifest.Dataset.Both("coded", typeof(EditCodedCrud)) with { Key = "code" })
        .Screen("/orders", "screened")
        .Build();
}
