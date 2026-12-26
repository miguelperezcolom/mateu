using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public enum RobKind { Flat, House }

public class RobGeo
{
    public string? Zone { get; set; }
    [Hidden] public string? Grid { get; set; }
    public bool Exact { get; set; } = true;
}

public class RobAddress
{
    public string? Street { get; set; }
    public string? City { get; set; }
    public int Floor { get; set; }
    public RobKind Kind { get; set; }
    public string? Note { get; set; } = "as made";
    [Hidden] public string? Code { get; set; }
    [EyesOnly(Roles = ["boss"])] public string? Secret { get; set; } = "none";
    public bool Main { get; set; } = true;
    public List<string>? Tags { get; set; }
    public RobGeo? Geo { get; set; }
}

public class RobOwner
{
    [Id] public string? Id { get; set; }
    public string? Name { get; set; }
}

public class RobLine
{
    public string? Concept { get; set; }
    public RobOwner? Owner { get; set; }
    public RobAddress? Address { get; set; }
}

public class RobOrder
{
    public string? Id { get; set; }
    public string? Name { get; set; }
    public List<RobLine> Lines { get; set; } = [];

    internal static readonly AsyncLocal<List<string>> Saved = new();

    private static RobLine Line(string concept, string? city) => new()
    {
        Concept = concept,
        Owner = city is null ? null : new() { Id = "o-" + city, Name = "Owner of " + city },
        Address = city is null ? null : new()
        {
            Street = "Street of " + city, City = city, Floor = 3, Kind = RobKind.House, Note = null, Code = "code-" + city,
            Secret = "secret-" + city, Geo = new() { Zone = "zone-" + city, Grid = "grid-" + city },
        },
    };

    internal static List<RobLine> Stored() => [Line("a", "Palma"), Line("b", "Inca"), Line("c", null)];
}

[UI("row-object-crud")]
public class RobOrders : Crud<RobOrder>
{
    public override IEnumerable<RobOrder> Fetch(string? search) => [Get("1")!];
    public override RobOrder? Get(string id) => new() { Id = "1", Name = "one", Lines = RobOrder.Stored() };
    public override void Save(RobOrder entity) => RobOrder.Saved.Value!.Add(JsonSerializer.Serialize(entity.Lines));
    public override void Delete(string id) { }
}

[UI("row-object-page")]
public class RobPage
{
    public string? Name { get; set; } = "one";
    public List<RobLine> Lines { get; set; } = RobOrder.Stored();
    [Button] public void Save() => RobOrder.Saved.Value!.Add(JsonSerializer.Serialize(Lines));
}

