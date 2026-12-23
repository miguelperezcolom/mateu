using System.Collections;
using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class UvSecret { public string Open { get; set; } = ""; [EyesOnly(Roles = ["boss"])] public string Pay { get; set; } = ""; }
public class UvOther { public string Name { get; set; } = ""; [EyesOnly(Roles = ["boss"])] public string Pay { get; set; } = ""; }
public class UvInner { public string Title { get; set; } = ""; public Dictionary<string, object?> Deep { get; set; } = []; }

public class UvData
{
    public string Id { get; set; } = "1";
    public string Name { get; set; } = "REC";
    public Dictionary<string, object?> One { get; set; } = new() { ["a"] = new UvSecret { Open = "a", Pay = "9" } };
    public Dictionary<string, object?> Two { get; set; } = new() { ["a"] = new UvSecret { Open = "a", Pay = "9" }, ["b"] = new UvOther { Name = "b", Pay = "8" } };
    public Dictionary<string, object?> Mix { get; set; } = new() { ["a"] = new UvSecret { Open = "a", Pay = "9" }, ["t"] = "text" };
    public IDictionary Loose { get; set; } = new Dictionary<string, object?> { ["a"] = new UvSecret { Open = "a", Pay = "9" } };
    public IReadOnlyDictionary<string, object?> Read { get; set; } = new Dictionary<string, object?> { ["a"] = new UvSecret { Open = "a", Pay = "9" } };
    public IReadOnlyDictionary<string, UvSecret> ReadOwn { get; set; } = new Dictionary<string, UvSecret> { ["a"] = new UvSecret { Open = "a", Pay = "9" } };
    public Dictionary<string, object?> Nest { get; set; } = new()
    {
        ["m"] = new Dictionary<string, object?> { ["a"] = new UvSecret { Open = "a", Pay = "9" } },
        ["n"] = new Dictionary<string, int?> { ["x"] = 1 },
    };
    public UvInner In { get; set; } = new() { Title = "t", Deep = new() { ["a"] = new UvSecret { Open = "a", Pay = "9" } } };
    public dynamic Any { get; set; } = new Dictionary<string, object?> { ["a"] = new UvSecret { Open = "a", Pay = "9" } };
    public List<object?> Row { get; set; } = [new UvSecret { Open = "a", Pay = "9" }];
    public List<object?> Rows { get; set; } = [new UvSecret { Open = "a", Pay = "9" }, new UvOther { Name = "b", Pay = "8" }];
}

[UI("uv-crud")]
public class UvCrud : Crud<UvData>
{
    internal static readonly AsyncLocal<List<UvData>> Saved = new();
    public override IEnumerable<UvData> Fetch(string? search) => [new UvData()];
    public override UvData? Get(string id) => new();
    public override void Save(UvData entity) => Saved.Value!.Add(entity);
    public override void Delete(string id) { }
}

[UI("uv-page")]
public class UvPage : UvData
{
    [Button] public void Keep() => UvCrud.Saved.Value!.Add(this);
}

/// <summary>A new entry in a map of anything, or a new row in a list of anything, is of the class of the ones there when
/// they are all of one, with its rules; and otherwise it is what was sent. It is never an empty object.</summary>
public class UntypedValuesTests
{
    private static string Said(object? value) => value switch
    {
        null => "null",
        JsonElement sent => $"sent:{sent.GetRawText()}",
        string text => text,
        UvSecret one => $"secret({one.Open}/{one.Pay})",
        UvOther one => $"other({one.Name}/{one.Pay})",
        UvInner one => $"{one.Title} {Said(one.Deep)}",
        IDictionary map => "{" + string.Join(", ", map.Keys.Cast<object>().Select(k => $"{k}={Said(map[k])}")) + "}",
        IEnumerable items => "[" + string.Join(", ", items.Cast<object?>().Select(Said)) + "]",
        int number => $"{number}",
        _ => $"EMPTY {value.GetType().Name}",
    };

    internal static string Sent(string role, bool save, string field, string json)
    {
        UvCrud.Saved.Value = [];
        var view = save ? typeof(UvCrud) : typeof(UvPage);
        var route = save ? "uv-crud" : "uv-page";
        try
        {
            new SyncHandler(new MateuRegistry(typeof(UvCrud).Assembly), identity: () => new Identity(Roles: [role])).Handle(new RunActionRqDto
            {
                Route = save ? "uv-crud/1/edit" : route, ConsumedRoute = route, ActionId = save ? "save" : "keep", ServerSideType = view.FullName,
                ComponentState = new() { [field] = JsonDocument.Parse(json).RootElement },
            });
        }
        catch (Exception e) { return e is UserFacingException ? "refused" : $"FAILED {e.GetType().Name}"; }
        var name = field.Split('-')[0];
        return UvCrud.Saved.Value is [var one] ? Said(typeof(UvData).GetProperty(char.ToUpperInvariant(name[0]) + name[1..])!.GetValue(one)) : "not saved";
    }

    private const string A = """ "a":{"open":"a"} """;
    private const string New = """ {"open":"n","pay":"5"} """;

