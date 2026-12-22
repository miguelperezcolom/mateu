package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.ComponentDto;
import io.mateu.dtos.CrudlDto;
import io.mateu.dtos.GridColumnDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Frozen;
import io.mateu.uidl.annotations.FrozenEdge;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ColumnAction;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * {@code @Frozen} on a row field (3.4): its listing column stays in view while a wide table scrolls
 * sideways — {@code frozen} on the wire for the start edge, {@code frozenToEnd} for {@code
 * FrozenEdge.END} — and the column is MOVED to its edge, because a grid only freezes from its
 * edges: start-frozen first, then the rest, then the end-frozen, a row's trailing action columns
 * still last.
 */
class FrozenColumnsSyncTest {

  /** A wide order row: the customer is declared second and the total in the middle. */
  public record Order(
      String ref,
      @Frozen String customer,
      String city,
      @Frozen(FrozenEdge.END) double total,
      String status,
      String channel) {}

  @UI("/frozen-orders")
  @Title("Orders")
  public static class Orders implements Listing<Order> {
    @Override
    public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of());
    }
  }

  /** A crud row: its rows open by click, and its action column trails the data. */
  public static class Booking implements Identifiable {
    String id;
    String code;

    @Frozen(FrozenEdge.END)
    String state;

    @Frozen String guest;

    String room;
    ColumnAction open;

    public Booking() {}

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/frozen-bookings")
  @Title("Bookings")
  public static class Bookings extends AutoCrud<Booking> {
    @Override
    public CrudStore<Booking> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Booking> findById(String id) {
          return Optional.empty();
        }

        @Override
        public String save(Booking entity) {
          return entity.id;
        }

        @Override
        public List<Booking> findAll() {
          return List.of();
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  /** The same columns without any {@code @Frozen}: nothing moves, nothing is frozen. */
  public record PlainOrder(String ref, String customer, String city) {}

  @UI("/plain-orders")
  @Title("Plain orders")
  public static class PlainOrders implements Listing<PlainOrder> {
    @Override
    public ListingData<PlainOrder> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of());
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Orders.class, Bookings.class, PlainOrders.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static List<GridColumnDto> columnsOf(Class<?> type, String route) {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route)
                .serverSideType(type.getName())
                .actionId("")
                .initiatorComponentId("fc_app")
                .componentState(Map.of())
                .build());
    var crudl = findCrudl(increment.fragments().get(0).component());
    assertThat(crudl).as("the crudl of %s", route).isNotNull();
    return crudl.columns().stream()
        .filter(
            c -> c instanceof ClientSideComponentDto cs && cs.metadata() instanceof GridColumnDto)
        .map(c -> (GridColumnDto) ((ClientSideComponentDto) c).metadata())
        .toList();
  }

  private static CrudlDto findCrudl(ComponentDto component) {
    if (component instanceof ClientSideComponentDto client) {
      if (client.metadata() instanceof CrudlDto crudl) return crudl;
      for (var child : client.children()) {
        var found = findCrudl(child);
        if (found != null) return found;
      }
    }
    if (component instanceof io.mateu.dtos.ServerSideComponentDto server) {
      for (var child : server.children()) {
        var found = findCrudl(child);
        if (found != null) return found;
      }
    }
    return null;
  }

  private static GridColumnDto column(List<GridColumnDto> columns, String id) {
    return columns.stream().filter(c -> id.equals(c.id())).findFirst().orElseThrow();
  }

  @Test
  void aFrozenColumnIsFrozenAtItsEdgeOnTheWire() {
    var columns = columnsOf(Orders.class, "/frozen-orders");
    assertThat(column(columns, "customer").frozen()).isTrue();
    assertThat(column(columns, "customer").frozenToEnd()).isFalse();
    assertThat(column(columns, "total").frozenToEnd()).isTrue();
    assertThat(column(columns, "total").frozen()).isFalse();
    for (var id : List.of("ref", "city", "status", "channel")) {
      assertThat(column(columns, id).frozen()).as(id).isFalse();
      assertThat(column(columns, id).frozenToEnd()).as(id).isFalse();
    }
  }

  @Test
  void aFrozenColumnIsMovedToItsEdgeTheOthersKeepTheirOrder() {
    assertThat(columnsOf(Orders.class, "/frozen-orders").stream().map(GridColumnDto::id))
        .containsExactly("customer", "ref", "city", "status", "channel", "total");
  }

  @Test
  void inACrudTheFirstFrozenColumnOpensTheRowAndTheTrailingActionStaysLast() {
    var columns = columnsOf(Bookings.class, "/frozen-bookings");
    // the technical id is not a column of a listing whose rows open (W-V-TABLE-ID)
    assertThat(columns.stream().map(GridColumnDto::id))
        .containsExactly("guest", "code", "room", "state", "open");
    assertThat(column(columns, "guest").actionId()).isEqualTo("view");
    assertThat(column(columns, "guest").frozen()).isTrue();
    assertThat(column(columns, "state").frozenToEnd()).isTrue();
    assertThat(column(columns, "open").frozenToEnd()).isTrue();
  }

  @Test
  void withoutFrozenNothingMovesAndNothingIsFrozen() {
    var columns = columnsOf(PlainOrders.class, "/plain-orders");
    assertThat(columns.stream().map(GridColumnDto::id)).containsExactly("ref", "customer", "city");
    assertThat(columns).noneMatch(c -> c.frozen() || c.frozenToEnd());
  }
}
