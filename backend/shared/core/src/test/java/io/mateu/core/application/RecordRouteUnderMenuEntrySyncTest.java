package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.testutil.FakeHttpRequest;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import io.mateu.uidl.interfaces.TitleSupplier;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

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
    @Menu Archive runsArchive;
  }

  @UI("/closed")
  @App(AppVariant.MENU_ON_LEFT)
  @Title("Closed")
  @EyesOnly(roles = "boss")
  public static class Closed {
    @Menu RunList runs;
  }

  public static class Archive implements TitleSupplier {
    @Override
    public String title() {
      return "The archive";
    }
  }

  @EyesOnly(roles = "ops-admin")
  public static class SecretPage implements TitleSupplier {
    public String id;

    @Override
    public String title() {
      return "The secret " + id;
    }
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
      return List.of(
          RouteEntry.of("ops/runs/:id", RunPage.class.getName()),
          RouteEntry.of("closed/runs/:id", RunPage.class.getName()),
          RouteEntry.of("ops/schedules/:id", SecretPage.class.getName()));
    }
  }

  private TestMateu mateu;

  @BeforeEach
  void setUp() {
    mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Ops.class, Closed.class);
  }

  @AfterEach
  void tearDown() {
    mateu.close();
  }

  private String content(String route) {
    return content(route, Ops.class.getName());
  }

  private String content(String route, String type) {
    var rq =
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute("")
            .serverSideType(type)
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

  /** Ids that read like something else: the same page whether or not the request names the app. */
  @ParameterizedTest
  @ValueSource(strings = {"new", "edit", "r%2F7", "unknown"})
  void namingTheAppChangesNothingOfAnAuthoredRecordRoute(String id) {
    assertThat(content("/runs/" + id)).contains("The run").doesNotContain("All the runs");
    assertThat(content("/ops/runs/" + id, "")).contains("The run");
  }

  @Test
  void aLongerPathIsNotTheRecords() {
    assertThat(content("/runs/r-7/lines")).doesNotContain("The run r-7");
  }

  @Test
  void anEntryWhoseRouteStartsTheSameKeepsItsPage() {
    assertThat(content("/runsArchive")).contains("The archive").doesNotContain("The run");
    assertThat(content("/runsArchive/r-7")).doesNotContain("The run r-7");
  }

  @Test
  void aRecordPageTheCallerMayNotSeeStaysClosed() {
    String wire;
    try {
      wire = content("/schedules/s-1");
    } catch (AssertionError refused) {
      return; // refused outright
    }
    assertThat(wire).doesNotContain("The secret");
  }

  /** The app itself has a role: naming it with a record route does not skip that role. */
  @Test
  void theRoleOfTheAppStillRefusesARecordRouteThatNamesIt() {
    assertThat(closedApp()).doesNotContain("The run");
    assertThat(closedApp("staff")).doesNotContain("The run");
    assertThat(closedApp("boss")).contains("The run r-7");
  }

  private String closedApp(String... roles) {
    var rq =
        RunActionRqDto.builder()
            .route("/runs/r-7")
            .consumedRoute("")
            .serverSideType(Closed.class.getName())
            .actionId("")
            .initiatorComponentId("ux_root")
            .build();
    var headers =
        roles.length == 0 ? Map.<String, String>of() : TestIdentities.headersWithRoles(roles);
    try {
      var httpRequest = new FakeHttpRequest(rq).withAttribute("baseUrl", "/closed");
      headers.forEach(httpRequest::withHeader);
      httpRequest.setAttribute("uiId", Closed.class.getName());
      var result =
          mateu
              .service()
              .runAction(Closed.class.getName(), rq, "/closed", httpRequest)
              .blockFirst();
      return JSON.valueToTree(result).toString();
    } catch (Throwable refused) {
      return "refused: " + refused;
    }
  }
}
