package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.ActionOriginDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ActionOrigin;
import io.mateu.uidl.data.ActionTrigger;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * An action can tell where it came from: {@code httpRequest.actionOrigin()} reads the origin the
 * client sent (how it was set off, the control, the field) and answers UNKNOWN when it sent none —
 * an older client keeps working.
 */
class ActionOriginSyncTest {

  @UI("/origin")
  public static class OriginForm {
    String name = "x";

    @Action
    Object echo(HttpRequest httpRequest) {
      ActionOrigin o = httpRequest.actionOrigin();
      return new Message(o.trigger() + "|" + o.controlId() + "|" + o.fieldId());
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void start() {
    mateu = TestMateu.withUis(OriginForm.class);
  }

  @AfterAll
  static void stop() {
    mateu.close();
  }

  private static String echo(ActionOriginDto origin) {
    UIIncrementDto increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/origin")
                .consumedRoute("")
                .actionId("echo")
                .serverSideType(OriginForm.class.getName())
                .componentState(Map.of("name", "x"))
                .origin(origin)
                .build());
    return increment.messages().get(0).text();
  }

  @Test
  void theActionReadsTheOriginTheClientSent() {
    assertThat(echo(new ActionOriginDto("shortcut", "save-button", null)))
        .isEqualTo("shortcut|save-button|null");
    assertThat(echo(new ActionOriginDto("click", "translate", "description")))
        .isEqualTo("click|translate|description");
  }

  @Test
  void noOriginIsUnknown() {
    assertThat(echo(null)).isEqualTo("unknown|null|null");
  }

  @Test
  void aKindNobodyKnowsIsUnknownAndBlanksAreNull() {
    assertThat(echo(new ActionOriginDto("telepathy", " ", ""))).isEqualTo("unknown|null|null");
    assertThat(ActionOrigin.of(new ActionOriginDto("AGENT", null, null)).trigger())
        .isEqualTo(ActionTrigger.agent);
  }
}
