package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UICommandDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * An export runs only on a listing that offers it.
 *
 * <p>{@code csvExportable()} (and the Excel / PDF ones) decided whether the BUTTON was drawn; the
 * action ran for whoever named it. Any listing therefore answered {@code export-csv} — core always
 * has a CSV writer — with its whole filtered result set in one file (a page of 10,000 rows, past
 * the listing's page-size cap), whether or not its author ever offered an export. Like a write a
 * crud does not offer, it is now refused.
 */
class ExportNotOfferedSyncTest {

  public record Guest(String id, String name) {}

  static volatile int searches;

  private static ListingData<Guest> guests() {
    searches++;
    return ListingData.from(List.of(new Guest("1", "Ana"), new Guest("2", "Luis")));
  }

  @UI("/guests-no-export")
  public static class GuestsWithoutExport implements Listing<Guest> {
    @Override
    public ListingData<Guest> search(SearchRequest request, HttpRequest httpRequest) {
      return guests();
    }
  }

  @UI("/guests-csv-export")
  public static class GuestsWithCsvExport implements Listing<Guest> {
    @Override
    public ListingData<Guest> search(SearchRequest request, HttpRequest httpRequest) {
      return guests();
    }

    @Override
    public boolean csvExportable() {
      return true;
    }
  }

  private static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(GuestsWithoutExport.class, GuestsWithCsvExport.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static UIIncrementDto export(Class<?> type, String route, String actionId) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(route)
            .serverSideType(type.getName())
            .actionId(actionId)
            .initiatorComponentId("c1")
            .componentState(Map.of())
            .build());
  }

  @Test
  void aListingThatOffersNoExportRefusesIt() {
    searches = 0;
    for (var actionId : List.of("export-csv", "export-anything")) {
      assertThatThrownBy(() -> export(GuestsWithoutExport.class, "/guests-no-export", actionId))
          .as(actionId)
          .isInstanceOf(MateuForbiddenException.class);
    }
    assertThat(searches).as("no row was read for a refused export").isZero();
  }

  @Test
  void aListingThatOffersCsvStillExportsIt() {
    var exported = export(GuestsWithCsvExport.class, "/guests-csv-export", "export-csv");
    assertThat(exported.commands())
        .extracting(UICommandDto::type)
        .asString()
        .contains("DownloadFile");
  }
}
