package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** What a row's fields and a listing's figures say, with and without capabilities. */
class ListingRowMarksSyncTest {

  public enum Phase {
    OPEN,
    CLOSED
  }

  public record Order(
      @Hidden String code,
      String name,
      @Label("") String place,
      @Status(mappings = @StatusMapping(from = "New", to = StatusType.SUCCESS)) String level,
      @Status(mappings = @StatusMapping(from = "OPEN", to = StatusType.WARNING)) Phase phase) {}

  @UI("/plain")
  public static class Plain implements Listing<Order> {
    @KPI int pending = 12;

    @Override
    public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(List.of(new Order("c1", "One", "Hall", "New", Phase.OPEN)));
    }
  }

  @UI("/capable")
  public static class Capable extends Plain implements Navigable<Order, String> {
    @Override
    public Order view(String id, HttpRequest httpRequest) {
      return new Order("c1", "One", "Hall", "New", Phase.OPEN);
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Plain.class, Capable.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static UIIncrementDto run(String route, String action) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(route)
            .actionId(action)
            .componentState(Map.of("_componentRoute", route))
            .parameters(Map.of())
            .serverSideType((route.equals("/plain") ? Plain.class : Capable.class).getName())
            .initiatorComponentId("x")
            .build());
  }

  @ParameterizedTest
  @ValueSource(strings = {"/plain", "/capable"})
  void itsFiguresAreInTheHeader(String route) {
    var page = run(route, "").toString();
    assertThat(page).contains("KPIDto[title=Pending, text=12");
  }

  @ParameterizedTest
  @ValueSource(strings = {"/plain", "/capable"})
  void aHiddenFieldOfTheRowIsNoColumn(String route) {
    assertThat(run(route, "").toString())
        .contains("GridColumnDto[id=name")
        .doesNotContain("GridColumnDto[id=code");
  }

  /** What the list layout reads to write the value alone, with no "Place:" before it. */
  @ParameterizedTest
  @ValueSource(strings = {"/plain", "/capable"})
  void anEmptyLabelTravelsEmpty(String route) {
    assertThat(run(route, "").toString()).contains("GridColumnDto[id=place, label=, ");
  }

  @ParameterizedTest
  @ValueSource(strings = {"/plain", "/capable"})
  void aStatusIsDrawnAsOne(String route) {
    var page = run(route, "").toString();
    assertThat(page)
        .containsPattern("GridColumnDto\\[id=level, label=Level, dataType=status")
        .containsPattern("GridColumnDto\\[id=phase, label=Phase, dataType=status");
    assertThat(run(route, "search").toString())
        .contains("level=Status[type=SUCCESS, message=New")
        .contains("phase=Status[type=WARNING");
  }
}
