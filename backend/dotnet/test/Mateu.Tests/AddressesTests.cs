using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class AddressedExtra
{
    public string Note { get; set; } = "";
    [Button] public void Accept() => AddressedList.Did.Add("accept");
}

public class AddressedRoom
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public AddressedExtra Extra { get; set; } = new();
}

public abstract class AddressedList : Crud<AddressedRoom>
{
    public static readonly List<string> Did = [];
    public override IEnumerable<AddressedRoom> Fetch(string? search) =>
        [new() { Id = "7", Name = "SEVEN" }, new() { Id = "8", Name = "EIGHT" }];
    public override AddressedRoom? Get(string id) => Fetch(null).FirstOrDefault(r => r.Id == id);
    public override void Save(AddressedRoom room)
    {
        if (room.Id == "") room.Id = "9";
        Did.Add("save " + room.Id);
    }

    public override void Delete(string id) => Did.Add("delete " + id);
}

[UI("/addressed")]
public class AddressedRooms : AddressedList, IRestorable<string>
{
    public void RestoreAllById(IReadOnlyList<string> ids) => Did.AddRange(ids.Select(id => "restore " + id));

    [ListToolbarButton]
    public void Mark(List<AddressedRoom> rows) => Did.AddRange(rows.Select(r => "mark " + r.Id));

    [ViewToolbarButton]
    public Message Approve(AddressedRoom room)
    {
        Did.Add("approve " + room.Id);
        return new Message("approved");
    }
}

[UI("/addressed-drawer")]
public class AddressedDrawer : AddressedList
{
    public override bool EditInDrawer => true;
    public override CrudDisplay Display => CrudDisplay.Defaults with { SaveAndNext = Toggle.On };
    public override string? NextIdAfter(string currentId) => currentId == "7" ? "8" : "7";
}

public class AddressedNested : AddressedList;

public class AddressedMounted : AddressedList;

[UI("/addressed-inline")]
[InlineEditing]
public class AddressedInline : AddressedList;

public class AddressedByHand
{
    [EditableOnlyWhenCreating] public string Id { get; set; } = "";
    public string Name { get; set; } = "";
}

[UI("/addressed-typed")]
public class AddressedTyped : Crud<AddressedByHand>
{
    public override IEnumerable<AddressedByHand> Fetch(string? search) =>
        [new() { Id = "7", Name = "SEVEN" }, new() { Id = "8", Name = "EIGHT" }];
    public override AddressedByHand? Get(string id) => Fetch(null).FirstOrDefault(r => r.Id == id);
    public override void Save(AddressedByHand room) => AddressedList.Did.Add("save " + room.Id);
    public override void Delete(string id) => AddressedList.Did.Add("delete " + id);
}

/// <summary>The list that finds record 7 under 07, too.</summary>
[UI("/addressed-loose")]
public class AddressedLoose : AddressedTyped
{
    public override AddressedByHand? Get(string id) => base.Get(id.Trim().TrimStart('+', '0'));
}

/// <summary>The list that writes its own save and create.</summary>
[UI("/addressed-hand")]
public class AddressedHand : IListing<AddressedByHand>, INavigable<AddressedByHand, string>, IEditable<AddressedByHand, string>,
    ICreatable<AddressedByHand, string>, IDeletable<string>
{
    public ListingData<AddressedByHand> Search(SearchRequest request) => ListingData<AddressedByHand>.From(new AddressedTyped().Fetch(null));
    public AddressedByHand View(string id) => Edit(id);
    public AddressedByHand Edit(string id) => new AddressedTyped().Get(id)!;
    public string Save(AddressedByHand editor) => Written("save ", editor.Id);
    public AddressedByHand CreationForm() => new();
    public string Create(AddressedByHand form) => Written("create ", form.Id);
    public void DeleteAllById(IReadOnlyList<string> ids) => AddressedList.Did.AddRange(ids.Select(id => "delete " + id));

    private static string Written(string how, string id)
    {
        AddressedList.Did.Add(how + id);
        return id;
    }
}

public class AddressedNumber
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
}

/// <summary>The list that writes its own save, whose ids are numbers.</summary>
[UI("/addressed-numbers")]
public class AddressedNumbered : IListing<AddressedNumber>, INavigable<AddressedNumber, int>, IEditable<AddressedNumber, int>
{
    public ListingData<AddressedNumber> Search(SearchRequest request) => ListingData<AddressedNumber>.From([Edit(7), Edit(8)]);
    public AddressedNumber View(int id) => Edit(id);
    public AddressedNumber Edit(int id) => id is 7 or 8 ? new() { Id = id, Name = id == 7 ? "SEVEN" : "EIGHT" } : null!;
    public int Save(AddressedNumber editor)
    {
        AddressedList.Did.Add("save " + editor.Id);
        return editor.Id;
    }
}

/// <summary>The list with two addresses in the routes file.</summary>
public class AddressedTwice : AddressedList;

/// <summary>The list inside a page.</summary>
public class AddressedWithin : AddressedList;

[UI("/addressed-page")]
public class AddressedPage
{
    public string Name { get; set; } = "Page";
    [Subresource] public AddressedWithin? Rooms { get; set; }
}

