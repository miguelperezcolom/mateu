using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class SavedPart
{
    public string Id { get; set; } = "";
    public string Open { get; set; } = "";
    public string Own { get; set; } = "own-new";
    public string Fixed { get; set; } = "fixed-new";
}

[UI("saved-own-page")]
public class SavedOwnPart : SavedPart;

public class SavedCodedPart
{
    public string Id { get; set; } = "";
    public string Open { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "own-new";
    [ReadOnlyUnless(Roles = ["boss"])] public string Fixed { get; set; } = "fixed-new";
}

public record SavedRecordPart(string Id = "", string Open = "", string? Own = "own-new", string Fixed = "fixed-new");

public record SavedCodedRecord(string Id = "", string Open = "",
    [property: EyesOnly(Roles = ["boss"])] string? Own = "own-new",
    [property: ReadOnlyUnless(Roles = ["boss"])] string Fixed = "fixed-new");

public record SavedCodedInit
{
    public string Id { get; init; } = "";
    public string? Open { get; init; } = "";
    [EyesOnly(Roles = ["boss"])] public string Own { get; init; } = "own-new";
    [ReadOnlyUnless(Roles = ["boss"])] public string? Fixed { get; init; } = "fixed-new";
}

/// <summary>A crud makes its new records itself, so theirs has to have a constructor that asks for nothing.</summary>
public record ItselfRecord(string Id, string Open, string? Own, string Fixed)
{
    public ItselfRecord() : this("", "", "own-new", "fixed-new") { }
}

public record ItselfCodedRecord(string Id, string Open,
    [property: EyesOnly(Roles = ["boss"])] string? Own,
    [property: ReadOnlyUnless(Roles = ["boss"])] string Fixed)
{
    public ItselfCodedRecord() : this("", "", "own-new", "fixed-new") { }
}

public class SavedLine
{
    public string Open { get; set; } = "";
    public string Own { get; set; } = "own-new";
    public string Fixed { get; set; } = "fixed-new";
}

public class SavedCodedLine
{
    public string Open { get; set; } = "";
    [EyesOnly(Roles = ["boss"])] public string Own { get; set; } = "own-new";
    [ReadOnlyUnless(Roles = ["boss"])] public string Fixed { get; set; } = "fixed-new";
}

public record SavedCodedLineRecord(string Open = "", [property: EyesOnly(Roles = ["boss"])] string Own = "own-new",
    [property: ReadOnlyUnless(Roles = ["boss"])] string Fixed = "fixed-new");

public class SavedMoreLine : SavedLine
{
    public string More { get; set; } = "";
}

public class SavedCodedMoreLine : SavedCodedLine
{
    public string More { get; set; } = "";
}

public record SavedMoreLineRecord(string Open = "", string More = "", string Own = "own-new", string Fixed = "fixed-new");

public class SavedSub : SavedPart
{
    public string Extra { get; set; } = "";
}

public class SavedSubSub : SavedSub;

public class SavedCodedSub : SavedCodedPart
{
    public string Extra { get; set; } = "";
}

public class SavedCodedSubSub : SavedCodedSub;

public class SavedFamilyRecord<T>
{
    public string Id { get; set; } = "1";
    public string Name { get; set; } = "REC";
    public T? Held { get; set; }
    public List<T> Lines { get; set; } = [];
}

public abstract class SavedFamily<TTop, TSub, TLast> : Crud<SavedFamilyRecord<TTop>> where TSub : TTop where TLast : TTop
{
    private static JsonNode Said => SavedTable.Untouched["inherited"]!;
    public override IEnumerable<SavedFamilyRecord<TTop>> Fetch(string? search) => [Get("1")!];
    public override SavedFamilyRecord<TTop>? Get(string id) => new()
    {
        Held = Said["held"].Deserialize<TLast>(SavedTable.Web),
        Lines = [Said["lines"]![0].Deserialize<TTop>(SavedTable.Web)!, Said["lines"]![1].Deserialize<TSub>(SavedTable.Web)!, Said["lines"]![2].Deserialize<TLast>(SavedTable.Web)!],
    };
    public override void Save(SavedFamilyRecord<TTop> entity) => SavedTable.Saved.Value!.Add(entity);
    public override void Delete(string id) { }
}

public abstract class SavedSubs<T> : Crud<T> where T : class, new()
{
    public override IEnumerable<T> Fetch(string? search) => [Get("5")!];
    public override T? Get(string id) => SavedTable.Untouched["inherited"]!["record"].Deserialize<T>(SavedTable.Web);
    public override void Save(T entity) => SavedTable.Saved.Value!.Add(entity);
    public override void Delete(string id) { }
}

[UI("family-page")] public class SavedFamilyCrud : SavedFamily<SavedPart, SavedSub, SavedSubSub>;
[UI("family-coded")] public class SavedCodedFamilyCrud : SavedFamily<SavedCodedPart, SavedCodedSub, SavedCodedSubSub>;
[UI("subs-page")] public class SavedSubsCrud : SavedSubs<SavedSub>;
[UI("subs-coded")] public class SavedCodedSubsCrud : SavedSubs<SavedCodedSub>;

public abstract class SavedMore<T> : Crud<SavedDocument<T>>
{
    public override IEnumerable<SavedDocument<T>> Fetch(string? search) => [];
    public override SavedDocument<T>? Get(string id) => new() { Lines = SavedTable.All["rows"]![SavedTable.Rows.Value!].Deserialize<List<T>>(SavedTable.Web)! };
    public override void Save(SavedDocument<T> entity) => SavedTable.Saved.Value!.Add(entity);
    public override void Delete(string id) { }
}

[UI("more-page")] public class SavedMoreCrud : SavedMore<SavedMoreLine>;
[UI("more-coded")] public class SavedCodedMoreCrud : SavedMore<SavedCodedMoreLine>;
[UI("more-record")] public class SavedMoreRecordsCrud : SavedMore<SavedMoreLineRecord>;

public class SavedDocument<T>
{
    public string Id { get; set; } = "1";
    public string Name { get; set; } = "REC";
    public List<T> Lines { get; set; } = [];
}

public abstract class SavedLines<T> : Crud<SavedDocument<T>>
{
    public override IEnumerable<SavedDocument<T>> Fetch(string? search) => [Get("1")!];
    public override SavedDocument<T>? Get(string id) => new() { Lines = SavedTable.Untouched["noId"]!["rows"].Deserialize<List<T>>(SavedTable.Web)! };
    public override void Save(SavedDocument<T> entity) => SavedTable.Saved.Value!.Add(entity);
    public override void Delete(string id) { }
}

[UI("lines-page")] public class SavedLinesCrud : SavedLines<SavedLine>;
[UI("lines-coded")] public class SavedCodedLinesCrud : SavedLines<SavedCodedLine>;
[UI("lines-coded-record")] public class SavedCodedLineRecordsCrud : SavedLines<SavedCodedLineRecord>;

public class SavedMiddle<T>
{
    public string Note { get; set; } = "";
    public T? Held { get; set; }
}

public class SavedGroup<T>
{
    public string Id { get; set; } = "";
    public List<T> Many { get; set; } = [];
}

public class SavedRecord<T>
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public T? Held { get; set; }
    public List<T> Rows { get; set; } = [];
    public SavedMiddle<T>? Mid { get; set; }
    public Dictionary<string, T> ByKey { get; set; } = [];
    public T? Gone { get; set; }
    public List<SavedGroup<T>> Groups { get; set; } = [];
    public List<List<T>> Table { get; set; } = [];
}

