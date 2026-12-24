using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class AddressedRoom
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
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

[UI("/addressed-desk")]
[App("Desk", Presence = true)]
public class AddressedDesk;

/// <summary>conformance/who-sees-what/addresses.json: the address of a record says who may open it, however it is
/// written and wherever the request names the record. Java, Python and TypeScript run the same table.</summary>
[Collection(ProcessWideStateCollection.Name)]
public sealed class AddressesTests
{
    private static readonly JsonObject Table = Read();
    private static readonly Dictionary<string, Type> Lists = new()
    {
        ["rooms"] = typeof(AddressedRooms), ["drawer"] = typeof(AddressedDrawer), ["inline"] = typeof(AddressedInline), ["typed"] = typeof(AddressedTyped),
        ["nested"] = typeof(AddressedNested), ["mounted"] = typeof(AddressedMounted),
    };

    private static JsonObject Read()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "who-sees-what"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "who-sees-what", "addresses.json")))!;
    }

    public static IEnumerable<object[]> Cases() =>
        from closed in new[] { "closed", "one" }
        from c in Table[closed]!.AsArray()
        where c!["notIn"]?.AsArray().Any(n => $"{n}" == "dotnet") != true
        select new object[] { closed, $"{c!["name"]}" };

    private static SyncHandler Server(string closed, string who)
    {
        var id = closed == "one" ? "7" : ":id";
        var root = Directory.CreateTempSubdirectory("addresses-").FullName;
        File.WriteAllText(Path.Combine(root, "routes.yaml"), "type: Routes\nroutes:\n" + string.Concat(
            new[] { "addressed", "addressed-drawer", "addressed-inline", "addressed-typed" }
                .Select(list => $"  - {{route: '{list}/{id}', access: {{roles: [boss]}}}}\n"))
            + $"  - {{route: 'addressed-guests/:guest/rooms', viewModel: {typeof(AddressedNested).FullName}}}\n"
            + $"  - {{route: 'addressed-guests/:guest/rooms/{id}', access: {{roles: [boss]}}}}\n");
        Directory.CreateDirectory(Path.Combine(root, "shop"));
        File.WriteAllText(Path.Combine(root, "shop", "routes.yaml"), "type: Routes\nbasePath: /addressed-shop\nroutes:\n"
            + $"  - {{route: list, viewModel: {typeof(AddressedMounted).FullName}}}\n"
            + $"  - {{route: 'list/{id}', access: {{roles: [boss]}}}}\n");
        return new SyncHandler(new MateuRegistry(typeof(AddressesTests).Assembly), specsDir: root, identity: () => new Identity(Roles: [who]))
        {
            Principal = () => who, PresenceStore = new InMemoryPresenceStore(),
        };
    }

    private static Dictionary<string, object?> Of(JsonNode? values) =>
        values is null ? [] : JsonSerializer.Deserialize<Dictionary<string, object?>>(values.ToJsonString())!;

    private static (bool Refused, bool Shows, string Did) Ask(string closed, JsonNode c, string who)
    {
        var type = Lists[$"{c["list"]}"];
        var list = $"{c["list"]}" switch
        {
            "nested" => "/addressed-guests/3/rooms",
            "mounted" => "/addressed-shop/list",
            _ => "/" + type.GetCustomAttributes(typeof(UIAttribute), true).Cast<UIAttribute>().Single().Route.Trim('/'),
        };
        AddressedList.Did.Clear();
        try
        {
            var answer = JsonSerializer.Serialize(Server(closed, who).Handle(new RunActionRqDto
            {
                Route = $"{c["address"] ?? list}", ConsumedRoute = list, ServerSideType = type.FullName, ActionId = $"{c["action"]}",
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
