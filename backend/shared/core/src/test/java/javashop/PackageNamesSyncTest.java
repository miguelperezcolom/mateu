package javashop;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** An application whose package only starts like one of Java's own has the same rules. */
class PackageNamesSyncTest {

  static final List<String> DELETED = new ArrayList<>();

  public static class Room implements Identifiable {
    public String id = "7";
    public String name = "SEVEN";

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
          return Optional.of(new Room());
        }

        @Override
        public String save(Room room) {
          return room.id;
        }

        @Override
        public List<Room> findAll() {
          return List.of(new Room());
        }

        @Override
        public void deleteAllById(List<String> ids) {
          DELETED.addAll(ids);
        }
      };
    }
  }

  @UI("/java-shop")
  public static class Shop {
    public String name = "Shop";
    @Subresource public Rooms rooms;
  }

  @Test
  void aClosedAddressHoldsInAListThatAPageShows(@TempDir Path specs) {
    SpecsDir.write(
        specs,
        Map.of(
            "routes.yaml",
            "type: Routes\nroutes:\n  - {route: 'java-shop/rooms/:id', access: {roles: [boss]}}\n"));
    assertThat(deletedBy("staff", specs)).isEmpty();
    assertThat(deletedBy("boss", specs)).containsExactly("7");
  }

  private static List<String> deletedBy(String role, Path specs) {
    DELETED.clear();
    SpecsDir.over(
        specs,
        cl -> {
          try (var mateu = TestMateu.withUis(Shop.class)) {
            mateu.run(
                RunActionRqDto.builder()
                    .route("/java-shop")
                    .consumedRoute("/java-shop")
                    .serverSideType(Rooms.class.getName())
                    .actionId("delete")
                    .componentState(
                        Map.of("crud_selected_items", List.of(Map.of("id", "7", "name", "X"))))
                    .parameters(Map.of())
                    .initiatorComponentId("x")
                    .build(),
                TestIdentities.headersWithRoles(role));
          } catch (RuntimeException refused) {
            assertThat(MateuForbiddenException.find(refused)).as("%s", refused).isNotNull();
          }
          return null;
        });
    return List.copyOf(DELETED);
  }
}