public static class SavedTable
{
    internal static readonly JsonObject All = Read();
    internal static JsonObject Untouched => (JsonObject)All["untouched"]!;
    internal static readonly AsyncLocal<List<object>> Saved = new();
    internal static readonly AsyncLocal<string> Rows = new();
    internal static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static JsonObject Read()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "conformance", "who-sees-what"))) dir = dir.Parent;
        return (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(dir!.FullName, "conformance", "who-sees-what", "places.json")))!;
    }
}

public abstract class SavedCrud<T> : Crud<SavedRecord<T>>
{
    public override IEnumerable<SavedRecord<T>> Fetch(string? search) => [Get("1")!];
    public override SavedRecord<T>? Get(string id) => id == "1" ? SavedTable.Untouched["record"].Deserialize<SavedRecord<T>>(SavedTable.Web) : null;
    public override void Save(SavedRecord<T> entity) => SavedTable.Saved.Value!.Add(entity);
    public override void Delete(string id) { }
}

[UI("saved-part")] public class SavedPartCrud : SavedCrud<SavedPart>;
[UI("saved-own")] public class SavedOwnCrud : SavedCrud<SavedOwnPart>;
[UI("saved-coded")] public class SavedCodedCrud : SavedCrud<SavedCodedPart>;
[UI("saved-record")] public class SavedRecordCrud : SavedCrud<SavedRecordPart>;
[UI("saved-coded-record")] public class SavedCodedRecordCrud : SavedCrud<SavedCodedRecord>;
[UI("saved-coded-init")] public class SavedCodedInitCrud : SavedCrud<SavedCodedInit>;

