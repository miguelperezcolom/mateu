using System.Text.Json;
using Mateu.AspNetCore;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public enum C10State { Open, Done }

public class C10Row
{
    public string Id { get; set; } = "";
    [Status, StatusMapping("New", StatusType.Info)] public string State { get; set; } = "New";
    [Status, StatusMapping("Done", StatusType.Success)] public C10State Phase { get; set; } = C10State.Done;
    [Hidden] public string Secret { get; set; } = "";
}

public class C10Record : IToolbarSupplier
{
    public string Id { get; set; } = "o1";
    [HeaderBadge] public string State { get; set; } = "InProgress";

    public IReadOnlyList<Button> Toolbar() => [new Button("Finish it", "finish")];

    public Message Finish() => new("now done");
}

[UI("/c10-orders")]
public class C10Orders : IListing<C10Row>, INavigable<C10Record, string>
{
    public static int Searches;

    public ListingData<C10Row> Search(SearchRequest request)
    {
        Searches++;
        return ListingData.From(new List<C10Row> { new() { Id = "o1" } });
    }

    public C10Record View(string id) => new() { Id = id };

    [Kpi("Open")] public int Open() => 7;

    [ListToolbarButton] public Message Assign(List<C10Row> rows) => new("assigned");
}

[UI("/c10-wizard")]
public class C10Wizard : Wizard
{
    public static int Completed;
    [Step(1)] public string Title { get; set; } = "";

    public override Message Complete()
    {
        Completed++;
        return new Message("reported");
    }
}

[UI("/c10-wizard-away")]
public class C10WizardAway : C10Wizard
{
    public override object? Completion() => new Uri("/c10-orders", UriKind.Relative);
}

[Collection(ProcessWideStateCollection.Name)]
public class Case10PortsTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static string Run(Type ui, string route, string action, Dictionary<string, object?>? state = null) =>
        JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(typeof(C10Orders).Assembly)).Handle(new RunActionRqDto
        {
            Route = route,
            ConsumedRoute = route,
            ServerSideType = ui.FullName,
            ActionId = action,
            InitiatorComponentId = "c10",
            ComponentState = state ?? new(),
        }), Json);

    [Fact]
    public void A_status_of_a_row_is_a_status_column_and_a_hidden_property_is_no_column()
    {
        var list = Run(typeof(C10Orders), "/c10-orders", "");
        Assert.Contains("\"dataType\":\"status\"", list);
        Assert.DoesNotContain("\"label\":\"Secret\"", list);
    }

    [Fact]
    public void A_kpi_of_a_listing_is_drawn()
    {
        var list = Run(typeof(C10Orders), "/c10-orders", "");
        Assert.Contains("\"kpis\":[{", list);
    }

    [Fact]
    public void A_record_page_has_its_header_badge_and_its_supplied_toolbar_which_runs()
    {
        var page = Run(typeof(C10Orders), "/c10-orders/o1", "");
        Assert.Contains("\"badges\":[{", page);
        Assert.Contains("InProgress", page);
        Assert.Contains("Finish it", page);
        Assert.Contains("action-on-view-finish", page);
        Assert.Contains("now done", Run(typeof(C10Orders), "/c10-orders/o1", "action-on-view-finish"));
    }

    [Fact]
    public void A_list_button_that_only_says_something_searches_again()
    {
        C10Orders.Searches = 0;
        var answer = Run(typeof(C10Orders), "/c10-orders", "action-on-row-assign",
            new() { ["crud_selected_items"] = JsonSerializer.SerializeToElement(new[] { new { id = "o1" } }) });
        Assert.Contains("assigned", answer);
        Assert.Equal(1, C10Orders.Searches);
    }

    [Fact]
    public void A_completed_wizard_offers_no_Finish_and_does_not_complete_twice()
    {
        C10Wizard.Completed = 0;
        var done = Run(typeof(C10Wizard), "/c10-wizard", "next",
            new() { ["__step"] = JsonSerializer.SerializeToElement(1) });
        Assert.Contains("reported", done);
        Assert.DoesNotContain("\"Finish\"", done);
        Run(typeof(C10Wizard), "/c10-wizard", "next", new()
        {
            ["__step"] = JsonSerializer.SerializeToElement(1),
            ["__completed"] = JsonSerializer.SerializeToElement(true),
        });
        Assert.Equal(1, C10Wizard.Completed);
    }

    [Fact]
    public void A_completion_may_answer_a_route()
    {
        var away = Run(typeof(C10WizardAway), "/c10-wizard-away", "next",
            new() { ["__step"] = JsonSerializer.SerializeToElement(1) });
        Assert.Contains("/c10-orders", away);
    }
}

