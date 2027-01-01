package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A bulk button works on the checked rows, so a listing that declares one has the boxes to check
 * them with: without, the button was there and could never be pressed.
 */
class BulkButtonSelectionSyncTest {

  public record Row(String id, String guest) {}

  @UI("/plain")
  public static class Plain implements Listing<Row> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(List.of(new Row("1", "Ann")));
    }

    @ListToolbarButton
    @Action(shortcut = "e")
    Object archiveAll(List<Row> rows) {
      return Message.success("archived");
    }
  }

  @UI("/opens")
  public static class Opens extends Plain implements Navigable<Row, String> {
    @Override
    public boolean searchesOnOpening() {
      return false;
    }

    @Override
    public boolean bulkBar() {
      return true;
    }

    @Override
    public boolean infiniteScrolling() {
      return true;
    }

    @Override
    public Row view(String id, HttpRequest httpRequest) {
      return new Row(id, "Ann");
    }
  }

  @UI("/none")
  public static class None implements Listing<Row> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(List.of());
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Plain.class, Opens.class, None.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static String answerOf(Class<?> ui, String route) {
    return mateu
        .run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route)
                .actionId("")
                .componentState(Map.of())
                .parameters(Map.of())
                .serverSideType(ui.getName())
                .initiatorComponentId("x")
                .build())
        .toString();
  }

  @Test
  void aListingWithABulkButtonHasTheBoxes() {
    assertThat(answerOf(Plain.class, "/plain")).contains("rowsSelectionEnabled=true");
    assertThat(answerOf(Opens.class, "/opens")).contains("rowsSelectionEnabled=true");
    assertThat(answerOf(None.class, "/none"))
        .contains("rowsSelectionEnabled=false")
        .doesNotContain("rowsSelectionEnabled=true");
  }

  /** What the listing class says of itself is said too once its rows open. */
  @Test
  void aListingWhoseRowsOpenKeepsItsBulkBarAndItsScrolling() {
    assertThat(answerOf(Opens.class, "/opens"))
        .contains("bulkBar=true")
        .contains("infiniteScrolling=true")
        .doesNotContain("OnLoadTriggerDto[");
    assertThat(answerOf(Plain.class, "/plain"))
        .contains("infiniteScrolling=false")
        .contains("OnLoadTriggerDto[");
  }

  @Test
  void itsShortcutAsksForTheSelectionAndItsLabelReads() {
    assertThat(answerOf(Plain.class, "/plain"))
        .containsPattern("ActionDto\\[id=archiveAll[^\\]]*rowsSelectedRequired=true")
        .contains("Archive all");
  }
}