public abstract class SavedItself<T> : Crud<T> where T : class, new()
{
    public override bool EditInDrawer => true;
    public override CrudDisplay Display => CrudDisplay.Defaults with { SaveAndNext = Toggle.On };
    public override IEnumerable<T> Fetch(string? search) => [Get("1")!];
    public override T? Get(string id) => id is "1" or "2" ? SavedTable.Untouched["itself"]!["record"].Deserialize<T>(SavedTable.Web) : null;
    public override void Save(T entity) => SavedTable.Saved.Value!.Add(entity);
    public override void Delete(string id) { }
}

[UI("itself-part"), InlineEditing] public class ItselfPartCrud : SavedItself<SavedPart>;
[UI("itself-own"), InlineEditing] public class ItselfOwnCrud : SavedItself<SavedOwnPart>;
[UI("itself-coded"), InlineEditing] public class ItselfCodedCrud : SavedItself<SavedCodedPart>;
[UI("itself-record"), InlineEditing] public class ItselfRecordCrud : SavedItself<ItselfRecord>;
[UI("itself-coded-record"), InlineEditing] public class ItselfCodedRecordCrud : SavedItself<ItselfCodedRecord>;
[UI("itself-coded-init"), InlineEditing] public class ItselfCodedInitCrud : SavedItself<SavedCodedInit>;

public class LocatedPage
{
    public string Open { get; set; } = "";
    public string Parent { get; set; } = "";
    public string Fixed { get; set; } = "server";
    public string Memo { get; set; } = "";
    [Button] public Message Store() => new($"stored parent={Parent}; fixed={Fixed}; memo={Memo}.");
}

public class LocatedCodedPage
{
    public string Open { get; set; } = "";
    [ReadOnlyUnless(Roles = ["boss"])] public string Parent { get; set; } = "";
    [ReadOnlyUnless(Roles = ["boss"])] public string Fixed { get; set; } = "server";
    [ReadOnlyUnless(Roles = ["boss"])] public string Memo { get; set; } = "";
    [Button] public Message Store() => new($"stored parent={Parent}; fixed={Fixed}; memo={Memo}.");
}

public class LocatedOrder
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Parent { get; set; } = "";
}

public class LocatedOrders : Crud<LocatedOrder>
{
    internal static readonly AsyncLocal<string> Held = new();
    public string? Parent { get; set; }
    public override IEnumerable<LocatedOrder> Fetch(string? search) => [];
    public override LocatedOrder? Get(string id) => new() { Id = id, Name = "n", Parent = Held.Value! };
    public override void Save(LocatedOrder entity) => SavedTable.Saved.Value!.Add(entity);
    public override void Delete(string id) { }
}

public abstract class LocatedListOf<T> : Crud<LocatedOrder>
{
    public T? Num { get; set; }
    public override IEnumerable<LocatedOrder> Fetch(string? search) => [new() { Id = "1", Name = $"row of {Num}" }];
    public override LocatedOrder? Get(string id) => null;
    public override void Save(LocatedOrder entity) { }
    public override void Delete(string id) { }
}

[UI("located-numbers")] public class LocatedNumbers : LocatedListOf<int>;
[UI("located-numbers-text")] public class LocatedNumbersByText : LocatedListOf<string>;

public class LocatedNull { public string? Num { get; set; } }
public class LocatedEmpty { public string Num { get; set; } = ""; }
public class LocatedZero { public int Num { get; set; } }
public class LocatedFive { public int Num { get; set; } = 5; }

public class LocatedNullPage : LocatedNull
{
    [Subresource] public LocatedNumbersByText? Orders { get; set; }
    [Button] public Message Store() => new($"stored num={Num}.");
}

public class LocatedEmptyPage : LocatedEmpty
{
    [Subresource] public LocatedNumbersByText? Orders { get; set; }
    [Button] public Message Store() => new($"stored num={Num}.");
}

public class LocatedZeroPage : LocatedZero
{
    [Subresource] public LocatedNumbers? Orders { get; set; }
    [Button] public Message Store() => new($"stored num={Num}.");
}

public class LocatedFivePage : LocatedFive
{
    [Subresource] public LocatedNumbers? Orders { get; set; }
    [Button] public Message Store() => new($"stored num={Num}.");
}

/// <summary>conformance/who-sees-what/places.json, <c>untouched</c> and <c>address</c>: whoever may not see or change
/// something and saves what they were sent loses nothing of it, and no address writes it.</summary>
public sealed class UntouchedSaveTests
{
    private static JsonObject Untouched => SavedTable.Untouched;

