using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class SortEmployee
{
    public static readonly List<string> Calls = [];
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [EyesOnly(Roles = ["hr"])] public int Salary { get; set; }

    public string Archive()
    {
        Calls.Add("archive " + Id);
        return Id;
    }

    public int GetSalary()
    {
        Calls.Add("getSalary " + Id);
        return Salary;
    }
}

[UI("restricted-employees")]
public class SortEmployees : Crud<SortEmployee>
{
    public override IEnumerable<SortEmployee> Fetch(string? search) =>
    [
        new() { Id = "1", Name = "Ada", Salary = 91234 },
        new() { Id = "2", Name = "Bob", Salary = 50 },
        new() { Id = "3", Name = "Cy", Salary = 70000 },
    ];

    public override void Save(SortEmployee entity) { }

    public override void Delete(string id) { }
}

/// <summary>The sort field of a listing query names a property of the row the caller sees — never
/// a method to run, never a restricted column under another spelling (Java's
/// CrudStore.readProperty ran <c>archive()</c> for <c>sort: archive</c> and sorted by
/// <c>getSalary</c> / <c>Salary</c>). This port was not affected: the engine sorts by a map of the
/// caller's visible row properties. The tests pin it. (The port has no default text search of its
/// own — <c>Fetch(search)</c> is the application's — so Java's "text search matches restricted
/// values" has no counterpart here.)</summary>
public class ListingSortRestrictedFieldsTests
{
    private static List<string> Search(string[] roles, string sortJson)
    {
        SortEmployee.Calls.Clear();
        var answer = new SyncHandler(new MateuRegistry(typeof(SortEmployees).Assembly), null,
            () => new Identity(Roles: roles) { Name = "u" }).Handle(new RunActionRqDto
        {
            Route = "/restricted-employees", ConsumedRoute = "/restricted-employees", ActionId = "search",
            ServerSideType = typeof(SortEmployees).FullName!,
            ComponentState = new() { ["sort"] = JsonDocument.Parse(sortJson).RootElement },
        });
        var json = JsonSerializer.SerializeToNode(answer.Fragments[0].Data)!;
        return json["crud"]!["page"]!["content"]!.AsArray().Select(r => r!["id"]!.GetValue<string>()).ToList();
    }

    [Theory]
    [InlineData("salary")]
    [InlineData("Salary")]
    [InlineData("getSalary")]
    [InlineData("GetSalary")]
    [InlineData("SALARY")]
    public void Sorting_by_a_restricted_column_under_any_spelling_orders_nothing(string field)
    {
        Assert.Equal(["1", "2", "3"], Search([], $$"""[{"field":"{{field}}","direction":"ascending"}]"""));
        Assert.Equal(["1", "2", "3"], Search([], $$"""[{"fieldId":"{{field}}","direction":"ascending"}]"""));
        Assert.Empty(SortEmployee.Calls);
    }

    [Fact]
    public void A_caller_who_may_read_the_column_sorts_by_it() =>
        Assert.Equal(["2", "3", "1"], Search(["hr"], """[{"field":"salary","direction":"ascending"}]"""));

    [Theory]
    [InlineData("archive")]
    [InlineData("Archive")]
    [InlineData("getSalary")]
    [InlineData("ToString")]
    [InlineData("GetHashCode")]
    public void A_sort_field_naming_a_method_runs_nothing(string field)
    {
        Assert.Equal(["1", "2", "3"], Search(["hr"], $$"""[{"field":"{{field}}","direction":"descending"}]"""));
        Assert.Empty(SortEmployee.Calls);
    }
}
