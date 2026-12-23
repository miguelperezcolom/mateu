using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests.RecordRouteUnderMenu;

/// <summary>A RECORD route an author registered under a menu entry's route (Java's
/// RecordRouteUnderMenuEntrySyncTest): the «Runs» entry opens the runs list, and
/// <c>rr-ops/runs/:id</c> — an IRouteEntrySupplier's, absolute, so it names the mount — is one run's
/// page. The content load names the APP by type (Redwood does): the menu must not answer the list
/// for <c>runs/r-7</c>; the entry's own route still opens the list.</summary>
public class RecordRouteUnderMenuTests
{
    private readonly SyncHandler _handler = new(new MateuRegistry(typeof(RecordRouteUnderMenuTests).Assembly));

    // a record link names the APP; a menu entry's own load names the entry's type (the menu wire's)
    private string Content(string route, Type? type = null) =>
        JsonSerializer.Serialize(_handler.Handle(new RunActionRqDto
        {
            Route = "/rr-ops" + route, ConsumedRoute = "/rr-ops", ServerSideType = (type ?? typeof(RrOps)).FullName, ActionId = "",
            InitiatorComponentId = "ux_root", ComponentState = [], Parameters = [],
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web));

    [Fact]
    public void An_authored_record_route_under_a_menu_entry_opens_the_record()
    {
        var wire = Content("/runs/r-7");
        Assert.Contains("The run", wire);
        Assert.Contains("r-7", wire);
        Assert.DoesNotContain("All the runs", wire);
    }

    [Fact]
    public void The_menu_entry_itself_still_opens_its_page()
    {
        var wire = Content("/runs", typeof(RrRunList));
        Assert.Contains("All the runs", wire);
        Assert.DoesNotContain("The run", wire);
    }

    [Fact]
    public void A_menu_entry_with_no_authored_route_under_it_is_untouched() =>
        Assert.Contains("Every schedule", Content("/schedules", typeof(RrSchedules)));
}

[UI("rr-ops"), App("Ops")]
public class RrOps
{
    [MenuItem("Runs")] public RrRunList Runs() => new();
    [MenuItem("Schedules")] public RrSchedules Schedules() => new();
}

[UI("rr-ops/runs")]
public class RrRunList { public string Heading { get; set; } = "All the runs"; }

[UI("rr-ops/schedules")]
public class RrSchedules { public string Heading { get; set; } = "Every schedule"; }

public class RrRunPage
{
    public string Id { get; set; } = "";
    public string Heading { get; set; } = "The run";
}

public class RrRoutes : IRouteEntrySupplier
{
    IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() =>
        [RouteEntry.Of("rr-ops/runs/:id", typeof(RrRunPage).FullName!)];
}
