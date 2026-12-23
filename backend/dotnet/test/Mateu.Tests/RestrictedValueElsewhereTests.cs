using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[AttributeUsage(AttributeTargets.Property | AttributeTargets.Class)]
[EyesOnly(Roles = ["boss"])]
public sealed class RvBossOnlyAttribute : Attribute;

/// <summary>An attribute that carries one that carries it.</summary>
[AttributeUsage(AttributeTargets.Property)]
[RvBossOnly]
public sealed class RvBossesTooAttribute : Attribute;

[UI("rv-composed")]
public class RvComposed
{
    public string Name { get; set; } = "OPEN-NAME";
    [RvBossOnly] public string Composed { get; set; } = "HUSH-composed";
    [Lookup] [RvBossesToo] public string Twice { get; set; } = "HUSH-composed-twice";
}

[UI("rv-master")]
public class RvMaster : MasterDetailView
{
    [Section("Summary")] public RvEverything? Summary { get; set; }
    [Section("Own")] [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "HUSH-own";
    [DetailPart(Label = "OPEN-PART", Key = "open", Order = 1)] public RvEverything? Part { get; set; }
    [EyesOnly(Roles = ["boss"])] [DetailPart(Label = "HUSH-part", Key = "hush", Order = 2)] public RvEverything? Hidden { get; set; }
    protected override void Load() => (Summary, Part, Hidden) = (new(), new(), new());
}

[UI("rv-collection")]
public class RvCollection : CollectionDetail<RvEverything>
{
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "HUSH-own";
    protected override IEnumerable<RvEverything> Rows(string? search) => [new()];
    protected override string? IdOf(RvEverything row) => "1";
    protected override string TitleOf(RvEverything row) => row.Name;
    protected override IComponent Detail(RvEverything row) => new Text(row.Name);
}

[UI("rv-notices")]
public class RvNotices : INotificationsSupplier
{
    public string Name { get; set; } = "OPEN-NAME";
    public IReadOnlyList<AppNotification> Notifications() => [new("n1", "OPEN-NOTICE", "OPEN-WORDS", null) { HasDetail = true }];
    public void MarkNotificationsRead(IReadOnlyList<string> ids) { }
    public object? NotificationDetail(string id) => new Drawer { HeaderTitle = "OPEN-NOTICE", Content = new EmbeddedView(new RvEverything()) };
}

[UI("rv-long")]
public class RvLong
{
    public string Name { get; set; } = "OPEN-NAME";
    [Action] public LongTaskRun Work() => LongTask.Create("OPEN-WORK").Run(Steps);

    private static async IAsyncEnumerable<object> Steps(ProgressReporter progress)
    {
        await Task.Yield();
        yield return progress.Step("OPEN-STEP", 1, 2);
        yield return new RvEverything();
        yield return new Drawer { HeaderTitle = "OPEN-DRAWER", Content = new EmbeddedView(new RvEverything()) };
    }
}

[UI("rv-steps")]
public class RvSteps : Wizard
{
    [Step(1)] public string? Email { get; set; } = "OPEN-EMAIL";
    [Step(1)] [EyesOnly(Roles = ["boss"])] public string? Own { get; set; } = "HUSH-own";
    [Step(2)] public string? Plan { get; set; } = "OPEN-PLAN";
    [Step(2)] [Lookup] [EyesOnly(Roles = ["boss"])] public string? Next { get; set; } = "HUSH-lookup";
    [Step(3)] public string? Last { get; set; } = "OPEN-LAST";
    public override Message Complete() => new("done");
}

public static class RvLiveSteps
{
    internal static readonly AsyncLocal<List<string>?> AskedAbout = new();

    /// <summary>What a view's task streams of itself: as it is, and inside a drawer.</summary>
    internal static LongTaskRun Of(object view, string about)
    {
        AskedAbout.Value?.Add(about);
        return LongTask.Create("OPEN-WORK").Run(progress => Steps(progress, view));
    }

