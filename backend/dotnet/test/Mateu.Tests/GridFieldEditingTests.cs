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

public enum EditingVat { General, Reduced }

public class EditingSmallRow
{
    [Hidden] public string Id { get; set; } = "";
    [System.ComponentModel.DataAnnotations.Required] public string Concept { get; set; } = "";
    [System.ComponentModel.DataAnnotations.Range(1, 99)] public int Quantity { get; set; }
    [Money] public decimal Price { get; set; }
    public EditingVat Vat { get; set; } = EditingVat.Reduced;
    public DateOnly? Day { get; set; }
    [ReadOnly] public string Total { get; set; } = "";
}

public class EditingSix
{
    public string A { get; set; } = "";
    public string B { get; set; } = "";
    public string C { get; set; } = "";
    public string D { get; set; } = "";
    public string E { get; set; } = "";
    public string F { get; set; } = "";
}

public class EditingNotes { [Multiline] public string Notes { get; set; } = ""; }
public class EditingLookup { [Lookup] public string Supplier { get; set; } = ""; }
public class EditingMoment { public DateTime At { get; set; } }
public class EditingPart { public string Concept { get; set; } = ""; [HiddenInList] public string Internal { get; set; } = ""; }
public class EditingConditional { [Hidden("state.x")] public string Concept { get; set; } = ""; }
public class EditingButton { public string Concept { get; set; } = ""; [Button] public void Go() { } }

[UI("row-editing"), Title("Row editing")]
public class RowEditingForm
{
    internal static List<EditingSmallRow>? Saved;
    public List<EditingSmallRow> Small { get; set; } = [];
    public List<EditingSix> Six { get; set; } = [];
    public List<EditingNotes> Notes { get; set; } = [];
    public List<EditingLookup> Lookup { get; set; } = [];
    public List<EditingMoment> Moment { get; set; } = [];
    public List<EditingPart> Part { get; set; } = [];
    public List<EditingConditional> Conditional { get; set; } = [];
    public List<EditingButton> Button { get; set; } = [];
    [InlineEditing] public List<EditingSix> DeclaredInRow { get; set; } = [];
    [DetailForm] public List<EditingSmallRow> DeclaredForm { get; set; } = [];
    [OnRowSelected("open")] public List<EditingSmallRow> Opens { get; set; } = [];

    [Button] public void Save() => Saved = Small;
    public void Open() { }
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

    private static bool InPlace(string property) => RowEditing.InPlace(typeof(RowEditingForm).GetProperty(property)!);

    [Fact]
    public void A_small_row_of_plain_fields_is_edited_in_place() => Assert.True(InPlace("Small"));

    [Theory]
    [InlineData("Six"), InlineData("Notes"), InlineData("Lookup"), InlineData("Moment"), InlineData("Part"),
     InlineData("Conditional"), InlineData("Button")]
    public void A_row_that_does_not_fit_its_cells_keeps_its_form(string property) => Assert.False(InPlace(property));

    [Fact]
    public void What_the_app_declares_wins()
    {
        Assert.True(InPlace("DeclaredInRow"));
        Assert.False(InPlace("DeclaredForm"));
        Assert.False(InPlace("Opens"));
    }

    private static UIIncrementDto Run(string action, params object[] rows)
    {
        RowEditingForm.Saved = null;
        return new SyncHandler(new MateuRegistry(typeof(RowEditingForm).Assembly), null).Handle(new RunActionRqDto
        {
            Route = "row-editing", ConsumedRoute = "row-editing", ActionId = action,
            ServerSideType = typeof(RowEditingForm).FullName,
            ComponentState = new Dictionary<string, object?> { ["small"] = JsonSerializer.SerializeToElement(rows) },
        });
    }

    private static Dictionary<string, object?> Row(string concept, object? quantity, bool added = false)
    {
        var row = new Dictionary<string, object?> { ["concept"] = concept, ["quantity"] = quantity, ["vat"] = "Reduced" };
        if (added) row["_initial"] = new Dictionary<string, object?> { ["vat"] = "Reduced" };
        return row;
    }

    [Fact]
    public void Add_appends_an_empty_row_and_opens_no_form()
    {
        var answer = Run("small_add", Row("Room", 2));
        var fragment = Assert.Single(answer.Fragments!);
        Assert.Null(fragment.Component);
        var rows = JsonSerializer.SerializeToElement(((IDictionary<string, object?>)fragment.State!)["small"]);
        Assert.Equal(2, rows.GetArrayLength());
        Assert.True(RowEditing.IsBlankRow(rows[1]));
        Assert.False(RowEditing.IsBlankRow(rows[0]));
    }

    [Fact]
    public void Saving_refuses_a_broken_cell_and_says_which_row()
    {
        var text = Assert.Throws<UserFacingException>(() => Run("save", Row("Room", 2), Row("", 0))).Message;
        Assert.Null(RowEditingForm.Saved);
        Assert.Contains("Small 2 · Concept: Cannot be empty", text);
        Assert.Contains("Small 2 · Quantity: Must be at least 1", text);
        Assert.DoesNotContain("Small 1", text);
    }

    [Fact]
    public void Saving_drops_the_rows_left_empty()
    {
        Run("save", Row("Room", 2), Row("", null, added: true), Row("", "", added: true));
        Assert.Equal("Room", Assert.Single(RowEditingForm.Saved!).Concept);
    }

    [Fact]
    public void An_emptied_number_cell_is_refused_not_an_error()
    {
        var text = Assert.Throws<UserFacingException>(() => Run("save", Row("Room", ""), Row("Bar", null))).Message;
        Assert.Contains("Small 1 · Quantity: Must be at least 1", text);
    }

    [Fact]
    public void The_edit_button_of_a_row_goes_through_the_translator()
    {
        Assert.Equal("Edit", EditText(Field("formed")));
        Assert.Equal("Editar", EditText(Field("formed", new Spanish())));
    }
}
