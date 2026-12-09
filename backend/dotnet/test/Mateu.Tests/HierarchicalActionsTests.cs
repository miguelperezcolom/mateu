using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("hierarchical-toolbar"), Title("Hierarchical toolbar")]
public class HierarchicalToolbarView
{
    public static readonly List<string> Calls = [];

    public string Status { get; set; } = "OPEN";

    [Toolbar(Group = "Documents", Order = 1, Section = "Billing",
        EnabledWhen = "state.status == 'OPEN'", DisabledReason = "Only open orders (${state.status})")]
    public void Invoice() => Calls.Add("invoice");

    [Toolbar(Group = "Documents/Print", Order = 2)] public void Labels() => Calls.Add("labels");

    [Toolbar(Group = "Documents/Print", Order = 3, Confirm = "Print?")] public void Note() => Calls.Add("note");

    [Toolbar(Order = 4, Selection = Selection.Many)] public void Merge() => Calls.Add("merge");

    [Toolbar(Order = 5, Selection = Selection.One, EnabledWhen = "state.status != 'CLOSED'")]
    public void Open() => Calls.Add("open");

    [Toolbar(Order = 6, Selection = Selection.None, DisabledReason = "Nothing may be selected")]
    public void Reset() => Calls.Add("reset");

    [Toolbar(Order = 7, EnabledWhen = "data.ready")] public void Client() => Calls.Add("client");

    [Toolbar(Order = 8, EnabledWhen = "state.status.unknownMethod()")] public void Odd() => Calls.Add("odd");

    [Toolbar(Order = 9, VisibleWhen = "appState.role === 'admin'", EnabledWhen = "appState.role === 'admin'")]
    public void Admin() => Calls.Add("admin");

    [Button(EnabledWhen = "state.status == 'OPEN'")] public void Approve() => Calls.Add("approve");
}

[UI("hierarchical-fluent")]
public class HierarchicalFluentView : IComponentTreeSupplier
{
    public static readonly List<string> Calls = [];

    public IComponent Component() => new Form
    {
        Title = "Fluent",
        Toolbar = [new Button("Close", "close") { EnabledWhen = "selection.length > 0 && state.code == 'A'" }],
    };

    public string? Style => null;

    public void Close() => Calls.Add("close");
}

[App("Header gate"), UI("hierarchical-app")]
public class HierarchicalHeaderApp : IAppActionsSupplier
{
    public static readonly List<string> Calls = [];

    [MenuItem("Home")] public void Home() { }

    public IReadOnlyList<AppHeaderAction> AppActions() =>
    [
        AppHeaderAction.Menu("Admin", null,
        [
            new("purge", "Purge")
            {
                EnabledWhen = "appState.role === 'admin'", DisabledReason = "Admins only", Section = "Danger",
                Confirm = "Purge?",
            },
        ]),
    ];

    public Message Purge()
    {
        Calls.Add("purge");
        return new("Purged");
    }
}

/// <summary>Hierarchical actions (design/backoffice-components.md §B, wave 0 contract): nesting,
/// sections, separators, the selection sugar and the server re-check of enabledWhen.</summary>
public class HierarchicalActionsTests
{
    private static RunActionRqDto Rq<T>(string route, string actionId, Dictionary<string, object?>? state = null,
        Dictionary<string, object?>? appState = null) => new()
    {
        Route = route, ConsumedRoute = route, ActionId = actionId, ServerSideType = typeof(T).FullName,
        ComponentState = (state ?? new()).ToDictionary(kv => kv.Key, kv => (object?)JsonSerializer.SerializeToElement(kv.Value)),
        AppState = (appState ?? new()).ToDictionary(kv => kv.Key, kv => (object?)JsonSerializer.SerializeToElement(kv.Value)),
    };

    private static SyncHandler Handler() => new(new MateuRegistry(typeof(HierarchicalToolbarView).Assembly));

    private static UIIncrementDto Run(string actionId, Dictionary<string, object?>? state = null,
        Dictionary<string, object?>? appState = null) =>
        Handler().Handle(Rq<HierarchicalToolbarView>("hierarchical-toolbar", actionId, state, appState));

