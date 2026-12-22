using System.Text.Json;
using System.Text.Json.Serialization;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("hotel-directory"), Title("Hotels")]
public class HotelDirectory : CollectionDetail<HotelDirectory.Hotel>
{
    public record Hotel(string Id, string Name, string City, int Rooms);

    public static readonly List<Hotel> Hotels =
    [
        new("h1", "Mirador Palace", "Palma", 350),
        new("h2", "Mirador Plaza", "Madrid", 500),
        new("h3", "Mirador Playa", "Cancún", 420),
    ];

    protected override IEnumerable<Hotel> Rows(string? search) =>
        string.IsNullOrWhiteSpace(search)
            ? Hotels
            : Hotels.Where(h => (h.Name + " " + h.City).Contains(search, StringComparison.OrdinalIgnoreCase));

    protected override string? IdOf(Hotel row) => row.Id;

    protected override string TitleOf(Hotel row) => row.Name;

    protected override string? CaptionOf(Hotel row) => row.City;

    protected override IComponent Detail(Hotel row) =>
        new EntityHeader { Title = row.Name, Subtitle = row.City };
}

[UI("chain-office"), App("Chain office")]
public class ChainOffice
{
    [MenuItem("Hotels")] public HotelDirectory Hotels() => new();
}

/// <summary>A queue whose decision acts on the open item.</summary>
[UI("approvals-queue"), Title("Approvals")]
public class ApprovalsQueue : HotelDirectory
{
    [Toolbar(Selection = Selection.One)]
    public string Approve() => "Approved";

    [Toolbar]
    public string Refresh() => "Refreshed";
}

[UI("catalogue-tree"), Title("Catalogue")]
public class CatalogueTreeDirectory : CollectionDetail<CatalogueTreeDirectory.Node>
{
    public record Node(string Id, string Name, params Node[] Children);

    public static readonly List<Node> Catalogue =
    [
        new("rooms", "Rooms",
            new Node("double", "Double room"),
            new Node("suites", "Suites", new Node("junior", "Junior suite"), new Node("royal", "Royal suite"))),
        new("spa", "Spa", new Node("massage", "Massage")),
    ];

    protected override IEnumerable<Node> Rows(string? search) => Catalogue;
    protected override IEnumerable<Node> ChildrenOf(Node row) => row.Children;
    protected override bool Selectable(Node row) => row.Children.Length == 0;
    protected override string? IdOf(Node row) => row.Id;
    protected override string TitleOf(Node row) => row.Name;
    protected override IComponent Detail(Node row) => new Text("Detail of " + row.Name);
}

[UI("gantt-project-plan"), Title("Project plan")]
public class GanttProjectPlan : GanttPage
{
    protected override IReadOnlyList<GanttTask> Tasks() =>
    [
        new() { Id = "t1", Title = "Design", Start = new DateOnly(2026, 1, 1), End = new DateOnly(2026, 1, 10), Progress = 100 },
        new() { Id = "t2", Title = "Build", Start = new DateOnly(2026, 1, 11), End = new DateOnly(2026, 2, 1), Progress = 40 },
    ];

    protected override IComponent Detail() => new Text("detail panel");
}

[UI("gantt-with-bottom-panel"), Title("Project plan")]
public class GanttWithBottomPanel : GanttPage
{
    protected override IReadOnlyList<GanttTask> Tasks() =>
    [
        new() { Id = "t1", Title = "Design", Start = new DateOnly(2026, 1, 1), End = new DateOnly(2026, 1, 10), Progress = 100 },
    ];

    protected override IComponent? BottomPanel() => new Text("supporting tables");
}

[UI("schedule-board"), Title("Schedule board")]
public class ScheduleBoard : DataManagement
{
    protected override IComponent GridView() => new Text("the data grid");

    protected override IComponent GanttView() => new Gantt
    {
        Tasks = [new() { Id = "t1", Title = "Task 1", Start = new DateOnly(2026, 1, 1), End = new DateOnly(2026, 1, 5), Progress = 50 }],
    };
}

