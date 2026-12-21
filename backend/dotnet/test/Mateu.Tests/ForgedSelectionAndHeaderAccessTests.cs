using System.Reflection;
using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("header-acl")]
public class HeaderAclAccount
{
    public string Name { get; set; } = "Ana";
    [Kpi("Visits")] public string Visits { get; set; } = "12";
    [EyesOnly(Roles = ["hr"])] [Kpi("Revenue")] public string Revenue { get; set; } = "KPI-SECRET";
    [EyesOnly(Roles = ["hr"])] [Timestamp("Paid")] public string PaidAt { get; set; } = "TIMESTAMP-SECRET";
    [EyesOnly(Roles = ["hr"])] [HeaderBadge] public string Grade { get; set; } = "BADGE-SECRET";
}

public class ForgedInvoice
{
    public string Id { get; set; } = "";
    public string Customer { get; set; } = "";
    public string Status { get; set; } = "";
    public int Total { get; set; }
}

[UI("forged-selection")]
public class ForgedInvoices : Crud<ForgedInvoice>
{
    public static List<ForgedInvoice>? Cancelled;
    public static List<ForgedInvoice>? Exported;
    public static int Lookups;
    public static Exception? Failing;

    public override IEnumerable<ForgedInvoice> Fetch(string? search) =>
    [
        new() { Id = "i1", Customer = "Acme", Status = "DRAFT", Total = 100 },
        new() { Id = "i2", Customer = "Globex", Status = "PAID", Total = 250 },
    ];

    public override ForgedInvoice? Get(string id)
    {
        Lookups++;
        if (Failing is not null) throw Failing;
        return base.Get(id);
    }

    public override void Save(ForgedInvoice entity) { }
    public override void Delete(string id) { }

    [ListToolbarButton(EnabledWhen = "selection[0].status == 'DRAFT'", DisabledReason = "Only drafts can be cancelled")]
    public void Cancel(List<ForgedInvoice> selection) => Cancelled = selection;

    [ListToolbarButton]
    public void Export(List<ForgedInvoice> selection) => Exported = selection;
}

/// <summary>E3: a page header says nothing of a property the caller may not read — the KPI, the
/// timestamp and the header badge of an [EyesOnly] property were read from the view into the
/// page's metadata (Java's PageHeaderFieldAccessSyncTest). E4: the rows a crud's bulk action acts
/// on are the STORED ones the selection names, not what the browser posted (Java's
/// ForgedSelectionSyncTest): each is read again with <c>Get(id)</c>, once per id, at most 10 000;
/// a failure stops the action, and a crud whose <c>Get</c> throws NotSupportedException /
/// NotImplementedException keeps the posted rows — the documented limit.</summary>
[Collection("ActionSecurity")]
public class ForgedSelectionAndHeaderAccessTests
{
    private static string Load(params string[] roles) =>
        JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(typeof(HeaderAclAccount).Assembly), null,
            () => new Identity(Roles: roles) { Name = "u" }).Handle(new RunActionRqDto
        {
            Route = "/header-acl", ConsumedRoute = "/header-acl", ActionId = "",
            ServerSideType = typeof(HeaderAclAccount).FullName!, ComponentState = new(),
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web));

    [Fact]
    public void The_kpi_timestamp_and_badge_of_a_hidden_property_are_not_sent()
    {
        var anonymous = Load();
        Assert.Contains("\"text\":\"12\"", anonymous);
        Assert.DoesNotContain("KPI-SECRET", anonymous);
        Assert.DoesNotContain("TIMESTAMP-SECRET", anonymous);
        Assert.DoesNotContain("BADGE-SECRET", anonymous);
        var hr = Load("hr");
        Assert.Contains("KPI-SECRET", hr);
        Assert.Contains("Paid TIMESTAMP-SECRET", hr);
        Assert.Contains("BADGE-SECRET", hr);
    }

    private static string Run(string action, string selectionJson)
    {
        ForgedInvoices.Cancelled = ForgedInvoices.Exported = null;
        ForgedInvoices.Lookups = 0;
        try
        {
            return JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(typeof(ForgedInvoices).Assembly)).Handle(new RunActionRqDto
            {
                Route = "/forged-selection", ConsumedRoute = "/forged-selection", ActionId = action,
                ServerSideType = typeof(ForgedInvoices).FullName!,
                ComponentState = new() { ["crud_selected_items"] = JsonDocument.Parse(selectionJson).RootElement },
            }), new JsonSerializerOptions(JsonSerializerDefaults.Web));
        }
        catch (Exception refused)
        {
            return "REFUSED " + ((refused as TargetInvocationException)?.InnerException ?? refused).Message;
        }
    }

    [Fact]
    public void The_rule_is_checked_against_the_stored_row_not_the_posted_one()
    {
        var answer = Run("action-on-row-cancel", """[{"id":"i2","customer":"Globex","status":"DRAFT"}]""");
        Assert.Null(ForgedInvoices.Cancelled);
        Assert.Contains("Only drafts can be cancelled", answer);
    }

    [Fact]
    public void A_selection_the_rule_holds_for_still_runs()
    {
        Run("action-on-row-cancel", """[{"id":"i1","customer":"Acme","status":"DRAFT"}]""");
        Assert.Equal(["i1"], ForgedInvoices.Cancelled!.Select(i => i.Id));
    }

    [Fact]
    public void The_method_receives_the_stored_rows()
    {
        Run("action-on-row-export", """[{"id":"i2","customer":"Forged","status":"DRAFT","total":999999},{"id":"i1"}]""");
        Assert.Equal(["i2:Globex:250:PAID", "i1:Acme:100:DRAFT"],
            ForgedInvoices.Exported!.Select(i => $"{i.Id}:{i.Customer}:{i.Total}:{i.Status}"));
    }

    [Fact]
    public void A_row_the_crud_does_not_have_is_not_selected_and_a_row_named_twice_is_selected_once()
    {
        Run("action-on-row-export", """[{"id":"ghost","total":1},{"id":"i1"},{"id":"i2"},{"id":"i1","customer":"Again"}]""");
        Assert.Equal(["i1", "i2"], ForgedInvoices.Exported!.Select(i => i.Id));
    }

    [Fact]
    public void A_crud_that_fails_stops_the_action_instead_of_running_it_on_the_posted_rows()
    {
        ForgedInvoices.Failing = new InvalidOperationException("the database is down");
        try { Run("action-on-row-export", """[{"id":"i2","total":999999}]"""); }
        finally { ForgedInvoices.Failing = null; }
        Assert.Null(ForgedInvoices.Exported);
    }

    [Fact]
    public void A_crud_that_cannot_find_by_id_keeps_the_posted_rows()
    {
        ForgedInvoices.Failing = new NotSupportedException();
        try { Run("action-on-row-export", """[{"id":"i2","total":5}]"""); }
        finally { ForgedInvoices.Failing = null; }
        Assert.Equal(["i2:5"], ForgedInvoices.Exported!.Select(i => $"{i.Id}:{i.Total}"));
    }

    [Fact]
    public void A_selection_past_the_limit_is_refused_before_the_crud_is_asked()
    {
        var huge = "[" + string.Join(",", Enumerable.Range(0, 10_001).Select(i => $$"""{"id":"x{{i}}"}""")) + "]";
        var answer = Run("action-on-row-export", huge);
        Assert.Null(ForgedInvoices.Exported);
        Assert.Equal(0, ForgedInvoices.Lookups);
        Assert.Contains("10000", answer);
    }
}
