using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class RolesGood
{
    public string? Name { get; set; }
    [EyesOnly(Roles = ["boss"])] public string? Secret { get; set; }
    [ReadOnlyUnless(Roles = ["boss"])] public string? Lock { get; set; } = "as new";
    [ReadOnly] public string? Ro { get; set; }
    [Hidden] public string? Hid { get; set; }
    public override string ToString() => $"{Name}/{Secret}/{Lock}/{Ro}/{Hid}";
}

public class RolesStrict
{
    public string? Name { get; set; }
    [EyesOnly(Roles = ["boss"]), Required] public string? Secret { get; set; }
}

public class RolesCapped
{
    public string? Name { get; set; }
    [EyesOnly(Roles = ["boss"]), Range(0, 5)] public int Secret { get; set; } = 987654;
}

public class RolesLocked
{
    public string? Name { get; set; }
    [ReadOnlyUnless(Roles = ["boss"]), Required] public string? Lock { get; set; }
}

public class RolesFiled
{
    public string? Name { get; set; }
    public string? Price { get; set; }
    public string? Cost { get; set; }
    public override string ToString() => $"{Name}/{Price}/{Cost}";
}

public abstract class RolesImport<T> : ImportWizard<T> where T : new()
{
    protected override void ImportRows(List<T> rows) => ImportWizardRolesTests.Got.Value!.AddRange(rows.Cast<object>());
}

[UI("roles-good")] public class RolesGoodImport : RolesImport<RolesGood>;
[UI("roles-strict")] public class RolesStrictImport : RolesImport<RolesStrict>;
[UI("roles-capped")] public class RolesCappedImport : RolesImport<RolesCapped>;
[UI("roles-locked")] public class RolesLockedImport : RolesImport<RolesLocked>;
[UI("roles-filed")] public class RolesFiledImport : RolesImport<RolesFiled>;

/// <summary>What a user may not see or change of a row's class doesn't come from their CSV either. (Python's
/// test_import_wizard_roles.py.)</summary>
public class ImportWizardRolesTests
{
    internal static readonly AsyncLocal<List<object>> Got = new();
    private const string Csv = "name,secret,lock,ro,hid\nAna,FS,FL,FR,FH\n";

    /// <summary>The wizard as a browser goes through it.</summary>
    private sealed class Run
    {
        private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
        private readonly SyncHandler _handler;
        private readonly Type _wizard;
        private string _said = "";
        public string Offered { get; }
        public string Reported { get; }
        public JsonObject Report { get; }
        public List<string?> Targets { get; }
        public List<object> Rows { get; }
        public int LeftOut => (int)Report["columnsLeftOut"]!;

        public List<(string?, string?, string?)> Issues =>
            [.. Report["issues"]!.AsArray().Select(i => ((string?)i!["column"], (string?)i["value"], (string?)i["problem"]))];

        public Run(Type wizard, string csv, string role = "staff", string? specs = null, string? forged = null)
        {
            Got.Value = [];
            _wizard = wizard;
            _handler = new SyncHandler(new MateuRegistry(typeof(RolesGoodImport).Assembly),
                identity: () => new Identity([role]) { Name = role }, specsDir: specs);
            var start = Ask([], null);
            start["pasted"] = csv;
            var mapped = Ask(start, "next");
            Offered = _said;
            Targets = [.. mapped["mappings"]!.AsArray().Select(m => (string?)m!["targetField"])];
            if (forged is not null) mapped["mappings"]![1]!["targetField"] = forged;
            Report = Ask(mapped, "next");
            Reported = _said;
            Ask(Report, "next");
            Rows = Got.Value;
        }

        private JsonObject Ask(JsonObject state, string? action)
        {
            var answer = _handler.Handle(new RunActionRqDto
            {
                ServerSideType = _wizard.FullName, ActionId = action,
                ComponentState = state.ToDictionary(e => e.Key, e => (object?)JsonSerializer.SerializeToElement(e.Value)),
            });
            var json = JsonSerializer.SerializeToNode(answer, Web)!;
            _said = json.ToJsonString();
            return JsonSerializer.SerializeToNode(((ServerSideComponentDto)answer.Fragments[0].Component!).InitialData, Web)!.AsObject();
        }
    }