public class Case10ClientLogTests
{
    [Fact]
    public async Task The_browser_can_report_its_errors()
    {
        var builder = Microsoft.AspNetCore.Builder.WebApplication.CreateBuilder();
        Microsoft.AspNetCore.Hosting.HostingAbstractionsWebHostBuilderExtensions.UseUrls(builder.WebHost, "http://127.0.0.1:21571");
        builder.Services.AddMateu(typeof(C10Orders).Assembly);
        await using var app = builder.Build();
        app.MapMateu();
        await app.StartAsync();
        using var http = new HttpClient { BaseAddress = new Uri("http://127.0.0.1:21571") };
        var ok = await http.PostAsync("/mateu/v3/client-log", new StringContent("""{"kind":"network","message":"boom"}"""));
        Assert.Equal(System.Net.HttpStatusCode.NoContent, ok.StatusCode);
        var bad = await http.PostAsync("/mateu/v3/client-log", new StringContent("nope"));
        Assert.Equal(System.Net.HttpStatusCode.BadRequest, bad.StatusCode);
        var big = await http.PostAsync("/mateu/v3/client-log", new StringContent(new string('x', 20_000)));
        Assert.Equal(System.Net.HttpStatusCode.RequestEntityTooLarge, big.StatusCode);
        await app.StopAsync();
    }

    private sealed class Lines : Microsoft.Extensions.Logging.ILogger
    {
        public readonly List<string> Written = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(Microsoft.Extensions.Logging.LogLevel level) => true;
        public void Log<TState>(Microsoft.Extensions.Logging.LogLevel level, Microsoft.Extensions.Logging.EventId id, TState state,
            Exception? error, Func<TState, Exception?, string> text) => Written.Add(text(state, error));
    }

    private static async Task<(int Status, List<string> Lines)> Report(string body, string? user = null, string? address = null)
    {
        var ctx = new Microsoft.AspNetCore.Http.DefaultHttpContext();
        ctx.Request.Body = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(body));
        if (user is not null)
            ctx.User = new(new System.Security.Claims.ClaimsIdentity([new(System.Security.Claims.ClaimTypes.Name, user)], "test"));
        if (address is not null) ctx.Connection.RemoteIpAddress = System.Net.IPAddress.Parse(address);
        var log = new Lines();
        return (await ClientErrorLog.Handle(ctx, log), log.Written);
    }

    [Fact]
    public async Task A_report_keeps_only_the_known_fields_of_the_right_kind_cut_short()
    {
        var (status, lines) = await Report(
            $$"""{"kind":"{{new string('k', 60)}}","message":7,"status":"500","count":3,"dropped":1.5,"password":"x"}""", "c10-ana");
        Assert.Equal(204, status);
        var line = Assert.Single(lines);
        Assert.Contains("\"kind\":\"" + new string('k', 40) + "\"", line);
        Assert.Contains("\"count\":3", line);
        Assert.Contains("\"user\":\"c10-ana\"", line);
        foreach (var left in new[] { "message", "status", "dropped", "password" }) Assert.DoesNotContain(left, line);
    }

    [Fact]
    public async Task A_list_of_reports_is_a_line_each_and_a_list_of_anything_else_is_refused()
    {
        var (status, lines) = await Report("""[{"kind":"a"},{"kind":"b"}]""", address: "192.0.2.10");
        Assert.Equal((204, 2), (status, lines.Count));
        Assert.Equal(400, (await Report("""[{"kind":"a"},3]""", address: "192.0.2.10")).Status);
        Assert.Equal(400, (await Report("7", address: "192.0.2.10")).Status);
    }

    [Fact]
    public async Task Too_many_reports_of_one_client_are_refused_and_not_those_of_another()
    {
        var many = "[" + string.Join(",", Enumerable.Repeat("""{"kind":"a"}""", 25)) + "]";
        var answers = new List<int>();
        for (var i = 0; i < 8; i++) answers.Add((await Report(many, "c10-noisy")).Status);
        Assert.Contains(429, answers);
        Assert.Equal(204, (await Report("""{"kind":"a"}""", "c10-quiet")).Status);
    }
}
