package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.testutil.FakeHttpRequest;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import io.mateu.uidl.interfaces.TitleSupplier;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * A RECORD route an author registered under a menu entry's route: the «Runs» entry is {@code runs}
 * (a listing), and {@code ops/runs/:id} — a {@link RouteEntrySupplier}'s, absolute, so it names the
 * mount — is one run's page. Redwood's content load names the APP by type ({@code serverSideType =
 * Ops}, consumed route ""): the app's menu matched {@code runs/r-7} by prefix and answered the
 * list, so every row link opened the list again. The authored record route answers now; the entry's
 * own route still opens the list, and a menu entry with no authored route under it is untouched.
 */
class RecordRouteUnderMenuEntrySyncTest {

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  @UI("/ops")
  @App(AppVariant.MENU_ON_LEFT)
  @Title("Ops")
  public static class Ops {
    @Menu RunList runs;
    @Menu Schedules schedules;
  }

  public static class RunList implements TitleSupplier {
    @Override
    public String title() {
      return "All the runs";
    }
  }

  public static class Schedules implements TitleSupplier {
    @Override
    public String title() {
      return "Every schedule";
    }
  }

  public static class RunPage implements TitleSupplier {
    public String id;

    @Override
    public String title() {
      return "The run " + id;
    }
  }

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return List.of(RouteEntry.of("ops/runs/:id", RunPage.class.getName()));
    }
  }

  private TestMateu mateu;

  @BeforeEach
  void setUp() {
    mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Ops.class);
  }

  @AfterEach
  void tearDown() {
    mateu.close();
  }

  private String content(String route) {
    var rq =
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute("")
            .serverSideType(Ops.class.getName())
            .actionId("")
            .initiatorComponentId("ux_root")
            .build();
    try {
      var httpRequest = new FakeHttpRequest(rq).withAttribute("baseUrl", "/ops");
      httpRequest.setAttribute("uiId", Ops.class.getName());
      var result =
          mateu.service().runAction(Ops.class.getName(), rq, "/ops", httpRequest).blockFirst();
      return JSON.valueToTree(result).toString();
    } catch (Throwable t) {
      throw new AssertionError(t);
    }
  }

  @Test
  void anAuthoredRecordRouteUnderAMenuEntryOpensTheRecord() {
    assertThat(content("/runs/r-7")).contains("The run r-7").doesNotContain("All the runs");
  }

  @Test
  void theMenuEntryItselfStillOpensItsPage() {
    assertThat(content("/runs")).contains("All the runs").doesNotContain("The run");
  }

  @Test
  void aMenuEntryWithNoAuthoredRouteUnderItIsUntouched() {
    assertThat(content("/schedules")).contains("Every schedule");
  }
}