    private static List<ButtonDto> Toolbar()
    {
        var server = (ServerSideComponentDto)Run("").Fragments![0].Component!;
        return ((PageMetadataDto)((ClientSideComponentDto)server.Children[0]).Metadata).Toolbar.ToList();
    }

    [Fact]
    public void A_slash_in_the_group_nests_a_submenu()
    {
        var documents = Toolbar()[0];
        Assert.Equal("Documents", documents.Label);
        Assert.Equal("", documents.ActionId);
        Assert.Equal(["Invoice", "Print"], documents.Children!.Select(c => c.Label));
        var print = documents.Children![1];
        Assert.Equal("", print.ActionId);
        Assert.Equal(["labels", "note"], print.Children!.Select(c => c.ActionId));
        Assert.Equal("Print?", print.Children![1].Confirm);
        var invoice = documents.Children[0];
        Assert.Equal("Billing", invoice.Section);
        Assert.Equal("state.status == 'OPEN'", invoice.EnabledWhen);
        Assert.Equal("Only open orders (${state.status})", invoice.DisabledReason);
    }

    [Fact]
    public void The_selection_sugar_is_compiled_into_enabled_when()
    {
        var toolbar = Toolbar().ToDictionary(b => b.ActionId);
        Assert.Equal("selectionCount >= 1", toolbar["merge"].EnabledWhen);
        Assert.Equal("Select at least one row", toolbar["merge"].DisabledReason);
        Assert.True(toolbar["merge"].RowsSelectedRequired);
        // a declared expression: ANDed after the rule, no default reason
        Assert.Equal("(selectionCount == 1) && (state.status != 'CLOSED')", toolbar["open"].EnabledWhen);
        Assert.Null(toolbar["open"].DisabledReason);
        Assert.False(toolbar["open"].RowsSelectedRequired);
        // a declared reason wins over the default
        Assert.Equal("selectionCount == 0", toolbar["reset"].EnabledWhen);
        Assert.Equal("Nothing may be selected", toolbar["reset"].DisabledReason);
        Assert.Equal("appState.role === 'admin'", toolbar["admin"].VisibleWhen);
    }

    [Fact]
    public void Compile_gives_the_default_reasons()
    {
        Assert.Equal(new ActionEnablement.Compiled("selectionCount == 0", "Clear the selection first", false),
            ActionEnablement.Compile(Selection.None, null, null));
        Assert.Equal(new ActionEnablement.Compiled("selectionCount == 1", "Select one row", false),
            ActionEnablement.Compile(Selection.One, " ", null));
        Assert.Equal(new ActionEnablement.Compiled(null, null, false), ActionEnablement.Compile(Selection.Any, null, null));
    }

    [Fact]
    public void A_false_enabled_when_refuses_the_action_with_its_interpolated_reason_and_never_runs_it()
    {
        HierarchicalToolbarView.Calls.Clear();
        var error = Assert.Throws<UserFacingException>(() => Run("invoice", new() { ["status"] = "CLOSED" }));
        Assert.Equal("Only open orders (CLOSED)", error.Message);
        Assert.Empty(HierarchicalToolbarView.Calls);
        Run("invoice", new() { ["status"] = "OPEN" });
        Assert.Equal(["invoice"], HierarchicalToolbarView.Calls);
    }

    [Fact]
    public void Without_a_reason_the_refusal_says_the_action_is_not_available()
    {
        HierarchicalToolbarView.Calls.Clear();
        var error = Assert.Throws<UserFacingException>(() => Run("approve", new() { ["status"] = "CLOSED" }));
        Assert.Equal("This action is not available.", error.Message);
        Assert.Empty(HierarchicalToolbarView.Calls);
    }

