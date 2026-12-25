package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * What an address answers with the classes registered as WebFlux, Quarkus and Helidon do: those
 * adapters choose it with their own resolvers. Knowing which class a route is of, to judge the
 * request, must not change it: a page opened by its address comes as it is, without the app around.
 */
class OpeningAnAddressCompiledRoutesSyncTest {

  public static class Room implements Identifiable {
    public String id;
    public String name;

    @Override
    public String id() {
      return id;
    }
  }

  public static class Rooms extends AutoCrud<Room> {
    @Override
    public CrudStore<Room> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Room> findById(String id) {
          var room = new Room();
          room.id = id;
          room.name = "room of the store";
          return Optional.of(room);
        }

        @Override
        public String save(Room room) {
          return room.id;
        }

        @Override
        public List<Room> findAll() {
          return List.of(findById("5").orElseThrow());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @UI("/rooms")
  public static class OwnRooms extends Rooms {}

  public static class Notice {
    public String text = "text of the notice";
  }

  @UI("/hotel")
  @App(AppVariant.MENU_ON_TOP)
  public static class Hotel {
    @Menu public Rooms rooms = new Rooms();
  }

  private static final List<String> LEDGER = new CopyOnWriteArrayList<>();

  @UI("/ledger")
  public static class Ledger implements PostHydrationHandler {
    public String balance;

    public Ledger() {
      LEDGER.add("made");
    }

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      LEDGER.add("read");
      balance = "balance of the store";
    }

    @Button
    public void pay() {
      LEDGER.add("pay");
    }
  }

  /** The entry that opens the ledger is called {@code office/books}, and so is its file. */
  @UI("/office")
  @App(AppVariant.MENU_ON_TOP)
  public static class Office {
    @Menu public Ledger books;
  }

  private static final String ROUTES =
      """
      type: Routes
      routes:
        - {route: 'hotel/notice', viewModel: '%s'}
        - {route: 'hotel/annex', viewModel: '%s'}
      """
          .formatted(Notice.class.getName(), Rooms.class.getName());

  private static final ObjectMapper JSON =
      new ObjectMapper().findAndRegisterModules().disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  @TempDir Path specs;

  private String open(String route, String consumed, Class<?> type) throws Exception {
    return JSON.writeValueAsString(
        run(Map.of("routes.yaml", ROUTES), "clerk", route, consumed, type, ""));
  }

  private UIIncrementDto run(
      Map<String, String> files,
      String role,
      String route,
      String consumed,
      Class<?> type,
      String action)
      throws Exception {
    SpecsDir.write(specs, files);
    return SpecsDir.over(
        specs,
        cl -> {
          try (var mateu =
              TestMateu.withCompiledRouteResolvers(
                  OwnRooms.class, Hotel.class, Ledger.class, Office.class)) {
            return mateu.run(
                RunActionRqDto.builder()
                    .route(route)
                    .consumedRoute(consumed)
                    .serverSideType(type == null ? "" : type.getName())
                    .actionId(action)
                    .initiatorComponentId("c")
                    .componentState(Map.of())
                    .build(),
                TestIdentities.headersWithRoles(role));
          }
        });
  }

  @Test
  void aPageOfTheRoutesFileComesWithoutTheAppAround() throws Exception {
    assertThat(open("/hotel/notice", "", null))
        .contains("text of the notice")
        .doesNotContain(Hotel.class.getName());
  }

  @Test
  void aListOfTheRoutesFileToo() throws Exception {
    assertThat(open("/hotel/annex/5", "", null))
        .contains(Rooms.class.getName())
        .doesNotContain(Hotel.class.getName());
  }

  @Test
  void aRecordAskedForByTheClassOfItsListComesInTheAnswer() throws Exception {
    assertThat(open("/rooms/5", "_empty", OwnRooms.class)).contains("room of the store");
  }

  @Test
  void theAppStillOpensAtItsOwnAddress() throws Exception {
    assertThat(open("/hotel/rooms/5", "", null)).contains(Hotel.class.getName());
  }

  /** The request names no class: its route says it, also for these adapters, before it is made. */
  @ParameterizedTest
  @ValueSource(strings = {"", "pay"})
  void theFileOfAMenuEntryCountsForItsClassBeforeAnythingIsRead(String action) throws Exception {
    var files =
        Map.of("office/books.yaml", "access: {roles: [boss]}\nlayout: {type: Text, text: books}\n");
    LEDGER.clear();
    assertThatThrownBy(() -> run(files, "clerk", "/ledger", "_empty", null, action))
        .isInstanceOf(MateuForbiddenException.class);
    assertThat(LEDGER).isEmpty();

    run(files, "boss", "/ledger", "_empty", null, action);
    assertThat(LEDGER).contains(action.isEmpty() ? "read" : action);
  }
}
