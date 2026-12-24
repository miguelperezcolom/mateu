using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class AfAddress
{
    public string City { get; set; } = "";
    [Label("Street name"), EyesOnly(Roles = ["boss"])] public string Street { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string Name { get; set; } = "";
}

public class AfPlace
{
    public string City { get; set; } = "";
    public string Street { get; set; } = "";
}

public class AfLine
{
    public string Qty { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string Price { get; set; } = "";
}

public class AfPaidGuest
{
    public string Id { get; set; } = "1";
    public string Open { get; set; } = "";
    [Label("${i18n.pay}"), EyesOnly(Roles = ["boss"])] public string Pay { get; set; } = "";
    [Label("Bonus"), EyesOnly(Roles = ["boss"])] public string Extra { get; set; } = "";
}

public class AfVault
{
    public string Code { get; set; } = "";
}

public class AfGuest
{
    public string Id { get; set; } = "1";
    public string Name { get; set; } = "";
    public string Open { get; set; } = "";
    [ReadOnlyUnless(Roles = ["boss"])] public string Fixed { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "";
    [Label("Yearly pay"), EyesOnly(Roles = ["boss"])] public string Pay { get; set; } = "";
    public AfAddress Address { get; set; } = new();
    [EyesOnly(Roles = ["boss"])] public List<AfVault> Vault { get; set; } = [];
    [EyesOnly(Roles = ["boss"])] public string Order { get; set; } = "";
    public string OrderId { get; set; } = "";
    public string OrderDate { get; set; } = "";
    public List<AfLine> Lines { get; set; } = [];
    public string VaultCode { get; set; } = "";
}

public class AfRow
{
    public string Id { get; set; } = "1";
    public string Name { get; set; } = "";
}

internal static class AfTrail
{
    internal static List<AuditEntry> Rows = [];
    internal static readonly List<Pageable> Asked = [];
    internal static readonly List<string> Searches = [];
    internal static string Manner = "well";

    /// <summary>A trail in memory: the framework pages it.</summary>
    internal static ListingData<AuditEntry> Whole() => ListingData.From(Rows);

    /// <summary>One in a database: found, counted and paged by the application.</summary>
    internal static ListingData<AuditEntry> Paged(string text, AuditFilters filters, Pageable page)
    {
        Asked.Add(page);
        Searches.Add($"{text}|{filters.Action}|{string.Join(",", page.Sort)}");
        var found = Rows.Where(e => $"{e.Who}|{e.Field}|{e.OldValue}|{e.NewValue}".Contains(text ?? "")
            && (string.IsNullOrEmpty(filters.Field) || e.Field == filters.Field)
            && (string.IsNullOrEmpty(filters.Value) || e.NewValue == filters.Value)).ToList();
        if (Manner == "ignores the page") return new ListingData<AuditEntry>(found, found.Count);
        if (Manner == "ignores the page, wrong total") return new ListingData<AuditEntry>(found, 99_999);
        var size = Manner == "answers fewer than asked" ? Math.Min(page.Size, 7) : Manner == "caps the page" ? Math.Min(page.Size, 9) : page.Size;
        var start = page.Page * (Manner == "caps the page" ? page.Size : size);
        long total = Manner switch { "says too few" => 1, "says too many" => 99_999, _ => found.Count };
        return new ListingData<AuditEntry>(found.Skip(start).Take(size).ToList(), total);
    }
}

[UI("af-crud")]
public class AfCrud : Crud<AfGuest>, IAuditable
{
    public override IEnumerable<AfGuest> Fetch(string? search) => [];
    public ListingData<AuditEntry> History(string text, AuditFilters filters, Pageable page) => AfTrail.Whole();
}

[UI("af-paid")]
public class AfPaid : Crud<AfPaidGuest>, IAuditable
{
    public override IEnumerable<AfPaidGuest> Fetch(string? search) => [];
    public ListingData<AuditEntry> History(string text, AuditFilters filters, Pageable page) => AfTrail.Whole();
}

[UI("af-paged")]
public class AfPaged : Crud<AfGuest>, IAuditable
{
    public override IEnumerable<AfGuest> Fetch(string? search) => [];
    public ListingData<AuditEntry> History(string text, AuditFilters filters, Pageable page) => AfTrail.Paged(text, filters, page);
}

[UI("af-listing")]
public class AfListing : IListing<AfRow>, INavigable<AfGuest, string>, IAuditable
{
    public ListingData<AfRow> Search(SearchRequest request) => ListingData<AfRow>.From([]);
    public AfGuest View(string id) => new();
    public ListingData<AuditEntry> History(string text, AuditFilters filters, Pageable page) => AfTrail.Whole();
}

[UI("af-view")]
public class AfView : AfGuest, IAuditable
{
    public ListingData<AuditEntry> History(string text, AuditFilters filters, Pageable page) => AfTrail.Whole();
}

[UI("af-edit")]
public class AfEdit : AutoEditableView<AfGuest>, IAuditable
{
    public override AfGuest Load() => new();
    public override void Persist(AfGuest entity) { }
    public ListingData<AuditEntry> History(string text, AuditFilters filters, Pageable page) => AfTrail.Whole();
}

[UI("af-file")]
public class AfFile : IAuditable
{
    public string Open { get; set; } = "";
    public string Own { get; set; } = "";
    public AfPlace Place { get; set; } = new();
    public ListingData<AuditEntry> History(string text, AuditFilters filters, Pageable page) => AfTrail.Whole();
}

/// <summary>An entry of the History about a field its reader may not see is left out whole, whatever they ask for:
/// Java AuditedFieldsSyncTest, Python test_audited_fields.py, TypeScript auditedFields.test.ts.</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class AuditedFieldsTests : IDisposable
{
    private static readonly string[] Hidden =
    [
        "own", " OWN ", "Own", "Yearly pay", "yearly pay", "pay", "address.street", "address.name", "Address.Street",
        "address-street", "Address / Street name", "street", "vault", "vault.code", "vault[0].code", "code",
        "order", "order.old", "lines[2].price", "lines.2.price", "/lines/2/price", "lines-2-price", "lines.P-1.price", "lines[*].price", "$.lines[2].price", "price", "$.own", "/own", "Guest.own", "own.open", "own[0]", "own:", "own *", "'own'", "P-1: own", "address['street']", "address->street", "address:street", "Guest/address/street", "/vault/0/code",
    ];

    private static readonly string?[] Shown =
    [
        "vaultCode", "Vault code",
        "lines", "lines[2]", "lines.2.qty", "lines.P-1.qty", "orderId", "order_id", "order-id", "Order id", "order-date", "Guest.order-id", "$.address.city",
        "open", "Open", "fixed", "address.city", "address", "name", "P-1 own", "last-own", null,
    ];

    private string? _language;
    private readonly string _specs = Directory.CreateTempSubdirectory("audited-").FullName;

    public AuditedFieldsTests()
    {
        Directory.CreateDirectory(Path.Combine(_specs, "translations"));
        File.WriteAllText(Path.Combine(_specs, "translations", "en.yaml"), "messages: {pay: Yearly wage}\n");
        File.WriteAllText(Path.Combine(_specs, "translations", "es.yaml"), "messages: {pay: Sueldo anual, Bonus: Prima}\n");
        File.WriteAllText(Path.Combine(_specs, "routes.yaml"),
            "type: Routes\nroutes:\n  - {route: p, viewModel: Mateu.Tests.AfFile, layout: page.yaml}\n");
        File.WriteAllText(Path.Combine(_specs, "page.yaml"),
            "layout: {type: VerticalLayout, content: [{type: FormField, id: open, dataType: string}, "
            + "{type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}, "
            + "{type: FormField, id: place-street, dataType: string, eyesOnly: {roles: [boss]}}]}\n");
    }

    public void Dispose() => Directory.Delete(_specs, true);

    private static AuditEntry About(string? field, string value, DateTime? when = null) =>
        new(when ?? new DateTime(2026, 1, 1), $"who-{value}", "update", field, $"old-{value}", $"new-{value}");

    private static List<AuditEntry> Entries() =>
        [.. Hidden.Select((f, i) => About(f, $"HUSH{i}")), .. Shown.Select((f, i) => About(f, $"SEEN{i}"))];

    private (string Said, long Total, List<string?> Fields, List<string?> New, List<int> Groups) Ask(
        string role, Type view, string route, Dictionary<string, object?>? state = null, string action = "search")
    {
        var asked = new Dictionary<string, object?> { ["size"] = 100, ["_mateuAuditHistory"] = true };
        foreach (var (key, value) in state ?? []) asked[key] = value;
        var handler = new SyncHandler(new MateuRegistry(typeof(AfCrud).Assembly), specsDir: _specs, locale: () => _language, identity: () => new Identity(Roles: [role]));
        var said = JsonSerializer.Serialize(handler.Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route == "/p" ? "_empty" : route, ServerSideType = view.FullName!, ActionId = action,
            InitiatorComponentId = "x",
            ComponentState = JsonSerializer.Deserialize<Dictionary<string, object?>>(JsonSerializer.Serialize(asked))!,
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web));
        if (action != "search") return (said, 0, [], [], []);
        var crud = JsonDocument.Parse(said).RootElement.GetProperty("fragments")[0].GetProperty("data").GetProperty("crud");
        var page = crud.GetProperty("page");
        List<string?> Of(string name) => page.GetProperty("content").EnumerateArray()
            .Select(r => r.TryGetProperty(name, out var v) ? v.GetString() : null).ToList();
        return (said, page.GetProperty("totalElements").GetInt64(), Of("field"), Of("newValue"),
            crud.TryGetProperty("groups", out var groups) && groups.ValueKind == JsonValueKind.Array
                ? groups.EnumerateArray().Select(g => g.GetProperty("count").GetInt32()).ToList() : []);
    }

    [Theory]
    [InlineData(typeof(AfCrud), "/af-crud")]
    [InlineData(typeof(AfPaged), "/af-paged")]
    [InlineData(typeof(AfListing), "/af-listing")]
    [InlineData(typeof(AfView), "/af-view")]
    [InlineData(typeof(AfEdit), "/af-edit")]
    public void It_leaves_out_what_is_about_a_field_the_caller_may_not_see(Type view, string route)
    {
        AfTrail.Rows = Entries();
        var staff = Ask("staff", view, route);
        Assert.DoesNotContain("HUSH", staff.Said);
        Assert.Equal(Shown, staff.Fields);
        Assert.Equal(Shown.Length, staff.Total);
        Assert.Equal([Shown.Length], staff.Groups);
        var boss = Ask("boss", view, route);
        Assert.Contains("new-HUSH0", boss.Said);
        Assert.Equal(Hidden.Length + Shown.Length, boss.Fields.Count);
        Assert.Equal(Hidden.Length + Shown.Length, boss.Total);
    }

    [Theory]
    [InlineData("/p")]
    [InlineData("/af-file")]
    public void And_the_layout_file_says_so(string route)
    {
        AfTrail.Rows = [About("own", "HUSH"), About("place.street", "HUSH"), About("place.city", "SEEN"), About("open", "SEEN")];
        var staff = Ask("staff", typeof(AfFile), route);
        Assert.Equal(["place.city", "open"], staff.Fields);
        Assert.DoesNotContain("HUSH", staff.Said);
        Assert.Contains("new-HUSH", Ask("boss", typeof(AfFile), route).Said);
    }

    [Theory]
    [InlineData("en")]
    [InlineData("es")]
    [InlineData("fr")]
    [InlineData(null)]
    public void Whatever_the_language_of_the_label_and_of_the_reader(string? language)
    {
        string[] labels = ["Yearly wage", "Sueldo anual", "${i18n.pay}", "i18n.pay", "Bonus", "Prima"];
        AfTrail.Rows = [.. labels.Select((f, i) => About(f, $"HUSH{i}")), About("open", "SEEN")];
        _language = language;
        var staff = Ask("staff", typeof(AfPaid), "/af-paid");
        Assert.Equal(["open"], staff.Fields);
        Assert.DoesNotContain("HUSH", staff.Said);
        Assert.Equal(labels.Length + 1, Ask("boss", typeof(AfPaid), "/af-paid").Total);
    }

    [Fact]
    public void A_version_with_nothing_for_them_is_no_group()
    {
        AfTrail.Rows = [About("own", "HUSH", new DateTime(2026, 6, 6)), About("open", "SEEN")];
        Assert.Single(Ask("staff", typeof(AfPaged), "/af-paged").Groups);
        Assert.Equal(2, Ask("boss", typeof(AfPaged), "/af-paged").Groups.Count);
    }

    [Fact]
    public void Of_a_trail_the_application_pages_every_page_and_the_total_are_of_what_they_may_see()
    {
        AfTrail.Rows = Enumerable.Range(0, 1300).Select(i => i % 2 == 1 ? About("own", $"HUSH{i}") : About("open", $"SEEN{i}")).ToList();
        var third = new Dictionary<string, object?> { ["page"] = 2, ["size"] = 10 };
        var staff = Ask("staff", typeof(AfPaged), "/af-paged", third);
        Assert.Equal(650, staff.Total);
        Assert.Equal(Enumerable.Range(0, 10).Select(i => $"new-SEEN{40 + i * 2}"), staff.New);
        AfTrail.Asked.Clear();
        Assert.Equal(1300, Ask("boss", typeof(AfPaged), "/af-paged", third).Total);
        Assert.Equal((2, 10), Assert.Single(AfTrail.Asked) is var asked ? (asked.Page, asked.Size) : default);
    }

    [Theory]
    [InlineData("""{"searchText":"new-HUSH0"}""")]
    [InlineData("""{"value":"new-HUSH0"}""")]
    [InlineData("""{"field":"own"}""")]
    [InlineData("""{"searchText":"new-HUSH0","size":1,"page":7}""")]
    [InlineData("""{"searchText":"new-HUSH0","sort":[{"fieldId":"newValue","direction":"descending"}]}""")]
    public void Asking_for_it_says_no_more_than_asking_for_nothing(string state)
    {
        AfTrail.Rows = Entries();
        var asked = JsonSerializer.Deserialize<Dictionary<string, object?>>(state);
        var staff = Ask("staff", typeof(AfPaged), "/af-paged", asked);
        Assert.Equal(0, staff.Total);
        Assert.Empty(staff.Fields);
        Assert.Empty(staff.Groups);
        Assert.Equal(1, Ask("boss", typeof(AfPaged), "/af-paged", asked).Total);
    }

    private static List<AuditEntry> Alternating(int many) =>
        Enumerable.Range(0, many).Select(i => i % 2 == 1 ? About("own", $"HUSH{i}") : About("open", $"SEEN{i}")).ToList();

    [Theory]
    [InlineData("ignores the page")]
    [InlineData("ignores the page, wrong total")]
    [InlineData("answers fewer than asked")]
    [InlineData("caps the page")]
    [InlineData("says too few")]
    [InlineData("says too many")]
    public void Of_a_trail_paged_badly_each_entry_once(string manner)
    {
        AfTrail.Manner = manner;
        try
        {
            foreach (var many in new[] { 20, 900 })
            {
                AfTrail.Rows = Alternating(many);
                AfTrail.Asked.Clear();
                var staff = Ask("staff", typeof(AfPaged), "/af-paged", new() { ["size"] = 5000 });
                Assert.Equal(Enumerable.Range(0, many / 2).Select(i => $"new-SEEN{i * 2}"), staff.New);
                Assert.Equal(many / 2, staff.Total);
                Assert.True(AfTrail.Asked.Count < 200);
            }
            Assert.Contains("new-HUSH1", Ask("boss", typeof(AfPaged), "/af-paged", new() { ["size"] = 5000 }).Said);
        }
        finally { AfTrail.Manner = "well"; }
    }

    [Fact]
    public void It_is_read_up_to_a_limit()
    {
        AfTrail.Rows = Alternating(10_400);
        Assert.Equal(5000, Ask("staff", typeof(AfPaged), "/af-paged", new() { ["size"] = 10 }).Total);
        Assert.Equal(10_400, Ask("boss", typeof(AfPaged), "/af-paged", new() { ["size"] = 10 }).Total);
    }

    [Fact]
    public void Every_call_asks_what_the_caller_asked()
    {
        AfTrail.Rows = Enumerable.Range(0, 1300).Select(i => About("open", $"SEEN{i}")).ToList();
        AfTrail.Searches.Clear();
        Ask("staff", typeof(AfPaged), "/af-paged", JsonSerializer.Deserialize<Dictionary<string, object?>>(
            """{"searchText":"SEEN","action":"update","sort":[{"fieldId":"who","direction":"descending"}]}"""));
        Assert.Equal(3, AfTrail.Searches.Count);
        Assert.StartsWith("SEEN|update|SortSpec", Assert.Single(AfTrail.Searches.Distinct()));
    }

    [Fact]
    public void The_dialog_itself_brings_none()
    {
        AfTrail.Rows = Entries();
        Assert.DoesNotContain("HUSH", Ask("staff", typeof(AfCrud), "/af-crud", action: "history").Said);
    }
}