    [Fact]
    public void The_selection_is_read_from_the_selected_items_of_the_state()
    {
        HierarchicalToolbarView.Calls.Clear();
        var error = Assert.Throws<UserFacingException>(() => Run("merge"));
        Assert.Equal("Select at least one row", error.Message);
        Run("merge", new() { ["crud_selected_items"] = new[] { new { id = 1 } } });
        // no crud key: the first *_selected_items by sorted key
        Run("merge", new() { ["b_selected_items"] = Array.Empty<object>(), ["a_selected_items"] = new[] { 1 } });
        Assert.Throws<UserFacingException>(() =>
            Run("merge", new() { ["a_selected_items"] = Array.Empty<object>(), ["b_selected_items"] = new[] { 1 } }));
        Assert.Equal(["merge", "merge"], HierarchicalToolbarView.Calls);
    }

    [Fact]
    public void App_state_is_in_the_scope()
    {
        HierarchicalToolbarView.Calls.Clear();
        Assert.Throws<UserFacingException>(() => Run("admin", appState: new() { ["role"] = "user" }));
        Run("admin", appState: new() { ["role"] = "admin" });
        Assert.Equal(["admin"], HierarchicalToolbarView.Calls);
    }

    [Fact]
    public void A_client_only_root_or_an_unsupported_expression_is_not_checked()
    {
        HierarchicalToolbarView.Calls.Clear();
        Run("client");
        Run("odd");
        Assert.Equal(["client", "odd"], HierarchicalToolbarView.Calls);
    }

    [Fact]
    public void A_fluent_buttons_enabled_when_is_rechecked_too()
    {
        HierarchicalFluentView.Calls.Clear();
        var handler = Handler();
        Assert.Throws<UserFacingException>(() => handler.Handle(
            Rq<HierarchicalFluentView>("hierarchical-fluent", "close", new() { ["code"] = "A" })));
        Assert.Empty(HierarchicalFluentView.Calls);
        handler.Handle(Rq<HierarchicalFluentView>("hierarchical-fluent", "close",
            new() { ["code"] = "A", ["x_selected_items"] = new[] { 1 } }));
        Assert.Equal(["close"], HierarchicalFluentView.Calls);
    }

    [Fact]
    public void Sections_and_separators_flatten_into_the_items()
    {
        var group = Button.Group("Menu",
            new Button("A", "a"),
            new ActionSection("S", new Button("B", "b"), Button.Group("Sub", new Button("C", "c"))),
            Button.Separator(),
            new Button("D", "d"),
            Button.Separator());
        Assert.Equal(["a", "b", "", "d"], group.Buttons.Select(b => b.ActionId));
        Assert.Equal([null, "S", "S", null], group.Buttons.Select(b => b.Section));
        Assert.Equal([false, false, false, true], group.Buttons.Select(b => b.SeparatorBefore));
        Assert.Equal(["c"], group.Buttons[2].Buttons.Select(b => b.ActionId));
        var split = Button.Split(new Button("Save", "save"), new ActionSection("Close", new Button("Close", "close")));
        Assert.Equal("save", split.ActionId);
        Assert.Equal("Close", split.Buttons[0].Section);
    }

    [Fact]
    public void A_yaml_button_group_reads_items_sections_separators_nested_groups_and_a_split_primary()
    {
        var group = Assert.IsType<Button>(YamlComponentBuilder.Parse("""
            type: ButtonGroup
            label: Documents
            section: Paper
            separatorBefore: true
            visibleWhen: state.ready
            enabledWhen: selectionCount > 0
            disabledReason: Select some rows
            buttons:
              - type: Button
                label: Invoice
                actionId: invoice
            items:
              - type: ActionSection
                label: Print
                items:
                  - type: Button
                    label: Labels
                    actionId: printLabels
                  - type: ButtonGroup
                    label: Formats
                    items:
                      - type: Button
                        label: A4
                        actionId: printA4
              - type: MenuSeparator
              - type: Button
                label: Export
                actionId: export
            """));
        Assert.Equal("Documents", group.Label);
        Assert.Equal("Paper", group.Section);
        Assert.True(group.SeparatorBefore);
        Assert.Equal("state.ready", group.VisibleWhen);
        Assert.Equal("selectionCount > 0", group.EnabledWhen);
        Assert.Equal("Select some rows", group.DisabledReason);
        Assert.Equal(["invoice", "printLabels", "", "export"], group.Buttons.Select(b => b.ActionId));
        Assert.Equal([null, "Print", "Print", null], group.Buttons.Select(b => b.Section));
        Assert.True(group.Buttons[3].SeparatorBefore);
        Assert.Equal(["printA4"], group.Buttons[2].Buttons.Select(b => b.ActionId));

        var split = Assert.IsType<Button>(YamlComponentBuilder.Parse("""
            type: ButtonGroup
            primary:
              type: Button
              label: Save
              actionId: save
            items:
              - type: Button
                label: Save and close
                actionId: saveAndClose
            """));
        Assert.Equal("save", split.ActionId);
        Assert.Equal(["saveAndClose"], split.Buttons.Select(b => b.ActionId));
    }

