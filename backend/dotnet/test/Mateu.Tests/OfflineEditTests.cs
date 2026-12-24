using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.OfflineFixtures;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>An edit made offline is the edit an online save makes: over the stored record, which keeps what the caller
/// can't see or change, inside its objects and rows too; its key is never one of the changes. (Python's
/// test_offline_edits.py.)</summary>
[Collection(ProcessWideStateCollection.Name)]
public class OfflineEditTests
{
    private const string K1 = "0190a8a8-0000-7000-8000-000000000001", K2 = "0190a8a8-0000-7000-8000-000000000002",
        New = "0190a8a8-0000-7000-8000-000000000009";

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    public OfflineEditTests()
    {
        EditOrders.Db.Clear();
        EditOwnSync.Seen.Clear();
        EditCodedCrud.Saved.Clear();
        EditOrders.Db[K1] = EditOrder.Made(K1, 1);
        EditOrders.Db[K2] = EditOrder.Made(K2, 2);
    }

    private static EditOrder One => EditOrders.Db[K1];

    private static JsonNode Run(string action, JsonObject parameters, string role, string? specs = null)
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(FieldShell).Assembly), identity: () => new Identity([role]) { Name = role },
            specsDir: specs ?? Path.Combine(Path.GetTempPath(), "mateu-offline-none-" + Guid.NewGuid().ToString("N")));
        var increment = handler.Handle(new RunActionRqDto
        {
            ServerSideType = typeof(EditShell).FullName, Route = "", ActionId = action, InitiatorComponentId = "app",
            Parameters = JsonSerializer.Deserialize<Dictionary<string, object?>>(parameters.ToJsonString(), Web)!,
        });
        return ((JsonObject)JsonSerializer.SerializeToNode(increment.Fragments[0].Data, Web)!).First().Value!;
    }

    private static JsonNode Push(string? changed, string role = "staff", string key = K1, string op = "update",
        string dataset = "orders", int? version = 3, string record = """{"title":"T1"}""") =>
        Run("_offline-push", new JsonObject
        {
            ["dataset"] = dataset,
            ["change"] = new JsonObject
            {
                ["op"] = op, ["key"] = key, ["baseVersion"] = version, ["record"] = JsonNode.Parse(record),
                ["changedFields"] = changed is null ? null : JsonNode.Parse(changed),
            },
        }, role);

    private static JsonNode Pull(string role = "staff", string? cursor = null) =>
        Run("_offline-pull", new JsonObject { ["dataset"] = "orders", ["cursor"] = cursor }, role);

    private static void Accepted(JsonNode answer) => Assert.True((string?)answer["result"] == "accepted", answer.ToJsonString());

    private static string Lines(EditOrder order) => string.Join(" ", order.Lines!);

    /// <summary>A change of a record whose address is closed to its user is answered as rejected: the device keeps it
    /// and says so. The other changes of the queue are judged one by one.</summary>
    [Theory]
    [InlineData("orders", "update")]
    [InlineData("orders", "delete")]
    [InlineData("screened", "update")]
    public void A_change_of_a_record_closed_to_its_user_is_rejected(string dataset, string op)
    {
        var specs = Directory.CreateTempSubdirectory("offline-addresses-").FullName;
        File.WriteAllText(Path.Combine(specs, "routes.yaml"),
            $"type: Routes\nroutes:\n  - {{route: 'offline-edits/orders/{K1}', access: {{roles: [boss]}}}}\n");
        JsonNode Change(string who, string key) => Run("_offline-push", new JsonObject
        {
            ["dataset"] = dataset,
            ["change"] = new JsonObject
            {
                ["op"] = op, ["key"] = key, ["baseVersion"] = 3, ["record"] = JsonNode.Parse("""{"title":"OKT"}"""),
                ["changedFields"] = JsonNode.Parse("""{"title":"OKT"}"""),
            },
        }, who, specs);

        Assert.Equal("""{"result":"rejected","message":"You are not allowed to do this.","fieldErrors":{}}""", Change("staff", K1).ToJsonString());
        // nor under another way to write its id that the list understands
        EditOrders.Db[" " + K1] = One;
        Assert.Equal("rejected", (string?)Change("staff", " " + K1)["result"]);
        Assert.Equal("T1", One.Title);
        Accepted(Change("staff", K2));
        Accepted(Change("boss", K1));
    }

    private static JsonNode PullWith(string? closed, string who, string? cursor = null, string dataset = "orders")
    {
        var specs = Directory.CreateTempSubdirectory("offline-addresses-").FullName;
        if (closed is not null)
            File.WriteAllText(Path.Combine(specs, "routes.yaml"), $"type: Routes\nroutes:\n  - {{route: '{closed}', access: {{roles: [boss]}}}}\n");
        return Run("_offline-pull", new JsonObject { ["dataset"] = dataset, ["cursor"] = cursor }, who, specs);
    }

    private static string Keys(JsonNode page) => string.Join(" ", page["upserts"]!.AsArray().Select(r => (string?)r!["id"]));

    [Fact]
    public void A_device_is_not_sent_the_records_closed_to_its_user()
    {
        const string closed = "offline-edits/orders/" + K1;
        var staff = PullWith(closed, "staff");
        var next = (string?)staff["nextCursor"];
        Assert.Equal(K2, Keys(staff));
        Assert.DoesNotContain(K1, staff.ToJsonString());
        var again = PullWith(closed, "staff", next);
        Assert.Equal(("", false, next), (Keys(again), (bool)again["resetRequired"]!, (string?)again["nextCursor"]));
        // nor is it told that one of them changed
        One.Title = "Changed";
        Assert.Equal(again.ToJsonString(), PullWith(closed, "staff", next).ToJsonString());

        // a role taken away takes the record, and given back brings it
        var boss = PullWith(closed, "boss");
        Assert.Equal($"{K1} {K2}", Keys(boss));
        var taken = PullWith(closed, "staff", (string?)boss["nextCursor"]);
        Assert.Equal((K2, true), (Keys(taken), (bool)taken["resetRequired"]!));
        var back = PullWith(closed, "boss", (string?)taken["nextCursor"]);
        Assert.Equal(($"{K1} {K2}", true), (Keys(back), (bool)back["resetRequired"]!));
    }

    [Theory]
    [InlineData("boss", "offline-edits/orders/:id")]
    [InlineData("staff", "other/:id")]
    [InlineData("staff", "offline-edits/orders/:id/edit")]
    public void Who_has_nothing_closed_gets_the_same_as_ever(string who, string closed)
    {
        var first = PullWith(closed, who);
        Assert.Equal(PullWith(null, who).ToJsonString(), first.ToJsonString());
        var again = PullWith(closed, who, (string?)first["nextCursor"]);
        Assert.Equal(("", false), (Keys(again), (bool)again["resetRequired"]!));
    }

    [Fact]
    public void The_key_of_a_record_is_not_one_of_its_changes()
    {
        Accepted(Push($$"""{"id":"{{K2}}","title":"OKT"}"""));
        Assert.Equal((K1, "OKT"), (One.Id, One.Title));
        Assert.Equal(("T2", "NOTE2", 2), (EditOrders.Db[K2].Title, EditOrders.Db[K2].Note, EditOrders.Db.Count));
        Push("""{"code":"b","id":"2","name":"N"}""", key: "a", dataset: "coded", version: null, record: """{"name":"N"}""");
        Assert.Equal(["a 1 N"], EditCodedCrud.Saved);
    }

    [Fact]
    public void An_edit_of_a_list_or_an_object_keeps_what_the_caller_does_not_see()
    {
        Accepted(Push("""{"lines":[{"id":"L11","what":"changed"},{"id":"L12","what":"w12"}],"addr":{"city":"X"}}"""));
        Assert.Equal("L11:changed/S11/K11/P11 L12:w12/S12/K12/P12", Lines(One));
        Assert.Equal("X/AS1/AL1/AR1", One.Addr!.ToString());
    }

    [Fact]
    public void What_the_caller_may_not_write_inside_is_not_written()
    {
        Accepted(Push("""
            {"addr":{"city":"X","ro":"F","secret":"F","lock":"F"},"hid":"F","ro":"F","note":"F","lock":"F",
             "lines":[{"id":"L11","what":"x","price":"F","secret":"F","lock":"F"},{"id":"L12","what":"w12"}]}
            """));
        Assert.Equal("X/AS1/AL1/AR1", One.Addr!.ToString());
        Assert.Equal("L11:x/S11/K11/P11 L12:w12/S12/K12/P12", Lines(One));
        Assert.Equal(("NOTE1", "LOCK1", "RO1", "HID1"), (One.Note, One.Lock, One.Ro, One.Hid));
    }

    [Fact]
    public void The_names_a_device_sends_for_the_fields_of_an_object()
    {
        Accepted(Push("""{"title":"D","addr-city":"DC","addr-secret":"F","addr-lock":"F","addr-ro":"F"}"""));
        Assert.Equal(("D", "DC/AS1/AL1/AR1"), (One.Title, One.Addr!.ToString()));
    }

    [Fact]
    public void A_record_created_offline_with_those_names()
    {
        Accepted(Push(null, op: "create", key: New, version: null, record: $$"""
            {"id":"{{K2}}","title":"N","addr-city":"NC","addr-secret":"F","addr-lock":"F","addr-ro":"F",
             "lines":[{"id":"L1","what":"n","secret":"F","price":"F"}]}
            """));
        var made = EditOrders.Db[New];
        Assert.Equal((New, "NC/s0/l0/r0", "L1:n/s0/l0/p0"), (made.Id, made.Addr!.ToString(), Lines(made)));
        Assert.Equal("T2", EditOrders.Db[K2].Title);
    }

    [Fact]
    public void Rows_removed_moved_and_added_keep_each_its_own()
    {
        Accepted(Push("""{"lines":[{"id":"L12","what":"w12"},{"id":"L99","what":"new"},{"id":"L11","what":"w11"}]}"""));
        Assert.Equal("L12:w12/S12/K12/P12 L99:new/s0/l0/p0 L11:w11/S11/K11/P11", Lines(One));
        Accepted(Push("""{"lines":[{"id":"L11","what":"w11"}]}""", version: 4));
        Assert.Equal("L11:w11/S11/K11/P11", Lines(One));
    }

    [Fact]
    public void Who_may_writes_and_clears_them()
    {
        Accepted(Push("""
            {"note":"B","lock":"","addr":{"city":"C1","secret":null,"lock":"B"},
             "lines":[{"id":"L11","what":"w11","secret":"B","lock":""}]}
            """, role: "boss"));
        Assert.Equal(("B", "", "C1//B/AR1", "L11:w11/B//P11"), (One.Note, One.Lock, One.Addr!.ToString(), Lines(One)));
    }

    [Fact]
    public void Rows_that_cannot_be_told_apart_are_refused_with_the_text_of_a_save()
    {
        One.Stops = [new() { Place = "A", Secret = "SA" }, new() { Place = "B", Secret = "SB" }];
        const string stops = """{"title":"X","stops":[{"place":"C"}]}""";
        var answer = Push(stops);
        Assert.Equal("rejected", (string?)answer["result"]);
        Assert.Contains("told apart", (string?)answer["message"]);
        Assert.Equal("conflict", (string?)Push(stops, version: 2)["result"]);
        Assert.Equal(("T1", "A/SA B/SB"), (One.Title, string.Join(" ", One.Stops)));
    }

    [Fact]
    public void Another_customer_is_an_edit_of_the_reference()
    {
        Accepted(Push("""{"customerId":"c2","customer":{"id":"c2","name":"Globex"}}"""));
        Assert.Equal(("c2", "c2", "Globex"), (One.CustomerId, One.Customer!.Id, One.Customer.Name));
    }

    [Fact]
    public void A_reference_is_removed()
    {
        Accepted(Push("""{"customerId":null,"customer":null}"""));
        Assert.Null(One.CustomerId);
        Assert.Null(One.Customer);
        Assert.Equal(("T1", "AS1"), (One.Title, One.Addr!.Secret));
    }

    [Theory, InlineData("own", "s0/l0/r0", "s0/l0/p0"), InlineData("screened", "AS1/AL1/AR1", "S11/K11/P11")]
    public void A_source_of_the_application_gets_only_what_the_caller_may_write(string dataset, string inAddress, string inLine)
    {
        Push($$"""
            {"id":"{{K2}}","title":"X","addr":{"city":"X","secret":"F","lock":"F","ro":"F"},
             "lines":[{"id":"L11","what":"x","secret":"F","lock":"F","price":"F"}]}
            """, dataset: dataset);
        var given = Assert.Single(EditOwnSync.Seen).ChangedFields;
        Assert.Equal(["addr", "lines", "title"], given.Keys.Order());
        Assert.Equal(("X", "X/" + inAddress), (given["title"], given["addr"]!.ToString()));
        Assert.Equal("L11:x/" + inLine, ((List<EditLine>)given["lines"]!).Single().ToString());
    }

    [Fact]
    public void The_cursor_says_only_what_the_caller_may_read()
    {
        var first = (string)Pull()["nextCursor"]!;
        (One.Note, One.Addr!.Secret, One.Lines![0].Secret) = ("other", "other", "other");
        var again = Pull(cursor: first);
        Assert.Equal((first, 0), ((string?)again["nextCursor"], again["upserts"]!.AsArray().Count));
        One.Addr.City = "moved";
        var moved = Pull(cursor: first);
        Assert.NotEqual(first, (string?)moved["nextCursor"]);
        Assert.Equal(2, moved["upserts"]!.AsArray().Count);
    }

    [Fact]
    public void Who_gets_a_role_or_loses_it_downloads_again()
    {
        var boss = Pull("boss", (string)Pull()["nextCursor"]!);
        Assert.True((bool)boss["resetRequired"]!);
        Assert.Equal("NOTE1", (string?)boss["upserts"]![0]!["note"]);
        var back = Pull("staff", (string)boss["nextCursor"]!);
        Assert.True((bool)back["resetRequired"]!);
        Assert.False(back["upserts"]![0]!.AsObject().ContainsKey("note"));
    }

    [Fact]
    public void What_somebody_else_changed_meanwhile_where_the_caller_cannot_see_stays()
    {
        const string other = "MEANWHILE";
        (One.Note, One.Addr!.Secret, One.Lines![0].Secret) = (other, other, other);
        var answer = Push("""{"title":"X","addr-city":"X","lines":[{"id":"L11","what":"X"},{"id":"L12","what":"w12"}]}""");
        Accepted(answer);
        Assert.DoesNotContain(other, answer.ToJsonString());
        Assert.Equal((other, other, other), (One.Note, One.Addr!.Secret, One.Lines![0].Secret));
        Assert.Equal(("X", "X", "X"), (One.Title, One.Addr.City, One.Lines[0].What));
        // a save raises the version, whatever it changed: that one is still a conflict
        Assert.Equal("conflict", (string?)Push("""{"title":"Y"}""")["result"]);
        Assert.Equal("X", One.Title);
    }
}
