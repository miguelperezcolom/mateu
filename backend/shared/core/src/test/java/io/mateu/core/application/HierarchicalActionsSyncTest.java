package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.domain.ActionEnablement;
import io.mateu.core.testutil.TestMateu;
import io.mateu.core.testutil.WireWalk;
import io.mateu.dtos.ButtonDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.ActionSelection;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Hierarchical actions (design/backoffice-components.md §B): annotated group paths nest, sections,
 * the selection sugar compiles into {@code enabledWhen} with a default reason, and the SERVER
 * re-checks {@code enabledWhen} (D-B2) on the annotated and the fluent path.
 */
class HierarchicalActionsSyncTest {

  @UI("/hierarchical-actions-test")
  public static class OrderPage {

    String status = "OPEN";

    @Toolbar(
        group = "Documents",
        order = 1,
        enabledWhen = "state.status == 'OPEN'",
        disabledReason = "Only open orders, not ${state.status}")
    public Message invoice() {
      return Message.success("invoice ran");
    }

    @Toolbar(group = "Documents/Print", order = 2)
    @Label("Labels")
    public Message printLabels() {
      return Message.success("labels ran");
    }

    @Toolbar(group = "Documents", section = "Export", order = 3, confirm = "Export?")
    public Message exportCsv() {
      return Message.success("csv ran");
    }

    @Toolbar(order = 4, selection = ActionSelection.ONE)
    public Message openOne() {
      return Message.success("open ran");
    }

    @Toolbar(order = 5, enabledWhen = "data.x")
    public Message clientOnly() {
      return Message.success("client-only ran");
    }
  }

  @UI("/hierarchical-actions-fluent-test")
  public static class FluentPage implements ComponentTreeSupplier {

    @Override
    public Component component(HttpRequest httpRequest) {
      return new VerticalLayout(
          Button.builder()
              .label("Ship")
              .actionId("ship")
              .enabledWhen("appState.role === 'admin'")
              .build());
    }

    public Message ship() {
      return Message.success("ship ran");
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(OrderPage.class, FluentPage.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static List<ButtonDto> buttons(UIIncrementDto increment) {
    return WireWalk.all(increment, ButtonDto.class);
  }

  private static ButtonDto labelled(UIIncrementDto increment, String label) {
    return buttons(increment).stream()
        .filter(b -> label.equals(b.label()))
        .findFirst()
        .orElseThrow(() -> new AssertionError("no button " + label));
  }

  @Test
  void groupPathsNestIntoSubmenusAndSectionsTravel() {
    var increment = mateu.sync("/hierarchical-actions-test");
    var documents = labelled(increment, "Documents");
    assertThat(documents.children())
        .extracting(ButtonDto::label)
        .containsExactly("Invoice", "Print", "Export csv");
    var print = documents.children().get(1);
    assertThat(print.actionId()).isNull();
    assertThat(print.children()).extracting(ButtonDto::actionId).containsExactly("printLabels");
    var csv = documents.children().get(2);
    assertThat(csv.section()).isEqualTo("Export");
    assertThat(csv.confirm()).isEqualTo("Export?");
    var invoice = documents.children().get(0);
    assertThat(invoice.enabledWhen()).isEqualTo("state.status == 'OPEN'");
  }

  @Test
  void selectionSugarCompilesWithADefaultReason() {
    var open = labelled(mateu.sync("/hierarchical-actions-test"), "Open one");
    assertThat(open.enabledWhen()).isEqualTo("selectionCount == 1");
    assertThat(open.disabledReason()).isEqualTo("Select one row");
    var compiled = ActionEnablement.compile(ActionSelection.MANY, "state.ok", null, null);
    assertThat(compiled.enabledWhen()).isEqualTo("(selectionCount >= 1) && (state.ok)");
    assertThat(compiled.disabledReason()).isNull();
    assertThat(compiled.rowsSelectedRequired()).isTrue();
  }

  private static UIIncrementDto run(
      String route,
      String type,
      String actionId,
      Map<String, Object> state,
      Map<String, Object> appState) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(route)
            .actionId(actionId)
            .serverSideType(type)
            .componentState(state)
            .appState(appState)
            .build());
  }

  private static List<String> texts(UIIncrementDto increment) {
    return increment.messages().stream().map(m -> m.text()).toList();
  }

  @Test
  void theServerRefusesAnActionWhoseEnabledWhenIsFalse() {
    var refused =
        run(
            "/hierarchical-actions-test",
            OrderPage.class.getName(),
            "invoice",
            Map.of("status", "CLOSED"),
            Map.of());
    assertThat(texts(refused)).containsExactly("Only open orders, not CLOSED");
    var ran =
        run(
            "/hierarchical-actions-test",
            OrderPage.class.getName(),
            "invoice",
            Map.of("status", "OPEN"),
            Map.of());
    assertThat(texts(ran)).containsExactly("invoice ran");
  }

  @Test
  void theSelectionIsReadFromTheState() {
    var refused =
        run(
            "/hierarchical-actions-test",
            OrderPage.class.getName(),
            "openOne",
            Map.of("crud_selected_items", List.of()),
            Map.of());
    assertThat(texts(refused)).containsExactly("Select one row");
    var ran =
        run(
            "/hierarchical-actions-test",
            OrderPage.class.getName(),
            "openOne",
            Map.of("crud_selected_items", List.of(Map.of("id", "1"))),
            Map.of());
    assertThat(texts(ran)).containsExactly("open ran");
  }

  @Test
  void anExpressionTheServerCannotSeeIsNotChecked() {
    var ran =
        run(
            "/hierarchical-actions-test",
            OrderPage.class.getName(),
            "clientOnly",
            Map.of(),
            Map.of());
    assertThat(texts(ran)).containsExactly("client-only ran");
  }

  @Test
  void aFluentButtonIsReCheckedAgainstTheAppState() {
    var refused =
        run(
            "/hierarchical-actions-fluent-test",
            FluentPage.class.getName(),
            "ship",
            Map.of(),
            Map.of("role", "clerk"));
    assertThat(texts(refused)).containsExactly("This action is not available.");
    var ran =
        run(
            "/hierarchical-actions-fluent-test",
            FluentPage.class.getName(),
            "ship",
            Map.of(),
            Map.of("role", "admin"));
    assertThat(texts(ran)).containsExactly("ship ran");
  }
}
