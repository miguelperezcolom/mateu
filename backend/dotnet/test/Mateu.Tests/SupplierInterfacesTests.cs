using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

// ── Stubs ─────────────────────────────────────────────────────────────────────────────────────

[UI("supplier-hydration")]
public class HydratedView : IHydratable, IPostHydrationHandler
{
    public string? Trace { get; set; } = "";

    public void Hydrate() => Trace += "hydrate;";

    public void OnHydrated() => Trace += "onHydrated;";

    [Action]
    public object Touch() => this;
}

[UI("supplier-buttons")]
public class GatedButtons : IVisibilitySupplier, IDisabledSupplier
{
    public string? Name { get; set; } = "x";

    [Toolbar]
    public void Approve() { }

    [Toolbar]
    public void Purge() { }

    [Button]
    public void Archive() { }

    public bool IsHidden(string memberName) => memberName == nameof(Purge);

    public bool IsDisabled(string memberName) => memberName == nameof(Archive);
}

[UI("supplier-tab-title"), PageTitle("Static tab title")]
public class TabTitled : IPageTitleSupplier
{
    public string? Name { get; set; } = "x";

    public string? PageTitle() => "Booking 42 — Hotel";
}

/// <summary>The supplier interfaces beyond what the conformance corpus pins (page-suppliers,
/// page-title, field-suppliers): the hydration hooks' order, [Toolbar]/[Button] methods hidden or
/// disabled by the view per request, and the window title an IPageTitleSupplier names. (Mirror of
/// Python's test_supplier_interfaces.py and Java's SuppliersAndFilesSyncTest /
/// PageHeaderSourcesSyncTest.)</summary>
public class SupplierInterfacesTests
{
    private static SyncHandler Handler() => new(new MateuRegistry(typeof(HydratedView).Assembly));

    private static ServerSideComponentDto Load(string route) =>
        (ServerSideComponentDto)Handler().Handle(new RunActionRqDto { Route = route, ConsumedRoute = route })
            .Fragments[0].Component!;

    private static PageMetadataDto PageOf(ServerSideComponentDto component) =>
        (PageMetadataDto)((ClientSideComponentDto)component.Children[0]).Metadata;

    [Fact]
    public void Hydrate_runs_after_binding_and_before_OnHydrated()
    {
        var increment = Handler().Handle(new RunActionRqDto
        {
            Route = "supplier-hydration", ConsumedRoute = "supplier-hydration",
            ServerSideType = typeof(HydratedView).FullName, ActionId = "touch",
            ComponentState = new Dictionary<string, object?> { ["trace"] = "bound;" },
        });
        var state = (IReadOnlyDictionary<string, object?>)((ServerSideComponentDto)increment.Fragments[0].Component!).InitialData!;
        Assert.Equal("bound;hydrate;onHydrated;", state["trace"]);
    }

    [Fact]
    public void A_hidden_button_method_is_neither_drawn_nor_advertised_and_a_disabled_one_is_inert()
    {
        var component = Load("supplier-buttons");
        var page = PageOf(component);
        Assert.Equal(["approve"], page.Toolbar.Select(b => b.ActionId));
        Assert.Equal([("archive", true)], page.Buttons.Select(b => (b.ActionId, b.Disabled)));
        Assert.DoesNotContain(component.Actions, a => a.Id == "purge");
    }

    [Fact]
    public void The_page_title_supplier_wins_for_the_tab_and_names_the_window()
    {
        var increment = Handler().Handle(new RunActionRqDto { Route = "supplier-tab-title", ConsumedRoute = "supplier-tab-title" });
        var page = PageOf((ServerSideComponentDto)increment.Fragments[0].Component!);
        Assert.Equal("Booking 42 — Hotel", page.PageTitle);
        Assert.Contains(increment.Commands, c => c.Type == "SetWindowTitle" && Equals(c.Data, "Booking 42 — Hotel"));
    }
}
