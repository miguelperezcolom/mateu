using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Nodes;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

[UI("vs/supplied")]
public class VsSupplied : IValidationSupplier
{
    public static int Saved;

    [Required] public string Name { get; set; } = "";

    [Button]
    public void Save() => Saved++;

    public IReadOnlyList<Validation> Validations() => [new("state['name'] != 'x'", "name", "Not x")];
}

[UI("vs/plain")]
public class VsPlain
{
    public static int Saved;

    [Required] public string Name { get; set; } = "";

    [Button]
    public void Save() => Saved++;
}

public class VsDetail
{
    public string Note { get; set; } = "inside";
}

[UI("vs/embed")]
public class VsEmbed
{
    public IComponent Block { get; set; } = new ModelViewComponent(new VsDetail());

    public IComponent Text { get; set; } = new ModelViewComponent(new Text("as it is"));

    [Button]
    public Dialog Open() => new() { Content = new ModelViewComponent(new VsDetail()) };
}

public class VsRecord : IValidationSupplier
{
    public string Id { get; set; } = "";
    [Required] public string Name { get; set; } = "";
    public IReadOnlyList<Validation> Validations() => [];
}

[UI("vs/records")]
public class VsRecords : Crud<VsRecord>
{
    public static int Saved;
    public override IEnumerable<VsRecord> Fetch(string? search) => [new() { Id = "r1", Name = "One" }];
    public override void Save(VsRecord entity) => Saved++;
}

public class VsNamed
{
    [Required] public string Name { get; set; } = "";
}

[UI("vs/editable")]
public class VsEditable : AutoEditableView<VsNamed>, IValidationSupplier
{
    public static int Saved;
    public override VsNamed Load() => new();
    public override void Persist(VsNamed entity) => Saved++;
    public IReadOnlyList<Validation> Validations() => [];
}

/// <summary>IValidationSupplier and ModelViewComponent (Java's ValidationSupplier, ModelViewComponent).</summary>
public class ValidationSupplierTests
{
    private static readonly SyncHandler Handler = new(new MateuRegistry(typeof(ValidationSupplierTests).Assembly));

    private static JsonNode Run(Type type, string route, string action = "") => JsonSerializer.SerializeToNode(Handler.Handle(new RunActionRqDto
    {
        Route = route, ConsumedRoute = route, ServerSideType = type.FullName, ActionId = action,
    }), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    [Fact]
    public void The_supplied_validations_replace_the_annotated_ones()
    {
        var page = Run(typeof(VsSupplied), "vs/supplied").ToJsonString();
        Assert.Contains("Not x", page);
        Assert.DoesNotContain("Cannot be empty", page);
        Assert.Contains("Cannot be empty", Run(typeof(VsPlain), "vs/plain").ToJsonString());
    }

    [Fact]
    public void The_server_leaves_the_annotated_constraints_to_the_supplier_only()
    {
        VsSupplied.Saved = VsPlain.Saved = 0;
        Run(typeof(VsSupplied), "vs/supplied", "save");
        Assert.Equal(1, VsSupplied.Saved);
        var refused = Assert.Throws<UserFacingException>(() => Run(typeof(VsPlain), "vs/plain", "save"));
        Assert.Contains("Cannot be empty", refused.Message);
        Assert.Equal(0, VsPlain.Saved);
    }

    [Fact]
    public void A_crud_saves_a_record_that_supplies_its_own()
    {
        VsRecords.Saved = 0;
        Handler.Handle(new RunActionRqDto
        {
            Route = "vs/records/r1/edit", ServerSideType = typeof(VsRecords).FullName, ActionId = "save",
            ComponentState = new() { ["name"] = "" },
        });
        Assert.Equal(1, VsRecords.Saved);
    }

    [Fact]
    public void An_editable_view_that_supplies_its_own_saves()
    {
        VsEditable.Saved = 0;
        Run(typeof(VsEditable), "vs/editable/edit", "save");
        Assert.Equal(1, VsEditable.Saved);
    }

    [Fact]
    public void A_model_view_component_draws_its_view()
    {
        var page = Run(typeof(VsEmbed), "vs/embed").ToJsonString();
        Assert.Contains("\"initialValue\":\"inside\"", page);
        Assert.Contains("as it is", page);
        Assert.DoesNotContain(typeof(VsDetail).FullName!, page);
    }

    [Fact]
    public void In_an_overlay_it_is_a_component_of_its_own()
    {
        var dialog = Run(typeof(VsEmbed), "vs/embed", "open").ToJsonString();
        Assert.Contains(typeof(VsDetail).FullName!, dialog);
    }
}