    [Fact]
    public void Proxy_expression_takes_extra_roots_without_changing_the_old_meaning()
    {
        var state = new Dictionary<string, object?> { ["x"] = 2.0 };
        Assert.Equal(true, ProxyExpression.EvaluateWithRoots("selectionCount >= 1 && x == 2", state,
            new Dictionary<string, object?> { ["selectionCount"] = 1 }));
        // without the root, appState is still the browser's alone
        Assert.Same(ProxyExpression.Undefined, ProxyExpression.Evaluate("appState", state, null, null));
        Assert.True(ProxyExpression.NamesRoot("data.ready && x", ["data"]));
        Assert.False(ProxyExpression.NamesRoot("state.data", ["data"]));
    }

    [Fact]
    public void App_header_actions_carry_the_tree_members()
    {
        var action = new AppHeaderAction("go", "Go")
        {
            Section = "S", SeparatorBefore = true, Disabled = true, DisabledReason = "R", Confirm = "C",
            EnabledWhen = "appState.x", VisibleWhen = "appState.y",
        };
        var json = JsonSerializer.Serialize(new AppHeaderActionDto("go", "Go", null, null)
        {
            Section = action.Section, SeparatorBefore = true, Disabled = true, DisabledReason = "R",
            Confirm = "C", EnabledWhen = "appState.x", VisibleWhen = "appState.y",
        }, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        foreach (var key in new[] { "section", "separatorBefore", "disabled", "disabledReason", "confirm", "enabledWhen", "visibleWhen" })
            Assert.Contains($"\"{key}\"", json);
        var plain = JsonSerializer.Serialize(new AppHeaderActionDto("go", "Go", null, null),
            new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.DoesNotContain("section", plain);
        Assert.DoesNotContain("disabled", plain);
    }

    [Fact]
    public void An_app_header_actions_enabled_when_is_rechecked_on_the_app_level_rail()
    {
        HierarchicalHeaderApp.Calls.Clear();
        var handler = Handler();
        RunActionRqDto Purge(string role) => new()
        {
            ServerSideType = typeof(HierarchicalHeaderApp).FullName, ActionId = "purge",
            AppState = new() { ["role"] = JsonSerializer.SerializeToElement(role) },
        };
        var error = Assert.Throws<UserFacingException>(() => handler.Handle(Purge("user")));
        Assert.Equal("Admins only", error.Message);
        Assert.Empty(HierarchicalHeaderApp.Calls);
        handler.Handle(Purge("admin"));
        Assert.Equal(["purge"], HierarchicalHeaderApp.Calls);
        // and the members travel on the shell
        var shell = handler.Handle(new RunActionRqDto { ServerSideType = typeof(HierarchicalHeaderApp).FullName });
        var app = (AppMetadataDto)((ClientSideComponentDto)shell.Fragments.Single().Component!).Metadata;
        var purge = app.ContextActions.Single().Children!.Single();
        Assert.Equal(("Danger", "Purge?", "appState.role === 'admin'", "Admins only"),
            (purge.Section, purge.Confirm, purge.EnabledWhen, purge.DisabledReason));
    }
}
