package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Each {@code @UI} is a mount of its own: asked for at its own address, its page comes alone. Asked
 * for through its app it has the app's menu around it. A parameter in the address changes neither.
 */
class ParameterPageInItsAppSyncTest {

  @UI("")
  public static class Works {
    @Menu String tasks = "/tasks";
  }

  @UI("/tasks")
  public static class Tasks {
    String name = "all";
  }

  @UI("/tasks/:orderId")
  public static class TasksOfAnOrder {
    String orderId;
  }

  @Test
  void aParameterDoesNotChangeWhatIsAroundThePage() {
    try (var mateu = TestMateu.withUis(Works.class, Tasks.class, TasksOfAnOrder.class)) {
      for (var address : List.of("/tasks", "/tasks/7")) {
        assertThat(mateu.sync(address).toString()).as(address).contains("MenuOptionDto");
        var alone =
            mateu.runAt(
                address,
                RunActionRqDto.builder()
                    .route("")
                    .consumedRoute("")
                    .actionId("")
                    .componentState(Map.of())
                    .parameters(Map.of())
                    .initiatorComponentId("x")
                    .build());
        assertThat(alone.toString()).as(address).doesNotContain("MenuOptionDto");
      }
    }
  }
}