public class AddressedHouse
{
    [Subresource] public AddressedWithin? Rooms { get; set; }
}

/// <summary>The page whose items show the list.</summary>
[UI("/addressed-street")]
public class AddressedStreet
{
    public List<AddressedHouse> Houses { get; set; } = [];
}

/// <summary>The page that only the routes file names.</summary>
public class AddressedFolder
{
    [Subresource] public AddressedWithin? Rooms { get; set; }
}

/// <summary>The list that only a menu shows.</summary>
public class AddressedInMenus : AddressedList;

[UI("/addressed-front-desk")]
[App("Front desk")]
public class AddressedFrontDesk
{
    [MenuItem("Rooms")] public AddressedInMenus Rooms() => new();
}

/// <summary>The record whose page shows the list.</summary>
public class AddressedPerson
{
    public string Id { get; set; } = "";
    [Subresource] public AddressedWithin? Rooms { get; set; }
}

[UI("/addressed-people")]
public class AddressedPeople : Crud<AddressedPerson>
{
    public override IEnumerable<AddressedPerson> Fetch(string? search) => [];
}

[UI("/addressed-closed/7")]
public class AddressedClosed
{
    public string Name { get; set; } = "Closed";
}

[UI("/addressed-desk")]
[App("Desk", Presence = true)]
public class AddressedDesk;

