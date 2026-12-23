using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class AoValue
{
    public string? Id { get; set; }
    public string? Name { get; set; }
    public string? City { get; set; }
    [ReadOnly] public string? Code { get; set; } = "new";
}

public class AoValueKept : AoValue
{
    [EyesOnly(Roles = ["boss"])] public string? Credit { get; set; } = "none";
}

public class AoRecord
{
    [Id] public string? Id { get; set; }
    public string? Name { get; set; }
    public string? City { get; set; }
    [ReadOnly] public string? Code { get; set; } = "new";
}

public class AoRecordKept : AoRecord
{
    [EyesOnly(Roles = ["boss"])] public string? Credit { get; set; } = "none";
}

public class AoRow : IOptionsSupplier
{
    // what the list of a field offers: none of it is ever taken for what was sent, whatever its id
    internal static readonly IReadOnlyList<Option> Offered = [new("", "Zed"), new("1", "Zed"), new("2", "Zed")];
    public IReadOnlyList<Option> Options(string fieldName) => Offered;
    public string? Id { get; set; }
    public AoValue? Value { get; set; }
    public AoValueKept? ValueKept { get; set; }
    [Lookup] public AoValue? Chosen { get; set; }
    [Lookup] public AoValueKept? ChosenKept { get; set; }
    public AoRecord? Record { get; set; }
    public AoRecordKept? RecordKept { get; set; }
    public AoNumber? Number { get; set; }
    public AoText? Text { get; set; }

    internal static T Filled<T>(T row, string id) where T : AoRow
    {
        row.Id = id;
        row.Number = new() { Id = 1, Credit = "hush" };
        row.Text = new() { Id = "1", Credit = "hush" };
        if (id == "2") return row;
        var own = id == "1" ? "1" : null;
        row.Value = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1" };
        row.ValueKept = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1", Credit = "hush" };
        row.Chosen = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1" };
        row.ChosenKept = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1", Credit = "hush" };
        row.Record = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1" };
        row.RecordKept = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1", Credit = "hush" };
        return row;
    }
}

public class AoOrder : AoRow
{
    public List<AoRow> Rows { get; set; } = [];
}

[UI("ao-orders")]
public class AoOrders : Crud<AoOrder>, IOptionsSupplier
{
    public IReadOnlyList<Option> Options(string fieldName) => AoRow.Offered;
    internal static readonly AsyncLocal<List<AoOrder>> Saved = new();
    public override IEnumerable<AoOrder> Fetch(string? search) => [Get("1")!];
    public override AoOrder? Get(string id) => AoRow.Filled(new AoOrder { Rows = [.. new[] { "1", "2", "3" }.Select(one => AoRow.Filled(new AoRow(), one))] }, id);
    public override void Save(AoOrder entity)
    {
        entity.Id ??= "9";
        Saved.Value!.Add(entity);
    }
    public override void Delete(string id) { }
}

public class AoNumber
{
    public int? Id { get; set; }
    public string? Name { get; set; }
    [EyesOnly(Roles = ["boss"])] public string? Credit { get; set; } = "none";
}

public class AoText
{
    public string? Id { get; set; }
    public string? Name { get; set; }
    [EyesOnly(Roles = ["boss"])] public string? Credit { get; set; } = "none";
}

[UI("ao-page")]
public class AoPage : AoRow
{
    internal static readonly AsyncLocal<List<AoPage>> Kept = new();
    public AoPage() => Filled(this, "1");
    [Button] public void Keep() => Kept.Value!.Add(this);
}

/// <summary>Each way a save can speak of the ONE object a field holds stores what conformance/client/another-object.json
/// says. The table is the same for .NET, Python and TypeScript.</summary>
public class AnotherObjectTests
{
    private static string Said(object? one)
    {
        if (one is null) return "none";
        string? Of(string name) => (string?)one.GetType().GetProperty(name)?.GetValue(one);
        var id = Of("Id") is "0" ? "" : Of("Id") ?? ""; // 0 says no id
        if (id + Of("Name") + Of("City") == "") return "none";
        return string.Join("/", new[] { id, Of("Name") ?? "", Of("City") ?? "", Of("Code") }.Concat(Of("Credit") is { } credit ? [credit] : []));
    }

