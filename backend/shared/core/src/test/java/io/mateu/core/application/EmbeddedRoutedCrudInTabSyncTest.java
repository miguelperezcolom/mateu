package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.CrudlDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.TabDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A page bound by the routes registry ({@code contracts/:id}) whose tabs embed CRUDs scoped to the
 * record — CRUDs that ALSO have a route (and a menu entry) of their own
 * ({@code @UI("/room-types")}). The shape a hotel-contract backoffice used: the tab must show the
 * crud's listing scoped to the page's id, never the host page again (which nested the page inside
 * itself, endlessly), and a {@code Callable} that produces the scoped crud is the same island as a
 * typed field.
 */
class EmbeddedRoutedCrudInTabSyncTest {

  public static class RoomType implements Identifiable {
    public String id;
    public String hotelId;
    public String name;

    public RoomType() {}

    RoomType(String id, String hotelId, String name) {
      this.id = id;
      this.hotelId = hotelId;
      this.name = name;
    }

    @Override
    public String id() {
      return id;
    }
  }

  static final List<RoomType> ROOMS =
      List.of(
          new RoomType("r1", "5", "Double"),
          new RoomType("r2", "5", "Suite"),
          new RoomType("r3", "6", "Single"));

  /** The scope lives in a shared base class, as in the backoffice's ContractCrud. */
  public abstract static class HotelScopedCrud<E extends Identifiable> extends AutoCrud<E> {
    String hotelId;

    @SuppressWarnings("unchecked")
    public <T extends HotelScopedCrud<E>> T withHotelId(String hotelId) {
      this.hotelId = hotelId;
      return (T) this;
    }
  }

  /** A crud of the hotels' rows: all of them from its menu entry, one hotel's embedded. */
  @UI("/ertroomtypes")
  @Title("Room types")
  public static class RoomTypes extends HotelScopedCrud<RoomType> {