    [Fact]
    public void A_restricted_field_is_neither_offered_nor_mapped_nor_assigned()
    {
        var run = new Run(typeof(RolesGoodImport), Csv);
        Assert.Equal(["name", "", "", "ro", "hid"], run.Targets);
        Assert.DoesNotContain("\"value\":\"secret\"", run.Offered);
        Assert.DoesNotContain("\"value\":\"lock\"", run.Offered);
        Assert.Equal("Ana//as new/FR/FH", Assert.Single(run.Rows).ToString());
        Assert.Equal(2, run.LeftOut);
        Assert.Contains("Columns left out", run.Reported);
    }

    [Fact]
    public void Who_has_the_role_imports_them_all()
    {
        var run = new Run(typeof(RolesGoodImport), Csv, "boss");
        Assert.Contains("\"value\":\"secret\"", run.Offered);
        Assert.Equal("Ana/FS/FL/FR/FH", Assert.Single(run.Rows).ToString());
        Assert.Equal(0, run.LeftOut);
    }

    [Theory, InlineData("secret"), InlineData("lock"), InlineData("nothing")]
    public void A_mapping_that_names_one_is_answered_as_one_that_does_not_exist(string target)
    {
        var run = new Run(typeof(RolesGoodImport), Csv, forged: target);
        Assert.Empty(run.Rows);
        Assert.Equal([("secret", target, "Unknown target field")], run.Issues);
        Assert.Equal(2, run.LeftOut);
    }

    [Theory, InlineData("name,secret\nAna,x\n", 1), InlineData("name,zzz\nAna,x\n", 1), InlineData("name,name\nAna,Eva\n", 1), InlineData("name\nAna\n", 0)]
    public void The_count_does_not_say_which_columns_are_fields(string csv, int leftOut)
    {
        var run = new Run(typeof(RolesGoodImport), csv);
        Assert.Equal(leftOut, run.LeftOut);
        Assert.Single(run.Rows);
    }

    [Theory, InlineData(typeof(RolesStrictImport)), InlineData(typeof(RolesCappedImport))]
    public void A_row_that_needs_a_value_the_user_cannot_give(Type wizard)
    {
        var run = new Run(wizard, "name,secret\nAna,3\n");
        Assert.Empty(run.Rows);
        Assert.Equal([("", "", "This row needs a value that you can't give")], run.Issues);
        Assert.DoesNotContain("987654", run.Reported);
        Assert.Single(new Run(wizard, "name,secret\nAna,3\n", "boss").Rows);
    }

    [Fact]
    public void One_the_user_sees_is_named()
    {
        var run = new Run(typeof(RolesLockedImport), "name,lock\nAna,x\n");
        Assert.Empty(run.Rows);
        Assert.Equal([("lock", "", "The Lock field is required.")], run.Issues);
    }

    [Fact]
    public void The_roles_a_definition_file_of_the_class_says()
    {
        var specs = Directory.CreateTempSubdirectory("mateu-import-").FullName;
        try
        {
            File.WriteAllText(Path.Combine(specs, "routes.yaml"),
                $"type: Routes\nroutes:\n  - {{route: filed, viewModel: '{typeof(RolesFiled).FullName}', layout: filed.yaml}}\n");
            File.WriteAllText(Path.Combine(specs, "filed.yaml"), """
                layout:
                  type: VerticalLayout
                  content:
                    - {type: FormField, id: name}
                    - {type: FormField, id: price, eyesOnly: boss}
                    - {type: FormField, id: cost, readOnlyUnless: boss}
                """);
            const string csv = "name,price,cost\nAna,1,2\n";
            var run = new Run(typeof(RolesFiledImport), csv, specs: specs);
            Assert.Equal(["name", "", ""], run.Targets);
            Assert.Equal("Ana//", Assert.Single(run.Rows).ToString());
            Assert.Equal("Ana/1/2", Assert.Single(new Run(typeof(RolesFiledImport), csv, "boss", specs).Rows).ToString());
        }
        finally { Directory.Delete(specs, true); }
    }
}