    private static JsonElement[] Cases()
    {
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(folder!.FullName, "conformance", "client", "another-object.json"))) folder = folder.Parent;
        return [.. JsonDocument.Parse(File.ReadAllText(Path.Combine(folder.FullName, "conformance", "client", "another-object.json"))).RootElement.GetProperty("cases").EnumerateArray()];
    }

    private static readonly Dictionary<string, SyncHandler> Handlers = new[] { "staff", "boss" }.ToDictionary(role => role,
        role => new SyncHandler(new MateuRegistry(typeof(AoOrders).Assembly), identity: () => new Identity(Roles: [role])));

    private static string Saved(string role, JsonElement one, bool inRow = false)
    {
        var (field, mode, sent) = (one[0].GetString()!, one[1].GetString()!, one[2]);
        var state = one[3].EnumerateObject().ToDictionary(x => $"{field}-{x.Name}", x => (object?)x.Value);
        if (sent.ValueKind != JsonValueKind.String || sent.GetString() != "(absent)") state[field] = sent;
        var id = mode switch { "create" => null, "edit" => "1", "edit none" => "2", _ => "3" };
        if (inRow)
        {
            if (id is not null) state["id"] = id;
            state = new() { ["rows"] = JsonSerializer.SerializeToElement(new[] { state }) };
        }
        if (mode == "page") return Act(role, state) is { } page ? Said(typeof(AoRow).GetProperty(char.ToUpperInvariant(field[0]) + field[1..])!.GetValue(page)) : "not called";
        AoOrders.Saved.Value = [];
        try
        {
            Handlers[role].Handle(new RunActionRqDto
            {
                Route = inRow ? "ao-orders/1/edit" : id is null ? "ao-orders/new" : $"ao-orders/{id}/edit",
                ConsumedRoute = "ao-orders", ActionId = "save", ServerSideType = typeof(AoOrders).FullName, ComponentState = state,
            });
            return AoOrders.Saved.Value.Count == 0 ? "not saved"
                : Said(typeof(AoRow).GetProperty(char.ToUpperInvariant(field[0]) + field[1..])!.GetValue(inRow ? AoOrders.Saved.Value[0].Rows[0] : AoOrders.Saved.Value[0]));
        }
        catch (UserFacingException) { return AoOrders.Saved.Value.Count == 0 ? "refused" : "refused and saved"; }
    }

    private static AoPage? Act(string role, Dictionary<string, object?> state)
    {
        AoPage.Kept.Value = [];
        Handlers[role].Handle(new RunActionRqDto
        {
            Route = "ao-page", ConsumedRoute = "ao-page", ActionId = "keep", ServerSideType = typeof(AoPage).FullName, ComponentState = state,
        });
        return AoPage.Kept.Value.SingleOrDefault();
    }

    private static AoOrder Edit(Dictionary<string, object?> state)
    {
        AoOrders.Saved.Value = [];
        Handlers["staff"].Handle(new RunActionRqDto
        {
            Route = "ao-orders/1/edit", ConsumedRoute = "ao-orders", ActionId = "save", ServerSideType = typeof(AoOrders).FullName, ComponentState = state,
        });
        return AoOrders.Saved.Value.Single();
    }

    [Theory, InlineData("\"1\"", "1", true), InlineData("1", "1", true), InlineData("\"01\"", "01", false), InlineData("\"1.0\"", "1.0", false),
     InlineData("1.0", "1.0", false), InlineData("\" 1\"", " 1", false)]
    public void A_row_is_known_by_its_id_as_its_type_says(string id, string stored, bool known)
    {
        var row = Edit(new() { ["rows"] = JsonDocument.Parse($"[{{\"id\":{id}}}]").RootElement }).Rows[0];
        Assert.Equal((stored, known ? "1/Ana/Palma/c1/hush" : "none"), (row.Id, Said(row.ValueKept)));
    }

    [Theory]
    [InlineData("number", "1", "1", "hush")]
    [InlineData("number", "\"1\"", "1", "hush")]
    [InlineData("number", "\" 1\"", "1", "hush")]
    [InlineData("number", "\"1 \"", "1", "hush")]
    [InlineData("number", "\"01\"", "1", "hush")]
    [InlineData("number", "1.0", "1", "hush")]
    [InlineData("number", "\"1.0\"", "1", "hush")]
    [InlineData("number", "\"\"", "1", "hush")]
    [InlineData("number", "null", "1", "hush")]
    [InlineData("number", "\"0\"", "1", "hush")]
    [InlineData("number", "2", "2", "none")]
    [InlineData("number", "\" 2\"", "2", "none")]
    [InlineData("number", "\"one\"", null, "none")]
    [InlineData("text", "\"1\"", "1", "hush")]
    [InlineData("text", "1", "1", "hush")]
    [InlineData("text", "\"\"", "1", "hush")]
    [InlineData("text", "null", "1", "hush")]
    [InlineData("text", "\"0\"", "1", "hush")]
    [InlineData("text", "\"2\"", "2", "none")]
    [InlineData("text", "\"01\"", "01", "none")]
    [InlineData("text", "\"1.0\"", "1.0", "none")]
    [InlineData("text", "1.0", "1.0", "none")]
    [InlineData("text", "\" 1\"", " 1", "none")]
    [InlineData("text", "\"one\"", "one", "none")]
    public void An_id_is_compared_once_it_is_of_its_property_s_type(string field, string id, string? stored, string credit)
    {
        var (sent, name) = (JsonDocument.Parse(id).RootElement, JsonDocument.Parse("\"Eve\"").RootElement);
        foreach (var state in new Dictionary<string, object?>[]
                 {
                     new() { [field] = JsonSerializer.SerializeToElement(new { id = sent, name }) },
                     new() { [field + "-id"] = sent, [field + "-name"] = name },
                 })
        {
            var page = Act("staff", state)!;
            var one = field == "number" ? (page.Number!.Id?.ToString(), page.Number.Name, page.Number.Credit) : (page.Text!.Id, page.Text.Name, page.Text.Credit);
            Assert.Equal(("Eve", credit), (one.Name, one.Credit));
            if (stored is not null) Assert.Equal(stored, one.Item1);
            else Assert.NotEqual("1", one.Item1);
            if (credit == "none") // another one, and the one there keeps something from the caller
            {
                Assert.Throws<UserFacingException>(() => Edit(state));
                Assert.Empty(AoOrders.Saved.Value!);
                continue;
            }
            var order = Edit(state);
            Assert.Equal(field == "number" ? (order.Number!.Id?.ToString(), order.Number.Name, order.Number.Credit) : (order.Text!.Id, order.Text.Name, order.Text.Credit),
                (stored, "Eve", credit));
        }
    }

    private static string Text(string role, JsonElement one, string stored) =>
        $"{role} {one[0]} {one[1]} {one[2].GetRawText()} beside {one[3].GetRawText()}: {stored}";

    [Fact]
    public void A_save_stores_what_the_table_says_of_the_object_of_a_field()
    {
        var cases = Cases();
        var wrong = (from one in cases from at in new[] { (Role: "staff", Expected: one[4].GetString()), (Role: "boss", Expected: one[5].GetString()) }
            let stored = Saved(at.Role, one) where stored != at.Expected select $"{Text(at.Role, one, stored)}, not {at.Expected}").ToList();
        Assert.True(cases.Length > 1000);
        Assert.True(wrong.Count == 0, $"{wrong.Count} wrong\n" + string.Join("\n", wrong));
    }

    // a row stores less than a form does (known issues), so only what it must not do is asked
    [Fact]
    public void An_object_of_a_row_never_gets_what_another_one_keeps()
    {
        var wrong = new List<string>();
        var changed = new Dictionary<string, int> { ["staff"] = 0, ["boss"] = 0 };
        foreach (var one in Cases().Where(one => one[1].GetString() != "page"))
            foreach (var role in new[] { "staff", "boss" })
            {
                var stored = Saved(role, one, inRow: true);
                var parts = stored.Contains('/') ? stored.Split('/') : ["", "", "", ""];
                var credit = parts.ElementAtOrDefault(4);
                if (stored.Contains("Bo") || stored.Contains("Eve")) changed[role]++;
                if (stored.Contains("saved") || (one[1].GetString() == "edit" && parts[0] == "1" && parts[3] == "x") || (role == "staff" && (credit == "x" || (credit == "hush" && parts[0] is not ("" or "1")))))
                    wrong.Add(Text(role, one, stored));
            }
        Assert.True(wrong.Count == 0, $"{wrong.Count} wrong\n" + string.Join("\n", wrong));
        Assert.True(changed.Values.Min() > 500, string.Join(", ", changed));
    }
}
