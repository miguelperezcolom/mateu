package io.mateu.core.domain.out;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.uidl.fluent.Step;
import org.junit.jupiter.api.Test;

/** A returned step that waits is refused, never lowered without its branches or its condition. */
class ReturnedStepTest {

  @Test
  void aPlainReturnedStepRunsAsBefore() {
    var step = new Step.RunAction("refresh");
    assertThat(CommandMapper.returnedStep(step)).isSameAs(step);
  }

  @Test
  void aReturnedStepThatWaitsIsRefused() {
    assertThatThrownBy(
            () ->
                CommandMapper.returnedStep(
                    new Step.RunAction("save").withOnSuccess(new Step.MarkClean())))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("Action.steps");
    assertThatThrownBy(
            () -> CommandMapper.returnedStep(new Step.Navigate("orders").when("state.x > 0")))
        .isInstanceOf(IllegalStateException.class);
  }
}
