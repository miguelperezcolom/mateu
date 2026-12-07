using Mateu.Core;
using Mateu.Uidl;
using Xunit;

namespace Mateu.Tests;

/// <summary>
/// Partials — the .NET mirror of Java's PartialExpansionTest.
///
/// <para>A partial is a page-shaped thing with no page: one component, or a list of them, usable
/// anywhere a component is. The property that decides whether that sentence is true is that a
/// partial standing for several components <b>splices</b> into its parent rather than wrapping —
/// otherwise "anywhere a component is" quietly excludes forms and grids, the places reuse matters
/// most.</para>
///
/// <para>As in Java, partials are resolved while the tree is built and never reach the wire, so no
/// renderer has to learn the concept.</para>
/// </summary>
public class PartialTests
{
    private static readonly string SpecsDir = Path.Combine(AppContext.BaseDirectory, "specs", "ui");

    private static PartialRegistry Partials() => new(SpecsDir);

    private static IReadOnlyList<IComponent> ContentOf(IComponent? component) =>
        component switch
        {
            VerticalLayout v => v.Content,
            FormLayout f => f.Content,
            _ => throw new InvalidOperationException(component?.GetType().Name),
        };

    private static string Describe(IComponent component) => component switch
    {
        FormField field => field.FieldId,
        Text text => text.Content,
        _ => component.GetType().Name,
    };

    [Fact]
    public void A_multi_component_partial_splices_into_its_parent_instead_of_nesting()
    {
        // THE test. In a form, a wrapper would put two fields in one grid cell.
        var loader = new YamlSpecLoader(SpecsDir);

        var layout = loader.LoadSpec("partial-page")!.Layout;

        Assert.Equal(
            new[] { "name", "street", "city", "Prices include VAT." },
            ContentOf(layout).Select(Describe));
    }

    [Fact]
    public void A_partial_file_that_is_just_a_component_needs_no_envelope()
    {
        var tree = YamlComponentBuilder.Parse(
            "type: VerticalLayout\ncontent:\n  - type: Partial\n    ref: legal-notice\n", Partials());

        Assert.Equal("Prices include VAT.", Describe(Assert.Single(ContentOf(tree))));
    }

    [Fact]
    public void A_missing_ref_costs_the_partial_and_not_the_page()
    {
        // A typo in one ref must not take down every page that mentions it.
        var tree = YamlComponentBuilder.Parse(
            "type: VerticalLayout\ncontent:\n  - type: Text\n    text: still here\n"
            + "  - type: Partial\n    ref: no-such-thing\n", Partials());

        Assert.Equal("still here", Describe(Assert.Single(ContentOf(tree))));
    }

    [Fact]
    public void A_partial_cycle_is_dropped_rather_than_overflowing_the_stack()
    {
        var tree = YamlComponentBuilder.Parse(
            "type: VerticalLayout\ncontent:\n  - type: Partial\n    ref: loop-a\n", Partials());

        Assert.Empty(ContentOf(tree));
    }

    [Theory]
    [InlineData("legal-notice")]
    [InlineData("partials/legal-notice.yaml")]
    [InlineData("specs/ui/partials/legal-notice.yaml")]
    [InlineData("/specs/ui/partials/legal-notice.yaml")]
    public void A_partial_is_named_by_its_short_name_or_by_an_explicit_path_in_either_spelling(string reference)
    {
        // the specs-relative path the ports took, and the classpath path Java's PartialRegistry takes
        var tree = YamlComponentBuilder.Parse(
            $"type: VerticalLayout\ncontent:\n  - type: Partial\n    ref: {reference}\n", Partials());

        Assert.Equal("Prices include VAT.", Describe(Assert.Single(ContentOf(tree))));
    }

    [Fact]
    public void A_partial_can_be_registered_in_code_and_wins_over_a_file_of_the_same_name()
    {
        var partials = Partials();
        partials.Register("legal-notice",
            [new Dictionary<object, object> { ["type"] = "Text", ["text"] = "Registered in code." }]);

        var tree = YamlComponentBuilder.Parse(
            "type: VerticalLayout\ncontent:\n  - type: Partial\n    ref: legal-notice\n", partials);

        Assert.Equal("Registered in code.", Describe(Assert.Single(ContentOf(tree))));
    }
    [Fact]
    public void A_layout_delta_page_has_no_explicit_layout()
    {
        // A delta-only page renders the view model's INFERRED layout with the delta re-applied
        // (LayoutDeltaTests); the envelope itself must never be parsed as a component.
        var (modelView, layout) = YamlComponentBuilder.ParseSpec(
            "viewModel: Acme.Contact\nlayoutDelta:\n  order: [b, a]\n");

        Assert.Equal("Acme.Contact", modelView);
        Assert.Null(layout);
    }

    [Fact]
    public void A_ref_naming_a_class_contributes_its_components()
    {
        // Java: PartialRegistry.fromClass — a ComponentTreeSupplier its tree, a Component itself
        var tree = YamlComponentBuilder.Parse(
            "type: VerticalLayout\ncontent:\n  - type: Partial\n    ref: " + typeof(ClassPartialTree).FullName
            + "\n  - type: Partial\n    ref: " + typeof(ClassPartialText).FullName + "\n", Partials());

        Assert.Equal(new[] { "From a supplier", nameof(ClassPartialText) }, ContentOf(tree).Select(Describe));
    }

    [Fact]
    public void A_ref_naming_a_class_that_is_no_component_renders_nothing_and_a_dotted_name_is_still_a_file()
    {
        Assert.Empty(Partials().FromClass(typeof(PartialTests).FullName)!);
        Assert.Null(Partials().FromClass("legal-notice"));
        Assert.Null(Partials().FromClass("No.Such.Type"));
        Assert.Null(Partials().FromClass("partials/legal-notice.yaml"));
    }
}

public class ClassPartialTree : IComponentTreeSupplier
{
    public IComponent Component() => new Text("From a supplier");
}

public sealed record ClassPartialText() : ComponentBase
{
}
