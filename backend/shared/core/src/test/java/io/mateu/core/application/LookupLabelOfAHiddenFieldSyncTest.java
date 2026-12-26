package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.JsonSerializer;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The label of a {@code @Lookup} field travels only with a field the caller may read. */
class LookupLabelOfAHiddenFieldSyncTest {

  public record Member(
      String name, @Lookup String teamId, @Lookup @EyesOnly(roles = "boss") String bossId) {}

  @UI("/hidden-lookup")
  public static class Members implements Listing<Member>, LookupLabelSupplier {
    @Override
    public ListingData<Member> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new Member("Ana", "t-2", "b-1")));
    }

    @Override
    public String label(String fieldName, Object id, HttpRequest httpRequest) {
      return "t-2".equals(id) ? "Billing" : "Secret Boss";
    }
  }

  @Test
  void aHiddenLookupSendsNeitherItsIdNorItsLabel() throws Exception {
    try (var mateu = TestMateu.withUis(Members.class)) {
      var rows =
          JsonSerializer.toJson(
              mateu.run(
                  RunActionRqDto.builder()
                      .route("/")
                      .consumedRoute("")
                      .serverSideType(Members.class.getName())
                      .actionId("search")
                      .componentState(Map.of())
                      .parameters(Map.of())
                      .initiatorComponentId("c1")
                      .build()));
      assertThat(rows).contains("Billing").doesNotContain("b-1").doesNotContain("Secret Boss");
    }
  }
}
