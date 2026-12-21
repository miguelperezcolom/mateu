package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.application.runaction.PartialExpander;
import io.mateu.core.application.runaction.PartialRegistry;
import io.mateu.core.application.runaction.RouteRegistry;
import io.mateu.core.application.runaction.YamlUidlLoader;
import io.mateu.uidl.data.ActionSection;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonGroup;
import io.mateu.uidl.data.Container;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.FormLayout;
import io.mateu.uidl.data.GuidedProcessPage;
import io.mateu.uidl.data.GuidedProcessStep;
import io.mateu.uidl.data.Partial;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.Form;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * A partial is a page-shaped thing with no route: one component, or a list of them, usable anywhere
 * a component is.
 *
 * <p>These pin the two properties that decide whether that sentence is true. First, a partial that
 * stands for several components <b>splices</b> into its parent rather than wrapping — otherwise
 * "anywhere a component is" quietly excludes forms and grids, the places reuse matters most.
 * Second, partials are gone by the time anything maps to DTOs, so no renderer has to learn the
 * concept.
 */
class PartialExpansionTest {

  private final YamlUidlLoader loader = new YamlUidlLoader(new RouteRegistry());

  @BeforeEach
  void clean() {
    PartialRegistry.instance().reset();
  }

  private static List<Component> contentOf(Component component) {
    return ((FormLayout) component).content();
  }

  @Test
  void aMultiComponentFragmentSplicesIntoItsParentInsteadOfNesting() {
    // THE test. Inside a FormLayout, a wrapper would put two fields in one grid cell. Splicing is
    // what makes a partial interchangeable with the components it stands for.
    var page = loader.loadSpec("partial-page").layout();

    var expanded = PartialExpander.expand(page, null);

    assertThat(contentOf(expanded))
        .extracting(c -> c instanceof FormField f ? f.id() : ((Text) c).text())
        .containsExactly("name", "street", "city", "Prices include VAT.");
  }

  @Test
  void fragmentsAreGoneAfterExpansion() {
    var expanded = PartialExpander.expand(loader.loadSpec("partial-page").layout(), null);

    assertThat(contentOf(expanded)).noneMatch(Partial.class::isInstance);
  }

  @Test
  void aFragmentFileThatIsJustAComponentNeedsNoEnvelope() {
    var expanded = PartialExpander.expand(new VerticalLayout(new Partial("legal-notice")), null);

    assertThat(((VerticalLayout) expanded).content())
        .singleElement()
        .isInstanceOf(Text.class)
        .extracting(c -> ((Text) c).text())
        .isEqualTo("Prices include VAT.");
  }

  @Test
  void aButtonGroupWhoseItemsMixButtonsAndSectionsDoesNotStopTheExpansion() {
    // items = [Button, ActionSection]: judged by its first element the list looked like components
    // and the walker cast the ActionSection to Component — the whole page's expansion was skipped
    var group =
        ButtonGroup.builder()
            .label("More")
            .items(
                List.of(
                    new Button("Print", "print"),
                    new ActionSection("Export", List.of(new Button("CSV", "exportCsv")))))
            .build();

    var expanded =
        PartialExpander.expand(new VerticalLayout(new Partial("legal-notice"), group), null);

    var content = ((VerticalLayout) expanded).content();
    assertThat(content).hasSize(2);
    assertThat(content.get(0)).isInstanceOf(Text.class);
    assertThat(content.get(1)).isSameAs(group);
  }

  @Test
  void fragmentsCompose() {
    var expanded = PartialExpander.expand(new VerticalLayout(new Partial("contact-card")), null);

    assertThat(((VerticalLayout) expanded).content()).hasSize(3);
  }

  @Test
  void aFragmentCanBeRegisteredInCodeAndWinsOverAFileOfTheSameName() {
    PartialRegistry.instance()
        .register("legal-notice", List.of(new Text("Registered in code instead.")));

    var expanded = PartialExpander.expand(new VerticalLayout(new Partial("legal-notice")), null);

    assertThat(((Text) ((VerticalLayout) expanded).content().get(0)).text())
        .isEqualTo("Registered in code instead.");
  }

  @Test
  void aMissingRefCostsTheFragmentAndNotThePage() {
    // A typo in one ref must not 500 every request to every page that mentions it.
    var expanded =
        PartialExpander.expand(
            new VerticalLayout(new Text("still here"), new Partial("no-such-thing")), null);

    assertThat(((VerticalLayout) expanded).content())
        .singleElement()
        .extracting(c -> ((Text) c).text())
        .isEqualTo("still here");
  }

  @Test
  void aFragmentCycleIsReportedRatherThanOverflowingTheStack() {
    var expanded = PartialExpander.expand(new VerticalLayout(new Partial("loop-a")), null);

    assertThat(((VerticalLayout) expanded).content()).isEmpty();
  }

  @Test
  void aSingleComponentSlotStacksWhatItCannotSplice() {
    // Container holds exactly one child. Dropping all but the first would be a silent wrong render.
    var expanded = PartialExpander.expand(new Container(new Partial("address-block")), null);

    var inner = ((Container) expanded).content();
    assertThat(inner).isInstanceOf(VerticalLayout.class);
    assertThat(((VerticalLayout) inner).content()).hasSize(2);
  }

  @Test
  void aPartialInsideAWizardStepIsExpanded() {
    // A GuidedProcessPage's steps are records of slots, not components: the walk used to step over
    // them, so the partial reached the mappers as-is ("No mapper renders Partial") and the step
    // drew nothing.
    var step =
        GuidedProcessStep.builder()
            .id("legal")
            .title("Legal")
            .contentItem(new Text("Read this"))
            .contentItem(new Partial("legal-notice"))
            .build();
    var form = Form.builder().template(GuidedProcessPage.builder().step(step).build()).build();

    var expanded = (Form) PartialExpander.expand(form, null);

    assertThat(((GuidedProcessPage) expanded.template()).steps().get(0).content())
        .extracting(c -> ((Text) c).text())
        .containsExactly("Read this", "Prices include VAT.");
  }

  @Test
  void aTreeWithoutFragmentsComesBackUntouched() {
    // Identity, not just equality: expansion is on the render path of every page, and the common
    // case must not rebuild the tree.
    var tree =
        new VerticalLayout(
            new Text("hello"),
            new FormLayout(
                null,
                List.of(new Text("nested")),
                false,
                false,
                1,
                null,
                false,
                false,
                null,
                null,
                null,
                null,
                null,
                "",
                ""));

    assertThat(PartialExpander.expand(tree, null)).isSameAs(tree);
  }

  @Test
  void aPartialIsNamedByItsShortNameOrByAnExplicitPathInEitherSpelling() {
    // the classpath path PartialRegistry always took, and the specs-relative one the ports, the
    // visual editor and the static bundle accept — so one definition resolves everywhere
    for (var ref :
        List.of(
            "legal-notice",
            "specs/ui/partials/legal-notice.yaml",
            "/specs/ui/partials/legal-notice.yaml",
            "partials/legal-notice.yaml")) {
      assertThat(PartialRegistry.instance().resolve(ref, null))
          .as(ref)
          .singleElement()
          .isInstanceOf(Text.class);
    }
    assertThat(PartialRegistry.instance().resolve("partials/no-such-thing.yaml", null)).isEmpty();
  }
}
