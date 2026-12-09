using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

// Saved listing views kept on the server — mirrors Java's SavedViewsSyncTest.

[UI("sv-app")]
[App("Saved views")]
public class SavedViewsApp;

public class SavedViewsTests
{
    // each test its own store: the default one is process-wide
    private readonly InMemorySavedViewStore _store = new();

    private SyncHandler Handler(string? principal, bool server = true) =>
        new(new MateuRegistry(typeof(SavedViewsTests).Assembly))
        {
            Principal = () => principal, SavedViewStore = _store, SavedViewsServerStorage = server,
        };

    /// <summary>Parameters as the browser sends them (JSON).</summary>
    private static Dictionary<string, object?> Json(object parameters) =>
        JsonSerializer.Deserialize<Dictionary<string, object?>>(JsonSerializer.Serialize(parameters))!;

    private UIIncrementDto Run(string? who, string action, object parameters, bool server = true) =>
        Handler(who, server).Handle(new RunActionRqDto
        {
            ServerSideType = typeof(SavedViewsApp).FullName, Route = "/sv-app",
            ActionId = "_saved-views-" + action, Parameters = Json(parameters),
        });

    private static List<Dictionary<string, object?>> Views(UIIncrementDto increment) =>
        (List<Dictionary<string, object?>>)((Dictionary<string, object?>)increment.Fragments[0].Data!)["_savedViews"]!;

    [Fact]
    public void Save_list_delete_and_the_default_view()
    {
        Assert.Empty(Views(Run("ana", "list", new { scope = "/orders" })));
        var saved = Views(Run("ana", "save", new
        {
            scope = "/orders", name = "  Open ACME  ",
            values = new Dictionary<string, object?> { ["searchText"] = "acme", ["status"] = new[] { "OPEN", "HELD" }, ["total_from"] = 100, ["empty"] = "" },
        }));
        var first = Assert.Single(saved);
        Assert.Equal("Open ACME", first["name"]);
        Assert.Equal(false, first["isDefault"]);
        var values = (IReadOnlyDictionary<string, object?>)first["values"]!;
        Assert.Equal(new[] { "searchText", "status", "total_from" }, values.Keys.OrderBy(k => k, StringComparer.Ordinal));
        Assert.Equal(100L, values["total_from"]);

        Run("ana", "save", new { scope = "/orders", name = "Mine", values = new { owner = "me" } });
        Assert.Equal(new object?[] { false, true },
            Views(Run("ana", "default", new { scope = "/orders", name = "Mine" })).Select(v => v["isDefault"]));
        Assert.Equal(new object?[] { true, false },
            Views(Run("ana", "default", new { scope = "/orders", name = "Open ACME" })).Select(v => v["isDefault"]));
        Assert.Equal(new object?[] { false, false },
            Views(Run("ana", "default", new { scope = "/orders", name = (string?)null })).Select(v => v["isDefault"]));

        Run("ana", "save", new { scope = "/orders", name = "Mine", values = new { owner = "you" } });
        Assert.Equal(2, Views(Run("ana", "list", new { scope = "/orders" })).Count);
        Assert.Equal(new[] { "Open ACME" },
            Views(Run("ana", "delete", new { scope = "/orders", name = "Mine" })).Select(v => v["name"]));
        Assert.Empty(Views(Run("ana", "list", new { scope = "/invoices" })));
    }

    [Fact]
    public void A_view_is_renamed_keeping_its_values_and_its_star()
    {
        Run("ana", "save", new { scope = "/orders", name = "Big", values = new { status = "OPEN", _sort = new[] { "total:descending" }, _pageSize = 50 } });
        Run("ana", "save", new { scope = "/orders", name = "Other", values = new { x = 1 } });
        Run("ana", "default", new { scope = "/orders", name = "Big" });
        var renamed = Views(Run("ana", "rename", new { scope = "/orders", name = "Big", newName = " Big orders " }));
        var big = Assert.Single(renamed, v => (string?)v["name"] == "Big orders");
        Assert.Equal(true, big["isDefault"]);
        Assert.DoesNotContain(renamed, v => (string?)v["name"] == "Big");
        Assert.Equal("A view with that name already exists.",
            Assert.Throws<UserFacingException>(() => Run("ana", "rename", new { scope = "/orders", name = "Other", newName = "Big orders" })).Message);
        Assert.Equal("That view no longer exists.",
            Assert.Throws<UserFacingException>(() => Run("ana", "rename", new { scope = "/orders", name = "Gone", newName = "X" })).Message);
    }

    [Fact]
    public void A_caller_never_sees_somebody_elses_views()
    {
        Run("ana", "save", new { scope = "/orders", name = "Ana's", values = new { searchText = "x" } });
        Assert.Empty(Views(Run("bob", "list", new { scope = "/orders", owner = "ana" })));
        Run("bob", "delete", new { scope = "/orders", name = "Ana's" });
        Assert.Single(Views(Run("ana", "list", new { scope = "/orders" })));
    }

    [Fact]
    public void Anonymous_callers_and_browser_storage_are_refused()
    {
        Assert.Throws<MateuForbiddenException>(() => Run(null, "list", new { scope = "/orders" }));
        Assert.Throws<MateuForbiddenException>(() => Run("ana", "list", new { scope = "/orders" }, server: false));
        Assert.False(Handler(null).SavedViewsOnServer());
        Assert.True(Handler("ana").SavedViewsOnServer());
        Assert.False(Handler("ana", server: false).SavedViewsOnServer());
    }

    [Fact]
    public void What_the_browser_sends_is_checked()
    {
        string Refusal(object parameters, string action = "save") =>
            Assert.Throws<UserFacingException>(() => Run("ana", action, parameters)).Message;
        Assert.Equal("Give the view a name.", Refusal(new { scope = "/o", name = " ", values = new { a = "b" } }));
        Assert.Equal("That name is too long.", Refusal(new { scope = "/o", name = new string('x', 101), values = new { a = "b" } }));
        Assert.Equal("Apply some filters first.", Refusal(new { scope = "/o", name = "E", values = new { a = "" } }));
        Assert.Equal("That view cannot be saved.", Refusal(new { scope = "/o", name = "N", values = new { a = new { b = 1 } } }));
        Assert.Equal("That view cannot be saved.", Refusal(new { scope = "/o", name = "H", values = new { a = new string('y', 2001) } }));
        Assert.Equal("Which listing?", Refusal(new { scope = "" }, "list"));
        Assert.Equal("That view no longer exists.", Refusal(new { scope = "/o", name = "Nope" }, "default"));
    }

    [Fact]
    public void A_listing_keeps_at_most_fifty_views()
    {
        for (var i = 0; i < SavedViews.MaxViewsPerListing; i++)
            Run("ana", "save", new { scope = "/many", name = "v" + i, values = new { n = i } });
        Assert.Equal("This listing has too many saved views. Delete some first.",
            Assert.Throws<UserFacingException>(() => Run("ana", "save", new { scope = "/many", name = "one more", values = new { n = 0 } })).Message);
        Assert.Equal(SavedViews.MaxViewsPerListing,
            Views(Run("ana", "save", new { scope = "/many", name = "v0", values = new { n = 99 } })).Count);
    }
}