    /// <summary>The guards of the table that do not close the page, on a class and on a C# record; and the roles in
    /// the code, on a class and on both ways to write a record.</summary>
    private static IEnumerable<(string Guard, string Part)> Guards() =>
        SavedTable.All["anyRoute"]!["guards"]!.AsArray().Where(g => g!["only"] is null && g["hosted"] is null)
            .SelectMany(g => $"{g!["class"]}" == "page" ? new[] { ($"{g["guard"]}", "part"), ($"{g["guard"]}", "record") } : [($"{g["guard"]}", "own")])
            .Concat([("in the code", "coded"), ("in the code", "coded-record"), ("in the code", "coded-init")]);

    public static IEnumerable<object[]> Cases() =>
        from g in Guards() from c in Untouched["cases"]!.AsArray() select new object[] { g.Guard, g.Part, $"{c!["case"]}" };

    public static IEnumerable<object[]> Runs() =>
        from g in Guards() from r in Untouched["itself"]!["runs"]!.AsArray() select new object[] { g.Guard, g.Part, $"{r}" };

    private static JsonNode Wire(object? value) => JsonSerializer.SerializeToNode(value, SavedTable.Web)!;

    private static void With(string guard, string part, Type record, Action<Func<string, string, string, string, JsonObject, JsonObject?, JsonNode>> test)
    {
        var files = SavedTable.All["anyRoute"]!["guards"]!.AsArray().FirstOrDefault(g => $"{g!["guard"]}" == guard)?["files"]?.AsObject() ?? [];
        var page = part == "record" ? record : typeof(SavedPart);
        Served(files.ToDictionary(f => f.Key.Replace("own-page", "saved-own-page"), f => $"{f.Value}".Replace("own-page", "saved-own-page").Replace("{page}", page.FullName)
            .Replace("{class}", part == "own" ? typeof(SavedOwnPart).FullName : page.FullName)), test);
    }

