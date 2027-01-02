using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Microsoft.Extensions.Logging;
using Xunit;

namespace Mateu.Tests;

// What a listing with capabilities declares besides its rows works as on any other page: its own actions and
// toolbar, and the page of the record it opens (Java's ListingCapabilitiesPageSyncTest).

public class C11Mail
{
    public string Id { get; set; } = "";
    public string Subject { get; set; } = "";
}

/// <summary>A record page made of components.</summary>
public class C11Conversation : IComponentTreeSupplier, IToolbarSupplier
{
    public string Id { get; set; } = "";
    public string Secret { get; set; } = "raw field";

    public IComponent Component() => new VerticalLayout
    {
        Content = [new Text("Dear " + Id), new Button("Reply", "reply")],
    };

    public IReadOnlyList<Button> Toolbar() => [new Button("Forward", "forward")];

    public Message Forward() => new("forwarded " + Id);

    [Action] public Message Reply() => new("replied " + Id);
}

[SplitCrud]
public abstract class C11MailBox : IListing<C11Mail>, INavigable<C11Conversation, string>
{
    public ListingData<C11Mail> Search(SearchRequest request) =>
        ListingData.From(new List<C11Mail> { new() { Id = "m1", Subject = "Hello" } });

    public C11Conversation View(string id) => new() { Id = id };
}

[UI("/c11-inbox")]
public class C11Inbox : C11MailBox
{
    public static readonly List<string> Done = [];

    [ListToolbarButton, Shortcut("e")] public Message Archive(List<C11Mail> mails) => new("1 archived");

    [Action] public void UndoLast() => Done.Add("undone");

    [Action] public UICommandDto Again() => new("", "RunAction", new { actionId = "search" });

    [Toolbar, Shortcut("c")] public Message Compose() => new("composing");

    [Button] public Message Lonely() => new("never drawn");

    /// <summary>Not an action: nothing declares it.</summary>
    public void Helper() => Done.Add("helped");

    [Kpi("Unread")] public int Unread() => 3;
}

[UI("/c11-supplying")]
public class C11Supplying : IListing<C11Mail>, INavigable<C11Mail, string>, IToolbarSupplier
{
    public ListingData<C11Mail> Search(SearchRequest request) => ListingData.From(new List<C11Mail>());

    public C11Mail View(string id) => new() { Id = id };

    public IReadOnlyList<Button> Toolbar() => [new Button("Sync", "sync")];

    public Message Sync() => new("synced");
}

public enum C11Step { New, Done }

public class C11Task
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public ColumnAction Tick { get; set; } = new("Tick", "Tick");
}

public class C11Order : IToolbarSupplier
{
    public static readonly Dictionary<string, C11Step> States = new();
    public string Id { get; set; } = "";
    [HeaderBadge] public string State { get; set; } = "";

    [ReadOnly, OnRowSelected("Chosen")]
    public List<C11Task> Tasks { get; set; } = [new() { Id = "t1", Name = "Oil" }];

    public static C11Order Of(string id) => new() { Id = id, State = States.GetValueOrDefault(id, C11Step.New).ToString() };

    public IReadOnlyList<Button> Toolbar() => [new Button("Finish it", "finish")];

    public object Finish()
    {
        States[Id] = C11Step.Done;
        return new object[] { Of(Id), new Message("now done") };
    }

    public Message Tick(C11Task task)
    {
        States[Id] = C11Step.Done;
        return new Message("ticked " + task.Name);
    }

    [Action] public object TickAndShow(C11Task task)
    {
        States[Id] = C11Step.Done;
        return new object[] { Of(Id), new Message("ticked " + task.Name) };
    }

    [Action] public Message Chosen() => new("chosen");
}

[UI("/c11-orders")]
public class C11Orders : IListing<C11Mail>, INavigable<C11Order, string>
{
    public ListingData<C11Mail> Search(SearchRequest request) =>
        ListingData.From(new List<C11Mail> { new() { Id = "o1" } });

    public C11Order View(string id) => C11Order.Of(id);
}

[UI("/c11-report")]
public class C11Report : Wizard
{
    public static string Answer = "";
    public static int Times;
    [Step(1)] public string What { get; set; } = "";
    [Step(2)] public string More { get; set; } = "";

    public override Message Complete() => new("unused");

    public override object? Completion()
    {
        Times++;
        return Answer switch
        {
            "nothing" => null,
            "message" => new Message("created"),
            "itself" => this,
            "messages" => new object[] { new Message("created"), new Message("no stock", MessageVariant.Warning) },
            "message and command" => new object[] { new Message("created"), UICommandDto.DispatchEvent("orders-changed") },
            "error" => new Message("no", MessageVariant.Error),
            "errors" => new object[] { new Message("half"), new Message("no", MessageVariant.Error) },
            _ => throw new InvalidOperationException(Answer),
        };
    }
}

