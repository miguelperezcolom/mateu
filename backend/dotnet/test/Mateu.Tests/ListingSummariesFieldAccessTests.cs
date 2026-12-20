using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class SumEmp
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [Aggregate(AggregateFunction.Sum)] public int Age { get; set; }
    [EyesOnly(Roles = ["hr"])] [Aggregate(AggregateFunction.Sum)] public int Salary { get; set; }
}

public class SumGraded
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [EyesOnly(Roles = ["hr"])] [GroupBy] public string Band { get; set; } = "";
}

[Summary("Band")]
public class SumBanded
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [EyesOnly(Roles = ["hr"])] public string Band { get; set; } = "";
    [Aggregate(AggregateFunction.Sum)] public int Bonus { get; set; } = 7;
}

[Summary]
public class SumPaid
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [Aggregate(AggregateFunction.Sum)] public int Age { get; set; }
    [EyesOnly(Roles = ["hr"])] [Aggregate(AggregateFunction.Sum)] public int Salary { get; set; }
}

public class SumBadge
{
    public string Code { get; set; } = "";
}

public class SumHolder
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    [EyesOnly(Roles = ["hr"])] public SumBadge? Badge { get; set; }
}

[UI("sum-emps")]
public class SumEmps : Crud<SumEmp>
{
    public override IEnumerable<SumEmp> Fetch(string? search) =>
        [new() { Id = "1", Name = "Ana", Age = 30, Salary = 41111 }, new() { Id = "2", Name = "Bea", Age = 40, Salary = 52222 }];
    public override void Save(SumEmp entity) { }
    public override void Delete(string id) { }
}

[UI("sum-graded")]
public class SumGradedCrud : Crud<SumGraded>
{
    public override IEnumerable<SumGraded> Fetch(string? search) =>
        [new() { Id = "1", Name = "Ana", Band = "BAND-SECRET-A" }, new() { Id = "2", Name = "Bea", Band = "BAND-SECRET-B" }];
    public override void Save(SumGraded entity) { }
    public override void Delete(string id) { }
}

[UI("sum-banded")]
public class SumBandedCrud : Crud<SumBanded>
{
    public override IEnumerable<SumBanded> Fetch(string? search) =>
        [new() { Id = "1", Name = "Ana", Band = "BAND-SECRET-A" }, new() { Id = "2", Name = "Bea", Band = "BAND-SECRET-B" }];
    public override void Save(SumBanded entity) { }
    public override void Delete(string id) { }
}

[UI("sum-paid")]
public class SumPaidCrud : Crud<SumPaid>
{
    public override IEnumerable<SumPaid> Fetch(string? search) =>
        [new() { Id = "1", Name = "Ana", Age = 30, Salary = 41111 }, new() { Id = "2", Name = "Bea", Age = 40, Salary = 52222 }];
    public override void Save(SumPaid entity) { }
    public override void Delete(string id) { }
}

public class SumNoFilters;

[UI("sum-banded-listing")]
public class SumBandedListing : Listing<SumNoFilters, SumBanded>
{
    public override ListingData<SumBanded> Search(SearchRequest request) =>
        new([new() { Id = "1", Name = "Ana", Band = "BAND-SECRET-A" }, new() { Id = "2", Name = "Bea", Band = "BAND-SECRET-B" }], 2);
}

[UI("sum-holders")]
public class SumHolders : Listing<SumNoFilters, SumHolder>
{
    public static List<string> Seen = [];

    public override ListingData<SumHolder> Search(SearchRequest request)
    {
        Seen = request.Pageable.Sort.Select(s => s.Field).ToList();
        return new([], 0);
    }
}

/// <summary>What a listing says ABOUT a column the caller may not read is that column's data too
/// (Java's ListingSummariesFieldAccessSyncTest): its [Aggregate] total, the [GroupBy] groups keyed
/// by its values, the [Summary] band keyed by it or totalling it, and its name in the listing's
/// metadata. And a sort by a PATH into a restricted property (badge.code) does not reach the
/// listing's search (Java's ListingQueryGuard).</summary>
public class ListingSummariesFieldAccessTests
{
    private static string Answer(Type type, string route, string[] roles, string action = "search", string? sortJson = null)
    {
        var answer = new SyncHandler(new MateuRegistry(typeof(SumEmps).Assembly), null,
            () => new Identity(Roles: roles) { Name = "u" }).Handle(new RunActionRqDto
        {
            Route = route, ConsumedRoute = route, ActionId = action, ServerSideType = type.FullName!,
            ComponentState = sortJson is null ? new() : new() { ["sort"] = JsonDocument.Parse(sortJson).RootElement },
        });
        return JsonSerializer.Serialize(answer, new JsonSerializerOptions(JsonSerializerDefaults.Web));
    }

    [Theory]
    [InlineData("search")]
    [InlineData("")]
    public void The_total_of_a_restricted_column_is_not_sent(string action)
    {
        var json = Answer(typeof(SumEmps), "/sum-emps", [], action);
        Assert.DoesNotContain("93333", json);
        Assert.DoesNotContain("salary", json, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("93333", Answer(typeof(SumEmps), "/sum-emps", ["hr"]));
    }

    [Theory]
    [InlineData(typeof(SumGradedCrud), "/sum-graded")]
    [InlineData(typeof(SumBandedCrud), "/sum-banded")]
    [InlineData(typeof(SumBandedListing), "/sum-banded-listing")]
    public void No_group_or_band_keyed_by_a_restricted_column_is_sent_nor_is_it_named(Type type, string route)
    {
        foreach (var action in new[] { "search", "" })
        {
            var json = Answer(type, route, [], action);
            Assert.DoesNotContain("BAND-SECRET", json);
            Assert.DoesNotContain("\"band\"", json);
        }
        Assert.Contains("BAND-SECRET-A", Answer(type, route, ["hr"]));
    }

    [Fact]
    public void A_band_totalling_a_restricted_column_is_left_out_whole()
    {
        var json = Answer(typeof(SumPaidCrud), "/sum-paid", []);
        Assert.DoesNotContain("93333", json);
        Assert.DoesNotContain("\"summary\"", json);
        Assert.Contains("93333", Answer(typeof(SumPaidCrud), "/sum-paid", ["hr"]));
    }

    [Theory]
    [InlineData("badge.code")]
    [InlineData("Badge.Code")]
    [InlineData("badge")]
    [InlineData("badge.code.x")]
    public void A_sort_by_a_path_into_a_restricted_property_does_not_reach_the_search(string field)
    {
        Answer(typeof(SumHolders), "/sum-holders", [], "search",
            $$"""[{"field":"{{field}}","direction":"ascending"},{"field":"name","direction":"ascending"}]""");
        Assert.Equal(["name"], SumHolders.Seen);
        Answer(typeof(SumHolders), "/sum-holders", ["hr"], "search", $$"""[{"field":"{{field}}","direction":"ascending"}]""");
        Assert.Equal([field], SumHolders.Seen);
    }
}