/// <summary>The object inside an EXISTING row of a list (#1675), as a browser edits it: the row's form shows the object's
/// fields by the name of their inputs (<c>address-city</c>), its Save puts what was typed in the object of that row, and the
/// page's save stores it. In a crud and on an ordinary page.</summary>
public class RowObjectTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    /// <summary>What a browser has on screen: the page's state and, while a row is open, its editor's.</summary>
    private sealed class Browser
    {
        private readonly bool _crud;
        private readonly SyncHandler _handler;
        internal JsonObject State = [];
        internal JsonObject Editor = [];

        internal Browser(string where, string role = "boss")
        {
            _crud = where == "crud";
            _handler = new SyncHandler(new MateuRegistry(typeof(RobOrders).Assembly), identity: () => new Identity(Roles: [role]));
            void Walk(JsonNode? node)
            {
                if (node is JsonArray items) foreach (var item in items) Walk(item);
                if (node is not JsonObject at) return;
                foreach (var key in new[] { "initialData", "state" })
                    if (at[key] is JsonObject state && state.ContainsKey("lines")) Merge(State, state);
                foreach (var (_, value) in at) Walk(value);
            }
            Walk(Ask("", []));
            Assert.True(State.ContainsKey("lines"));
            Number();
        }

        private static void Merge(JsonObject into, JsonObject state)
        {
            foreach (var (name, value) in state) into[name] = value?.DeepClone();
        }

        // the grid numbers the rows that came without their number, as it is drawn
        private void Number()
        {
            var rows = State["lines"]!.AsArray();
            for (var i = 0; i < rows.Count; i++) rows[i]!.AsObject().TryAdd("_rowNumber", i);
        }

        internal JsonNode Ask(string action, JsonObject parameters)
        {
            var root = _crud ? "/row-object-crud" : "/row-object-page";
            return JsonSerializer.SerializeToNode(_handler.Handle(new RunActionRqDto
            {
                Route = _crud ? root + "/1/edit" : root, ConsumedRoute = root, InitiatorComponentId = "x",
                ServerSideType = (_crud ? typeof(RobOrders) : typeof(RobPage)).FullName!, ActionId = action,
                ComponentState = State.Deserialize<Dictionary<string, object?>>()!,
                Parameters = parameters.Deserialize<Dictionary<string, object?>>()!,
            }), Web)!;
        }

        // as the web client takes an answer: a new component starts afresh, a state is merged
        private Browser Take(JsonNode answer)
        {
            Assert.True(answer["fragments"] is JsonArray { Count: > 0 }, answer.ToJsonString());
            foreach (var fragment in answer["fragments"]!.AsArray())
            {
                var mine = $"{fragment!["targetComponentId"]}" == "lines-container" ? Editor : State;
                if (fragment["component"] is JsonObject component)
                {
                    mine.Clear();
                    if (component["initialData"] is JsonObject seeds) Merge(mine, seeds);
                }
                if (fragment["state"] is JsonObject state) Merge(mine, state);
            }
            Number();
            return this;
        }

        internal Browser Open(int row) => Take(Ask("lines_select", State["lines"]![row]!.DeepClone().AsObject()));
        internal Browser Move(string to) => Take(Ask("lines_" + to, new() { ["initiatorState"] = Editor.DeepClone() }));
        internal Browser SaveRow() => Take(Ask("lines_save", new() { ["initiatorState"] = Editor.DeepClone() }));

        internal Browser Type(string input, JsonNode? value)
        {
            Editor[input] = value;
            return this;
        }

        internal List<RobLine> Save()
        {
            RobOrder.Saved.Value = [];
            var answer = Ask("save", []);
            Assert.True(RobOrder.Saved.Value.Count == 1, answer.ToJsonString());
            return JsonSerializer.Deserialize<List<RobLine>>(RobOrder.Saved.Value[0])!;
        }
    }

    private static void Same(List<RobLine> saved, Action<List<RobLine>> change)
    {
        var expected = RobOrder.Stored();
        change(expected);
        Assert.Equal(JsonSerializer.Serialize(expected), JsonSerializer.Serialize(saved));
    }

    [Theory, InlineData("crud"), InlineData("page")]
    public void The_form_of_a_row_shows_what_its_object_has(string where)
    {
        var editor = new Browser(where).Open(1).Editor;
        Assert.Equal("b|Street of Inca|Inca|3|House|zone-Inca",
            string.Join("|", new[] { "concept", "address-street", "address-city", "address-floor", "address-kind", "address-geo-zone" }.Select(k => $"{editor[k]}")));
    }

    [Theory, InlineData("crud"), InlineData("page")]
    public void A_change_in_the_object_is_saved_in_its_row(string where)
    {
        var browser = new Browser(where).Open(1).Type("address-city", "Soller").Type("address-kind", "Flat").Type("address-geo-zone", "north").SaveRow();
        Same(browser.Save(), lines => (lines[1].Address!.City, lines[1].Address!.Kind, lines[1].Address!.Geo!.Zone) = ("Soller", RobKind.Flat, "north"));
        // and the form opened again shows it
        var editor = browser.Open(1).Editor;
        Assert.Equal("Soller Flat north", $"{editor["address-city"]} {editor["address-kind"]} {editor["address-geo-zone"]}");
    }

    [Theory, InlineData("crud"), InlineData("page")]
    public void Two_rows_keep_each_its_own(string where) =>
        Same(new Browser(where).Open(0).Type("address-city", "Deia").SaveRow().Open(1).Type("address-city", "Soller").SaveRow()
            .Open(0).Type("address-street", "Major").SaveRow().Save(),
            lines => (lines[0].Address!.City, lines[0].Address!.Street, lines[1].Address!.City) = ("Deia", "Major", "Soller"));

    [Theory, InlineData("crud"), InlineData("page")]
    public void An_untouched_object_stays_as_it_was(string where)
    {
        var browser = new Browser(where);
        var before = browser.State["lines"]!.AsArray().Select(r => r!["address"]?.ToJsonString()).ToList();
        browser.Open(0).SaveRow().Open(1).Type("concept", "other").SaveRow().Open(2).SaveRow();
        Assert.Equal(before, browser.State["lines"]!.AsArray().Select(r => r!["address"]?.ToJsonString()));
        Same(browser.Save(), lines => lines[1].Concept = "other");
    }

    [Fact]
    public void What_the_user_is_not_told_of_the_object_survives()
    {
        var browser = new Browser("crud", "staff").Open(0);
        Assert.DoesNotContain("secret", browser.Editor.ToJsonString());
        Same(browser.Type("address-city", "Deia").SaveRow().Save(), lines => lines[0].Address!.City = "Deia");
    }

    [Theory, InlineData("crud"), InlineData("page")]
    public void A_field_of_the_object_can_be_emptied(string where)
    {
        Same(new Browser(where).Open(0).Type("address-city", null).SaveRow().Save(), lines => lines[0].Address!.City = null);
        Same(new Browser(where).Open(0).Type("address-floor", "").SaveRow().Save(), lines => lines[0].Address!.Floor = 0);
    }

    [Theory, InlineData("crud"), InlineData("page")]
    public void An_enum_of_the_object_is_kept_untouched_and_saved_when_changed(string where)
    {
        var browser = new Browser(where).Open(0).Type("address-city", "Deia").SaveRow();
        Same(browser.Save(), lines => lines[0].Address!.City = "Deia");
        browser.Open(1).Type("address-kind", "Flat").SaveRow().Open(1).SaveRow();
        Assert.Equal("Flat", $"{browser.State["lines"]![1]!["address"]!["kind"]}");
        Same(browser.Save(), lines => (lines[0].Address!.City, lines[1].Address!.Kind) = ("Deia", RobKind.Flat));
        Same(browser.Open(2).Type("address-kind", "House").SaveRow().Save(),
            lines => (lines[0].Address!.City, lines[1].Address!.Kind, lines[2].Address) = ("Deia", RobKind.Flat, new() { Kind = RobKind.House }));
    }

    [Theory, InlineData("crud"), InlineData("page")]
    public void Untouched_inputs_of_no_object_make_none(string where)
    {
        Browser Untouched() => new Browser(where).Open(2).Type("address-main", false).Type("address-city", "")
            .Type("address-tags", new JsonArray()).Type("address-geo-exact", false);
        Same(Untouched().SaveRow().Save(), _ => { });
        // with something typed there is one, with what its form shows; and none inside it
        Same(Untouched().Type("address-city", "Deia").SaveRow().Save(), lines => lines[2].Address = new() { City = "Deia", Main = false, Tags = [] });
        Same(new Browser(where).Open(2).Type("address-main", true).SaveRow().Save(), lines => lines[2].Address = new() { Main = true });
        // one that is there can be unchecked
        Same(new Browser(where).Open(0).Type("address-main", false).SaveRow().Save(), lines => lines[0].Address!.Main = false);
    }

    [Theory, InlineData("crud"), InlineData("page")]
    public void Another_id_alone_does_not_make_the_object_another_one(string where)
    {
        var browser = new Browser(where).Open(0).Type("owner-id", "o-Inca");
        var said = Assert.Throws<UserFacingException>(() => browser.SaveRow());
        Assert.Contains("can't be changed by its id alone", said.Message);
        Same(browser.Save(), _ => { });
        // what is not its id is edited as anything else
        Same(browser.Type("owner-id", "o-Palma").Type("owner-name", "Eve").SaveRow().Save(), lines => lines[0].Owner!.Name = "Eve");
    }

    // the web client's number field says a text
    [Theory, InlineData("crud"), InlineData("page")]
    public void A_number_typed_in_the_object_is_saved(string where) =>
        Same(new Browser(where).Open(0).Type("address-floor", "7").SaveRow().Save(), lines => lines[0].Address!.Floor = 7);

    [Theory, InlineData("crud"), InlineData("page")]
    public void A_row_without_the_object_has_none_until_one_is_typed(string where)
    {
        var browser = new Browser(where).Open(2);
        Assert.Null(browser.Editor["address-city"]);
        Same(browser.SaveRow().Save(), _ => { });
        // inputs a client left blank say no object either
        Same(browser.Open(2).Type("address-city", "").Type("address-street", "").SaveRow().Save(), _ => { });
        Same(browser.Open(2).Type("address-city", "Deia").SaveRow().Save(), lines => lines[2].Address = new() { City = "Deia" });
    }

    [Theory, InlineData("crud"), InlineData("page")]
    public void Moving_to_another_row_shows_the_object_of_that_one(string where)
    {
        var browser = new Browser(where).Open(0).Move("next");
        Assert.Equal("Inca", $"{browser.Editor["address-city"]}");
        browser.Move("next");
        // the row before had one: nothing of it is left in the form of a row that has none
        Assert.Null(browser.Editor["address-city"]);
        Assert.Null(browser.Editor["address-geo-zone"]);
        Same(browser.SaveRow().Save(), _ => { });
        Same(browser.Open(2).Move("prev").Type("address-city", "Soller").SaveRow().Save(), lines => lines[1].Address!.City = "Soller");
    }
}
