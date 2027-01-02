package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.HttpRequest;
import jakarta.validation.constraints.NotEmpty;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

class WizardStepRulesSyncTest {

  public static class NameStep implements WizardStep {
    public String kind = "";

    @NotEmpty
    @Hidden("state.kind != 'x'")
    public String reason = "";

    public String checked = "";

    public Button check = Button.builder().label("Check it").actionId("checkIt").build();

    public Button run =
        Button.builder().label("Run it").actionId("runIt").runnable(() -> checked = "ran").build();

    public void checkIt() {
      checked = "yes";
    }
  }

  public static class AgeStep implements WizardStep {
    public int age = 30;
  }

  public static class Done implements WizardStep {
    public String outcome;
  }

  @SuppressWarnings("unused")
  @UI("/rules-wizard")
  @io.mateu.uidl.annotations.Trigger(
      type = io.mateu.uidl.annotations.TriggerType.OnValueChange,
      propertyName = "kind",
      actionId = "price")
  public static class RulesWizard extends Wizard {
    NameStep nameStep = new NameStep();
    AgeStep ageStep = new AgeStep();
    Done done;
    public String note = "";

    public void price() {
      nameStep.checked = "priced " + nameStep.kind;
    }

    @Toolbar
    public Message help() {
      return Message.success("help");
    }

    @io.mateu.uidl.annotations.Button
    public Message more() {
      return Message.success("more");
    }

    @Override
    protected Object beforeStepNavigate(String from, String to, HttpRequest httpRequest) {
      if ("stay".equals(nameStep.kind)) {
        nameStep.checked = "vetoed";
        return this;
      }
      return null;
    }

    @WizardCompletionAction
    Object finish() {
      return null;
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(RulesWizard.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static UIIncrementDto run(String actionId, Map<String, Object> state) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/rules-wizard")
            .actionId(actionId)
            .serverSideType(RulesWizard.class.getName())
            .componentState(state)
            .build());
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> stateOf(UIIncrementDto increment) {
    return increment.fragments().stream()
        .map(fragment -> fragment.state())
        .filter(state -> state instanceof Map<?, ?>)
        .map(state -> new HashMap<>((Map<String, Object>) state))
        .findFirst()
        .orElseThrow();
  }

  private static ServerSideComponentDto component(UIIncrementDto increment) {
    return (ServerSideComponentDto) increment.fragments().get(0).component();
  }

  @Test
  void theStepsRulesAreSent() {
    var c = component(mateu.sync("/rules-wizard"));
    assertThat(c.rules()).extracting(r -> r.fieldName()).contains("reason");
  }

  @Test
  void aHiddenRequiredFieldDoesNotStopTheStep() {
    var state = stateOf(mateu.sync("/rules-wizard"));
    var after = run("next", state);
    assertThat(after.messages()).isEmpty();
    assertThat(stateOf(after)).containsEntry("position", 1);
  }

  @Test
  void aVetoAnsweringTheWizardRedrawsIt() {
    var state = stateOf(mateu.sync("/rules-wizard"));
    state.put("kind", "stay");
    var after = run("next", state);
    assertThat(stateOf(after)).containsEntry("position", 0).containsEntry("checked", "vetoed");
  }

  @Test
  void buttonsRun() {
    var state = stateOf(mateu.sync("/rules-wizard"));
    var c = component(mateu.sync("/rules-wizard"));
    assertThat(c.actions()).extracting(a -> a.id()).contains("help", "more", "runIt");
    assertThat(run("help", state).messages()).extracting(m -> m.text()).contains("help");
    assertThat(run("more", state).messages()).extracting(m -> m.text()).contains("more");
    assertThat(stateOf(run("checkIt", state))).containsEntry("checked", "yes");
    assertThat(stateOf(run("runIt", state))).containsEntry("checked", "ran");
  }

  @Test
  void theClassesTriggersAreSentAndTheirActionRuns() {
    var c = component(mateu.sync("/rules-wizard"));
    assertThat(c.triggers()).isNotEmpty();
    var state = stateOf(mateu.sync("/rules-wizard"));
    state.put("kind", "van");
    assertThat(stateOf(run("price", state))).containsEntry("checked", "priced van");
  }
}
