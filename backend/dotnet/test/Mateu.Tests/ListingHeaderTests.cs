using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

// A navigable listing keeps the groups of a hand-written search, as a plain one does.

public class TodayGuest
{
    public string Id { get; set; } = "";
    [GroupBy] public string Movement { get; set; } = "";
}

[UI("today-guests"), Title("Today")]
public class TodayGuests : IListing<TodayGuest>, INavigable<TodayGuest, string>
{
    public ListingData<TodayGuest> Search(SearchRequest request) => ListingData.From(new List<TodayGuest>
    {
        new() { Id = "1", Movement = "Arrivals" },
        new() { Id = "2", Movement = "Arrivals" },
        new() { Id = "3", Movement = "Departures" },
    });

    public TodayGuest View(string id) => new() { Id = id };
}

public class ListingHeaderTests
{
    [Fact]
    public void A_navigable_listing_counts_its_groups()
    {
        var increment = new SyncHandler(new MateuRegistry(typeof(TodayGuests).Assembly)).Handle(new RunActionRqDto
        {
            Route = "today-guests", ActionId = "search", ServerSideType = typeof(TodayGuests).FullName,
        });

        var crud = (Dictionary<string, object?>)((Dictionary<string, object?>)increment.Fragments[0].Data!)["crud"]!;
        var groups = (List<Dictionary<string, object?>>)crud["groups"]!;

        Assert.Equal(["Arrivals", "Departures"], groups.Select(g => g["value"]!.ToString()));
        Assert.Equal(["2", "1"], groups.Select(g => g["count"]!.ToString()));
    }
}