    private static void Served(Dictionary<string, string> files, Action<Func<string, string, string, string, JsonObject, JsonObject?, JsonNode>> test)
    {
        var dir = Directory.CreateTempSubdirectory("untouched-").FullName;
        try
        {
            foreach (var (name, text) in files) File.WriteAllText(Path.Combine(dir, name), text);
            test((role, route, type, action, state, parameters) =>
            {
                try
                {
                    return Wire(new SyncHandler(new MateuRegistry(typeof(SavedPart).Assembly), specsDir: dir, identity: () => new Identity(Roles: [role]))
                {
                    RequestQuery = () => route.Split('?') is [_, var query]
                        ? query.Split('&').Select(e => e.Split('=')).ToDictionary(e => e[0], e => e[1]) : new Dictionary<string, string>(),
                }.Handle(new RunActionRqDto
                {
                    Route = route, ConsumedRoute = "/" + route.Split('/', '?')[1], InitiatorComponentId = "x", ServerSideType = type, ActionId = action,
                    ComponentState = state.Deserialize<Dictionary<string, object?>>()!,
                    Parameters = (parameters ?? []).Deserialize<Dictionary<string, object?>>()!,
                }));
                }
                catch (UserFacingException said)
                {
                    return JsonValue.Create(said.Message)!;
                }
            });
        }
        finally { Directory.Delete(dir, true); }
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void What_is_not_shown_is_not_lost(string guard, string part, string named) => With(guard, part, typeof(SavedRecordPart), ask =>
    {
        var type = part switch
        {
            "own" => typeof(SavedOwnCrud), "part" => typeof(SavedPartCrud), "record" => typeof(SavedRecordCrud), "coded" => typeof(SavedCodedCrud),
            "coded-record" => typeof(SavedCodedRecordCrud), _ => typeof(SavedCodedInitCrud),
        };
        var one = Untouched["cases"]!.AsArray().First(c => $"{c!["case"]}" == named)!.AsObject();
        foreach (var role in new[] { "staff", "boss" })
        {
            var state = StateOf(ask(role, $"/saved-{part}/1/edit", "", "", [], null));
            var expected = Untouched["record"]!.DeepClone().AsObject();
            foreach (var key in expected.Select(e => e.Key).Where(k => !state.ContainsKey(k) && expected[k] is not null).ToList())
                state[key] = Shown(expected[key]!, role);
            // a routed view in a property is an island: the record's form says nothing of it
            if (part == "own" && $"{(one["set"] as JsonArray)?[0]}" is { } at && (at.Contains("held") || at.Contains("mid"))) continue;
            Apply(one, state, expected, role);
            SavedTable.Saved.Value = [];
            var answer = ask(role, $"/saved-{part}/1/edit", type.FullName!, "save", state, null);
            Assert.True(SavedTable.Saved.Value.Count == 1, answer.ToJsonString());
            var saved = Wire(SavedTable.Saved.Value[0]);
            Assert.True(JsonNode.DeepEquals(expected, saved), $"{role}\nexpected {expected.ToJsonString()}\nstored   {saved.ToJsonString()}");
        }
    });

    [Theory]
    [MemberData(nameof(Runs))]
    public void The_record_of_a_crud_keeps_what_its_reader_may_not_change(string guard, string part, string run) => With(guard, part, typeof(ItselfRecord), ask =>
    {
        var type = part switch
        {
            "own" => typeof(ItselfOwnCrud), "part" => typeof(ItselfPartCrud), "record" => typeof(ItselfRecordCrud), "coded" => typeof(ItselfCodedCrud),
            "coded-record" => typeof(ItselfCodedRecordCrud), _ => typeof(ItselfCodedInitCrud),
        };
        var record = Untouched["itself"]!["record"]!;
        foreach (var role in new[] { "staff", "boss" })
        {
            foreach (var (route, action) in new[] { ($"/itself-{part}", "search"), ($"/itself-{part}/1", ""), ($"/itself-{part}/1/edit", "") })
                Assert.Equal(role == "boss", ask(role, route, type.FullName!, action, [], null).ToJsonString().Contains("own-1"));
            var sent = record.DeepClone().AsObject();
            (sent["open"], sent["own"], sent["fixed"]) = ("changed", "forged", "forged");
            if (run == "create") sent["id"] = "2";
            SavedTable.Saved.Value = [];
            var answer = run == "update-row"
                ? ask(role, $"/itself-{part}", type.FullName!, run, [], new JsonObject { ["_editedRow"] = sent })
                : ask(role, $"/itself-{part}/" + (run == "create" ? "new" : "1/edit"), type.FullName!, run, sent, null);
            Assert.True(SavedTable.Saved.Value.Count == 1, answer.ToJsonString());
            var saved = Wire(SavedTable.Saved.Value[0]);
            var kept = run == "create" ? Untouched["fresh"]! : record;
            Assert.Equal(role == "boss" ? "changed forged forged" : $"changed {kept["own"]} {kept["fixed"]}", $"{saved["open"]} {saved["own"]} {saved["fixed"]}");
        }
    });

    public static IEnumerable<object[]> Family() =>
        Guards().Where(g => g.Part is "part" or "coded").Select(g => new object[] { g.Guard, g.Part == "part" ? "page" : g.Part });

    [Theory]
    [MemberData(nameof(Family))]
    public void What_a_class_inherits_is_still_kept(string guard, string part)
    {
        var said = Untouched["inherited"]!;
        var (family, subs, sub) = part == "page" ? (typeof(SavedFamilyCrud), typeof(SavedSubsCrud), typeof(SavedSub)) : (typeof(SavedCodedFamilyCrud), typeof(SavedCodedSubsCrud), typeof(SavedCodedSub));
        var files = FilesOf(guard).ToDictionary(f => f.Key, f => f.Value.Replace("{page}", typeof(SavedPart).FullName));
        foreach (var (name, text) in said["sub"]!.AsObject()) files[name] = $"{text}".Replace("{sub}", sub.FullName);
        var forged = new JsonObject { ["open"] = "changed", ["own"] = "forged", ["fixed"] = "forged", ["extra"] = "forged" };
        JsonNode Over(JsonNode row, string role, bool stored = false)
        {
            var changed = row.DeepClone();
            foreach (var (key, value) in forged)
                if ((!stored || changed.AsObject().ContainsKey(key)) && (!stored || role == "boss" || key == "open")) changed[key] = value!.DeepClone();
            return changed;
        }
        Served(files, ask =>
        {
            foreach (var role in new[] { "staff", "boss" })
            {
                foreach (var (route, type, action) in new[] { ($"/family-{part}/1/edit", family, ""), ($"/family-{part}/1", family, ""), ($"/subs-{part}", subs, "search"), ($"/subs-{part}/5/edit", subs, ""), ($"/subs-{part}/5", subs, "") })
                    Assert.Equal(role == "boss", ask(role, route, type.FullName!, action, [], null).ToJsonString().Contains("own-"));
                var state = StateOf(ask(role, $"/family-{part}/1/edit", "", "", [], null));
                Unflatten(state);
                state["held"] = Over(state["held"]!, role);
                state["lines"] = new JsonArray([.. state["lines"]!.AsArray().Select(r => Over(r!, role))]);
                SavedTable.Saved.Value = [];
                var answer = ask(role, $"/family-{part}/1/edit", family.FullName!, "save", state, null).ToJsonString();
                Assert.True(SavedTable.Saved.Value.Count == 1, answer);
                object saved = SavedTable.Saved.Value[0], held = saved.GetType().GetProperty("Held")!.GetValue(saved)!;
                var lines = ((System.Collections.IEnumerable)saved.GetType().GetProperty("Lines")!.GetValue(saved)!).Cast<object>().ToList();
                Assert.Equal(Over(said["held"]!, role, stored: true).ToJsonString(), Wire(held).ToJsonString(), Same);
                for (var i = 0; i < 3; i++)
                {
                    // hers are made anew from what she sends, as always: of the class the list declares
                    var (expected, row) = (Over(said["lines"]![i]!, role, stored: true).AsObject(), Wire(lines[i]).AsObject());
                    if (role == "boss") { expected.Remove("extra"); row.Remove("extra"); }
                    Assert.Equal(expected.ToJsonString(), row.ToJsonString(), Same);
                }
                SavedTable.Saved.Value = [];
                answer = ask(role, $"/subs-{part}/5/edit", subs.FullName!, "save", Over(said["record"]!, role).AsObject(), null).ToJsonString();
                Assert.True(SavedTable.Saved.Value.Count == 1, answer);
                Assert.Equal(Over(said["record"]!, role, stored: true).ToJsonString(), Wire(SavedTable.Saved.Value[0]).ToJsonString(), Same);
            }
        });
    }

    private static readonly IEqualityComparer<string> Same = EqualityComparer<string>.Create((a, b) => JsonNode.DeepEquals(JsonNode.Parse(a!), JsonNode.Parse(b!)), _ => 0);

    private static Dictionary<string, string> FilesOf(string guard) =>
        (SavedTable.All["anyRoute"]!["guards"]!.AsArray().FirstOrDefault(g => $"{g!["guard"]}" == guard)?["files"]?.AsObject() ?? []).ToDictionary(f => f.Key, f => $"{f.Value}");

    public static IEnumerable<object[]> RowCases() =>
        from g in Guards().Where(g => g.Part is "part" or "record" or "coded")
        from c in SavedTable.All["rows"]!["cases"]!.AsArray() select new object[] { g.Guard, g.Part == "part" ? "page" : g.Part, $"{c!["case"]}" };

    [Theory]
    [MemberData(nameof(RowCases))]
    public void Which_row_is_which(string guard, string part, string named)
    {
        var rows = SavedTable.All["rows"]!;
        var one = rows["cases"]!.AsArray().First(c => $"{c!["case"]}" == named)!;
        var (type, page) = part switch { "page" => (typeof(SavedMoreCrud), typeof(SavedMoreLine)), "coded" => (typeof(SavedCodedMoreCrud), typeof(SavedCodedMoreLine)), _ => (typeof(SavedMoreRecordsCrud), typeof(SavedMoreLineRecord)) };
        SavedTable.Rows.Value = one["twins"] is null ? "stored" : "twins";
        Served(FilesOf(guard).ToDictionary(f => f.Key, f => f.Value.Replace("{page}", page.FullName)), ask =>
        {
            foreach (var role in new[] { "staff", "boss" })
            {
                SavedTable.Saved.Value = [];
                var answer = ask(role, $"/more-{part}/1/edit", type.FullName!, "save", new JsonObject { ["id"] = "1", ["name"] = "REC", ["lines"] = one["posted"]!.DeepClone() }, null);
                if (role == "staff" && one["refused"] is not null)
                {
                    Assert.Empty(SavedTable.Saved.Value);
                    Assert.Contains($"{rows["message"]}", $"{answer}");
                    continue;
                }
                Assert.True(SavedTable.Saved.Value.Count == 1, answer.ToJsonString());
                var saved = Wire(SavedTable.Saved.Value[0])["lines"]!.AsArray();
                if (role == "staff") Assert.Equal(one["saved"]!.AsArray().Select(r => $"{r}"), saved.Select(r => $"{r!["open"]}/{r["own"]}/{r["fixed"]}"));
                else Assert.Equal(one["posted"]!.AsArray().Select(r => $"{r!["open"]}"), saved.Select(r => $"{r!["open"]}"));
            }
        });
    }

    public static IEnumerable<object[]> Lines() =>
        from g in Guards().Where(g => g.Part is "part" or "coded" or "coded-record")
        from r in Untouched["noId"]!["runs"]!.AsArray() select new object[] { g.Guard, g.Part == "part" ? "page" : g.Part, $"{r!["case"]}" };

    [Theory]
    [MemberData(nameof(Lines))]
    public void Rows_without_an_id(string guard, string part, string named) => With(guard, "record", typeof(SavedLine), ask =>
    {
        var type = part switch { "page" => typeof(SavedLinesCrud), "coded" => typeof(SavedCodedLinesCrud), _ => typeof(SavedCodedLineRecordsCrud) };
        var run = Untouched["noId"]!["runs"]!.AsArray().First(r => $"{r!["case"]}" == named)!;
        foreach (var role in new[] { "staff", "boss" })
        {
            var state = StateOf(ask(role, $"/lines-{part}/1/edit", "", "", [], null));
            JsonArray Changed(JsonArray rows) => new([.. run["rows"]!.AsArray().Select(r =>
            {
                var row = rows[r![0]!.GetValue<int>()]!.DeepClone();
                if (r.AsArray().Count > 1) foreach (var (key, value) in r[1]!.AsObject()) row[key] = value!.DeepClone();
                return row;
            })]);
            state["lines"] = Changed(state["lines"]!.AsArray());
            SavedTable.Saved.Value = [];
            var answer = ask(role, $"/lines-{part}/1/edit", type.FullName!, "save", state, null).ToJsonString();
            if (role == "staff" && run["refused"] is not null)
            {
                Assert.Empty(SavedTable.Saved.Value);
                Assert.Contains("be told apart", answer);
                continue;
            }
            Assert.True(SavedTable.Saved.Value.Count == 1, answer);
            var (expected, saved) = (Changed(Untouched["noId"]!["rows"]!.AsArray()), Wire(SavedTable.Saved.Value[0])["lines"]);
            Assert.True(JsonNode.DeepEquals(expected, saved), $"{role}\nexpected {expected.ToJsonString()}\nstored   {saved!.ToJsonString()}");
        }
    });

    [Theory]
    [InlineData("7", "7")]
    [InlineData("", "")]
    [InlineData(null, "8")]
    public void A_record_with_a_parent_is_not_taken_to_another(string? held, string saved) => Served(new()
    {
        ["routes.yaml"] = $"type: Routes\nroutes:\n  - {{route: order-page, viewModel: '{typeof(LocatedOrder).FullName}', layout: order-page.yaml}}\n"
                          + $"  - {{route: 'cust/:parent/orders', viewModel: '{typeof(LocatedOrders).FullName}'}}\n",
        ["order-page.yaml"] = $"{SavedTable.All["address"]!["files"]!["located-page.yaml"]}",
    }, ask =>
    {
        LocatedOrders.Held.Value = held!;
        SavedTable.Saved.Value = [];
        var answer = ask("staff", "/cust/8/orders/5/edit", typeof(LocatedOrders).FullName!, "save", new JsonObject { ["id"] = "5", ["name"] = "m", ["parent"] = "9" }, null);
        Assert.True(SavedTable.Saved.Value.Count == 1, answer.ToJsonString());
        Assert.Equal(saved, ((LocatedOrder)SavedTable.Saved.Value[0]).Parent);
    });

    [Theory]
    [InlineData(typeof(LocatedNullPage), "7", "")]
    [InlineData(typeof(LocatedEmptyPage), "7", "")]
    [InlineData(typeof(LocatedZeroPage), "7", "0")]
    [InlineData(typeof(LocatedFivePage), "5", "5")]
    public void The_list_of_a_page_is_about_what_its_address_says(Type page, string about, string declared)
    {
        var said = SavedTable.All["address"]!["lists"]!;
        Served(said["files"]!.AsObject().ToDictionary(f => f.Key, f => $"{f.Value}".Replace("{page}", page.FullName).Replace("{base}", page.BaseType!.FullName)), ask =>
        {
            string Stored(string route) => System.Text.RegularExpressions.Regex.Match(ask("staff", route, page.FullName!, "store", new JsonObject { ["num"] = "9" }, null).ToJsonString(), @"stored num=(\w*)\.").Groups[1].Value;
            foreach (var route in said["asks"]!.AsArray().Select(r => $"{r}"))
            {
                var island = Assert.Single(Lists(ask("staff", route, page.FullName!, "", [], null)));
                var found = ask("staff", $"{island["route"]}", $"{island["serverSideType"]}", "search", island["initialData"]?.AsObject() ?? [], null).ToJsonString();
                Assert.Contains($"row of {about}\"", found);
                Assert.Equal(about, Stored(route));
            }
            // with no parameter in the route the query says nothing
            Assert.Equal(declared, Stored($"{said["open"]}"));
        });
    }

    private static List<JsonObject> Lists(JsonNode? node) => node switch
    {
        JsonArray items => [.. items.SelectMany(Lists)],
        JsonObject at when $"{at["type"]}" == "ServerSide" && $"{at["serverSideType"]}".Contains("LocatedNumbers") => [at],
        JsonObject at => [.. at.SelectMany(e => Lists(e.Value))],
        _ => [],
    };

    public static IEnumerable<object[]> Asks() =>
        from page in new[] { "files", "code" } from route in SavedTable.All["address"]!["asks"]!.AsArray() select new object[] { page, $"{route}" };

    [Theory]
    [MemberData(nameof(Asks))]
    public void The_address_does_not_write_what_is_locked(string where, string route)
    {
        var address = SavedTable.All["address"]!;
        var type = (where == "code" ? typeof(LocatedCodedPage) : typeof(LocatedPage)).FullName!;
        Served(address[where]!.AsObject().ToDictionary(f => f.Key, f => $"{f.Value}".Replace("{page}", type)), ask =>
        {
            Assert.Contains($"{address["stored"]}", ask("staff", route, type, "store", address["state"]!.AsObject(), null).ToJsonString());
            Assert.Contains($"{address["changed"]}", ask("boss", route, type, "store", address["state"]!.AsObject(), null).ToJsonString());
        });
    }

    private static JsonNode Shown(JsonNode value, string role) => value switch
    {
        JsonObject o => new JsonObject(o.Where(e => role == "boss" || e.Key != "own").Select(e => KeyValuePair.Create(e.Key, e.Value is null ? null : Shown(e.Value, role)))),
        JsonArray a => new JsonArray([.. a.Select(e => e is null ? null : Shown(e, role))]),
        _ => value.DeepClone(),
    };

    private static JsonNode At(JsonNode root, IEnumerable<JsonNode?> path) =>
        path.Aggregate(root, (at, step) => step!.GetValueKind() == JsonValueKind.Number ? at[step.GetValue<int>()]! : at[$"{step}"]!);

    /// <summary>The change of the case, in what is posted and in what is to be stored. The keys under which a nested
    /// form's fields travel flattened are left out of what is posted: the objects say the same.</summary>
    private static void Apply(JsonObject one, JsonObject state, JsonObject expected, string role)
    {
        Unflatten(state);
        if (one["set"] is JsonArray set)
        {
            var path = set[0]!.AsArray();
            foreach (var root in new[] { state, expected }) At(root, path.SkipLast(1))[$"{path[^1]}"] = set[1]!.DeepClone();
        }
        if (one["order"] is JsonArray order)
            foreach (var root in new[] { state, expected })
            {
                var rows = At(root, order[0]!.AsArray()).AsArray();
                var was = rows.Select(r => r!.DeepClone()).ToList();
                rows.Clear();
                foreach (var i in order[1]!.AsArray()) rows.Add(was[i!.GetValue<int>()]);
            }
        if (one["add"] is JsonArray add)
        {
            At(state, add[0]!.AsArray()).AsArray().Add(add[1]!.DeepClone());
            var stored = add[1]!.DeepClone().AsObject();
            if (role != "boss") foreach (var (key, value) in Untouched["fresh"]!.AsObject()) stored[key] = value!.DeepClone();
            At(expected, add[0]!.AsArray()).AsArray().Add(stored);
        }
    }

    private static void Unflatten(JsonNode? node)
    {
        if (node is JsonArray items) foreach (var item in items) Unflatten(item);
        if (node is not JsonObject at) return;
        foreach (var key in at.Select(e => e.Key).Where(k => k.Contains('-')).ToList()) at.Remove(key);
        foreach (var (_, value) in at.ToList()) Unflatten(value);
    }

    private static JsonObject StateOf(JsonNode answer)
    {
        var found = new JsonObject();
        void Walk(JsonNode? node)
        {
            if (node is JsonArray items) foreach (var item in items) Walk(item);
            if (node is not JsonObject at) return;
            foreach (var key in new[] { "initialData", "state" })
                if (at[key] is JsonObject state && state.ContainsKey("name"))
                    foreach (var (name, value) in state) found[name] = value?.DeepClone();
            foreach (var (_, value) in at) Walk(value);
        }
        Walk(answer);
        return found;
    }
}
