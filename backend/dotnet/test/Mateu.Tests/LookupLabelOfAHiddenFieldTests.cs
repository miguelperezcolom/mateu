using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class HiddenLookupMember
{
    public string Name { get; set; } = "";
    [Lookup] public string TeamId { get; set; } = "";
    [Lookup, EyesOnly(Roles = ["boss"])] public string BossId { get; set; } = "";
}

[UI("hidden-lookup")]
public class HiddenLookupMembers : IListing<HiddenLookupMember>, ILookupLabelSupplier
{
    public ListingData<HiddenLookupMember> Search(SearchRequest request) =>
        ListingData.From(new List<HiddenLookupMember> { new() { Name = "Ana", TeamId = "t-2", BossId = "b-1" } });

    public string? Label(string fieldName, object id) => Equals(id, "t-2") ? "Billing" : "Secret Boss";
}

/// <summary>The label of a [Lookup] property travels only with one the caller may read (Java's
/// LookupLabelOfAHiddenFieldSyncTest).</summary>
public class LookupLabelOfAHiddenFieldTests
{
    [Fact]
    public void A_hidden_lookup_sends_neither_its_id_nor_its_label()
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(HiddenLookupMembers).Assembly));
        var rows = JsonSerializer.Serialize(handler.Handle(new RunActionRqDto
        {
            Route = "hidden-lookup", ServerSideType = typeof(HiddenLookupMembers).FullName, ActionId = "search",
        }));
        Assert.Contains("Billing", rows);
        Assert.DoesNotContain("b-1", rows);
        Assert.DoesNotContain("Secret Boss", rows);
    }
}
