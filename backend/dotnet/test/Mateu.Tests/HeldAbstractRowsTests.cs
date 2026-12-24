using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;
using Xunit.Abstractions;

namespace Mateu.Tests;

public interface IArPart { string Name { get; set; } }
public class ArBolt : IArPart { public string Name { get; set; } = ""; public int Size { get; set; } }
public class ArNut : IArPart { public string Name { get; set; } = ""; public string Thread { get; set; } = ""; }
public abstract class ArStep { public string Name { get; set; } = ""; }
public class ArCut : ArStep;
public class ArWeld : ArStep;

public class ArRecord
{
    [Id] public string Id { get; set; } = "r1";
    public string Title { get; set; } = "old";
    public List<IArPart> Mixed { get; set; } = [new ArBolt { Name = "b" }, new ArNut { Name = "n" }];
    public List<IArPart> Empty { get; set; } = [];
    public List<ArStep> Steps { get; set; } = [new ArCut { Name = "c" }, new ArWeld { Name = "w" }];
    public List<IArPart> Single { get; set; } = [new ArBolt { Name = "b" }];
}

[UI("ar-records"), Title("Records")]
public class ArRecords : Crud<ArRecord>
{
    public static ArRecord Stored = new();
    public override IEnumerable<ArRecord> Fetch(string? search) => [Stored];
    public override ArRecord? Get(string id) => Stored;
    public override void Save(ArRecord entity) => Stored = entity;
}

/// <summary>A new row in a list that says of no class that can be made: refused with a message, never dropped.</summary>
[Collection(ProcessWideStateCollection.Name)]
public class HeldAbstractRowsTests(ITestOutputHelper output)
{
    private (string Stored, string Said) Save(string field, string sent)
    {
        ArRecords.Stored = new ArRecord();
        string said;
        try
        {
            said = JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(typeof(ArRecords).Assembly), identity: () => new Identity(Roles: ["staff"]))
                .Handle(new RunActionRqDto
                {
                    Route = "ar-records/r1", ConsumedRoute = "_empty", ServerSideType = typeof(ArRecords).FullName, ActionId = "save", InitiatorComponentId = "x",
                    ComponentState = new() { ["id"] = "r1", ["title"] = "new", [field] = JsonSerializer.Deserialize<object>(sent) },
                }));
        }
        catch (Exception e) { said = $"{e.GetType().Name}: {e.Message}"; }
        var s = ArRecords.Stored;
        IEnumerable<string> rows = field switch
        {
            "mixed" => s.Mixed.Select(r => $"{r.GetType().Name}:{r.Name}"),
            "empty" => s.Empty.Select(r => $"{r.GetType().Name}:{r.Name}"),
            "single" => s.Single.Select(r => $"{r.GetType().Name}:{r.Name}"),
            _ => s.Steps.Select(r => $"{r.GetType().Name}:{r.Name}"),
        };
        var stored = s.Title + " | " + string.Join(" ", rows);
        output.WriteLine($"AR {field} {sent} -> {stored} || {said[..Math.Min(200, said.Length)]}");
        return (stored, said);
    }

    [Theory]
    [InlineData("mixed", """[{"name":"b"},{"name":"n"},{"name":"x"}]""")]
    [InlineData("empty", """[{"name":"x"}]""")]
    [InlineData("steps", """[{"name":"c"},{"name":"w"},{"name":"x"}]""")]
    public void A_new_row_nobody_can_make_is_refused_and_nothing_is_saved(string field, string sent)
    {
        var (stored, said) = Save(field, sent);
        Assert.StartsWith("old | ", stored);
        Assert.Contains("Nothing was saved", said);
    }

    [Fact]
    public void A_list_whose_rows_are_all_of_one_class_still_takes_a_new_one()
        => Assert.Equal("new | ArBolt:b ArBolt:x", Save("single", """[{"name":"b"},{"name":"x"}]""").Stored);

    [Fact]
    public void Editing_the_rows_there_still_works()
        => Assert.Equal("new | ArBolt:b2 ArNut:n", Save("mixed", """[{"name":"b2"},{"name":"n"}]""").Stored);
}
