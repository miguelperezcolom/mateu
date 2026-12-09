package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Amount;
import io.mateu.uidl.data.Message;
import java.util.Map;
import java.util.Objects;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * An {@link Amount} is ONE field, edited as a whole by the money widget: its state carries it once,
 * never flattened copies ({@code total-value}) — a stale copy beside the edited value would win
 * when the state is read back, and the user's amount would be lost.
 */
class AmountStateSyncTest {

  @UI("/amount-state")
  public static class AmountForm {
    public Amount total = new Amount("EUR", 25.5);

    @Button
    public Message echo() {
      return Message.success("total=" + total.currency() + "/" + total.value());
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(AmountForm.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @Test
  void theStateCarriesTheAmountOnceWithNoFlattenedCopies() {
    var load = mateu.sync("/amount-state");
    var state =
        load.fragments().stream()
            .map(f -> f.state())
            .filter(Objects::nonNull)
            .findFirst()
            .orElseThrow();
    assertThat(state.toString()).contains("total=").doesNotContain("total-");
  }

  @Test
  void theEditedAmountReachesTheServer() {
    UIIncrementDto increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/amount-state")
                .consumedRoute("/amount-state")
                .serverSideType(AmountForm.class.getName())
                .actionId("echo")
                .componentState(
                    Map.of("total", Map.of("currency", "EUR", "locale", "de-DE", "value", 30)))
                .parameters(Map.of())
                .initiatorComponentId("amount")
                .build());
    assertThat(increment.messages())
        .anySatisfy(m -> assertThat(m.text()).isEqualTo("total=EUR/30.0"));
  }
}
