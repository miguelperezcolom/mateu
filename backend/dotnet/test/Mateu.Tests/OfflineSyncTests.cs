using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.OfflineFixtures;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>Offline operation on the server (mirrors Java's OfflineSyncSyncTest and
/// OfflineManifestSourcesSyncTest): the manifest's producers and their precedence, the pack's
/// templates, the startup warnings and the app's <c>offline</c> wire flag.</summary>
[Collection(ProcessWideStateCollection.Name)]
public class OfflineSyncTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static SyncHandler Handler(string? specsDir = null, Identity? identity = null) =>
        new(new MateuRegistry(typeof(FieldShell).Assembly), identity: () => identity,
            specsDir: specsDir ?? Path.Combine(Path.GetTempPath(), "mateu-offline-none-" + Guid.NewGuid().ToString("N")));

    /// <summary>Only for a role, and nobody signed in: the device waits for its user, it isn't told that it may not.</summary>
    [Fact]
    public void A_dataset_for_a_role_waits_for_its_user_to_sign_in()
    {
        (bool, bool) Offered(Identity? who)
        {
            var manifest = Run(Handler(identity: who), typeof(FieldShell), "_offline-manifest")!;
            return (manifest["datasets"]!.AsArray().Any(d => (string?)d!["name"] == "payroll"), manifest["signedOut"] is not null);
        }
        Assert.Equal((true, false), Offered(new Identity(Roles: ["manager"])));
        Assert.Equal((false, false), Offered(new Identity(Roles: ["other"])));
        Assert.Equal((false, true), Offered(null));
        int Said(Identity? who, string action, string dataset) => Assert.Throws<MateuForbiddenException>(() =>
            Run(Handler(identity: who), typeof(FieldShell), action, new { dataset })).Status;
        foreach (var action in new[] { "_offline-push", "_offline-upload-ticket", "_offline-pull" })
            Assert.Equal((401, 403, 403), (Said(null, action, "payroll"), Said(new Identity(Roles: ["other"]), action, "payroll"), Said(null, action, "nothing")));
    }

    private static JsonNode? Run(SyncHandler handler, Type app, string action, object? parameters = null)
    {
        var increment = handler.Handle(new RunActionRqDto
        {
            ServerSideType = app.FullName, Route = "", ActionId = action, InitiatorComponentId = "app",
            Parameters = parameters is null ? new() : JsonSerializer.Deserialize<Dictionary<string, object?>>(
                JsonSerializer.Serialize(parameters, Web))!,
        });
        var data = JsonSerializer.SerializeToNode(increment.Fragments[0].Data, Web)!;
        return ((JsonObject)data).First().Value;
    }

    private static List<string> Names(JsonNode? manifest) =>
        ((JsonArray)manifest!["datasets"]!).Select(d => (string)d!["name"]!).ToList();

    [Fact]
    public void The_pack_carries_the_screens_drawn_against_an_empty_template_record()
    {
        FieldStore.Reset();
        var pack = Run(Handler(), typeof(FieldShell), "_offline-pack", new { route = "/jobs" })!;
        Assert.Equal("/jobs", (string?)pack["route"]);
        Assert.Equal("jobs", (string?)pack["dataset"]);
        Assert.NotNull(pack["list"]);
        Assert.NotNull(pack["view"]);
        Assert.NotNull(pack["edit"]);
        Assert.NotNull(pack["create"]);
        // no value of a real record reaches a template, and the listing carries no rows
        foreach (var part in new[] { "list", "view", "edit", "create" })
        {
            var text = pack[part]!.ToJsonString();
            Assert.DoesNotContain("Fix pump", text);
            Assert.DoesNotContain("Owes us money", text);
        }
        Assert.Contains("__mateu_offline_record__", pack["view"]!.ToJsonString());
        Assert.Equal(["search", "view", "new", "create", "cancel-new", "edit", "save", "cancel-edit", "delete"],
            ((JsonArray)pack["offlineActions"]!).Select(a => (string)a!).ToList());
        Assert.Contains("title", ((JsonArray)pack["searchable"]!).Select(a => (string)a!));
        Assert.DoesNotContain("internalNote", ((JsonArray)pack["searchable"]!).Select(a => (string)a!));
        Assert.Equal("integerPrimitive", (string?)pack["fieldTypes"]!["version"]);
    }

    [Fact]
    public void A_down_dataset_packs_no_editor_and_no_creation_form()
    {
        var pack = Run(Handler(), typeof(FieldShell), "_offline-pack", new { route = "/parts" })!;
        Assert.NotNull(pack["list"]);
        Assert.Null(pack["edit"]);
        Assert.Null(pack["create"]);
        Assert.Equal(["search", "view"], ((JsonArray)pack["offlineActions"]!).Select(a => (string)a!).ToList());
    }

    [Fact]
    public void An_app_with_a_manifest_in_code_takes_only_its_own_datasets()
    {
        var manifest = Run(Handler(), typeof(CodedShell), "_offline-manifest")!;
        Assert.Equal(["products", "work", "visits"], Names(manifest));
        var products = manifest["datasets"]![0]!;
        Assert.Equal("wifiOnly", (string?)products["preload"]);
        Assert.Equal(1, (long?)products["estimatedRecords"]);
        Assert.Equal(43200, (long?)manifest["datasets"]![1]!["keepForSeconds"]);
        Assert.True((bool)manifest["datasets"]![1]!["canCreateOffline"]!);
        var pull = Run(Handler(), typeof(CodedShell), "_offline-pull", new { dataset = "products" })!;
        Assert.Equal("Kit", (string?)pull["upserts"]![0]!["name"]);
        // a dataset of another app is refused like an unknown one
        Assert.Throws<MateuForbiddenException>(() =>
            Run(Handler(), typeof(CodedShell), "_offline-pull", new { dataset = "jobs" }));
    }

    [Fact]
    public void The_authored_file_wins_over_the_code_and_the_derived_datasets()
    {
        var dir = Directory.CreateTempSubdirectory("mateu-offline-").FullName;
        try
        {
            File.WriteAllText(Path.Combine(dir, "offline.yaml"), """
                type: Offline
                mount: /offline-code
                datasets:
                  - name: products
                    direction: down
                    source: productsSync
                    preload: onDemand
                    maxRecords: 50
                  - name: catalogue
                    direction: DOWN
                    source: Mateu.OfflineFixtures.Parts
                screens:
                  - route: /catalogue
                    dataset: catalogue
                """);
            // another mount's file never reaches this app
            File.WriteAllText(Path.Combine(dir, "other.yaml"), """
                type: Offline
                mount: /elsewhere
                datasets:
                  - name: elsewhere
                    direction: down
                    source: productsSync
                """);
            var manifest = Run(Handler(dir), typeof(CodedShell), "_offline-manifest")!;
            Assert.Equal(["products", "work", "visits", "catalogue"], Names(manifest));
            var products = manifest["datasets"]![0]!;
            Assert.Equal("onDemand", (string?)products["preload"]);
            Assert.Equal(50, (int?)products["maxRecords"]);
            Assert.Contains(((JsonArray)manifest["routes"]!).Select(r => (string)r!["route"]!), r => r == "/catalogue");
            // a Crud class named as a source is served over its Fetch
            FieldStore.Reset();
            var pull = Run(Handler(dir), typeof(CodedShell), "_offline-pull", new { dataset = "catalogue" })!;
            Assert.Equal(2, ((JsonArray)pull["upserts"]!).Count);
            Assert.True((bool)pull["resetRequired"]!);
        }
        finally
        {
            Directory.Delete(dir, true);
        }
    }

    [Fact]
    public void A_dataset_whose_key_is_no_uuid_cannot_create_offline_and_says_so_once()
    {
        var registry = new MateuRegistry(typeof(FieldShell).Assembly);
        var catalog = OfflineCatalog.For(registry, Path.Combine(Path.GetTempPath(), "mateu-offline-none"));
        var readings = catalog.Of(typeof(FieldShell)).Dataset("readings")!;
        Assert.False(readings.CanCreateOffline);
        Assert.True(catalog.Of(typeof(FieldShell)).Dataset("jobs")!.CanCreateOffline);
        Assert.Contains("key:readings", catalog.Warned);
    }

    [Fact]
    public void The_app_says_whether_it_works_offline()
    {
        var handler = Handler();
        var increment = handler.Handle(new RunActionRqDto { ServerSideType = typeof(FieldShell).FullName, Route = "offline-field", ActionId = "" });
        var json = JsonSerializer.Serialize(increment, Web);
        Assert.Contains("\"offline\":true", json);
    }

    [Fact]
    public void The_offline_enums_travel_in_lower_camel_case_and_read_either_spelling()
    {
        Assert.Equal("serverWins", OfflineCatalog.Wire(ConflictPolicy.ServerWins));
        Assert.Equal(Preload.WifiOnly, OfflineCatalog.EnumOf<Preload>("WIFI_ONLY"));
        Assert.Equal(Preload.WifiOnly, OfflineCatalog.EnumOf<Preload>("wifiOnly"));
        Assert.Equal(604800, SyncHandler.KeepForSeconds("7d"));
        Assert.Equal(43200, SyncHandler.KeepForSeconds("PT12H"));
        Assert.Null(SyncHandler.KeepForSeconds("soon"));
    }

    [Fact]
    public void A_validation_refusal_is_not_remembered_and_the_change_can_be_sent_again()
    {
        FieldStore.Reset();
        var handler = Handler();
        object Create(string? title) => new
        {
            dataset = "jobs",
            change = new
            {
                key = "0190a8a8-0000-7000-8000-0000000000ee", op = "create",
                record = new { id = "0190a8a8-0000-7000-8000-0000000000ee", title },
                changeId = "chg-x",
            },
        };
        var refused = Run(handler, typeof(FieldShell), "_offline-push", Create(null))!;
        Assert.Equal("rejected", (string?)refused["result"]);
        Assert.Equal("Cannot be empty", (string?)refused["fieldErrors"]!["title"]);
        var accepted = Run(handler, typeof(FieldShell), "_offline-push", Create("Now with a title"))!;
        Assert.Equal("accepted", (string?)accepted["result"]);
        Assert.Contains(FieldStore.Jobs, j => j.Title == "Now with a title");
    }

    [Fact]
    public void A_lookup_a_pulled_dataset_answers_is_in_the_pack_and_one_none_answers_is_warned()
    {
        var registry = new MateuRegistry(typeof(FieldShell).Assembly);
        var handler = new SyncHandler(registry, specsDir: Path.Combine(Path.GetTempPath(), "mateu-offline-none"));
        var pack = Run(handler, typeof(CodedShell), "_offline-pack", new { route = "/visits" })!;
        var lookup = pack["lookups"]!["partId"]!;
        Assert.Equal("products", (string?)lookup["dataset"]);
        Assert.Equal("name", (string?)lookup["labelField"]);
        Assert.Null(pack["lookups"]!["customerId"]);
        Assert.Contains("lookup:/visits:customerId", OfflineCatalog.For(registry).Warned);
    }

    /// <summary>Every <c>fieldId</c> of the filters and every column id of the listing a load draws.</summary>
    private static (List<string> Filters, List<string> Columns) ListingFields(JsonNode? answer)
    {
        var filters = new List<string>();
        var columns = new List<string>();
        void Walk(JsonNode? node)
        {
            if (node is JsonObject o)
            {
                if ((string?)(o["type"] as JsonValue) == "Crud")
                {
                    if (o["filters"] is JsonArray f) filters.AddRange(f.Select(x => (string)x!["fieldId"]!));
                    if (o["columns"] is JsonArray c)
                        columns.AddRange(c.Select(x => (string?)(x?["metadata"]?["dataKey"] ?? x?["metadata"]?["id"] ?? x?["id"]) ?? ""));
                }
                foreach (var (_, v) in o) Walk(v);
            }
            else if (node is JsonArray a) foreach (var v in a) Walk(v);
        }
        Walk(answer);
        return (filters, columns);
    }

    [Fact]
    public void A_field_the_caller_may_not_read_is_no_filter_column_nor_offline_index()
    {
        FieldStore.Reset();
        JsonNode? Load(Identity? who) => JsonSerializer.SerializeToNode(Handler(identity: who).Handle(new RunActionRqDto
            { Route = "jobs", ActionId = "", InitiatorComponentId = "app" }), Web);
        var anonymous = ListingFields(Load(null));
        Assert.Contains("title", anonymous.Filters);
        Assert.DoesNotContain("internalNote", anonymous.Filters);
        Assert.DoesNotContain(anonymous.Columns, c => c.Contains("internalNote"));
        var manager = ListingFields(Load(new Identity(Roles: ["manager"])));
        Assert.Contains("internalNote", manager.Filters);
        // the offline pack copies what the listing offers the caller
        var pack = Run(Handler(), typeof(FieldShell), "_offline-pack", new { route = "/jobs" })!;
        Assert.DoesNotContain("internalNote", ((JsonArray)pack["filters"]!).Select(f => (string)f!["fieldId"]!));
        Assert.DoesNotContain("internalNote", ((JsonArray)pack["indexFields"]!).Select(f => (string)f!));
        Assert.DoesNotContain("internalNote", pack["list"]!.ToJsonString());
    }
}
