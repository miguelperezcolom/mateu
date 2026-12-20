using System.Text.Json;
using Mateu.Core;
using Mateu.Dtos;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

public class GridEditingLine
{
    public string Concept { get; set; } = "";
    public int Quantity { get; set; }
}

[UI("grid-editing"), Title("Grid editing")]
public class GridEditingForm
{
    // edited in its own form, by declaration
    [DetailForm(Position = "right")]
    public List<GridEditingLine> Formed { get; set; } = [new() { Concept = "Room", Quantity = 2 }];
}

public class GridFieldEditingTests
{
    private sealed class Spanish : ITranslator
    {
        public string Translate(string key) => key == "Edit" ? "Editar" : key;
    }

    private static IEnumerable<ComponentDto> Walk(ComponentDto c) => c switch
    {
        ClientSideComponentDto cs => new[] { c }.Concat(cs.Children.SelectMany(Walk))
            .Concat(cs.Metadata is CardMetadataDto { Content: { } content } ? Walk(content) : []),
        ServerSideComponentDto ss => new[] { c }.Concat(ss.Children.SelectMany(Walk)),
        _ => [c],
    };

    private static FormFieldMetadataDto Field(string id, ITranslator? translator = null) =>
        Walk(new SyncHandler(new MateuRegistry(typeof(GridEditingForm).Assembly), translator)
                .Handle(new RunActionRqDto { Route = "grid-editing", ConsumedRoute = "grid-editing" })
                .Fragments![0].Component!)
            .OfType<ClientSideComponentDto>().Select(c => c.Metadata).OfType<FormFieldMetadataDto>()
            .Single(f => f.FieldId == id);

    private static string? EditText(FormFieldMetadataDto field) =>
        field.Columns!.Select(c => ((GridColumnDto)c).Metadata).OfType<GridColumnMetaDto>()
            .SingleOrDefault(c => c.Id == "_select")?.Text;

    [Fact]
    public void The_edit_button_of_a_row_goes_through_the_translator()
    {
        Assert.Equal("Edit", EditText(Field("formed")));
        Assert.Equal("Editar", EditText(Field("formed", new Spanish())));
    }
}
