using System.Collections.ObjectModel;
using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;
using Xunit.Abstractions;

namespace Mateu.Tests;

public class HeRow
{
    public string Name { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string Kept { get; set; } = "default";
}

public class HeOwnList : List<HeRow>;

/// <summary>A collection with no way in for its rows: nothing here can build one.</summary>
public class HeSealedRows : IEnumerable<HeRow>
{
    private readonly List<HeRow> rows = [new() { Name = "a", Kept = "K-a" }];
    public IEnumerator<HeRow> GetEnumerator() => rows.GetEnumerator();
    System.Collections.IEnumerator System.Collections.IEnumerable.GetEnumerator() => GetEnumerator();
}

public class HeStrict
{
    public HeStrict(string name) => Name = name.Trim();
    public string Name { get; set; }
    [EyesOnly(Roles = ["boss"])] public string? Kept { get; set; }
}

public class HeParts
{
    public string Name { get; set; } = "";
    public Dictionary<string, HeRow> Parts { get; set; } = [];
}

public class HeRecord
{
    [Id] public string Id { get; set; } = "r1";
    public string Title { get; set; } = "old";
    public HeOwnList Own { get; set; } = [new() { Name = "a", Kept = "K-a" }, new() { Name = "b", Kept = "K-b" }];
    public HeRow[] Many { get; set; } = [new() { Name = "a", Kept = "K-a" }, new() { Name = "b", Kept = "K-b" }];
    public Queue<HeRow> Line { get; set; } = new([new() { Name = "a", Kept = "K-a" }]);
    public ReadOnlyDictionary<string, HeRow> Fixed { get; set; } = new(new Dictionary<string, HeRow> { ["x"] = new() { Name = "a", Kept = "K-a" } });
    public List<HeStrict> Strict { get; set; } = [new("a") { Kept = "K-a" }];
    public List<HeParts> Mapped { get; set; } =
        [new() { Name = "a", Parts = new() { ["x"] = new() { Name = "p", Kept = "K-a" } } }, new() { Name = "b", Parts = new() { ["x"] = new() { Name = "p", Kept = "K-b" } } }];
    public HeSealedRows Sealed { get; set; } = new();
}

[UI("he-records"), Title("Records")]
public class HeRecords : Crud<HeRecord>
{
    public static HeRecord Stored = new();
    public override IEnumerable<HeRecord> Fetch(string? search) => [Stored];
    public override HeRecord? Get(string id) => Stored;
    public override void Save(HeRecord entity) => Stored = entity;
}

public class HeFails
{
    public object Broken => throw new InvalidOperationException("not now");
    public object? Inside { get; set; }
    public override string ToString() => "SAID";
}

/// <summary>Saving what holds something kept from the caller, in the shapes that are not a plain list or object.</summary>
[Collection(ProcessWideStateCollection.Name)]
public class HeldObjectEdgesTests(ITestOutputHelper output)
{
    private string Said = "";

    /// <summary>What is stored after staff saves, as text; or what they are told.</summary>
    private string Save(string field, string sent)
    {
        HeRecords.Stored = new HeRecord();
        string said;
        try
        {
            said = JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(typeof(HeRecords).Assembly), identity: () => new Identity(Roles: ["staff"]))
                .Handle(new RunActionRqDto
                {
                    Route = "he-records/r1", ConsumedRoute = "_empty", ServerSideType = typeof(HeRecords).FullName, ActionId = "save", InitiatorComponentId = "x",
                    ComponentState = new() { ["id"] = "r1", ["title"] = "new", [field] = JsonSerializer.Deserialize<object>(sent) },
                }));
        }
        catch (Exception e) { said = $"{e.GetType().Name}: {e.Message}"; }
        var s = HeRecords.Stored;
        static string Row(HeRow r) => $"{r.Name}={r.Kept}";
        var stored = s.Title + " | " + field switch
        {
            "own" => string.Join(" ", s.Own.Select(Row)),
            "many" => string.Join(" ", s.Many.Select(Row)),
            "line" => string.Join(" ", s.Line.Select(Row)),
            "fixed" => string.Join(" ", s.Fixed.Select(e => $"{e.Key}:{Row(e.Value)}")),
            "sealed" => string.Join(" ", s.Sealed.Select(Row)),
            "strict" => string.Join(" ", s.Strict.Select(r => $"{r.Name}={r.Kept ?? "none"}")),
            _ => string.Join(" ", s.Mapped.Select(r => $"{r.Name}:{string.Join(",", r.Parts.Select(p => $"{p.Key}:{Row(p.Value)}"))}")),
        };
        output.WriteLine($"HE {field} {sent} -> {stored} || {said[..Math.Min(170, said.Length)]}");
        Said = said;
        return stored;
    }

    [Theory]
    // a collection of a class of its own: each row keeps what is kept from the caller, and a new one starts with its default
    [InlineData("own", """[{"name":"a2"},{"name":"b"}]""", "new | a2=K-a b=K-b")]
    [InlineData("own", """[{"name":"a","kept":"SENT"},{"name":"b"}]""", "new | a=K-a b=K-b")]
    [InlineData("own", """[{"name":"a"},{"name":"b"},{"name":"c","kept":"SENT"}]""", "new | a=K-a b=K-b c=default")]
    [InlineData("many", """[{"name":"a2","kept":"SENT"},{"name":"b"},{"name":"c","kept":"SENT"}]""", "new | a2=K-a b=K-b c=default")]
    // one that takes its rows in its constructor: the change is saved, and what is kept from the caller stays
    [InlineData("line", """[{"name":"a2","kept":"SENT"}]""", "new | a2=K-a")]
    [InlineData("fixed", """{"x":{"name":"a2","kept":"SENT"}}""", "new | x:a2=K-a")]
    // a class whose constructor does not take nothing for an answer
    [InlineData("strict", """[{"name":"a"},{"name":"c","kept":"SENT"}]""", "new | a=K-a c=none")]
    // the row that is left can't be told by what its map keeps: nothing is saved
    [InlineData("mapped", """[{"name":"z","parts":{"x":{"name":"p"}}}]""", "old | a:x:p=K-a b:x:p=K-b")]
    public void What_is_kept_from_the_caller_stays_with_its_row(string field, string sent, string stored) => Assert.Equal(stored, Save(field, sent));

    /// <summary>One that can't be built at all is refused with a message, and nothing of the record is saved.</summary>
    [Fact]
    public void A_collection_that_cannot_be_rebuilt_is_refused_and_nothing_is_saved()
    {
        Assert.Equal("old | a=K-a", Save("sealed", """[{"name":"a2","kept":"SENT"}]"""));
        Assert.Contains("Nothing was saved", Said);
        Assert.Contains("Sealed", Said);
    }

#if !V331
    /// <summary>A property that cannot be worked out hides nothing, and does not cover what the others hide.</summary>
    [Fact]
    public void What_cannot_be_worked_out_says_nothing_and_the_rest_still_counts()
    {
        Assert.False(SyncHandler.Hides(new HeFails()));
        Assert.Equal("SAID", SyncHandler.Said(new HeFails()));
    }
#endif
}
