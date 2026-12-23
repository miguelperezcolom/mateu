using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>The .NET half of <c>conformance/lists-in-tabs/record-gates.json</c>: a button on a crud's record is
/// enabled by the stored record, never by what the request says of it.</summary>
public sealed class RecordGatesTests
{
    private const string Open = "state.status == 'open'";
    private const string Noted = "state.note == 'ok'";
    private const string FirstOpen = "selection[0].status == 'open'";
    private static readonly AsyncLocal<List<string>?> Ran = new();
    public RecordGatesTests() => Ran.Value = [];

    public class Part
    {
        public string? Text { get; set; } = "";
        [Button(EnabledWhen = Open, DisabledReason = "closed")] public void Settle() => Ran.Value!.Add("settle");
        [Button(EnabledWhen = Noted, DisabledReason = "closed")] public void Check() => Ran.Value!.Add("check");
    }

    public class Rec
    {
        public string Id { get; set; } = "";
        [ReadOnly] public string Status { get; set; } = "closed";
        public string Note { get; set; } = "";
        public Part Part { get; set; } = new();
    }

    [UI("/gates/records")]
    public class Records : Crud<Rec>
    {
        public override IEnumerable<Rec> Fetch(string? search) => [new() { Id = "1" }, new() { Id = "2", Status = "open", Note = "ok" }];
        public override Rec? Get(string id) => Fetch(null).FirstOrDefault(r => r.Id == id);
        [ViewToolbarButton(ConfirmationRequired = false), Button(EnabledWhen = Open, DisabledReason = "closed")]
        public void Pay() => Ran.Value!.Add("pay");
        [ViewToolbarButton(ConfirmationRequired = false), Button(EnabledWhen = Noted, DisabledReason = "closed")]
        public void Refund() => Ran.Value!.Add("refund");
        [ViewToolbarButton(ConfirmationRequired = false)] public void Touch() => Ran.Value!.Add("touch");
        [ListToolbarButton(EnabledWhen = FirstOpen, DisabledReason = "closed")] public void Bulk() => Ran.Value!.Add("bulk");
    }

    private static readonly JsonObject Spec = ReadSpec();

    private static JsonObject ReadSpec()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (!Directory.Exists(Path.Combine(dir!.FullName, "conformance", "lists-in-tabs"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir.FullName, "conformance", "lists-in-tabs", "record-gates.json")))!;
    }

    public static IEnumerable<object[]> Cases() => Spec["cases"]!.AsArray().Select(c => new object[] { (string)c!["name"]! });

    [Theory]
    [MemberData(nameof(Cases))]
    public async Task A_records_button_is_enabled_by_the_stored_record(string name)
    {
        Assert.Equal([Open, Noted, FirstOpen], Spec["enabledWhen"]!.AsObject().Select(e => (string)e.Value!));
        var c = Spec["cases"]!.AsArray().Single(x => (string)x!["name"]! == name)!;
        var (id, button, then) = ((string)c["id"]!, (string)c["button"]!, (string)c["then"]!);
        var row = new JsonObject { ["id"] = id };
        foreach (var (key, value) in c["request"]!.AsObject()) row[key] = value!.DeepClone();
        var (route, prefix, state) = (string)c["on"]! switch
        {
            "view" => ($"/gates/records/{id}", "action-on-view-", row),
            "form" => ($"/gates/records/{id}/edit", "nested-form-action-part-", row),
            _ => ("/gates/records", "action-on-row-", new JsonObject { ["crud_selected_items"] = new JsonArray(row) }),
        };
        Task Press() => new SyncHandler(new MateuRegistry(typeof(RecordGatesTests).Assembly)).HandleAsync(new RunActionRqDto
        {
            Route = route, ConsumedRoute = "/gates/records", ServerSideType = typeof(Records).FullName, ActionId = prefix + button,
            ComponentState = state.Deserialize<Dictionary<string, object?>>()!, Parameters = [],
        });
        if (then == "runs") await Press();
        else Assert.Equal((string)Spec[then]!, (await Assert.ThrowsAsync<UserFacingException>(Press)).Message);
        Assert.Equal(then == "runs" ? [button] : [], Ran.Value!);
    }

    [UI("/gates/form")]
    public class Form
    {
        [ReadOnly] public string Status { get; set; } = "closed";
        [FieldAction(nameof(Reveal))] public string Code { get; set; } = "";
        [Button(EnabledWhen = Open, DisabledReason = "closed")] public void Reveal() => Ran.Value!.Add("reveal");
        [RestAction("http://up.test/x", Proxy = true), Button(EnabledWhen = Open, DisabledReason = "closed")]
        public void Call() { }
    }

    [Theory]
    [InlineData("fieldaction-code-reveal", null)]
    [InlineData("__restfetch__", "call")]
    public async Task A_fields_own_action_and_a_proxied_one_are_checked_too(string action, string? source)
    {
        var refused = await Assert.ThrowsAsync<UserFacingException>(() => new SyncHandler(new MateuRegistry(typeof(RecordGatesTests).Assembly)).HandleAsync(new RunActionRqDto
        {
            Route = "/gates/form", ConsumedRoute = "/gates/form", ServerSideType = typeof(Form).FullName, ActionId = action, ComponentState = [],
            Parameters = source is null ? [] : new() { ["_sourceKind"] = "action", ["_sourceId"] = source },
        }));
        Assert.Equal("closed", refused.Message);
        Assert.Empty(Ran.Value!);
    }

    [UI("/gates/master")]
    public class Master : MasterDetailView
    {
        [ReadOnly] public string Status { get; set; } = "closed";
        [DetailPart] public string Note { get; set; } = "";
        protected override void Load() { }
        [Toolbar("Pay", EnabledWhen = Open, DisabledReason = "closed")] public void Pay() => Ran.Value!.Add("pay");
        [Toolbar("Reopen")] public Master Reopen()
        {
            Status = "open";
            return this;
        }
    }

    /// <summary>A page built as the hosts of lists are is a page all the same: what its user cannot edit is not the
    /// request's to say.</summary>
    [Fact]
    public async Task A_master_detail_is_a_page()
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(RecordGatesTests).Assembly));
        async Task<JsonNode> Send(string action, Dictionary<string, object?> state) => JsonSerializer.SerializeToNode(await handler.HandleAsync(new RunActionRqDto
        {
            Route = "/gates/master", ConsumedRoute = "/gates/master", ServerSideType = typeof(Master).FullName, ActionId = action, ComponentState = state, Parameters = [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        var drawn = (await Send("", []))["fragments"]![0]!["component"]!["initialData"].Deserialize<Dictionary<string, object?>>()!;
        var open = JsonSerializer.SerializeToElement("open");
        foreach (var state in new[]
                 {
                     drawn, new(drawn) { ["status"] = open }, drawn.Where(e => e.Key != "_pageSeal").Append(new("status", open)).GroupBy(e => e.Key).ToDictionary(g => g.Key, g => g.Last().Value),
                     new() { ["status"] = open },
                 })
        {
            await Assert.ThrowsAsync<UserFacingException>(() => Send("pay", state));
            Assert.Empty(Ran.Value!);
        }
        var reopened = (await Send("reopen", drawn))["fragments"]![0]!["component"]!["initialData"].Deserialize<Dictionary<string, object?>>()!;
        await Send("pay", reopened);
        Assert.Equal(["pay"], Ran.Value!);
    }
}
