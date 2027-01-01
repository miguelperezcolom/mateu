using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("c4-mail")]
public class C4Mail
{
    [Stereotype("combobox"), AllowCustomValue] public string Subject { get; set; } = "Hi";
    [Stereotype("combobox")] public string Folder { get; set; } = "Inbox";

    [Action] public UICommandDto Next() => UICommandDto.Focus("folder");
}

public class C4Guest
{
    public string Name { get; set; } = "";
}

[UI("c4-stay")]
public class C4Stay
{
    [NotCreatable, NotDeletable] public List<C4Guest> Guests { get; set; } = [];
    public List<C4Guest> Visitors { get; set; } = [];
}

public class C4Record : IBannerSupplier
{
    public string Id { get; set; } = "1";
    public string Guest { get; set; } = "Ann";

    public IReadOnlyList<PageBanner> Banners() => [new PageBanner(BannerTheme.Warning, "Overdue", "Since May")];

    [Button] public Message Pay() => new($"paid {Guest}");
    [Toolbar] public Message Send() => new($"sent {Guest}");
}

[UI("c4-stays")]
public class C4Stays : IListing<C4Record>, INavigable<C4Record, string>
{
    public ListingData<C4Record> Search(SearchRequest request) => ListingData.Of(new C4Record());
    public C4Record View(string id) => new();
}

[UI("c4-edited")]
public class C4Edited : C4Stays, IEditable<C4Record, string>
{
    public C4Record Edit(string id) => new();
    public string Save(C4Record editor) => "1";
}

[UI("c4-plain")]
public class C4Plain : IListing<C4Record>
{
    public ListingData<C4Record> Search(SearchRequest request) => ListingData.Of(new C4Record());
    [ListToolbarButton] public Message ArchiveAll() => new("archived");
}

/// <summary>What the cases added in Java (ports 3).</summary>
public class Case4PortsTests
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(Case4PortsTests).Assembly));

    private static string Ask(string route, string? action = null, Type? type = null,
        Dictionary<string, object?>? state = null)
    {
        try
        {
            return JsonSerializer.SerializeToNode(Handler.Handle(new RunActionRqDto
            {
                Route = route, ConsumedRoute = route.Split('/')[0], ActionId = action, ServerSideType = type?.FullName,
                InitiatorComponentId = "page", ComponentState = state ?? new(), Parameters = new(),
            }), Json)!.ToJsonString();
        }
        catch (Exception e) { return "refused: " + e.Message; }
    }

    [Fact]
    public void A_combobox_takes_what_is_typed_and_the_server_moves_the_focus()
    {
        Assert.Equal(2, Ask("c4-mail").Split("\"allowCustomValue\":true").Length);
        Assert.Contains("\"type\":\"Focus\",\"data\":\"folder\"", Ask("c4-mail", "next", typeof(C4Mail)));
    }

    [Fact]
    public void Fixed_rows_are_neither_advertised_nor_served()
    {
        var loaded = Ask("c4-stay");
        Assert.Contains("\"rowsNotCreatable\":true", loaded);
        Assert.Contains("\"rowsNotDeletable\":true", loaded);
        Assert.Contains("visitors_add", loaded);
        foreach (var gone in new[] { "guests_add", "guests_create", "guests_remove" }) Assert.DoesNotContain(gone, loaded);
        var rows = new Dictionary<string, object?>
        {
            ["guests"] = JsonSerializer.SerializeToElement(new[] { new { name = "Ann", _rowNumber = 0 } }),
        };
        foreach (var action in new[] { "guests_add", "guests_create", "guests_remove" })
        {
            var answer = Ask("c4-stay", action, typeof(C4Stay), rows);
            Assert.Contains("The rows of this list are fixed.", answer);
            Assert.DoesNotContain("_rowNumber", answer);
        }
    }

    [Fact]
    public void A_record_only_opened_shows_and_runs_its_banners_and_buttons()
    {
        var page = Ask("c4-stays/1");
        Assert.Contains("Overdue", page);
        Assert.Contains("\"actionId\":\"action-on-view-pay\"", page);
        Assert.Contains("\"actionId\":\"action-on-view-send\"", page);
        Assert.Contains("paid Ann", Ask("c4-stays/1", "action-on-view-pay", typeof(C4Stays)));
    }

    [Fact]
    public void The_edit_form_shows_the_banners()
    {
        Assert.Contains("Overdue", Ask("c4-edited/1/edit"));
        Assert.DoesNotContain("action-on-view-pay", Ask("c4-edited/1"));
    }

    [Fact]
    public void A_bulk_button_brings_the_boxes_and_reads_as_words()
    {
        var page = Ask("c4-plain");
        Assert.Contains("\"rowsSelectionEnabled\":true", page);
        Assert.Contains("\"label\":\"Archive all\"", page);
        Assert.Contains("\"rowsSelectedRequired\":true", page);
    }
}
