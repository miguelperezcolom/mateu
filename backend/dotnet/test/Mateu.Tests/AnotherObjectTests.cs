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

public class AoOrder
{
    public string? Id { get; set; }
    public AoValue? Value { get; set; }
    public AoValueKept? ValueKept { get; set; }
    [Lookup] public AoValue? Chosen { get; set; }
    [Lookup] public AoValueKept? ChosenKept { get; set; }
    public AoRecord? Record { get; set; }
    public AoRecordKept? RecordKept { get; set; }
}

[UI("ao-orders")]
public class AoOrders : Crud<AoOrder>
{
    internal static readonly AsyncLocal<List<AoOrder>> Saved = new();
    public override IEnumerable<AoOrder> Fetch(string? search) => [Get("1")!];
    public override AoOrder? Get(string id)
    {
        if (id == "2") return new() { Id = id };
        var own = id == "1" ? "1" : null;
        return new()
        {
            Id = id,
            Value = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1" },
            ValueKept = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1", Credit = "hush" },
            Chosen = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1" },
            ChosenKept = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1", Credit = "hush" },
            Record = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1" },
            RecordKept = new() { Id = own, Name = "Ana", City = "Palma", Code = "c1", Credit = "hush" },
        };
    }
    public override void Save(AoOrder entity)
    {
        entity.Id ??= "9";
        Saved.Value!.Add(entity);
    }
    public override void Delete(string id) { }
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

    [Fact]
    public void A_save_stores_what_the_table_says_of_the_object_of_a_field()
    {
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(folder!.FullName, "conformance", "client", "another-object.json"))) folder = folder.Parent;
        var cases = JsonDocument.Parse(File.ReadAllText(Path.Combine(folder.FullName, "conformance", "client", "another-object.json"))).RootElement.GetProperty("cases");
        var handler = new SyncHandler(new MateuRegistry(typeof(AoOrders).Assembly));
        var wrong = new List<string>();
        foreach (var one in cases.EnumerateArray())
        {
            var (field, mode, sent, expected) = (one[0].GetString()!, one[1].GetString()!, one[2], one[4].GetString()!);
            var state = one[3].EnumerateObject().ToDictionary(x => $"{field}-{x.Name}", x => (object?)x.Value);
            if (sent.ValueKind != JsonValueKind.String || sent.GetString() != "(absent)") state[field] = sent;
            AoOrders.Saved.Value = [];
            string stored;
            try
            {
                handler.Handle(new RunActionRqDto
                {
                    Route = mode switch { "create" => "ao-orders/new", "edit" => "ao-orders/1/edit", "edit none" => "ao-orders/2/edit", _ => "ao-orders/3/edit" },
                    ConsumedRoute = "ao-orders", ActionId = "save", ServerSideType = typeof(AoOrders).FullName, ComponentState = state,
                });
                stored = AoOrders.Saved.Value.Count == 0 ? "not saved"
                    : Said(typeof(AoOrder).GetProperty(char.ToUpperInvariant(field[0]) + field[1..])!.GetValue(AoOrders.Saved.Value[0]));
            }
            catch (UserFacingException) { stored = AoOrders.Saved.Value.Count == 0 ? "refused" : "refused and saved"; }
            if (stored != expected) wrong.Add($"{field} {mode} {sent.GetRawText()} beside {one[3].GetRawText()}: {stored}, not {expected}");
        }
        Assert.True(cases.GetArrayLength() > 1000);
        Assert.True(wrong.Count == 0, $"{wrong.Count} wrong\n" + string.Join("\n", wrong));
    }
}
