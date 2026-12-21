package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.BadgeInHeader;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Timestamp;
import io.mateu.uidl.annotations.UI;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A page's header shows nothing of a field the caller may not read.
 *
 * <p>An {@code @EyesOnly} field is not drawn in the form and its value is left out of the state.
 * The same field annotated {@code @KPI} or {@code @Timestamp} was read straight from the view model
 * into the page header — the value itself, in the page's metadata, for every caller.
 */
class PageHeaderFieldAccessSyncTest {

  @UI("/header-acl")
  public static class Account {
    public String name = "Ana";

    @KPI public String visits = "12";

    @EyesOnly(roles = "hr")
    @KPI
    public String revenue = "KPI-SECRET";

    @EyesOnly(roles = "hr")
    @Timestamp("Paid")
    public String paidAt = "TIMESTAMP-SECRET";

    @EyesOnly(roles = "hr")
    @BadgeInHeader
    public String grade = "BADGE-SECRET";
  }

  static TestMateu mateu;
  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Account.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static String load(String... roles) {
    return JSON.valueToTree(
            mateu.run(
                RunActionRqDto.builder()
                    .route("/header-acl")
                    .consumedRoute("/header-acl")
                    .serverSideType(Account.class.getName())
                    .actionId("")
                    .initiatorComponentId("x")
                    .componentState(Map.of())
                    .parameters(Map.of())
                    .build(),
                roles.length == 0 ? Map.of() : TestIdentities.headersWithRoles(roles)))
        .toString();
  }

  @Test
  void theKpiOfAHiddenFieldIsNotSent() {
    assertThat(load()).contains("\"text\":\"12\"").doesNotContain("KPI-SECRET");
    assertThat(load("hr")).contains("\"text\":\"KPI-SECRET\"");
  }

  @Test
  void theTimestampOfAHiddenFieldIsNotSent() {
    assertThat(load()).doesNotContain("TIMESTAMP-SECRET");
    assertThat(load("hr")).contains("\"timestamp\":\"Paid TIMESTAMP-SECRET\"");
  }

  @Test
  void theHeaderBadgeOfAHiddenFieldIsNotDrawn() {
    // its text is an expression over the state, which leaves the value out: nothing leaked, but
    // the header carried a badge bound to a field the caller's state does not have
    assertThat(load()).doesNotContain("BADGE-SECRET").doesNotContain("${state.grade}");
    assertThat(load("hr")).contains("${state.grade}");
  }
}
