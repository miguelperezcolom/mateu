package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.UICommand;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** A wizard that completed shows its result and can not be completed again. */
class WizardCompletedOnceSyncTest {

  public static class Fault implements WizardStep {
    public String what = "";
  }

  public static class Created implements WizardStep {
    public String number;
  }

  static String answer;
  static int times;

  @UI("/report")
  public static class Report extends Wizard {
    Fault fault = new Fault();
    Created created;

    @WizardCompletionAction
    Object finish() {
      times++;
      return switch (answer) {
        case "nothing" -> null;
        case "message" -> Message.success("created");
        case "itself" -> this;
        case "messages" -> List.of(Message.success("created"), Message.warning("no stock"));
        case "message and command" ->
            List.of(Message.success("created"), UICommand.dispatchEvent("orders-changed"));
        case "error" -> Message.error("no");
        case "errors" -> List.of(Message.success("half"), Message.error("no"));
        default -> throw new IllegalStateException(answer);
      };
    }
  }

  @UI("/one-step")
  public static class OneStep extends Wizard {
    Fault fault = new Fault();

    @WizardCompletionAction
    void finish() {
      times++;
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Report.class, OneStep.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void clean() {
    times = 0;
  }

  private static UIIncrementDto finish(Map<String, Object> state) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/report")
            .consumedRoute("/report")
            .actionId("finish")
            .componentState(state)
            .parameters(Map.of())
            .serverSideType(Report.class.getName())
            .initiatorComponentId("x")
            .build());
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> stateOf(UIIncrementDto answer) {
    return answer.fragments().stream()
        .map(fragment -> fragment.component())
        .filter(ServerSideComponentDto.class::isInstance)
        .map(
            component ->
                new HashMap<>(
                    (Map<String, Object>) ((ServerSideComponentDto) component).initialData()))
        .findFirst()
        .orElseThrow();
  }

  @ParameterizedTest
  @ValueSource(strings = {"nothing", "message", "itself", "messages", "message and command"})
  void itShowsItsResultAndNoFinish(String answered) {
    answer = answered;
    var done = finish(Map.of("what", "Leak"));
    assertThat(done.toString()).contains("fieldId=number").doesNotContain("actionId=finish");
    // pressed again on a page that was left open
    finish(stateOf(done));
    assertThat(times).isEqualTo(1);
  }

  @ParameterizedTest
  @ValueSource(strings = {"error", "errors"})
  void anErrorStaysOnTheStep(String answered) {
    answer = answered;
    assertThat(finish(Map.of("what", "Leak")).toString()).doesNotContain("fieldId=number");
  }

  /** Its only step is its last, and nothing was done before it. */
  @Test
  void aWizardOfOneStepRuns() {
    mateu.run(
        RunActionRqDto.builder()
            .route("/one-step")
            .consumedRoute("/one-step")
            .actionId("finish")
            .componentState(Map.of("what", "Leak"))
            .parameters(Map.of())
            .serverSideType(OneStep.class.getName())
            .initiatorComponentId("x")
            .build());
    assertThat(times).isEqualTo(1);
  }

  @Test
  void whatItSaidIsShown() {
    answer = "messages";
    assertThat(finish(Map.of("what", "Leak")).messages()).hasSize(2);
  }
}
