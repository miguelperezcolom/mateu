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

    [Theory]
    [InlineData("new")]
    [InlineData("edit")]
    [InlineData("r%2F7")]
    [InlineData("unknown")]
    public void An_id_that_reads_like_something_else_is_still_the_records(string id)
    {
        var wire = Content("/runs/" + id);
        Assert.Contains("The run\"", wire);
        Assert.DoesNotContain("All the runs", wire);
    }

    [Fact]
    public void A_longer_path_is_not_the_records() => Assert.DoesNotContain("The run\"", Content("/runs/r-7/lines"));

    [Fact]
    public void An_entry_whose_route_starts_the_same_keeps_its_page()
    {
        Assert.Contains("The archive", Content("/runs-archive", typeof(RrArchive)));
        Assert.DoesNotContain("The run\"", Content("/runs-archive/r-7"));
    }

    [Fact]
    public void A_record_page_the_caller_may_not_see_stays_closed()
    {
        string wire;
        try { wire = Content("/schedules/s-1"); }
        catch (Exception e) when (e is not Xunit.Sdk.XunitException) { return; } // refused outright
        Assert.DoesNotContain("The secret", wire);
    }

    // the app itself has a role: naming it with a record route does not skip that role
    private static string ClosedApp(Identity? identity) =>
        JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(typeof(RecordRouteUnderMenuTests).Assembly), null, () => identity)
            .Handle(new RunActionRqDto
            {
                Route = "/rr-closed/runs/r-7", ConsumedRoute = "/rr-closed", ServerSideType = typeof(RrClosed).FullName, ActionId = "",
                InitiatorComponentId = "ux_root", ComponentState = [], Parameters = [],
            }), new JsonSerializerOptions(JsonSerializerDefaults.Web));

    [Fact]
    public void The_role_of_the_app_still_refuses_a_record_route_that_names_it()
    {
        Assert.Throws<MateuForbiddenException>(() => ClosedApp(null));
        Assert.Throws<MateuForbiddenException>(() => ClosedApp(new Identity(Roles: ["staff"])));
        Assert.Contains("The run\"", ClosedApp(new Identity(Roles: ["boss"])));
    }
}

[UI("rr-closed"), App("Closed"), EyesOnly(Roles = ["boss"])]
public class RrClosed
{
    [MenuItem("Runs")] public RrRunList Runs() => new();
}

[UI("rr-ops"), App("Ops")]
public class RrOps
{
    [MenuItem("Runs")] public RrRunList Runs() => new();
    [MenuItem("Schedules")] public RrSchedules Schedules() => new();
    [MenuItem("Archive")] public RrArchive Archive() => new();
}

[UI("rr-ops/runs-archive")]
public class RrArchive { public string Heading { get; set; } = "The archive"; }

[EyesOnly(Roles = ["ops-admin"])]
public class RrSecretPage
{
    public string Id { get; set; } = "";
    public string Heading { get; set; } = "The secret";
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
        [RouteEntry.Of("rr-ops/runs/:id", typeof(RrRunPage).FullName!),
         RouteEntry.Of("rr-closed/runs/:id", typeof(RrRunPage).FullName!),
         RouteEntry.Of("rr-ops/schedules/:id", typeof(RrSecretPage).FullName!)];
}
