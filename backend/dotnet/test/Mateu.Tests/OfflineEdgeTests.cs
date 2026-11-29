using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.OfflineFixtures;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The edges of offline operation on the server: broken or incomplete producers and their
/// one-time warnings, offline.yaml files that cannot be read, the gates of every action, pull
/// paging and cursors, the crud adapter's version arithmetic and its conflict/gone paths.</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class OfflineEdgeTests : IDisposable
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private readonly string _noSpecs = Path.Combine(Path.GetTempPath(), "mateu-offline-none-" + Guid.NewGuid().ToString("N"));

    public OfflineEdgeTests()
    {
        EdgeSwitch.On = true;
        FieldStore.Reset();
        PagedSource.Calls.Clear();
    }

    public void Dispose()
    {
        EdgeSwitch.On = false;
        SyncHandler.OfflineMaxPageSize = 1000;
    }

    private (SyncHandler Handler, OfflineCatalog Catalog) Make(string? specsDir = null)
    {
        var registry = new MateuRegistry(typeof(FieldShell).Assembly);
        var handler = new SyncHandler(registry, specsDir: specsDir ?? _noSpecs);
        return (handler, OfflineCatalog.For(registry));
    }

    private static JsonNode? Run(SyncHandler handler, Type app, string action, object? parameters = null)
    {
        var increment = handler.Handle(new RunActionRqDto
        {
            ServerSideType = app.FullName, Route = "", ActionId = action, InitiatorComponentId = "app",
            Parameters = parameters is null ? new() : JsonSerializer.Deserialize<Dictionary<string, object?>>(
                JsonSerializer.Serialize(parameters, Web))!,
        });
        return ((JsonObject)JsonSerializer.SerializeToNode(increment.Fragments[0].Data, Web)!).First().Value;
    }

    private static List<string> Names(JsonNode? manifest) =>
        ((JsonArray)manifest!["datasets"]!).Select(d => (string)d!["name"]!).ToList();

    private static JsonNode? Push(SyncHandler h, Type app, string dataset, object change) =>
        Run(h, app, "_offline-push", new { dataset, change });

    // ---------------------------------------------------------------- resolution

    [Fact]
    public void Broken_producers_are_warned_once_and_left_out()
    {
        var (h, catalog) = Make();
        var manifest = Run(h, typeof(BrokenManifestApp), "_offline-manifest")!;
        var names = Names(manifest);
        Assert.Contains("paged", names);
        Assert.Contains("numbered", names);
        Assert.Contains("maps", names);
        Assert.DoesNotContain("not-a-source", names);
        Assert.DoesNotContain("", names);
        var paged = ((JsonArray)manifest["datasets"]!).First(d => (string?)d!["name"] == "paged")!;
        Assert.Null(paged["estimatedRecords"]); // a failing estimate is only a missing hint
        Assert.Equal(3, (int?)paged["maxRecords"]);
        Assert.False((bool)((JsonArray)manifest["datasets"]!).First(d => (string?)d!["name"] == "numbered")!["canCreateOffline"]!);
        var warned = catalog.Warned;
        Assert.Contains("supplier:" + typeof(FailingSupplier).FullName, warned);
        Assert.Contains("create:" + typeof(UnbuildableSupplier).FullName, warned);
        Assert.Contains("source:not-a-source", warned);
        Assert.Contains("key:numbered", warned);
        Assert.Contains("supplied:" + typeof(BrokenManifestApp).FullName, warned);
        // resolved once per app, then served from the cache until the specs change
        Assert.Same(catalog.Of(typeof(BrokenManifestApp)), catalog.Of(typeof(BrokenManifestApp)));
        var before = catalog.Of(typeof(BrokenManifestApp)).Datasets.Select(d => d.Name).ToList();
        catalog.InvalidateSpecs();
        Assert.Equal(before, catalog.Of(typeof(BrokenManifestApp)).Datasets.Select(d => d.Name).ToList());
    }

    [Fact]
    public void An_authored_manifest_skips_what_it_cannot_use()
    {
        var (h, catalog) = Make();
        var manifest = Run(h, typeof(AuthoredEdgeApp), "_offline-manifest")!;
        Assert.Equal(["visits", "products", "parts-by-name"], Names(manifest));
        var routes = ((JsonArray)manifest["routes"]!).Select(r => (string)r!["route"]!).ToList();
        Assert.Contains("/visits", routes);
        Assert.Contains("/inside", routes); // a [UI] class of its own under the app's mount
        Assert.DoesNotContain("/ghost", routes);
        var warned = catalog.Warned;
        Assert.Contains(warned, w => w.EndsWith(":noname", StringComparison.Ordinal));
        Assert.Contains(warned, w => w.EndsWith(":nowhere", StringComparison.Ordinal));
        Assert.Contains(warned, w => w.EndsWith(":blank", StringComparison.Ordinal));
        Assert.Contains(warned, w => w.EndsWith(":NoSuchType", StringComparison.Ordinal));
        Assert.Contains("screen:/ghost", warned);
        // the lookup no dataset covers is warned, the REST source a pulled dataset is named like is not
        Assert.Contains("lookup:/visits:customerId", warned);
        Assert.DoesNotContain("lookup:/visits:partId", warned);
        var pack = Run(h, typeof(AuthoredEdgeApp), "_offline-pack", new { route = "visits" })!;
        Assert.Equal("products", (string?)pack["lookups"]!["partId"]!["dataset"]);
        // a Crud named by its simple name is served over its Fetch
        var pull = Run(h, typeof(AuthoredEdgeApp), "_offline-pull", new { dataset = "parts-by-name" })!;
        Assert.Equal(2, ((JsonArray)pull["upserts"]!).Count);
    }

    [Fact]
    public void Unreadable_and_foreign_yaml_files_are_skipped()
    {
        var dir = Directory.CreateTempSubdirectory("mateu-offline-yaml-").FullName;
        try
        {
            Directory.CreateDirectory(Path.Combine(dir, "deep"));
            File.WriteAllText(Path.Combine(dir, "offline.yaml"), "datasets: [unclosed\n");
            File.WriteAllText(Path.Combine(dir, "deep", "list.yml"), "- type: Offline\n");
            File.WriteAllText(Path.Combine(dir, "deep", "routes.yaml"), "type: Routes\nroutes: []\n");
            File.WriteAllText(Path.Combine(dir, "deep", "more.yaml"), """
                type: Offline
                datasets:
                  - not a map
                  - name: paged
                    direction: sideways
                    source: pagedSource
                    maxRecords: lots
                    fileFields: photo
                    refuseStale: true
                screens:
                  - just text
                  - route: /paged
                    dataset: paged
                """);
            var (h, catalog) = Make(dir);
            var manifest = Run(h, typeof(BrokenManifestApp), "_offline-manifest")!;
            var paged = ((JsonArray)manifest["datasets"]!).First(d => (string?)d!["name"] == "paged")!;
            Assert.Equal("down", (string?)paged["direction"]); // an unknown direction reads as down
            Assert.Equal(10000, (int?)paged["maxRecords"]);
            Assert.Equal(["photo"], ((JsonArray)paged["fileFields"]!).Select(f => (string)f!).ToList());
            Assert.True((bool)paged["refuseStale"]!);
            Assert.Contains(((JsonArray)manifest["routes"]!), r => (string?)r!["route"] == "/paged");
            Assert.Contains(catalog.Warned, w => w.StartsWith("yaml:", StringComparison.Ordinal));
        }
        finally
        {
            Directory.Delete(dir, true);
        }
    }

    [Fact]
    public void A_manifest_that_cannot_be_resolved_never_breaks_the_app_shell()
    {
        var (_, catalog) = Make();
        Assert.True(catalog.AnyHeld(typeof(BrokenManifestApp)));
        Assert.Equal("/", OfflineCatalog.MountOf(null));
        Assert.Equal("/", OfflineCatalog.Normalise("  /  "));
        Assert.Equal("/a/b", OfflineCatalog.Normalise("a/b/"));
        Assert.Null(OfflineCatalog.EnumOf<Preload>(" "));
        Assert.Null(OfflineCatalog.EnumOf<Preload>("sometimes"));
        Assert.Equal("", OfflineCatalog.Existing(null) is null ? "" : "x");
        Assert.Null(ResolvedOffline.None.Route("/x"));
    }

    // ---------------------------------------------------------------- pull

    [Fact]
    public void A_pull_is_capped_at_max_records_and_paged_by_the_cursor()
    {
        SyncHandler.OfflineMaxPageSize = 2;
        var (h, _) = Make();
        var first = Run(h, typeof(BrokenManifestApp), "_offline-pull", new { dataset = "paged", limit = "nonsense" })!;
        Assert.Equal(["q0", "q1", "q2"], ((JsonArray)first["upserts"]!).Select(r => (string)r!["id"]!).ToList());
        Assert.False((bool)first["more"]!); // cut at maxRecords: the device stops asking
        Assert.Equal(["gone-1"], ((JsonArray)first["deletedKeys"]!).Select(k => (string)k!).ToList());
        var unchanged = Run(h, typeof(BrokenManifestApp), "_offline-pull", new { dataset = "paged", cursor = "end", limit = 0 })!;
        Assert.Empty((JsonArray)unchanged["upserts"]!);
        Assert.Equal("end", (string?)unchanged["nextCursor"]);
        Run(h, typeof(BrokenManifestApp), "_offline-pull", new { dataset = "paged", limit = 900 });
        Assert.Equal([(null, 2), ("end", 2), (null, 2)], PagedSource.Calls);
        Assert.Throws<MateuForbiddenException>(() => Run(h, typeof(BrokenManifestApp), "_offline-pull", new { dataset = "numbered" }));
        Assert.Throws<MateuForbiddenException>(() => Run(h, typeof(BrokenManifestApp), "_offline-pull"));
    }

    // ---------------------------------------------------------------- push

    [Fact]
    public void A_malformed_change_is_refused_with_its_reason()
    {
        var (h, _) = Make();
        var app = typeof(FieldShell);
        Assert.Contains("Which change", Assert.Throws<UserFacingException>(() =>
            Run(h, app, "_offline-push", new { dataset = "jobs", change = "not a map" })).Message);
        Assert.Contains("says nothing", Assert.Throws<UserFacingException>(() =>
            Push(h, app, "jobs", new { key = FieldStore.J1 })).Message);
        Assert.Contains("Unknown change", Assert.Throws<UserFacingException>(() =>
            Push(h, app, "jobs", new { key = FieldStore.J1, op = "upsert" })).Message);
        Assert.Contains("names no record", Assert.Throws<UserFacingException>(() =>
            Push(h, app, "jobs", new { key = " ", op = "update" })).Message);
    }

    [Fact]
    public void The_crud_adapter_answers_conflicts_and_gone_records_over_the_wire()
    {
        var (h, _) = Make();
        var app = typeof(FieldShell);
        var staleDelete = Push(h, app, "jobs", new { key = FieldStore.J1, op = "delete", baseVersion = 1 })!;
        Assert.Equal("conflict", (string?)staleDelete["result"]);
        Assert.Equal(3, (int?)staleDelete["currentVersion"]);
        var gone = Push(h, app, "jobs", new { key = "0190a8a8-0000-7000-8000-00000000ffff", op = "delete" })!;
        Assert.Equal("accepted", (string?)gone["result"]);
        var textual = Push(h, app, "jobs", new
        {
            key = FieldStore.J2, op = "update", record = new { title = "Y" }, changedFields = new { title = "Y" },
            baseVersion = "0", madeAt = "not a date",
        })!;
        Assert.Equal("accepted", (string?)textual["result"]);
        Assert.Equal(1, (int?)textual["newVersion"]);
    }

    [Fact]
    public void Map_records_and_odd_outcomes()
    {
        var (h, _) = Make();
        var app = typeof(BrokenManifestApp);
        var conflict = Push(h, app, "maps", new
        {
            key = "m1", op = "update", record = new { a = 1, list = new[] { 1, 2 }, nested = new { x = true, y = (string?)null }, d = 1.5 },
            changedFields = new { a = 1 }, madeAt = "2026-11-29T10:00:00Z",
        })!;
        Assert.Equal("conflict", (string?)conflict["result"]);
        Assert.Equal(["a", "b", "id"], ((JsonObject)conflict["current"]!).Select(e => e.Key).ToList());
        Assert.Equal(9, (int?)conflict["currentVersion"]);
        var record = MapSource.Last!.Record!;
        Assert.Equal("m1", record["id"]);
        Assert.Equal(1.5, record["d"]);
        Assert.Equal(true, ((Dictionary<string, object?>)record["nested"]!)["x"]);
        Assert.NotNull(MapSource.Last.MadeAt);
        var rejected = Push(h, app, "numbered", new { key = "7", op = "update", record = new { value = "x" } })!;
        Assert.Equal("nope", (string?)rejected["message"]);
        Assert.Throws<InvalidOperationException>(() => Push(h, app, "silent", new { key = "s", op = "delete" }));
        Assert.Throws<MateuForbiddenException>(() => Push(h, app, "paged", new { key = "q1", op = "delete" }));
    }

    [Fact]
    public void A_read_only_crud_refuses_offline_writes_and_packs_none()
    {
        var (h, _) = Make();
        Assert.Throws<MateuForbiddenException>(() =>
            Push(h, typeof(ReadOnlyApp), "ro", new { key = "0190a8a8-0000-7000-8000-0000000000aa", op = "update", record = new { id = "x" } }));
        var pack = Run(h, typeof(ReadOnlyApp), "_offline-pack", new { route = "/ro" })!;
        Assert.Equal(["search", "view"], ((JsonArray)pack["offlineActions"]!).Select(a => (string)a!).ToList());
        Assert.Null(pack["edit"]);
        Assert.Null(pack["create"]);
    }

    [Fact]
    public void A_field_of_an_inline_nested_object_is_reported_as_parent_child()
    {
        Customers.Stored.Clear();
        var (h, _) = Make();
        var refused = Push(h, typeof(CustomersApp), "customers", new
        {
            key = "0190a8a8-0000-7000-8000-0000000000c1", op = "create",
            record = new { name = "Acme" },
        })!;
        Assert.Equal("rejected", (string?)refused["result"]);
        Assert.Equal("Cannot be empty", (string?)refused["fieldErrors"]!["address-street"]);
        Assert.Null(refused["fieldErrors"]!["name"]);
    }

    [Fact]
    public void A_pack_needs_a_route_that_works_offline_and_a_dataset_the_caller_may_hold()
    {
        var (h, _) = Make();
        Assert.Contains("does not work offline", Assert.Throws<UserFacingException>(() =>
            Run(h, typeof(FieldShell), "_offline-pack")).Message);
        Assert.Contains("does not work offline", Assert.Throws<UserFacingException>(() =>
            Run(h, typeof(FieldShell), "_offline-pack", new { route = "/nowhere" })).Message);
    }

    [Fact]
    public void The_corpus_type_names_of_every_kind_of_property()
    {
        Assert.Equal("string", SyncHandler.CorpusType(typeof(Guid)));
        Assert.Equal("integer", SyncHandler.CorpusType(typeof(long?)));
        Assert.Equal("integer", SyncHandler.CorpusType(typeof(System.Numerics.BigInteger)));
        Assert.Equal("numberPrimitive", SyncHandler.CorpusType(typeof(decimal)));
        Assert.Equal("number", SyncHandler.CorpusType(typeof(double?)));
        Assert.Equal("booleanPrimitive", SyncHandler.CorpusType(typeof(bool)));
        Assert.Equal("boolean", SyncHandler.CorpusType(typeof(bool?)));
        Assert.Equal("date", SyncHandler.CorpusType(typeof(DateOnly)));
        Assert.Equal("time", SyncHandler.CorpusType(typeof(TimeOnly?)));
        Assert.Equal("dateTime", SyncHandler.CorpusType(typeof(DateTimeOffset)));
        Assert.Equal("array", SyncHandler.CorpusType(typeof(List<string>)));
        Assert.Equal("object", SyncHandler.CorpusType(typeof(Part)));
        Assert.Equal(45, SyncHandler.KeepForSeconds("45s"));
        Assert.Equal(1800, SyncHandler.KeepForSeconds("30m"));
        Assert.Equal(3600, SyncHandler.KeepForSeconds("1h"));
        Assert.Null(SyncHandler.KeepForSeconds(" "));
    }

    // ---------------------------------------------------------------- the crud adapter (Mateu.Uidl)

    private static RecordChange<T> Change<T>(string key, ChangeOp op, T? record = default,
        Dictionary<string, object?>? changed = null, object? baseVersion = null) =>
        new(key, op, record, changed ?? [], baseVersion, null, null);

    [Fact]
    public void The_crud_adapter_counts_a_nullable_long_version_and_compares_any_number()
    {
        var crud = new OfflineNotes();
        var source = new CrudSyncSource<OfflineNote>(crud);
        Assert.Same(crud, source.Crud);
        var created = (PushOutcome.Accepted)source.Push(Change("n1", ChangeOp.Create, new OfflineNote { Id = "n1", Text = "a" }));
        Assert.Null(created.NewVersion);
        Assert.IsType<PushOutcome.Rejected>(source.Push(Change("n1", ChangeOp.Create, new OfflineNote { Id = "n1" })));
        // from no version at all the first update makes 1
        var first = (PushOutcome.Accepted)source.Push(Change<OfflineNote>("n1", ChangeOp.Update,
            changed: new() { ["text"] = "b", ["rev"] = 99L, ["unknown"] = 1 }));
        Assert.Equal(1L, first.NewVersion);
        Assert.Equal("b", crud.Stored[0].Text);
        // a base version as a JSON number, a double, a float and a decimal all compare
        Assert.IsType<PushOutcome.Accepted>(source.Push(Change<OfflineNote>("n1", ChangeOp.Update,
            changed: new() { ["text"] = "c" }, baseVersion: JsonSerializer.SerializeToElement(1))));
        Assert.IsType<PushOutcome.Conflict>(source.Push(Change<OfflineNote>("n1", ChangeOp.Update,
            changed: new() { ["text"] = "d" }, baseVersion: JsonSerializer.SerializeToElement(1.5))));
        Assert.IsType<PushOutcome.Conflict>(source.Push(Change<OfflineNote>("n1", ChangeOp.Update,
            changed: new() { ["text"] = "d" }, baseVersion: 1.5f)));
        Assert.IsType<PushOutcome.Conflict>(source.Push(Change<OfflineNote>("n1", ChangeOp.Delete, baseVersion: 1m)));
        // a version that is no number is compared as text
        Assert.IsType<PushOutcome.Conflict>(source.Push(Change<OfflineNote>("n1", ChangeOp.Delete, baseVersion: "v1")));
        Assert.IsType<PushOutcome.Accepted>(source.Push(Change<OfflineNote>("n1", ChangeOp.Delete, baseVersion: 2)));
        Assert.Empty(crud.Stored);
        Assert.IsType<PushOutcome.Rejected>(source.Push(Change<OfflineNote>("n1", ChangeOp.Update)));
    }

    [Fact]
    public void Without_a_version_the_crud_adapter_never_conflicts()
    {
        var crud = new UnversionedRecords();
        var source = new CrudSyncSource<UnversionedRecord>(crud);
        source.Push(Change("p1", ChangeOp.Create, new UnversionedRecord { Id = "p1", Text = "a" }));
        var updated = (PushOutcome.Accepted)source.Push(Change<UnversionedRecord>("p1", ChangeOp.Update,
            changed: new() { ["text"] = "b" }, baseVersion: 7));
        Assert.Null(updated.NewVersion);
        Assert.IsType<PushOutcome.Accepted>(source.Push(Change<UnversionedRecord>("p1", ChangeOp.Delete, baseVersion: 1)));
        var page = source.Pull(null, 10);
        Assert.True(page.ResetRequired);
        Assert.Empty(source.Pull(page.NextCursor, 10).Upserts);
    }

    [Fact]
    public void A_source_that_implements_neither_leg_says_so()
    {
        ISyncSource<Part> pullOnly = new LookupPartsSync();
        Assert.Throws<NotSupportedException>(() => pullOnly.Push(Change<Part>("x", ChangeOp.Delete)));
        ISyncSource<Reading> pushOnly = new NumberedSource();
        Assert.Throws<NotSupportedException>(() => pushOnly.Pull(null, 1));
        Assert.Null(pushOnly.Estimate());
        var unchanged = SyncPage<Part>.Unchanged("c");
        Assert.False(unchanged.ResetRequired);
        Assert.Equal("c", unchanged.NextCursor);
        Assert.Equal("x", OfflineManifest.Dataset.Up("u", typeof(Part)).Covers.Count == 0 ? "x" : "y");
        Assert.Equal("", OfflineManifest.Create().Mount(null!).Build().Mount);
    }
}
