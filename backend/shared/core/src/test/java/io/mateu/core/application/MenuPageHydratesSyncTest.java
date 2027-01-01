package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Hydratable;
import java.util.Map;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.Test;

/**
 * {@code hydrate()} ran on a page opened by its own route, and not on the same page under a menu.
 */
class MenuPageHydratesSyncTest {

  @UI("/desk")
  public static class Desk {
    @Menu Today today = new Today();
    @Menu Other other = new Other();
  }

  public static class Other {
    @ReadOnly public String note = "x";
  }

  public static class Today implements Hydratable {
    int calls;

    @Label("")
    Callable<?> board = () -> new Text("hydrated " + calls + " time(s)");

    @Override
    public void hydrate(HttpRequest httpRequest) {
      calls++;
    }
  }

  @Test
  void aMenuPageIsHydratedOnceBeforeItIsDrawn() {
    try (var mateu = TestMateu.withUis(Desk.class)) {
      var answer =
          mateu.run(
              RunActionRqDto.builder()
                  .route("/desk/today")
                  .consumedRoute("/desk")
                  .actionId("")
                  .componentState(Map.of())
                  .parameters(Map.of())
                  .serverSideType(Desk.class.getName())
                  .initiatorComponentId("x")
                  .build());
      assertThat(answer.toString()).contains("hydrated 1 time(s)");
    }
  }
}
