using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class SubStudent
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
}

public abstract class SubStudentsBase : Crud<SubStudent>
{
    public override IEnumerable<SubStudent> Fetch(string? search) => [new() { Id = "s1", Name = "Ada" }];
}

[UI("sub-students")]
public class SubStudents : SubStudentsBase;

[UI("sub-readonly"), ReadOnly]
public class SubReadOnlyStudents : SubStudentsBase;

[UI("sub-custom")]
public class SubCustomStudents : SubStudentsBase;

[UI("sub-own")]
public class SubOwnStudents : SubStudentsBase;

[App("Sub school")]
public class SubSchool
{
    [MenuItem("Students")] public SubStudents Students() => new();
}

[UI("sub-others")]
public class SubOtherStudents : SubStudentsBase;

[UI("sub-numbered")]
public class SubNumbered : SubStudentsBase
{
    public override SubStudent? Get(string id) => int.TryParse(id, out var n) ? new() { Id = $"{n}", Name = "Ada" } : null;
}

[UI("sub-yard/rooms")]
public class SubYardRooms : SubStudentsBase;

public class SubNumberedPage : SubPlain
{
    [Button]
    public Message Hit() => new("hit");
}

public class SubStudentPage : ItemOverview
{
    public IComponent Body { get; set; } = new Text("the authored student page");

    [Toolbar]
    public Message Ping() => new("pinged");
}

public class SubPlain
{
    public string Name { get; set; } = "authored";
}

public class SubStudentEditor : SubPlain;

public class SubStudentCreator : SubPlain
{
    [Button]
    public Message Keep() => new("kept");
}

public class SubReadOnlyPage : SubPlain;

[NoCrudNavigation]
public class SubCustomPage : SubPlain;

public class SubOwnEditPage : SubPlain
{
    [Toolbar]
    public Message Edit() => new("my own edit");
}

public class SubRoutes : IRouteEntrySupplier
{
    IReadOnlyList<RouteEntry> IRouteEntrySupplier.Routes() =>
    [
        RouteEntry.Of("sub-students/new", typeof(SubStudentCreator).FullName!),
        RouteEntry.Of("sub-students/:id", typeof(SubStudentPage).FullName!),
        RouteEntry.Of("sub-students/:id/edit", typeof(SubStudentEditor).FullName!),
        RouteEntry.Of("sub-readonly/:id", typeof(SubReadOnlyPage).FullName!),
        RouteEntry.Of("sub-custom/:id", typeof(SubCustomPage).FullName!),
        RouteEntry.Of("sub-own/:id", typeof(SubOwnEditPage).FullName!),
        RouteEntry.Of("sub-numbered/:id", typeof(SubNumberedPage).FullName!),
        RouteEntry.Of("sub-numbered/7", null) with { Access = new Access(Roles: ["boss"]) },
        RouteEntry.Of("sub-yard/rooms/new", typeof(SubNumberedPage).FullName!),
        RouteEntry.Of("sub-yard/:what/new", null) with { Access = new Access(Roles: ["boss"]) },
    ];
}