[UI("requisition-overview"), Title("Requisitions")]
public class RequisitionOverview : GeneralOverview<RequisitionOverview.Requisition>
{
    public record Requisition(string Id, string Title, string Unit);

    public static readonly List<Requisition> All =
    [
        new("r1", "Requisition 204", "Vision Operations"),
        new("r2", "Requisition 205", "Vision Services"),
    ];

    protected override IReadOnlyList<Option> SwitcherOptions() =>
        All.Select(r => new Option(r.Id, r.Title)).ToList();

    protected override Requisition? Load(string id) => All.FirstOrDefault(r => r.Id == id);

    protected override IComponent Overview(Requisition row) =>
        new EntityHeader { Title = row.Title, Facts = [new Fact { Label = "Business Unit", Value = row.Unit }] };
}

[UI("my-tasks"), Title("My tasks")]
public class MyTasks : TodoList<MyTasks.Todo>
{
    public record Todo(string Id, string Title, string Bucket, string? Due = null, string? Priority = null);

    public static readonly List<Todo> Todos =
    [
        new("t1", "Book the venue", "Today"),
        new("t2", "Send the invites", "Today", "2026-07-20", "High"),
        new("t3", "Order the catering", "This week"),
    ];

    protected override IEnumerable<Todo> Rows() => Todos;

    protected override string? IdOf(Todo row) => row.Id;

    protected override string TitleOf(Todo row) => row.Title;

    protected override string GroupOf(Todo row) => row.Bucket;

    protected override object? ActionOn(Todo row) => $"/todos/{row.Id}";

    protected override string? CaptionOf(Todo row) => row.Due is null ? null : $"Due {row.Due}";

    protected override IReadOnlyList<Chip> BadgesOf(Todo row) =>
        row.Priority is null ? [] : [new Chip { Label = row.Priority, Color = "error" }];
}

/// <summary>The same list, but with an explicit bucket order.</summary>
[UI("ordered-tasks"), Title("Ordered tasks")]
public class OrderedTasks : MyTasks
{
    protected override IReadOnlyList<string> GroupOrder() => ["This week", "Today"];
}

/// <summary>Nothing pending: the all-caught-up state renders instead of the queue.</summary>
[UI("caught-up-tasks"), Title("Caught up")]
public class CaughtUpTasks : MyTasks
{
    protected override IEnumerable<Todo> Rows() => [];
}

/// <summary>Three events over two months, with a fixed initial month (for determinism) and the
/// create flow enabled.</summary>
[UI("team-calendar"), Title("Team calendar")]
public class TeamCalendar : CalendarPage
{
    public static readonly List<CalendarEvent> All =
    [
        new() { Id = "e1", Title = "Sprint planning", Date = new DateOnly(2026, 7, 6), Color = "blue" },
        new() { Id = "e2", Title = "Release day", Date = new DateOnly(2026, 7, 24), Color = "green" },
        new() { Id = "e3", Title = "August retro", Date = new DateOnly(2026, 8, 7), Color = "orange" },
    ];

    protected override IReadOnlyList<CalendarEvent> Events(DateOnly month) =>
        All.Where(e => e.Date is { } d && d.Year == month.Year && d.Month == month.Month).ToList();

    protected override object? ActionOn(CalendarEvent ev) => $"/events/{ev.Id}";

    protected override DateOnly InitialMonth() => new(2026, 7, 1);

    protected override bool ShowCreate => true;

    protected override object? CreateAction() => "/events/new";
}

