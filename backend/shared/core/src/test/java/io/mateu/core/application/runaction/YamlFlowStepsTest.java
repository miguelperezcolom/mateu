package io.mateu.core.application.runaction;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.Step;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The YAML of a flow that waits reads into the same steps the fluent API builds. */
class YamlFlowStepsTest {

  @Test
  void onSuccessOnErrorAndWhenAreRead() throws Exception {
    var yaml =
        """
        id: saveOrder
        steps:
          - type: RunAction
            actionId: save
            onSuccess:
              - type: MarkClean
              - type: Navigate
                route: orders/${state.id}/lines
                when: state.pendingLines > 0
              - type: Navigate
                route: orders
                when: "!((state.pendingLines ?? 0) > 0)"
            onError:
              - type: Emit
                event: saveFailed
          - type: CloseOverlay
            when: state.inDialog === true
        """;
    var action = YamlUidlMapperFactory.create().readValue(yaml, Action.class);
    assertThat(action.steps())
        .containsExactly(
            new Step.RunAction("save")
                .withOnSuccess(
                    new Step.MarkClean(),
                    new Step.Navigate("orders/${state.id}/lines").when("state.pendingLines > 0"),
                    new Step.Navigate("orders").when("!((state.pendingLines ?? 0) > 0)"))
                .withOnError(new Step.Emit("saveFailed")),
            new Step.CloseOverlay().when("state.inDialog === true"));
  }

  @Test
  void aFlowWithoutTheNewKeysReadsAsBefore() throws Exception {
    var action =
        YamlUidlMapperFactory.create()
            .readValue(
                "id: go\nsteps:\n  - type: MarkClean\n  - type: Navigate\n    route: home\n",
                Action.class);
    assertThat(action.steps()).containsExactly(new Step.MarkClean(), new Step.Navigate("home"));
    assertThat(action.steps()).noneMatch(Step::waits);
  }

  @Test
  void aBareRunActionHasNoBranches() throws Exception {
    var action =
        YamlUidlMapperFactory.create()
            .readValue("id: r\nsteps:\n  - type: RunAction\n    actionId: x\n", Action.class);
    assertThat(action.steps()).isEqualTo(List.of(new Step.RunAction("x")));
  }
}
