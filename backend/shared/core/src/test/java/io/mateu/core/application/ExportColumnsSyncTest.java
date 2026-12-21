package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.FileDownload;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * An export has the listing's columns: the row's own fields AND the ones it inherits, and nothing
 * that is not a field of a row.
 *
 * <p>The export read {@code rowClass.getDeclaredFields()} where the listing reads every instance
 * field of the hierarchy: a row class extending a base (the usual home of {@code id}, {@code
 * createdAt}…) lost those columns in the file, and every {@code static} member — a constant, a
 * {@code serialVersionUID} — became a column, repeated on every line.
 */
class ExportColumnsSyncTest {

  public static class Base {
    public String id = "i1";
  }

  public static class Row extends Base {
    public static final String KIND = "kind-constant";
    private static final long serialVersionUID = 1L;
    public String name = "Ana";
  }

  @UI("/export-columns")
  public static class Rows implements Listing<Row> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new Row()));
    }

    @Override
    public boolean csvExportable() {
      return true;
    }
  }

  @Test
  void theFileHasInheritedColumnsAndNoStaticOnes() {
    try (var mateu = TestMateu.withUis(Rows.class)) {
      var exported =
          mateu.run(
              RunActionRqDto.builder()
                  .route("/export-columns")
                  .consumedRoute("/export-columns")
                  .serverSideType(Rows.class.getName())
                  .actionId("export-csv")
                  .initiatorComponentId("c1")
                  .componentState(Map.of())
                  .build());
      var download = (FileDownload) exported.commands().get(0).data();
      var csv =
          new String(Base64.getDecoder().decode(download.base64Content()), StandardCharsets.UTF_8);
      assertThat(csv).isEqualTo("Id,Name\ni1,Ana\n");
    }
  }
}
