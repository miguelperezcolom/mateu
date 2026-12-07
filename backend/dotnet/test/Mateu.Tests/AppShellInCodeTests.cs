using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>A code shell's lists come BEFORE the app class's, its bell and chromeless switch reach
/// the capabilities, and an IWidgetSupplier wins over [Widget] properties (the .NET mirror of
/// Python's test_app_shell_in_code.py and Java's AppSupplierSyncTest).</summary>
public class AppShellInCodeTests
{
    [UI("shell-lists"), App("Lists")]
    public class ShellListsApp : IAppSupplier, IAppActionsSupplier
    {
        public AppShell GetApp() => new("Lists")
        {
            HeaderActions = [new AppHeaderAction("mine", "Mine") { Route = "/r" }],
            Notifications = new AppNotificationsSource(new RestDataSource { Ref = "inbox" }),
            Chromeless = true,
        };

        public IReadOnlyList<AppHeaderAction> AppActions() => [new AppHeaderAction("theirs", "Theirs")];
    }

    [UI("both-widgets"), App("Both")]
    public class BothWidgetsApp : IWidgetSupplier
    {
        [Widget] public Text Ignored { get; } = new("field");

        public IReadOnlyList<IComponent> Widgets() => [new Text("supplied")];
    }

    private static ClientSideComponentDto Map(Type app) => new ReflectionMapper().MapApp(app);

    [Fact]
    public void A_code_shells_header_actions_come_first_and_their_routes_are_absolute()
    {
        var actions = ((AppMetadataDto)Map(typeof(ShellListsApp)).Metadata).ContextActions;
        Assert.Equal(["mine", "theirs"], actions.Select(a => a.ActionId));
        Assert.Equal("/shell-lists/r", actions[0].Route);
    }

    [Fact]
    public void A_code_shell_turns_on_the_bell_over_its_source_and_chromeless_implies_the_command_center()
    {
        var meta = (AppMetadataDto)Map(typeof(ShellListsApp)).Metadata;
        Assert.True(meta.NotificationsEnabled);
        Assert.Equal("inbox", meta.NotificationsSource?.Ref);
        Assert.True(meta.Chromeless);
        Assert.True(meta.CommandCenterEnabled);
        Assert.Contains("notifications", meta.RequiredCapabilities);
        Assert.Contains("command-center", meta.RequiredCapabilities);
    }

    [Fact]
    public void A_widget_supplier_wins_over_widget_properties()
    {
        var widgets = Map(typeof(BothWidgetsApp)).Children;
        var only = Assert.IsType<ClientSideComponentDto>(Assert.Single(widgets));
        Assert.Equal("widgets", only.Slot);
        Assert.Equal("supplied", ((TextMetadataDto)only.Metadata).Text);
    }
}