/// <summary>The CollectionDetail / GeneralOverview archetypes (Redwood "Collection Detail" and
/// "General Overview" templates), built on the fluent FormField primitive — mirroring Java's
/// CollectionDetailSyncTest / GeneralOverviewSyncTest.</summary>
public class ArchetypeTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    private static SyncHandler Handler() => new(new MateuRegistry(typeof(HotelDirectory).Assembly));

    private static string Render(UIIncrementDto inc) => JsonSerializer.Serialize(inc, Json);

    private static UIIncrementDto Run(string route, Type type, string? actionId,
        Dictionary<string, object?>? state = null, Dictionary<string, object?>? parameters = null) =>
        Handler().Handle(new RunActionRqDto
        {
            Route = route, ActionId = actionId, ServerSideType = type.FullName,
            InitiatorComponentId = "ux_main",
            ComponentState = state ?? [], Parameters = parameters ?? [],
        });

    [Fact]
    public void An_action_that_needs_a_selection_needs_an_open_item()
    {
        var first = Render(Run("approvals-queue", typeof(ApprovalsQueue), null)).Replace("\\u0021", "!");
        Assert.Contains("\"enabledWhen\":\"!!state._selectedId\"", first);
        Assert.Contains("\"disabledReason\":\"Select an item\"", first);
        Assert.Contains("Approved", Render(Run("approvals-queue", typeof(ApprovalsQueue), "approve",
            new Dictionary<string, object?> { ["_selectedId"] = "h2" })));
        string refused;
        try { refused = Render(Run("approvals-queue", typeof(ApprovalsQueue), "approve")); }
        catch (UserFacingException e) { refused = e.Message; }
        Assert.Contains("Select an item", refused);
    }

    private static JsonElement Val(string json) => JsonDocument.Parse(json).RootElement;

    /// <summary>The collection listing (wire Crud, id "collection") of an answer.</summary>
    private static JsonElement Listing(UIIncrementDto inc) =>
        Find(Val(Render(inc)).GetProperty("fragments")[0].GetProperty("component"),
            e => e.TryGetProperty("id", out var id) && id.ValueKind == JsonValueKind.String
                 && id.GetString() == "collection")!.Value.GetProperty("metadata");

    [Fact]
    public void OpenedFromAnAppsMenuItAlsoCarriesItsRows()
    {
        var entry = Val(Render(Run("", typeof(ChainOffice), "")))
            .GetProperty("fragments")[0].GetProperty("component").GetProperty("metadata").GetProperty("menu")[0];
        var route = entry.GetProperty("route").GetString()!;
        // the entry carries the page's own type, so it opens as the page does on its own route
        Assert.Equal(["Mirador Palace", "Mirador Plaza", "Mirador Playa"],
            RowsOf(Run(route, typeof(HotelDirectory), "")).Select(r => r.GetProperty("title").GetString()));
        Assert.Equal(typeof(HotelDirectory).FullName, entry.GetProperty("serverSideType").GetString());
    }

    /// <summary>The rows the listing draws: data["collection"].page.content.</summary>
    private static List<JsonElement> RowsOf(UIIncrementDto inc) =>
        Val(Render(inc)).GetProperty("fragments")[0].GetProperty("data").GetProperty("collection")
            .GetProperty("page").GetProperty("content").EnumerateArray().ToList();

    private static List<JsonElement> Children(JsonElement row) => row.GetProperty("children").EnumerateArray().ToList();

    private static string Title(JsonElement row) => row.GetProperty("title").GetString()!;

    private static JsonElement? Find(JsonElement e, Func<JsonElement, bool> match)
    {
        if (e.ValueKind == JsonValueKind.Object)
        {
            if (match(e)) return e;
            foreach (var p in e.EnumerateObject())
                if (Find(p.Value, match) is { } found) return found;
        }
        else if (e.ValueKind == JsonValueKind.Array)
            foreach (var item in e.EnumerateArray())
                if (Find(item, match) is { } found) return found;
        return null;
    }

    [Fact]
    public void Collection_detail_renders_the_search_field_the_list_and_the_empty_detail()
    {
        var inc = Run("/hotel-directory", typeof(HotelDirectory), null);
        var json = Render(inc);
        Assert.Contains("\"type\":\"FormField\"", json);
        Assert.Contains("\"fieldId\":\"search\"", json);
        // the collection is THE listing (wire Crud) in its list layout, not a hand-made card list
        Assert.DoesNotContain("\"type\":\"TaskQueue\"", json);
        var listing = Listing(inc);
        Assert.Equal("Crud", listing.GetProperty("type").GetString());
        Assert.Equal("list", listing.GetProperty("gridLayout").GetString());
        Assert.Equal("3 items", listing.GetProperty("subtitle").GetString());
        Assert.False(listing.GetProperty("searchable").GetBoolean());
        Assert.True(listing.GetProperty("allRowsVisible").GetBoolean());
        Assert.True(listing.GetProperty("title").ValueKind is JsonValueKind.Null or JsonValueKind.Undefined);
        Assert.Equal(["Mirador Palace", "Mirador Plaza", "Mirador Playa"], RowsOf(inc).Select(Title));
        var first = RowsOf(inc)[0];
        Assert.Equal("h1", first.GetProperty("id").GetString());
        Assert.Equal("Palma", first.GetProperty("caption").GetString());
        Assert.False(first.TryGetProperty("children", out _));
        Assert.Contains("\"type\":\"EmptyState\"", json);
        // the state round-trips and typing re-filters through the AutoSave trigger
        Assert.Contains("\"type\":\"AutoSave\"", json);
        Assert.Contains("\"actionId\":\"filterCollection\"", json);
        // coherence-plan #7/#9: the layout is a named-slot template on the one responsive grid, not
        // the bespoke ContentLayout — a "list detail" template with the list/detail placed by slot.
        Assert.Contains("\"type\":\"ResponsiveGrid\"", json);
        Assert.Contains("\"gridTemplateAreas\":\"\\u0022list detail\\u0022\"", json);
        Assert.Contains("\"slot\":\"list\"", json);
        Assert.Contains("\"slot\":\"detail\"", json);
        Assert.DoesNotContain("\"type\":\"ContentLayout\"", json);
    }

    [Fact]
    public void The_first_column_opens_the_row_and_the_built_in_actions_are_advertised()
    {
        var inc = Run("/hotel-directory", typeof(HotelDirectory), null);
        var column = Listing(inc).GetProperty("columns")[0].GetProperty("metadata");
        Assert.Equal("title", column.GetProperty("id").GetString());
        Assert.Equal("view", column.GetProperty("actionId").GetString());
        var component = (ServerSideComponentDto)inc.Fragments[0].Component!;
        Assert.Subset(component.Actions.Select(a => a.Id).ToHashSet(),
            new HashSet<string> { "search", "view", "selectCollectionItem", "filterCollection" });
    }

    [Fact]
    public void Opening_a_row_of_the_listing_selects_it_and_renders_its_detail()
    {
        // the listing's own "view", carrying the row (what every renderer sends on a row click)
        var json = Render(Run("/hotel-directory", typeof(HotelDirectory), "view",
            parameters: new() { ["id"] = Val("\"h2\""), ["title"] = Val("\"Mirador Plaza\"") }));
        Assert.Contains("\"type\":\"EntityHeader\"", json);
        Assert.Contains("\"subtitle\":\"Madrid\"", json);
        Assert.DoesNotContain("\"type\":\"EmptyState\"", json);
        // the selection survives the response: it rides in initialData
        Assert.Contains("\"_selectedId\":\"h2\"", json);
    }

    private static List<object?> PushedUrls(UIIncrementDto inc) =>
        inc.Commands.Where(c => c.Type == "PushStateToHistory").Select(c => c.Data).ToList();

    [Fact]
    public void Opening_a_row_writes_the_selection_into_the_url()
    {
        var inc = Run("/hotel-directory", typeof(HotelDirectory), "view",
            parameters: new() { ["id"] = Val("\"h2\"") });
        Assert.Equal(["/hotel-directory?item=h2"], PushedUrls(inc));
        Assert.Equal(["/hotel-directory?item=h3"], PushedUrls(Run("/hotel-directory", typeof(HotelDirectory),
            "selectCollectionItem", parameters: new() { ["_item"] = Val("\"h3\"") })));
        // the other query parameters stay, the selection is replaced
        Assert.Equal(["/hotel-directory?tab=rooms&item=h2%20b"], PushedUrls(Run("/hotel-directory?item=h1&tab=rooms",
            typeof(HotelDirectory), "view", parameters: new() { ["id"] = Val("\"h2 b\"") })));
    }

    [Fact]
    public void Loading_the_url_with_a_selection_opens_it()
    {
        var inc = Run("/hotel-directory?item=h2", typeof(HotelDirectory), null);
        var json = Render(inc);
        Assert.Contains("\"subtitle\":\"Madrid\"", json);
        Assert.DoesNotContain("\"type\":\"EmptyState\"", json);
        Assert.Contains("\"_selectedId\":\"h2\"", json);
        Assert.Empty(PushedUrls(inc));
        // without the parameter: the empty detail, as before
        Assert.Contains("\"type\":\"EmptyState\"", Render(Run("/hotel-directory", typeof(HotelDirectory), null)));
    }

    [Fact]
    public void Switching_the_record_writes_it_into_the_url_and_loading_it_shows_it()
    {
        var switched = Run("/requisition-overview", typeof(RequisitionOverview), "switchRecord",
            state: new() { ["record"] = Val("\"r2\"") });
        Assert.Equal(["/requisition-overview?record=r2"], PushedUrls(switched));
        var loaded = Render(Run("/requisition-overview?record=r2", typeof(RequisitionOverview), null));
        Assert.Contains("Requisition 205", loaded);
        Assert.Contains("Vision Services", loaded);
        // without the parameter: the first option, as before
        Assert.Contains("Vision Operations", Render(Run("/requisition-overview", typeof(RequisitionOverview), null)));
    }

    [Fact]
    public void Opening_a_row_reads_the_clicked_row_too()
    {
        var json = Render(Run("/hotel-directory", typeof(HotelDirectory), "view",
            parameters: new() { ["_clickedRow"] = Val("{\"id\":\"h3\",\"title\":\"Mirador Playa\"}") }));
        Assert.Contains("\"type\":\"EntityHeader\"", json);
        Assert.Contains("\"_selectedId\":\"h3\"", json);
    }

    [Fact]
    public void The_listings_own_search_answers_the_same_rows_as_data()
    {
        var inc = Run("/hotel-directory", typeof(HotelDirectory), "search",
            parameters: new() { ["crudId"] = Val("\"collection\"") });
        Assert.Null(inc.Fragments[0].Component);
        Assert.Equal(["Mirador Palace", "Mirador Plaza", "Mirador Playa"], RowsOf(inc).Select(Title));
    }

    [Fact]
    public void A_hierarchy_is_drawn_by_the_listings_tree_layout()
    {
        var inc = Run("/catalogue-tree", typeof(CatalogueTreeDirectory), null);
        var listing = Listing(inc);
        Assert.Equal("tree", listing.GetProperty("gridLayout").GetString());
        Assert.Equal("7 items", listing.GetProperty("subtitle").GetString()); // every node counts
        var roots = RowsOf(inc);
        Assert.Equal(["Rooms", "Spa"], roots.Select(Title));
        Assert.False(roots[0].GetProperty("viewable").GetBoolean());
        Assert.Equal(["Double room", "Suites"], Children(roots[0]).Select(Title));
        var suites = Children(roots[0])[1];
        Assert.Equal(["junior", "royal"], Children(suites).Select(r => r.GetProperty("id").GetString()));
        // a leaf carries an empty children list and opens
        var junior = Children(suites)[0];
        Assert.Empty(Children(junior));
        Assert.False(junior.TryGetProperty("viewable", out _));
    }

    [Fact]
    public void The_selection_rides_in_the_fragment_state_under_the_renderers_key()
    {
        // the renderers mark the open row from state._selectedId (the listing contract)
        var inc = Run("/catalogue-tree", typeof(CatalogueTreeDirectory), "view",
            parameters: new() { ["id"] = Val("\"royal\"") });
        var state = Val(Render(inc)).GetProperty("fragments")[0].GetProperty("state");
        Assert.Equal("royal", state.GetProperty("_selectedId").GetString());
        Assert.False(state.TryGetProperty("selectedId", out _));
        // and it is read back from there on the next request: the detail stays open
        var next = Render(Run("/catalogue-tree", typeof(CatalogueTreeDirectory), "filterCollection",
            state: new() { ["_selectedId"] = Val("\"royal\""), ["search"] = Val("\"suite\"") }));
        Assert.Contains("Detail of Royal suite", next);
    }

    [Fact]
    public void Opening_a_nested_node_shows_its_detail()
    {
        var json = Render(Run("/catalogue-tree", typeof(CatalogueTreeDirectory), "view",
            parameters: new() { ["id"] = Val("\"royal\"") }));
        Assert.Contains("Detail of Royal suite", json);
        Assert.DoesNotContain("\"type\":\"EmptyState\"", json);
    }

    [Fact]
    public void The_tree_search_keeps_the_ancestors_of_every_match()
    {
        var inc = Run("/catalogue-tree", typeof(CatalogueTreeDirectory), "filterCollection",
            state: new() { ["search"] = Val("\"royal\"") });
        var roots = RowsOf(inc);
        Assert.Equal(["Rooms"], roots.Select(Title));
        Assert.Equal(["Suites"], Children(roots[0]).Select(Title));
        Assert.Equal(["Royal suite"], Children(Children(roots[0])[0]).Select(Title));
        Assert.Equal("3 items", Listing(inc).GetProperty("subtitle").GetString());
    }

    [Fact]
    public void Gantt_page_is_edge_to_edge_with_the_canvas_heading_and_detail()
    {
        var json = Render(Run("/gantt-project-plan", typeof(GanttProjectPlan), null));
        Assert.Contains("\"pageType\":\"detail\"", json);
        Assert.Contains("\"type\":\"Gantt\"", json);
        Assert.Contains("\"onTaskSelectionActionId\":\"selectGanttTask\"", json);
        Assert.Contains("Project plan", json);   // the heading
        Assert.Contains("detail panel", json);    // the docked detail
    }

    [Fact]
    public void Gantt_page_docks_a_persistent_collapsible_bottom_drawer()
    {
        var json = Render(Run("/gantt-with-bottom-panel", typeof(GanttWithBottomPanel), null));
        Assert.Contains("\"type\":\"Drawer\"", json);
        Assert.Contains("\"position\":\"bottom\"", json);
        Assert.Contains("\"collapsible\":true", json);
        Assert.Contains("\"modeless\":true", json);
        Assert.Contains("supporting tables", json);
        Assert.Contains("Details", json);   // default bottom panel title
    }

    [Fact]
    public void Data_management_is_full_width_and_shows_the_grid_view_with_a_switcher()
    {
        var json = Render(Run("/schedule-board", typeof(ScheduleBoard), null));
        Assert.Contains("\"pageType\":\"collection\"", json);
        Assert.Contains("\"actionId\":\"switchToGrid\"", json);
        Assert.Contains("\"actionId\":\"switchToGantt\"", json);
        Assert.Contains("the data grid", json);
        Assert.DoesNotContain("\"type\":\"Gantt\"", json);
    }

    [Fact]
    public void Data_management_switches_to_the_gantt_view()
    {
        var json = Render(Run("/schedule-board", typeof(ScheduleBoard), "switchToGantt"));
        Assert.Contains("\"type\":\"Gantt\"", json);
        Assert.DoesNotContain("the data grid", json);
    }

    [Fact]
    public void Clicking_a_gantt_task_opens_it_in_a_drawer()
    {
        var json = Render(Run("/gantt-project-plan", typeof(GanttProjectPlan), "selectGanttTask",
            parameters: new() { ["_clickedTaskId"] = "t2" }));
        Assert.Contains("\"type\":\"Drawer\"", json);
        Assert.Contains("\"headerTitle\":\"Build\"", json);
    }

    [Fact]
    public void The_old_selection_action_still_selects()
    {
        var json = Render(Run("/hotel-directory", typeof(HotelDirectory), "selectCollectionItem",
            parameters: new Dictionary<string, object?> { ["_item"] = Val("\"h2\"") }));
        Assert.Contains("\"type\":\"EntityHeader\"", json);
        Assert.Contains("\"subtitle\":\"Madrid\"", json);
        Assert.DoesNotContain("\"type\":\"EmptyState\"", json);
        Assert.Contains("\"_selectedId\":\"h2\"", json);
    }

    [Fact]
    public void Typing_in_the_search_box_filters_the_list()
    {
        var json = Render(Run("/hotel-directory", typeof(HotelDirectory), "filterCollection",
            state: new Dictionary<string, object?> { ["search"] = Val("\"cancún\"") }));
        Assert.Contains("Mirador Playa", json);
        Assert.DoesNotContain("Mirador Palace", json);
        Assert.Contains("1 item\"", json);
    }

    [Fact]
    public void General_overview_selects_the_first_record_and_renders_the_switcher()
    {
        var json = Render(Run("/requisition-overview", typeof(RequisitionOverview), null));
        Assert.Contains("\"fieldId\":\"record\"", json);
        Assert.Contains("Requisition 205", json);   // in the switcher options
        Assert.Contains("\"type\":\"EntityHeader\"", json);
        Assert.Contains("Vision Operations", json); // the FIRST record's overview
        Assert.Contains("\"record\":\"r1\"", json); // initialData carries the selection
    }

    [Fact]
    public void Switching_the_record_re_renders_the_overview_in_place()
    {
        var json = Render(Run("/requisition-overview", typeof(RequisitionOverview), "switchRecord",
            state: new Dictionary<string, object?> { ["record"] = Val("\"r2\"") }));
        Assert.Contains("Vision Services", json);
        Assert.DoesNotContain("Vision Operations", json);
        Assert.DoesNotContain(Run("/requisition-overview", typeof(RequisitionOverview), "switchRecord",
            state: new Dictionary<string, object?> { ["record"] = Val("\"r2\"") }).Commands,
            c => c.Type == "NavigateTo");
    }

    // ── TodoList (the Redwood "To-do list" template) ─────────────────────────────

    [Fact]
    public void Todo_list_groups_the_rows_in_buckets_in_first_appearance_order()
    {
        var json = Render(Run("/my-tasks", typeof(MyTasks), null));
        Assert.Contains("\"type\":\"TaskQueue\"", json);
        Assert.Contains("\"actionId\":\"openTodoItem\"", json);
        Assert.Contains("Today (2)", json);
        Assert.Contains("This week (1)", json);
        Assert.True(json.IndexOf("Today (2)", StringComparison.Ordinal)
                    < json.IndexOf("This week (1)", StringComparison.Ordinal));
        Assert.Contains("Book the venue", json);
        Assert.Contains("Due 2026-07-20", json); // the caption
        Assert.Contains("High", json);           // the badge chip
        Assert.DoesNotContain("All caught up!", json);
    }

    [Fact]
    public void An_explicit_group_order_wins_over_first_appearance()
    {
        var json = Render(Run("/ordered-tasks", typeof(OrderedTasks), null));
        Assert.True(json.IndexOf("This week (1)", StringComparison.Ordinal)
                    < json.IndexOf("Today (2)", StringComparison.Ordinal));
    }

    [Fact]
    public void Clicking_an_item_runs_ActionOn_and_navigates_to_its_result()
    {
        var inc = Run("/my-tasks", typeof(MyTasks), "openTodoItem",
            parameters: new Dictionary<string, object?> { ["_item"] = Val("\"t2\"") });
        Assert.Contains(inc.Commands, c => c.Type == "NavigateTo" && (string?)c.Data == "/todos/t2");
    }

    [Fact]
    public void A_todo_list_without_rows_renders_the_all_caught_up_state()
    {
        var json = Render(Run("/caught-up-tasks", typeof(CaughtUpTasks), null));
        Assert.Contains("\"type\":\"EmptyState\"", json);
        Assert.Contains("All caught up!", json);
        Assert.DoesNotContain("\"type\":\"TaskQueue\"", json);
    }

    // ── CalendarPage (the Redwood "Calendar" template) ───────────────────────

    [Fact]
    public void Calendar_page_renders_the_toolbar_and_the_initial_month_events()
    {
        var json = Render(Run("/team-calendar", typeof(TeamCalendar), null));
        Assert.Contains("\"type\":\"Calendar\"", json);
        Assert.Contains("\"month\":\"2026-07-01\"", json);
        Assert.Contains("Sprint planning", json);
        Assert.Contains("Release day", json);
        Assert.DoesNotContain("August retro", json);
        // the toolbar: ‹ Today › plus the primary "+ Create" button
        Assert.Contains("\"actionId\":\"previousCalendarMonth\"", json);
        Assert.Contains("\"actionId\":\"goCalendarToday\"", json);
        Assert.Contains("\"actionId\":\"nextCalendarMonth\"", json);
        Assert.Contains("\"actionId\":\"createCalendarEvent\"", json);
        Assert.Contains("\"buttonStyle\":\"primary\"", json);
        // every event chip is re-sealed to the uniform click action
        Assert.Contains("\"actionId\":\"openCalendarEvent\"", json);
    }

    [Fact]
    public void Next_month_re_fetches_and_shows_only_the_new_month_events()
    {
        var json = Render(Run("/team-calendar", typeof(TeamCalendar), "nextCalendarMonth",
            state: new Dictionary<string, object?> { ["month"] = Val("\"2026-07-01\"") }));
        Assert.Contains("\"month\":\"2026-08-01\"", json); // the new month round-trips in initialData
        Assert.Contains("August retro", json);
        Assert.DoesNotContain("Sprint planning", json);
        Assert.DoesNotContain("Release day", json);
    }

    [Fact]
    public void A_date_jump_moves_to_the_period_holding_that_date()
    {
        var json = Render(Run("/team-calendar", typeof(TeamCalendar), "goCalendarToDate",
            state: new Dictionary<string, object?> { ["month"] = Val("\"2026-07-01\"") },
            parameters: new Dictionary<string, object?> { ["_date"] = Val("\"2026-08-20\"") }));
        Assert.Contains("\"month\":\"2026-08-20\"", json);
        Assert.Contains("August retro", json);
        Assert.DoesNotContain("Sprint planning", json);
    }

    [Fact]
    public void A_garbled_date_jump_stays_on_the_current_period()
    {
        var json = Render(Run("/team-calendar", typeof(TeamCalendar), "goCalendarToDate",
            state: new Dictionary<string, object?> { ["month"] = Val("\"2026-07-01\"") },
            parameters: new Dictionary<string, object?> { ["_date"] = Val("\"next tuesday\"") }));
        Assert.Contains("Sprint planning", json);
    }

    [Fact]
    public void Clicking_an_event_runs_ActionOn_and_navigates_to_its_result()
    {
        var inc = Run("/team-calendar", typeof(TeamCalendar), "openCalendarEvent",
            state: new Dictionary<string, object?> { ["month"] = Val("\"2026-07-01\"") },
            parameters: new Dictionary<string, object?>
            {
                ["_clickedEvent"] =
                    Val("{\"id\":\"e2\",\"title\":\"Release day\",\"date\":\"2026-07-24\",\"color\":\"green\"}"),
            });
        Assert.Contains(inc.Commands, c => c.Type == "NavigateTo" && (string?)c.Data == "/events/e2");
    }

    [Fact]
    public void Create_runs_CreateAction_and_navigates_to_its_result()
    {
        var inc = Run("/team-calendar", typeof(TeamCalendar), "createCalendarEvent",
            state: new Dictionary<string, object?> { ["month"] = Val("\"2026-07-01\"") });
        Assert.Contains(inc.Commands, c => c.Type == "NavigateTo" && (string?)c.Data == "/events/new");
    }
}