[UI("/c11-one-step")]
public class C11OneStep : Wizard
{
    public static int Times;
    public string What { get; set; } = "";

    public override Message Complete()
    {
        Times++;
        return new Message("done");
    }
}

[Collection(ProcessWideStateCollection.Name)]
public class Case11PortsTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static UIIncrementDto Send(Type ui, string route, string consumed, string action,
        Dictionary<string, object?>? state = null, Dictionary<string, object?>? parameters = null) =>
        new SyncHandler(new MateuRegistry(typeof(C11Inbox).Assembly)).Handle(new RunActionRqDto
        {
            Route = route,
            ConsumedRoute = consumed,
            ServerSideType = ui.FullName,
            ActionId = action,
            InitiatorComponentId = "x",
            ComponentState = state ?? new(),
            Parameters = parameters ?? new(),
        });

    private static string Text(UIIncrementDto answer) => JsonSerializer.Serialize(answer, Json);

    private static string Inbox(string route, string action) => Text(Send(typeof(C11Inbox), route, "/c11-inbox", action));

    private static string Orders(string route, string action, Dictionary<string, object?>? parameters = null) =>
        Text(Send(typeof(C11Orders), route, "/c11-orders", action, null, parameters));

    private static Dictionary<string, object?> Row() =>
        new() { ["_clickedRow"] = JsonSerializer.SerializeToElement(new { id = "t1", name = "Oil" }, Json) };

    [Fact]
    public void A_record_made_of_components_shows_them_with_the_buttons_it_supplies()
    {
        var page = Inbox("/c11-inbox/m1", "");
        Assert.Contains("Dear m1", page);
        Assert.DoesNotContain("\"fieldId\":\"secret\"", page);
        Assert.Contains("\"actionId\":\"action-on-view-forward\"", page);
        Assert.Contains("\"actionId\":\"reply\"", page);
        Assert.Contains("\"id\":\"reply\"", page);
    }

    [Fact]
    public void Its_buttons_run()
    {
        Assert.Contains("replied m1", Inbox("/c11-inbox/m1", "reply"));
        Assert.Contains("forwarded m1", Inbox("/c11-inbox/m1", "action-on-view-forward"));
    }

    [Fact]
    public void Toolbar_methods_are_buttons_and_both_kinds_of_actions_are_claimed_by_the_list()
    {
        var list = Inbox("/c11-inbox", "");
        Assert.Contains("\"label\":\"Compose\",\"actionId\":\"action-on-row-compose\"", list);
        foreach (var id in new[] { "undoLast", "again", "action-on-row-compose", "action-on-row-archive" })
            Assert.Contains($"\"id\":\"{id}\"", list);
        var actions = Send(typeof(C11Inbox), "/c11-inbox", "/c11-inbox", "").Fragments
            .Select(f => f.Component).OfType<ServerSideComponentDto>().Single().Actions;
        Assert.All(actions.Where(a => a.Id is "undoLast" or "action-on-row-compose"), a => Assert.False(a.Bubble)); // nothing above the list claims it here
        Assert.Contains("composing", Inbox("/c11-inbox", "action-on-row-compose"));
        Assert.Contains("\"shortcut\":\"c\"", list);
        Assert.Contains("\"shortcut\":\"e\"", list);
        Assert.Contains("\"kpis\":[{", list);
        // [SplitCrud] on the base class: a row opens beside the list
        Assert.Contains("\"type\":\"Drawer\"", Text(Send(typeof(C11Inbox), "/c11-inbox", "/c11-inbox", "view", null,
            new() { ["id"] = JsonSerializer.SerializeToElement("m1") })));
    }

    [Fact]
    public void An_action_of_the_listing_runs_and_an_unmarked_method_does_not()
    {
        C11Inbox.Done.Clear();
        Assert.Contains("mateu-crud:listing-changed", Inbox("/c11-inbox", "undoLast"));
        Assert.Equal(["undone"], C11Inbox.Done);
        Assert.Throws<MateuForbiddenException>(() => Inbox("/c11-inbox", "helper"));
        Assert.Equal(["undone"], C11Inbox.Done);
    }

    [Fact]
    public void Running_the_search_from_an_action_refreshes_the_list() =>
        Assert.Contains("mateu-crud:listing-changed", Inbox("/c11-inbox", "again"));

    [Fact]
    public void A_supplied_button_naming_a_method_of_the_listing_runs_it()
    {
        Assert.Contains("\"actionId\":\"action-on-row-sync\"",
            Text(Send(typeof(C11Supplying), "/c11-supplying", "/c11-supplying", "")));
        Assert.Contains("synced",
            Text(Send(typeof(C11Supplying), "/c11-supplying", "/c11-supplying", "action-on-row-sync")));
    }

    [Fact]
    public void The_record_a_toolbar_button_answers_is_shown_with_its_new_values()
    {
        C11Order.States.Clear();
        var answer = Orders("/c11-orders/o1", "action-on-view-finish");
        Assert.Contains("now done", answer);
        Assert.Contains("\"state\":\"Done\"", answer);
    }

    [Fact]
    public void A_rows_button_that_only_says_something_shows_the_record_again()
    {
        C11Order.States.Clear();
        var page = Orders("/c11-orders/o1", "");
        Assert.Contains("action-on-row-*", page);
        var answer = Orders("/c11-orders/o1", "action-on-row-tick", Row());
        Assert.Contains("ticked Oil", answer);
        Assert.Contains("Back to list", answer);
        Assert.Contains("\"state\":\"Done\"", answer);
    }

    [Fact]
    public void The_record_a_rows_button_answers_is_shown_on_its_page()
    {
        C11Order.States.Clear();
        var answer = Orders("/c11-orders/o1", "action-on-row-tickAndShow", Row());
        Assert.Contains("Back to list", answer);
        Assert.Contains("action-on-view-finish", answer);
        Assert.Contains("\"state\":\"Done\"", answer);
    }

    [Fact]
    public void A_row_selected_runs_the_records_method()
    {
        Assert.Contains("\"id\":\"chosen\"", Orders("/c11-orders/o1", ""));
        Assert.Contains("chosen", Orders("/c11-orders/o1", "chosen"));
    }

    private static UIIncrementDto Finish(Type wizard, string route, int step) => Send(wizard, route, route, "next",
        new() { ["what"] = JsonSerializer.SerializeToElement("Leak"), ["__step"] = JsonSerializer.SerializeToElement(step) });

    [Theory]
    [InlineData("nothing")]
    [InlineData("message")]
    [InlineData("itself")]
    [InlineData("messages")]
    [InlineData("message and command")]
    public void A_completed_wizard_shows_its_result_and_no_Finish(string answered)
    {
        C11Report.Answer = answered;
        C11Report.Times = 0;
        var done = Finish(typeof(C11Report), "/c11-report", 2);
        var text = Text(done);
        Assert.DoesNotContain("\"label\":\"Finish\"", text);
        var page = done.Fragments.Select(f => f.Component).OfType<ServerSideComponentDto>().Single();
        // pressed again on a page that was left open
        var state = ((IDictionary<string, object?>)page.InitialData!)
            .ToDictionary(e => e.Key, e => (object?)JsonSerializer.SerializeToElement(e.Value, Json));
        Send(typeof(C11Report), "/c11-report", "/c11-report", "next", state);
        Assert.Equal(1, C11Report.Times);
        if (answered.Contains("message")) Assert.Contains("created", text);
        if (answered == "message and command") Assert.Contains("orders-changed", text);
    }

    [Theory]
    [InlineData("error")]
    [InlineData("errors")]
    public void An_error_stays_on_the_step(string answered)
    {
        C11Report.Answer = answered;
        var answer = Finish(typeof(C11Report), "/c11-report", 2);
        Assert.Contains("\"no\"", Text(answer));
        Assert.DoesNotContain("__completed", Text(answer));
    }

    [Fact]
    public void A_wizard_of_one_step_completes()
    {
        C11OneStep.Times = 0;
        Finish(typeof(C11OneStep), "/c11-one-step", 1);
        Assert.Equal(1, C11OneStep.Times);
    }

    private sealed class Told : ILoggerProvider, ILogger
    {
        public readonly List<string> Warnings = [];
        public ILogger CreateLogger(string categoryName) => this;
        public void Dispose() { }
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel level, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (level == LogLevel.Warning) Warnings.Add(formatter(state, exception));
        }
    }

    [Fact]
    public void What_a_listing_declares_and_is_not_drawn_is_said_once()
    {
        var told = new Told();
        using var factory = LoggerFactory.Create(b => b.AddProvider(told));
        MateuLogging.UseLoggerFactory(factory);
        try
        {
            CapabilityProfile.WarnedAbout.Clear();
            Inbox("/c11-inbox", "");
            Inbox("/c11-inbox", "");
        }
        finally { MateuLogging.UseLoggerFactory(null); }
        Assert.Single(told.Warnings, w => w.Contains("Lonely"));
    }
}