    private static async IAsyncEnumerable<object> Steps(ProgressReporter progress, object view)
    {
        await Task.Yield();
        yield return progress.Step("OPEN-STEP", 1, 2);
        yield return view;
        yield return new Drawer { HeaderTitle = "OPEN-DRAWER", Content = new EmbeddedView(view) };
    }
}

[UI("rv-live-list")]
public class RvLiveList : Crud<RvEverything>
{
    public string About { get; set; } = "";
    public override IEnumerable<RvEverything> Fetch(string? search) => [new()];
    public override void Save(RvEverything entity) { }
    public override void Delete(string id) { }
    [ListToolbarButton] public object Work() => RvLiveSteps.Of(this, About);
}

[UI("rv-live")]
public class RvLive
{
    public string Name { get; set; } = "OPEN-NAME";
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "HUSH-own";
    [Subresource(Context = ["about=own"])] public RvLiveList? List { get; set; }
}

[UI("rv-ends")]
public class RvEnds : Wizard
{
    [Step(1)] public string? Email { get; set; } = "OPEN-EMAIL";
    [Step(2)] public bool Confirm { get; set; } = true;
    [Step(3)] public string? Said { get; set; }
    [Step(3)] [EyesOnly(Roles = ["boss"])] public string? Outcome { get; set; }
    public override string? CompletionActionLabel => "Run";
    public override string CompletionActionId => "run";
    public override Message Complete() => new("done");
    public override LongTaskRun? StreamedCompletion() => LongTask.Create("OPEN-WORK").Run(progress => Steps(progress));

    private async IAsyncEnumerable<object> Steps(ProgressReporter progress)
    {
        await Task.Yield();
        (Said, Outcome) = ("OPEN-DONE", "HUSH-outcome");
        yield return progress.Step("OPEN-STEP", 1, 1);
    }
}

public class RvNote
{
    public string Note { get; set; } = "OPEN-NOTE";
}

[UI("rv-card")]
public class RvCard : AutoEditableView<RvNote>
{
    internal static readonly AsyncLocal<List<string>?> AskedAbout = new();
    public string About { get; set; } = "";
    public override RvNote Load() { AskedAbout.Value?.Add(About); return new(); }
    public override void Persist(RvNote entity) => AskedAbout.Value?.Add(About);
}

[UI("rv-desk")]
public class RvDesk
{
    public string Name { get; set; } = "OPEN-NAME";
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "HUSH-own";
    [Subresource(Context = ["about=own"])] public RvCard? Card { get; set; }
}

public class RvPay
{
    public string Open { get; set; } = "OPEN-PAY";
    public string Salary { get; set; } = "HUSH-salary";
}

public class RvBound : ILookupLabelSupplier
{
    public string Open { get; set; } = "OPEN-NAME";
    public string Text { get; set; } = "HUSH-text";
    [Lookup] public string Ref { get; set; } = "HUSH-ref";
    public RvPay Pay { get; set; } = new();
    public string? Label(string fieldName, object id) => fieldName.StartsWith("ref") ? "HUSH-label-of-" + fieldName : "OPEN";
    [Action] public object Again() => this;
    [Action] public object Said() => new Message("done");
    [Action] public object Opened() => new Drawer { HeaderTitle = "OPEN-DRAWER", Content = new EmbeddedView(this) };
    [Action] public LongTaskRun Work() => RvLiveSteps.Of(this, "");
    [Action] public object Broken() => throw new UserFacingException("it broke");
}

/// <summary><see cref="RestrictedValueNowhereTests"/> for the shapes with a harness of their own: the
/// master and its details, a collection and its detail, a notification's detail, a composed attribute,
/// and a page whose YAML layout says who sees each field.</summary>
/// <summary>What its methods say, instead of its properties.</summary>
[UI("/rv-says")]
public class RvSays
{
    public string Open { get; set; } = "OPEN-NAME";
    [EyesOnly(Roles = ["boss"]), Banner(BannerTheme.Info, "HUSH-banner")] public string Notice() => "HUSH-notice";
    [EyesOnly(Roles = ["boss"]), Kpi("HUSH-kpi")] public string Figure() => "HUSH-figure";
}

public class RestrictedValueElsewhereTests
{
    private static string Specs()
    {
        var dir = Directory.CreateTempSubdirectory("restricted-elsewhere-").FullName;
        File.WriteAllText(Path.Combine(dir, "routes.yaml"),
            $"type: Routes\nroutes:\n  - route: rv-bound\n    layout: bound.yaml\n    viewModel: {typeof(RvBound).FullName}\n");
        File.WriteAllText(Path.Combine(dir, "bound.yaml"), "layout:\n  type: VerticalLayout\n  content:\n" + string.Concat(new[]
        {
            "type: FormField, id: open, label: Open, dataType: string",
            "type: FormField, id: text, label: Text, dataType: string, eyesOnly: boss",
            "type: FormField, id: ref, label: Ref, dataType: string, eyesOnly: boss",
            "type: FormField, id: pay-salary, label: Pay, dataType: string, eyesOnly: boss",
            "type: Text, text: \"HUSH-words\", eyesOnly: boss",
            "type: Button, label: Again, actionId: again", 
            "type: Button, label: Opened, actionId: opened", "type: Button, label: Work, actionId: work",
            "type: Button, label: Said, actionId: said", "type: Button, label: Broken, actionId: broken",
        }.Select(node => $"    - {{{node}}}\n")));
        return dir;
    }