/// <summary>conformance/who-sees-what/addresses.json: the address of a record says who may open it, however it is
/// written and wherever the request names the record. Java, Python and TypeScript run the same table.</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class AddressesTests
{
    private static readonly JsonObject Table = Read();
    /// <summary>The only address that asks for the role.</summary>
    private static readonly Dictionary<string, string> Alone = new()
    {
        ["page"] = "addressed-closed/7",
        ["unknown"] = "addressed-stays/7",
        ["tied"] = "addressed-page/rooms/7",
        ["below"] = "addressed-people/:id/rooms/7",
        ["bound"] = "addressed-folders/:folder/rooms/:id",
        ["deep"] = "addressed-street/houses/:house/rooms/:id",
        ["menu"] = "addressed-front-desk/rooms/:id",
        ["served"] = "addressed-desk/addressed/:id",
    };
    private static readonly Dictionary<string, Type> Lists = new()
    {
        ["rooms"] = typeof(AddressedRooms), ["drawer"] = typeof(AddressedDrawer), ["inline"] = typeof(AddressedInline), ["typed"] = typeof(AddressedTyped),
        ["nested"] = typeof(AddressedNested), ["mounted"] = typeof(AddressedMounted),
        ["loose"] = typeof(AddressedLoose), ["byhand"] = typeof(AddressedHand), ["numbered"] = typeof(AddressedNumbered), ["twice"] = typeof(AddressedTwice), ["within"] = typeof(AddressedWithin),
        ["menus"] = typeof(AddressedInMenus),
    };

    private static JsonObject Read()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "who-sees-what"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "who-sees-what", "addresses.json")))!;
    }

    public static IEnumerable<object[]> Cases() =>
        from closed in new[] { "closed", "one", "edit", "new" }.Concat(Alone.Keys)
        from c in Table[closed]!.AsArray()
        where c!["notIn"]?.AsArray().Any(n => $"{n}" == "dotnet") != true
        select new object[] { closed, $"{c!["name"]}" };

    private static SyncHandler Server(string closed, string who)
    {
        var id = closed switch { "one" => "7", "edit" => ":id/edit", "new" => "new", _ => ":id" };
        var root = Directory.CreateTempSubdirectory("addresses-").FullName;
        File.WriteAllText(Path.Combine(root, "routes.yaml"), "type: Routes\nroutes:\n" + string.Concat(
            new[] { "addressed", "addressed-drawer", "addressed-inline", "addressed-typed", "addressed-loose", "addressed-hand", "addressed-numbers" }
                .Select(list => $"  - {{route: '{list}/{id}', access: {{roles: [boss]}}}}\n"))
            + string.Concat(new[] { "front", "back" }.Select(at => $"  - {{route: 'addressed-{at}/list', viewModel: {typeof(AddressedTwice).FullName}}}\n"))
            + $"  - {{route: 'addressed-back/list/{id}', access: {{roles: [boss]}}}}\n"
            + $"  - {{route: 'addressed-guests/:guest/rooms', viewModel: {typeof(AddressedNested).FullName}}}\n"
            + $"  - {{route: 'addressed-guests/:guest/rooms/{id}', access: {{roles: [boss]}}}}\n");
        Directory.CreateDirectory(Path.Combine(root, "shop"));
        File.WriteAllText(Path.Combine(root, "shop", "routes.yaml"), "type: Routes\nbasePath: /addressed-shop\nroutes:\n"
            + $"  - {{route: list, viewModel: {typeof(AddressedMounted).FullName}}}\n"
            + $"  - {{route: 'list/{id}', access: {{roles: [boss]}}}}\n");
        if (Alone.TryGetValue(closed, out var at))
        {
            Directory.Delete(Path.Combine(root, "shop"), true);
            File.WriteAllText(Path.Combine(root, "routes.yaml"), $"type: Routes\nroutes:\n  - {{route: '{at}', access: {{roles: [boss]}}}}\n"
                + $"  - {{route: 'addressed-folders/:folder', viewModel: {typeof(AddressedFolder).FullName}}}\n");
        }
        return new SyncHandler(new MateuRegistry(typeof(AddressesTests).Assembly), specsDir: root, identity: () => new Identity(Roles: [who]))
        {
            Principal = () => who, PresenceStore = new InMemoryPresenceStore(),
        };
    }

    private static Dictionary<string, object?> Of(JsonNode? values) =>
        values is null ? [] : JsonSerializer.Deserialize<Dictionary<string, object?>>(values.ToJsonString())!;

    private static (bool Refused, bool Shows, string Did) Ask(string closed, JsonNode c, string who, bool asRecord = false)
    {
        var type = Lists[$"{c["list"]}"];
        var list = $"{c["list"]}" switch
        {
            "nested" => "/addressed-guests/3/rooms",
            "mounted" => "/addressed-shop/list",
            "twice" => "/addressed-front/list",
            "within" => "/_subresource/AddressedPage/rooms",
            "menus" => "/addressed-front-desk/rooms",
            _ => "/" + type.GetCustomAttributes(typeof(UIAttribute), true).Cast<UIAttribute>().Single().Route.Trim('/'),
        };
        AddressedList.Did.Clear();
        try
        {
            var answer = JsonSerializer.Serialize(Server(closed, who).Handle(new RunActionRqDto
            {
                Route = c["address"] is { } at ? $"{at}" : list + $"{c["under"]}", ConsumedRoute = c is JsonObject o && o.ContainsKey("consumed") ? (string?)c["consumed"] : list, ServerSideType = asRecord ? typeof(AddressedRoom).FullName : type.FullName, ActionId = $"{c["action"]}",
                ComponentState = Of(c["state"]), Parameters = Of(c["parameters"]),
            }));
            return (false, answer.Contains("SEVEN") && !answer.Contains("EIGHT"), string.Join(";", AddressedList.Did));
        }
        catch (UserFacingException)
        {
            return (false, false, string.Join(";", AddressedList.Did));
        }
        catch (MateuForbiddenException)
        {
            return (true, false, string.Join(";", AddressedList.Did));
        }
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void The_address_of_a_record_says_who_opens_it(string closed, string name)
    {
        var c = Table[closed]!.AsArray().Single(x => $"{x!["name"]}" == name)!;
        var boss = Ask(closed, c, "boss");
        var staff = Ask(closed, c, "staff");

        if (c["nowhere"]?.AsArray().Any(n => $"{n}" == "dotnet") == true)
        {
            Assert.Equal(((false, ""), (false, "")), ((boss.Shows, boss.Did), (staff.Shows, staff.Did)));
            return;
        }
        Assert.False(boss.Refused);
        if (c["shows"] is not null) Assert.True(boss.Shows);
        if (c["does"] is { } does) Assert.Equal($"{does}", boss.Did);
        switch ($"{c["staff"]}")
        {
            case "refused": Assert.Equal((true, false, ""), staff); break;
            case "allowed": Assert.Equal(boss, staff); break;
            default:
                Assert.False(staff.Shows);
                Assert.DoesNotContain("7", staff.Did);
                break;
        }
        // no route of this server serves the class of a record, but whoever sends it gets nothing either
        if (c["entity"] is not null) Assert.Equal("", Ask(closed, c, "staff", asRecord: true).Did);
        foreach (var consumed in new[] { "", "_empty", "/addressed-elsewhere", null })
        {
            var varied = c.DeepClone();
            varied["consumed"] = consumed;
            staff = Ask(closed, varied, "staff");
            if ($"{c["staff"]}" == "allowed") Assert.Equal(Ask(closed, varied, "boss"), staff);
            else Assert.True(!staff.Shows && !staff.Did.Contains('7'), consumed);
        }
    }

    [Fact]
    public void An_address_is_read_in_its_final_form()
    {
        foreach (var pair in Table["final"]!.AsArray())
            Assert.Equal($"{pair![1]}", RouteRegistry.Final($"{pair[0]}"));
        Assert.Null(RouteRegistry.Final(null));
    }

    [Fact]
    public void Who_may_not_open_a_record_is_not_told_who_is_on_it()
    {
        var presence = Table["presence"]!;
        foreach (var route in presence["closed"]!.AsArray())
        {
            object?[] On(string who) => Server("one", who).Handle(new RunActionRqDto
            {
                ServerSideType = typeof(AddressedDesk).FullName, Route = "/addressed-desk", ActionId = Presence.ActionId,
                Parameters = new() { ["route"] = $"{route}", ["view"] = "", ["tab"] = who, ["state"] = "viewing" },
            }).Commands.Where(x => x.Type == "PresenceChanged").Select(x => x.Data).ToArray();

            Assert.Equal($"{presence["record"]}|", ((PresenceDto)Assert.Single(On("boss"))!).Key);
            Assert.Empty(On("staff"));
        }
    }
}