    public static TheoryData<string, string, string, string> Cases => new()
    {
        // field, what is sent, what the boss stores, what the others do
        { "one", $$$"""{ {{{A}}}, "n":{{{New}}} }""", "{a=secret(a/9), n=secret(n/5)}", "{a=secret(a/9), n=secret(n/)}" },
        { "one", $$$"""{ {{{A}}}, "n":"text" }""", "{a=secret(a/9), n=sent:\"text\"}", "{a=secret(a/9), n=sent:\"text\"}" },
        { "one", $$$"""{ {{{A}}}, "n":7 }""", "{a=secret(a/9), n=sent:7}", "{a=secret(a/9), n=sent:7}" },
        { "one", $$$"""{ {{{A}}}, "n":true }""", "{a=secret(a/9), n=sent:true}", "{a=secret(a/9), n=sent:true}" },
        { "one", $$$"""{ {{{A}}}, "n":null }""", "{a=secret(a/9), n=null}", "{a=secret(a/9), n=null}" },
        { "one", $$$"""{ {{{A}}}, "n":[1,2] }""", "{a=secret(a/9), n=sent:[1,2]}", "{a=secret(a/9), n=sent:[1,2]}" },
        { "one", """{ "a":{"open":"changed"} }""", "{a=secret(changed/9)}", "{a=secret(changed/9)}" },
        { "two", $$$"""{ {{{A}}}, "b":{"name":"b"}, "n":{"open":"n"} }""", "{a=secret(a/9), b=other(b/8), n=sent:{\"open\":\"n\"}}", "{a=secret(a/9), b=other(b/8), n=sent:{\"open\":\"n\"}}" },
        { "mix", $$$"""{ {{{A}}}, "t":{"x":1}, "n":{"open":"n"} }""", "{a=secret(a/9), t=sent:{\"x\":1}, n=sent:{\"open\":\"n\"}}", "{a=secret(a/9), t=sent:{\"x\":1}, n=sent:{\"open\":\"n\"}}" },
        { "mix", $$$"""{ {{{A}}}, "t":[1] }""", "{a=secret(a/9), t=sent:[1]}", "{a=secret(a/9), t=sent:[1]}" },
        { "loose", $$$"""{ {{{A}}}, "n":{{{New}}}, "t":"text" }""", "{a=secret(a/9), n=secret(n/5), t=sent:\"text\"}", "{a=secret(a/9), n=secret(n/), t=sent:\"text\"}" },
        { "read", $$$"""{ {{{A}}}, "n":{{{New}}}, "t":7 }""", "{a=secret(a/9), n=secret(n/5), t=sent:7}", "{a=secret(a/9), n=secret(n/), t=sent:7}" },
        { "readOwn", $$$"""{ {{{A}}}, "n":{{{New}}} }""", "{a=secret(a/9), n=secret(n/5)}", "{a=secret(a/9), n=secret(n/)}" },
        { "nest", $$$"""{ "m":{ {{{A}}}, "n":{{{New}}} }, "n":{"x":2,"y":null,"z":3} }""", "{m={a=secret(a/9), n=secret(n/5)}, n={x=2, y=null, z=3}}", "{m={a=secret(a/9), n=secret(n/)}, n={x=2, y=null, z=3}}" },
        { "nest", $$$"""{ "m":{ {{{A}}} }, "n":{"x":1}, "o":{"p":{"q":1}} }""", "{m={a=secret(a/9)}, n={x=1}, o=sent:{\"p\":{\"q\":1}}}", "{m={a=secret(a/9)}, n={x=1}, o=sent:{\"p\":{\"q\":1}}}" },
        { "in-deep", $$$"""{ {{{A}}}, "n":{{{New}}}, "t":"text" }""", "t {a=secret(a/9), n=secret(n/5), t=sent:\"text\"}", "t {a=secret(a/9), n=secret(n/), t=sent:\"text\"}" },
        { "any", $$$"""{ {{{A}}}, "n":{{{New}}}, "t":"text" }""", "{a=secret(a/9), n=secret(n/5), t=sent:\"text\"}", "{a=secret(a/9), n=secret(n/), t=sent:\"text\"}" },
        { "row", $$$"""[ {"open":"a","_rowNumber":0}, {{{New}}} ]""", "[secret(a/9), secret(n/5)]", "[secret(a/9), secret(n/)]" },
        { "row", """[ {"open":"a","_rowNumber":0}, "text", 7 ]""", "[secret(a/9), sent:\"text\", sent:7]", "[secret(a/9), sent:\"text\", sent:7]" },
        { "rows", """[ {"open":"a","_rowNumber":0}, {"name":"b","_rowNumber":1}, {"open":"n"} ]""", "[secret(a/9), other(b/8), sent:{\"open\":\"n\"}]", "[secret(a/9), other(b/8), sent:{\"open\":\"n\"}]" },
    };

    [Theory, MemberData(nameof(Cases))]
    public void What_is_new_among_values_of_no_class_is_kept(string field, string sent, string boss, string staff)
    {
        foreach (var save in new[] { false, true })
        {
            Assert.Equal((save, boss), (save, Sent("boss", save, field, sent)));
            Assert.Equal((save, staff), (save, Sent("staff", save, field, sent)));
        }
    }
}
