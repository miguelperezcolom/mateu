using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("cleared-fields")]
public class ClearedFieldsForm
{
    public int Nights { get; set; } = 3;
    public int? Rooms { get; set; } = 2;
    public DateOnly? Departure { get; set; } = new(2026, 8, 19);
    public string Note { get; set; } = "kept";

    [Button] public Message Echo() => new($"nights={Nights} rooms={Rooms} departure={Departure} note=[{Note}]");
}

public class ClearedStay
{
    public string Id { get; set; } = "1";
    public int? Rooms { get; set; } = 2;
    public int Nights { get; set; } = 3;
    public string Note { get; set; } = "";
}

[UI("cleared-stays")]
public class ClearedStays : Crud<ClearedStay>
{
    public static ClearedStay? Saved;
    public override IEnumerable<ClearedStay> Fetch(string? search) => [new()];
    public override void Save(ClearedStay entity) => Saved = entity;
}

/// <summary>Java's ClearedFieldsHydrationTest in the port: a cleared input clears the property —
/// keeping the initializer made the screen (empty) and the server (the old value) disagree.</summary>
public class ClearedFieldsTests
{
    [Fact]
    public void A_cleared_input_clears_the_property()
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(ClearedFieldsForm).Assembly));
        var inc = handler.Handle(new RunActionRqDto
        {
            Route = "cleared-fields",
            ActionId = "echo",
            ServerSideType = typeof(ClearedFieldsForm).FullName,
            ComponentState = new()
            {
                ["nights"] = JsonSerializer.SerializeToElement<object?>(null),
                ["rooms"] = JsonSerializer.SerializeToElement(""),
                ["departure"] = JsonSerializer.SerializeToElement(""),
                ["note"] = JsonSerializer.SerializeToElement(""),
            },
        });
        Assert.Equal("nights=0 rooms= departure= note=[]", inc.Messages.Single().Text);
    }

    /// <summary>What a cleared number commits, as it arrives: a null reference, not a JSON element.</summary>
    [Fact]
    public void A_null_clears_the_property_too()
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(ClearedFieldsForm).Assembly));
        var rq = JsonSerializer.Deserialize<RunActionRqDto>($$"""
            {"route":"cleared-fields","actionId":"echo","serverSideType":"{{typeof(ClearedFieldsForm).FullName}}",
             "componentState":{"nights":null,"rooms":null,"departure":null} }
            """, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        Assert.Equal("nights=0 rooms= departure= note=[kept]", handler.Handle(rq).Messages.Single().Text);
    }

    [Fact]
    public void A_null_clears_a_stored_record_s_number()
    {
        ClearedStays.Saved = null;
        var rq = JsonSerializer.Deserialize<RunActionRqDto>($$"""
            {"route":"cleared-stays/1/edit","actionId":"save","serverSideType":"{{typeof(ClearedStays).FullName}}",
             "componentState":{"rooms":null,"nights":null,"note":"new"} }
            """, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        new SyncHandler(new MateuRegistry(typeof(ClearedStays).Assembly)).Handle(rq);
        Assert.Equal((null, 0, "new"), (ClearedStays.Saved!.Rooms, ClearedStays.Saved.Nights, ClearedStays.Saved.Note));
    }
}