    private static readonly string Dir = Specs();

    private static string Call(string route, string action, string role, Type? type = null)
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(RvPage).Assembly), identity: () => new Identity(Roles: [role]) { Name = "ann" },
            specsDir: route == "/rv-bound" ? Dir : null);
        try
        {
            return JsonSerializer.Serialize(handler.Handle(new RunActionRqDto
            {
                Route = route, ActionId = action, ServerSideType = action.Length > 0 || type is not null ? type?.FullName : null,
                ComponentState = new Dictionary<string, object?> { ["open"] = "OPEN-NAME" },
                Parameters = new Dictionary<string, object?>
                {
                    ["id"] = action.StartsWith("_notif") ? "n1" : "1", ["_clickedRow"] = new Dictionary<string, object?> { ["id"] = "1" },
                },
            }), new JsonSerializerOptions(JsonSerializerDefaults.Web));
        }
        catch (Exception e) when (e is System.Reflection.TargetInvocationException or UserFacingException) { return e.Message; }
    }

    private static Type Of(string route) => route.Split('?')[0] switch
    {
        "/rv-master" => typeof(RvMaster), "/rv-collection" => typeof(RvCollection), "/rv-composed" => typeof(RvComposed),
        "/rv-notices" => typeof(RvNotices), "/rv-says" => typeof(RvSays), _ => typeof(RvBound),
    };

    [Theory]
    [InlineData("/rv-says", "")]
    [InlineData("/rv-composed", "")]
    [InlineData("/rv-master", "")]
    [InlineData("/rv-master?detail=open", "")]
    [InlineData("/rv-master?detail=hush", "")]
    [InlineData("/rv-master?detail=hush", "__md_reload")]
    [InlineData("/rv-collection", "")]
    [InlineData("/rv-collection", "search")]
    [InlineData("/rv-collection", "view")]
    [InlineData("/rv-notices", "_notifications-list")]
    [InlineData("/rv-notices", "_notifications-open")]
    [InlineData("/rv-bound", "")]
    [InlineData("/rv-bound", "again")]
    [InlineData("/rv-bound", "said")]
    [InlineData("/rv-bound", "opened")]
    [InlineData("/rv-bound", "work")]
    [InlineData("/rv-bound", "broken")]
    public void No_answer_carries_them(string route, string action)
    {
        var answer = Call(route, action, "clerk", Of(route));
        var found = RestrictedValueNowhereTests.RestrictedIn(answer);
        Assert.True(found.Count == 0, string.Join(", ", found) + "\n" + answer);
    }

    [Fact]
    public void A_part_the_caller_may_not_see_is_no_part_of_theirs() =>
        Assert.Throws<MateuForbiddenException>(() => Call("/rv-master", "__md_pick:hush", "clerk", typeof(RvMaster)));

    [Theory]
    [InlineData("/rv-composed", "", "HUSH-composed-twice")]
    [InlineData("/rv-master", "", "HUSH-text")]
    [InlineData("/rv-notices", "_notifications-open", "HUSH-badge")]
    [InlineData("/rv-bound", "", "HUSH-ref")]
    public void Who_may_read_them_gets_them(string route, string action, string value) =>
        Assert.Contains(value, RestrictedValueNowhereTests.RestrictedIn(Call(route, action, "boss", Of(route))));

    [Fact]
    public void Who_may_see_what_a_method_says_gets_it() =>
        Assert.Superset(new HashSet<string> { "HUSH-banner", "HUSH-notice", "HUSH-kpi", "HUSH-figure" },
            RestrictedValueNowhereTests.RestrictedIn(Call("/rv-says", "", "boss", typeof(RvSays))).ToHashSet());

    private static string Definition(string role, string root = "")
    {
        var dir = Directory.CreateTempSubdirectory("restricted-forms-").FullName;
        File.WriteAllText(Path.Combine(dir, "routes.yaml"),
            "type: Routes\nroutes:\n  - route: rv-forms\n    layout: forms.yaml\n    state: {open: OPEN-NAME, "
            + string.Join(", ", "abcde".Select(n => $"{n}: HUSH-{n}")) + "}\n");
        File.WriteAllText(Path.Combine(dir, "forms.yaml"), $"layout:\n  type: VerticalLayout\n{root}  content:\n" + string.Concat(new[]
        {
            "type: FormField, id: open, label: Open, dataType: string",
            "type: FormField, id: a, label: A, dataType: string, eyesOnly: [boss, chief]",
            "type: FormField, id: b, label: B, dataType: string, access: {roles: boss}",
            "type: FormField, id: c, label: C, dataType: string, access: boss",
            "type: Card, content: {type: FormField, id: d, label: D, dataType: string, eyesOnly: {roles: [boss]}}",
            "type: Card, content: {type: FormField, id: e, label: E, dataType: string, access: boss}",
            "type: Text, text: HUSH-words, access: boss",
        }.Select(node => $"    - {{{node}}}\n")));
        return JsonSerializer.Serialize(new SyncHandler(new MateuRegistry(typeof(RvPage).Assembly),
                identity: () => new Identity(Roles: [role]) { Name = "ann" }, specsDir: dir)
            .Handle(new RunActionRqDto { Route = "/rv-forms" }), new JsonSerializerOptions(JsonSerializerDefaults.Web));
    }

    [Fact]
    public void Every_form_of_an_access_key_hides()
    {
        var answer = Definition("clerk");
        Assert.Contains("OPEN-NAME", answer);
        var found = RestrictedValueNowhereTests.RestrictedIn(answer);
        Assert.True(found.Count == 0, string.Join(", ", found) + "\n" + answer);
        var shown = RestrictedValueNowhereTests.RestrictedIn(Definition("boss"));
        foreach (var value in new[] { "a", "b", "c", "d", "e", "words" }) Assert.Contains("HUSH-" + value, shown);
    }

    [Theory]
    [InlineData("access: boss")]
    [InlineData("eyesOnly: boss")]
    [InlineData("access: {roles: [boss]}")]
    [InlineData("eyesOnly: [boss]")]
    public void A_page_whose_layout_is_for_others_is_refused(string key)
    {
        Assert.Throws<MateuForbiddenException>(() => Definition("clerk", $"  {key}\n"));
        Assert.Contains("HUSH-words", Definition("boss", $"  {key}\n"));
    }

    private static SyncHandler Handler(string role) =>
        new(new MateuRegistry(typeof(RvPage).Assembly), identity: () => new Identity(Roles: [role]) { Name = "ann" });

    private static string Json(object answer) => JsonSerializer.Serialize(answer, new JsonSerializerOptions(JsonSerializerDefaults.Web));

    [Theory]
    [InlineData("clerk")]
    [InlineData("boss")]
    public void A_wizard_carries_them_neither_forward_nor_back(string role)
    {
        var handler = Handler(role);
        var state = new Dictionary<string, object?>();
        foreach (var (action, shows) in new[] { ("", "OPEN-EMAIL"), ("next", "OPEN-PLAN"), ("next", "OPEN-LAST"), ("back", "OPEN-PLAN"), ("back", "OPEN-EMAIL") })
        {
            var answer = Json(handler.Handle(new RunActionRqDto { Route = "/rv-steps", ServerSideType = typeof(RvSteps).FullName, ActionId = action, ComponentState = state }));
            Assert.Contains(shows, answer);
            if (role == "clerk") Assert.Empty(RestrictedValueNowhereTests.RestrictedIn(answer));
            using var said = JsonDocument.Parse(answer);
            state = said.RootElement.GetProperty("fragments").EnumerateArray().Last().GetProperty("state").EnumerateObject()
                .ToDictionary(p => p.Name, p => (object?)p.Value.Clone());
        }
    }

    [Theory]
    [InlineData("clerk")]
    [InlineData("boss")]
    public async Task What_streams_carries_them_no_more_than_an_answer(string role)
    {
        var handler = Handler(role);
        var slot = SyncHandler.BeginStream();
        var answer = Json(await handler.HandleAsync(new RunActionRqDto { Route = "/rv-long", ServerSideType = typeof(RvLong).FullName, ActionId = "work" }, "", CancellationToken.None));
        Assert.True(slot.HasStream);
        await foreach (var step in handler.ContinueStream(slot, e => throw e, CancellationToken.None)) answer += Json(step);
        Assert.Contains("OPEN-DRAWER", answer);
        var found = RestrictedValueNowhereTests.RestrictedIn(answer);
        if (role == "clerk") Assert.True(found.Count == 0, string.Join(", ", found) + answer);
        else Assert.True(found.Contains("HUSH-badge"), answer);
    }

    public static IEnumerable<object[]> OfCard() =>
        from role in new[] { "clerk", "boss" } from action in new[] { "", "edit", "cancel-edit", "save" } select new object[] { role, action };

    [Theory]
    [MemberData(nameof(OfCard))]
    public void A_view_works_with_what_its_page_gave_it_and_does_not_say_it(string role, string action)
    {
        var handler = Handler(role);
        var drawn = Json(handler.Handle(new RunActionRqDto { Route = "/rv-desk" }));
        using var page = JsonDocument.Parse(drawn);
        var card = RestrictedValueNowhereTests.Served(page.RootElement, typeof(RvCard).FullName!)!.Value;
        RvCard.AskedAbout.Value = [];
        var answer = Json(handler.Handle(new RunActionRqDto
        {
            Route = card.GetProperty("route").GetString()!, ServerSideType = typeof(RvCard).FullName, ActionId = action,
            ComponentState = RestrictedValueNowhereTests.StateOf(card),
        }));
        Assert.Equal("HUSH-own", RvCard.AskedAbout.Value.LastOrDefault());
        if (role == "boss") Assert.Contains("HUSH-own", RestrictedValueNowhereTests.RestrictedIn(answer));
        else Assert.True(RestrictedValueNowhereTests.RestrictedIn(drawn + answer).Count == 0, answer);
    }

    // Every way a view's state leaves this server, and what holds it to the rule:
    // - the answer to a request (a page, an action, a partial answer, a record, a list or a view a page embeds, a
    //   wizard's step): SyncHandler.Handle → RestrictedValueNowhereTests, and this class;
    // - what an agent reads (MCP): the same Handle → What_an_agent_reads…;
    // - offline (pack, pull, push): the same Handle, and the rows of a data set → OfflineSyncTests;
    // - the exported bundle: the same Handle, for a caller with no role → BundleExporterTests;
    // - what a task streams once its request is over, and the page it leads to: SyncHandler.MapStreamed →
    //   What_streams…, What_a_view_streams…, The_page_a_task_leads_to…;
    // - live updates, presence, the agent's channel, push and the inbox: messages the application or the framework
    //   writes, no view's state: not covered here.

    /// <summary>The answer and what its task streams, drawn as the SSE endpoint has it drawn: once the request
    /// is over, outside what was known in it.</summary>
    private static async Task<string> Streamed(SyncHandler handler, RunActionRqDto rq)
    {
        SyncHandler.StreamSlot? slot = null;
        async Task<string> Request()
        {
            slot = SyncHandler.BeginStream();
            return Json(await handler.HandleAsync(rq, "", CancellationToken.None));
        }
        var answer = await Request(); // what it sets for itself ends with it
        Assert.True(slot!.HasStream);
        await foreach (var step in handler.ContinueStream(slot, e => throw e, CancellationToken.None)) answer += "\n" + Json(step);
        return answer;
    }

    [Theory]
    [InlineData("clerk")]
    [InlineData("boss")]
    public async Task What_a_view_streams_of_itself_does_not_say_what_its_page_gave_it(string role)
    {
        var handler = Handler(role);
        using var page = JsonDocument.Parse(Json(handler.Handle(new RunActionRqDto { Route = "/rv-live" })));
        var list = RestrictedValueNowhereTests.Served(page.RootElement, typeof(RvLiveList).FullName!)!.Value;
        RvLiveSteps.AskedAbout.Value = [];
        var answer = await Streamed(handler, new RunActionRqDto
        {
            Route = list.GetProperty("route").GetString()!, ServerSideType = typeof(RvLiveList).FullName, ActionId = "action-on-row-work",
            ComponentState = RestrictedValueNowhereTests.StateOf(list),
        });
        Assert.Equal(["HUSH-own"], RvLiveSteps.AskedAbout.Value);
        Assert.Contains("OPEN-DRAWER", answer);
        Assert.True(RestrictedValueNowhereTests.RestrictedIn(answer).Contains("HUSH-own") == (role == "boss"), answer);
    }

    [Theory]
    [InlineData("clerk")]
    [InlineData("boss")]
    public async Task The_page_a_task_leads_to_carries_them_no_more_than_an_answer(string role)
    {
        var answer = await Streamed(Handler(role), new RunActionRqDto
        {
            Route = "/rv-ends", ServerSideType = typeof(RvEnds).FullName, ActionId = "run",
            ComponentState = new Dictionary<string, object?> { ["__step"] = JsonSerializer.SerializeToElement(2) },
        });
        Assert.Contains("OPEN-DONE", answer);
        Assert.True(RestrictedValueNowhereTests.RestrictedIn(answer).Contains("HUSH-outcome") == (role == "boss"), answer);
    }

    [Theory]
    [InlineData("clerk")]
    [InlineData("boss")]
    public void What_an_agent_reads_carries_them_no_more_than_an_answer(string role)
    {
        var mcp = new Mateu.Core.Mcp.McpService(Handler(role), new JsonSerializerOptions(JsonSerializerDefaults.Web));
        var answer = mcp.DescribeScreen("rv-long").ToJsonString() + mcp.DescribeScreen("rv-desk").ToJsonString();
        Assert.Contains("OPEN", answer);
        if (role == "clerk") Assert.Empty(RestrictedValueNowhereTests.RestrictedIn(answer));
    }

    [Theory]
    [InlineData("clerk")]
    [InlineData("boss")]
    public async Task What_a_layout_hides_is_not_in_what_its_page_streams(string role)
    {
        var handler = new SyncHandler(new MateuRegistry(typeof(RvPage).Assembly), identity: () => new Identity(Roles: [role]) { Name = "ann" }, specsDir: Dir);
        var answer = await Streamed(handler, new RunActionRqDto { Route = "/rv-bound", ServerSideType = typeof(RvBound).FullName, ActionId = "work" });
        Assert.Contains("OPEN-DRAWER", answer);
        if (role == "clerk") Assert.True(RestrictedValueNowhereTests.RestrictedIn(answer).Count == 0, answer);
        else Assert.Contains("HUSH-text", RestrictedValueNowhereTests.RestrictedIn(answer));
    }
}
