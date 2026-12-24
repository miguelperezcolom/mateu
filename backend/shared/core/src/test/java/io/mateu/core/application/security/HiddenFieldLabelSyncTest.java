package io.mateu.core.application.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/** A reference field the caller may not read says nothing: neither its value nor its label. */
class HiddenFieldLabelSyncTest {

  @UI("/hl-page")
  public static class Page implements LookupLabelSupplier {
    @Lookup public String open = "OPEN-ID";

    @Lookup
    @EyesOnly(roles = "admin")
    public String one = "SECRET-ID";

    @Lookup
    @EyesOnly(roles = "admin")
    public List<String> many = List.of("SECRET-MANY");

    @EyesOnly(roles = "admin")
    public String plain = "SECRET-PLAIN";

    @Override
    public String label(String fieldName, Object id, HttpRequest httpRequest) {
      return "LABEL-OF-" + id;
    }
  }

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);
  private static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Page.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static String open(String role) throws Exception {
    return JSON.writeValueAsString(
        mateu.run(
            RunActionRqDto.builder()
                .route("/hl-page")
                .consumedRoute("_empty")
                .actionId("")
                .componentState(Map.of())
                .initiatorComponentId("c1")
                .build(),
            TestIdentities.headersWithRoles(role)));
  }

  @Test
  void aFieldTheCallerMayNotReadHasNoLabelEither() throws Exception {
    assertThat(open("clerk")).contains("LABEL-OF-OPEN-ID").doesNotContain("SECRET");
    assertThat(open("admin")).contains("LABEL-OF-SECRET-ID", "SECRET-MANY");
  }
}