/// <summary>A page authored over a crud's sub-screen answers it and gets the crud's navigation (Java's
/// CrudSubRouteNavigation).</summary>
public class CrudSubRouteNavigationTests
{
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(CrudSubRouteNavigationTests).Assembly));

    private static JsonNode Run(string route, Type? type = null, string action = "") =>
        JsonSerializer.SerializeToNode(Handler.Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = "_empty", ServerSideType = type?.FullName, ActionId = action,
        }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    private static string Served(JsonNode answer) => $"{answer["fragments"]![0]!["component"]!["serverSideType"]}";

    private static JsonObject? Page(JsonNode? node) => node switch
    {
        JsonObject o when $"{o["type"]}" == "Page" => o,
        JsonObject o => o.Select(p => Page(p.Value)).FirstOrDefault(p => p is not null),
        JsonArray a => a.Select(Page).FirstOrDefault(p => p is not null),
        _ => null,
    };

    private static List<string> Ids(JsonNode answer, string bar, string key = "actionId") =>
        Page(answer["fragments"])?[bar]?.AsArray().Select(b => $"{b![key]}").ToList() ?? [];

    private static List<string> Actions(JsonNode answer) =>
        answer["fragments"]![0]!["component"]!["actions"]!.AsArray().Select(a => $"{a!["id"]}").ToList();

    private static List<string> Navigated(JsonNode answer) => answer["commands"]!.AsArray()
        .Where(c => $"{c!["type"]}" == "NavigateTo").Select(c => $"{c!["data"]}").ToList();

    [Theory]
    [InlineData("sub-students/s1", typeof(SubStudentPage))]
    [InlineData("sub-students/s1/edit", typeof(SubStudentEditor))]
    [InlineData("sub-students/new", typeof(SubStudentCreator))]
    public void The_authored_pages_answer_instead_of_the_crud(string route, Type view)
    {
        Assert.Equal(view.FullName, Served(Run(route)));
        Assert.Equal(view.FullName, Served(Run(route, typeof(SubStudents))));
        // the content load the app's shell asks for
        Assert.Equal(view.FullName, Served(Run(route, typeof(SubSchool))));
    }

    [Fact]
    public void The_record_page_gets_back_to_list_and_edit_beside_its_own_toolbar()
    {
        var answer = Run("sub-students/s1");
        Assert.Equal(["ping", "cancel-view", "edit"], Ids(answer, "toolbar"));
        Assert.Equal(["Back to list", "Edit"], Ids(answer, "toolbar", "label").Skip(1));
        Assert.Subset(Actions(answer).ToHashSet(), new HashSet<string> { "ping", "cancel-view", "edit" });
    }

    [Fact]
    public void The_editor_and_the_creation_page_get_cancel()
    {
        Assert.Equal(["cancel-edit"], Ids(Run("sub-students/s1/edit"), "buttons"));
        Assert.Equal(["keep", "cancel-new"], Ids(Run("sub-students/new"), "buttons"));
    }

    [Theory]
    [InlineData("sub-students/s1", typeof(SubStudentPage), "cancel-view", "/sub-students")]
    [InlineData("sub-students/s1", typeof(SubStudentPage), "edit", "/sub-students/s1/edit")]
    [InlineData("sub-students/s1/edit", typeof(SubStudentEditor), "cancel-edit", "/sub-students/s1")]
    [InlineData("sub-students/new", typeof(SubStudentCreator), "cancel-new", "/sub-students")]
    public void The_injected_actions_navigate(string route, Type view, string action, string target) =>
        Assert.Equal([target], Navigated(Run(route, view, action)));

    [Fact]
    public void The_page_s_own_methods_still_run()
    {
        Assert.Contains("pinged", Run("sub-students/s1", typeof(SubStudentPage), "ping").ToJsonString());
        Assert.Contains("kept", Run("sub-students/new", typeof(SubStudentCreator), "keep").ToJsonString());
    }

    [Fact]
    public void A_read_only_crud_offers_no_edit()
    {
        Assert.Equal(["cancel-view"], Ids(Run("sub-readonly/s1"), "toolbar"));
        var forced = Record.Exception(() => Assert.Empty(Navigated(Run("sub-readonly/s1", typeof(SubReadOnlyPage), "edit"))));
        Assert.True(forced is null or MateuForbiddenException, $"{forced}");
    }

    [Fact]
    public void A_page_may_opt_out_and_still_overrides()
    {
        var answer = Run("sub-custom/s1");
        Assert.Equal(typeof(SubCustomPage).FullName, Served(answer));
        Assert.DoesNotContain("cancel-view", answer.ToJsonString());
    }

    [Fact]
    public void The_page_s_own_edit_wins()
    {
        Assert.Equal(["edit", "cancel-view"], Ids(Run("sub-own/s1"), "toolbar"));
        var answer = Run("sub-own/s1", typeof(SubOwnEditPage), "edit");
        Assert.Empty(Navigated(answer));
        Assert.Contains("my own edit", answer.ToJsonString());
    }

    [Fact]
    public void Without_an_authored_page_the_crud_answers() =>
        Assert.Equal(typeof(SubCustomStudents).FullName, Served(Run("sub-custom/s1/edit", typeof(SubCustomStudents))));

    [Fact]
    public void A_list_inside_the_page_loads_itself() =>
        Assert.Equal(typeof(SubOtherStudents).FullName, Served(Run("sub-students/s1", typeof(SubOtherStudents))));

    [Theory]
    [InlineData("")]
    [InlineData("hit")]
    public void A_record_closed_in_the_crud_is_closed_in_the_page(string action)
    {
        var type = action.Length > 0 ? typeof(SubNumberedPage) : null;
        Run("sub-numbered/8", type, action);
        foreach (var closed in new[] { "sub-numbered/7", "sub-numbered/07" })
            Assert.Throws<MateuForbiddenException>(() => Run(closed, type, action));
    }

    [Theory]
    [InlineData("")]
    [InlineData("hit")]
    public void A_creation_closed_in_the_crud_is_closed_in_the_page(string action) =>
        Assert.Throws<MateuForbiddenException>(() => Run("sub-yard/rooms/new", action.Length > 0 ? typeof(SubNumberedPage) : null, action));
}