    @Override
    public CrudStore<RoomType> store() {
      return new CrudStore<>() {
        @Override
        public Optional<RoomType> findById(String id) {
          return ROOMS.stream().filter(r -> r.id.equals(id)).findFirst();
        }

        @Override
        public String save(RoomType entity) {
          return entity.id;
        }

        @Override
        public List<RoomType> findAll() {
          return ROOMS.stream().filter(r -> hotelId == null || hotelId.equals(r.hotelId)).toList();
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  /** The Callable shape: the tab's content is the crud the page scopes itself. */
  @Title("Hotel contract")
  public static class CallableContractPage {
    public String id;

    @ReadOnly public String name = "Hotel";

    @Tab("Rooms")
    public Callable<?> rooms = () -> new RoomTypes().<RoomTypes>withHotelId(id);
  }

  /** The typed shape: a @Subresource field, the scope bound from the page's id. */
  @Title("Hotel contract")
  public static class SubresourceContractPage {
    public String id;

    @ReadOnly public String name = "Hotel";

    @Subresource(tab = "Rooms", context = "hotelId=id", load = Subresource.Load.EAGER)
    public RoomTypes rooms;
  }

  /**
   * The listing a contract is opened from: mounted at the page's own path, like the backoffice's.
   */
  @UI("/ertsubcontracts")
  @Title("Contracts")
  @io.mateu.uidl.annotations.RowRoute("/ertsubcontracts/${row.id}")
  public static class Contracts extends AutoCrud<RoomType> {
    @Override
    public CrudStore<RoomType> store() {
      return new CrudStore<>() {
        @Override
        public Optional<RoomType> findById(String id) {
          return Optional.empty();
        }

        @Override
        public String save(RoomType entity) {
          return entity.id;
        }

        @Override
        public List<RoomType> findAll() {
          return List.of();
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return List.of(
          RouteEntry.of("_ert/contracts/:id", CallableContractPage.class.getName()),
          RouteEntry.of("ertsubcontracts/:id", SubresourceContractPage.class.getName()));
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUisAndBeans(List.of(new Routes()), RoomTypes.class, Contracts.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @Test
  void aCallableThatProducesAScopedCrudIsItsIsland() {
    var island = onlyIsland(mateu.sync("/_ert/contracts/5"));

    assertThat(island.serverSideType()).isEqualTo(RoomTypes.class.getName());
    assertThat(((Map<?, ?>) island.initialData()).get("hotelId")).isEqualTo("5");
    assertListsTheHotelsRooms(mateu, island);
  }

  @Test
  void aSubresourceWithARouteOfItsOwnRendersItsListingNotTheHostPage() {
    var island = onlyIsland(mateu.sync("/ertsubcontracts/5"));

    assertThat(island.serverSideType()).isEqualTo(RoomTypes.class.getName());
    assertThat(((Map<?, ?>) island.initialData()).get("hotelId")).isEqualTo("5");
    assertListsTheHotelsRooms(mateu, island);
  }

  @Test
  void servedThroughAnotherMountTheIslandStillLoadsItsOwnCrudNotTheHost() {
    // the page opened from the Contracts listing: its URL is under that crud's mount, so the
    // request reaches it at /_ert/sub-contracts — where the island's home route used to resolve
    // to the HOST page, and the island loaded the page inside itself, endlessly
    for (var page : List.of("/ertsubcontracts/5", "/_ert/contracts/5")) {
      var answer =
          mateu.runAt(
              "/ertsubcontracts",
              RunActionRqDto.builder()
                  .route(page)
                  .consumedRoute("_empty")
                  .actionId("")
                  .initiatorComponentId("_ux")
                  .componentState(Map.of())
                  .parameters(Map.of())
                  .build());
      var island = onlyIsland(answer);
      var apps = new ArrayList<io.mateu.dtos.AppDto>();
      walk(
          island,
          node -> {
            if (node instanceof io.mateu.dtos.AppDto a) {
              apps.add(a);
            }
          });
      assertThat(apps).hasSize(1);
      assertThat(apps.get(0).homeServerSideType()).as(page).isEqualTo(RoomTypes.class.getName());
      assertThat(apps.get(0).serverSideType()).as(page).isEqualTo(RoomTypes.class.getName());
      assertThat(apps.get(0).homeRoute()).as(page).startsWith("/ertroomtypes?");
    }
  }

  /**
   * The island's own first load, as the browser sends it: its route, its type, its initial data.
   */
  static void assertListsTheHotelsRooms(TestMateu mateu, ServerSideComponentDto island) {
    var path = island.route().substring(0, island.route().indexOf('?'));
    var state = new HashMap<String, Object>();
    state.putAll((Map<String, Object>) island.initialData());
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route(island.route())
                .consumedRoute(path)
                .serverSideType(RoomTypes.class.getName())
                .actionId("")
                .initiatorComponentId(island.id())
                .componentState(state)
                .parameters(Map.of())
                .build());
    var json = String.valueOf(answer);
    assertThat(json).doesNotContain(CallableContractPage.class.getName());
    assertThat(json).doesNotContain(SubresourceContractPage.class.getName());
    var crudls = new ArrayList<CrudlDto>();
    var nested = new ArrayList<ServerSideComponentDto>();
    walk(
        answer,
        node -> {
          if (node instanceof CrudlDto c) {
            crudls.add(c);
          }
          if (node instanceof ServerSideComponentDto s) {
            nested.add(s);
          }
        });
    // a crud answers its mediator first (the listing is its home); either way, never the host
    assertThat(nested)
        .extracting(ServerSideComponentDto::serverSideType)
        .doesNotContain(
            CallableContractPage.class.getName(), SubresourceContractPage.class.getName());
    if (crudls.isEmpty()) {
      // the mediator: its listing loads next, at the crud's own route
      assertThat(nested)
          .extracting(ServerSideComponentDto::serverSideType)
          .contains(RoomTypes.class.getName());
    }
  }

  static ServerSideComponentDto onlyIsland(UIIncrementDto increment) {
    var islands = new ArrayList<ServerSideComponentDto>();
    walk(
        increment,
        node -> {
          if (node instanceof ServerSideComponentDto s
              && RoomTypes.class.getName().equals(s.serverSideType())) {
            islands.add(s);
          }
        });
    assertThat(islands).hasSize(1);
    var tabs = new ArrayList<TabDto>();
    walk(
        increment,
        node -> {
          if (node instanceof TabDto t) tabs.add(t);
        });
    assertThat(tabs).extracting(TabDto::label).contains("Rooms");
    return islands.get(0);
  }

  private static void walk(Object node, Consumer<Object> visitor) {
    walk(node, visitor, new IdentityHashMap<>());
  }

  private static void walk(
      Object node, Consumer<Object> visitor, IdentityHashMap<Object, Boolean> seen) {
    if (node == null || seen.put(node, true) != null) {
      return;
    }
    visitor.accept(node);
    if (node instanceof Iterable<?> it) {
      it.forEach(child -> walk(child, visitor, seen));
    } else if (node instanceof Map<?, ?> map) {
      map.values().forEach(child -> walk(child, visitor, seen));
    } else if (node.getClass().isRecord()) {
      for (var component : node.getClass().getRecordComponents()) {
        try {
          walk(component.getAccessor().invoke(node), visitor, seen);
        } catch (Exception ignored) {
          // skip
        }
      }
    }
  }
}
