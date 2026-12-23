package io.mateu.core.infra.offline;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.offline.Offline;
import io.mateu.uidl.offline.OfflineDataset;
import io.mateu.uidl.offline.SyncDirection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** What is edited offline inside an object of a record is saved, and nothing else of it changes. */
class OfflineInnerObjectsSyncTest {

  public static class Geo {
    public String zone = "z1";
    public String area = "a1";
  }

  public static class Address {
    public String street = "Sol";
    public String city = "Palma";
    @ReadOnly public String code = "c1";

    @EyesOnly(roles = "boss")
    public String note = "kept";

    public Geo geo = new Geo();
  }

  public static class Visit implements Identifiable {
    public String id = "1";
    public String title = "t";
    public Address address = new Address();

    @Override
    public String id() {
      return id;
    }

    String said() {
      return String.join(
          "/",
          title,
          address.street,
          address.city,
          address.code,
          address.note,
          address.geo.zone,
          address.geo.area);
    }
  }

  static Visit held;

  static final CrudStore<Visit> STORE =
      new CrudStore<>() {
        @Override
        public Optional<Visit> findById(String id) {
          return Optional.of(held);
        }

        @Override
        public String save(Visit entity) {
          held = entity;
          return entity.id;
        }

        @Override
        public List<Visit> findAll() {
          return List.of(held);
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };

  @Offline(dataset = "visits")
  public static class Visits extends AutoCrud<Visit> {
    @Override
    public CrudStore<Visit> store() {
      return STORE;
    }
  }

  @UI("")
  public static class Field {
    @Menu Visits visits;
  }

  @OfflineDataset(name = "visits", direction = SyncDirection.BOTH)
  public static class VisitsSync extends CrudStoreSyncSource<Visit> {
    public VisitsSync() {
      super(Visit.class, STORE);
    }
  }

  private TestMateu mateu;

  @BeforeEach
  void boot() {
    held = new Visit();
    OfflineManifests.reset();
    mateu = TestMateu.withUisAndBeans(List.of(new VisitsSync()), Field.class);
  }

  @AfterEach
  void shutdown() {
    mateu.close();
    OfflineManifests.reset();
  }

  private String push(Map<String, Object> changed) {
    var change = new HashMap<String, Object>();
    change.put("key", "1");
    change.put("op", "update");
    change.put("record", Map.of("id", "1", "title", "t"));
    change.put("changedFields", changed);
    change.put("changeId", "c" + changed);
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route("")
                .consumedRoute("")
                .serverSideType(Field.class.getName())
                .actionId(OfflineActions.PUSH)
                .initiatorComponentId("app")
                .componentState(Map.of())
                .parameters(Map.of("dataset", "visits", "change", change))
                .build(),
            Map.of());
    var said = WireMapper.shared().valueToTree(answer).toString();
    assertThat(said).contains("\"accepted\"").doesNotContain("kept");
    return held.said();
  }

  @Test
  void theOneFieldThatChangedIsSaved() {
    assertThat(push(Map.of("address-city", "Inca"))).isEqualTo("t/Sol/Inca/c1/kept/z1/a1");
  }

  @Test
  void atAnyDepth() {
    assertThat(push(Map.of("title", "u", "address-geo-zone", "z2", "address-street", "Mar")))
        .isEqualTo("u/Mar/Palma/c1/kept/z2/a1");
  }

  @Test
  void notWhatItsUserMayNotEdit() {
    assertThat(push(Map.of("address-code", "F", "address-note", "F", "address-city", "Inca")))
        .isEqualTo("t/Sol/Inca/c1/kept/z1/a1");
  }

  private String cursor(String role) {
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route("")
                .consumedRoute("")
                .serverSideType(Field.class.getName())
                .actionId(OfflineActions.PULL)
                .initiatorComponentId("app")
                .componentState(Map.of())
                .parameters(Map.of("dataset", "visits"))
                .build(),
            TestIdentities.headersWithRoles(role));
    var cursor = WireMapper.shared().valueToTree(answer).findValue("nextCursor").asText();
    assertThat(cursor).isNotBlank();
    return cursor;
  }

  @Test
  void theCursorIsOfWhatItsUserMayRead() {
    var staff = cursor("staff");
    var boss = cursor("boss");
    held = new Visit(); // another instance of the application, or another day
    assertThat(cursor("staff")).isEqualTo(staff).isNotEqualTo(boss);
    held.address.note = "other";
    assertThat(cursor("staff")).isEqualTo(staff);
    assertThat(cursor("boss")).isNotEqualTo(boss);
    held.address.geo.zone = "z2";
    assertThat(cursor("staff")).isNotEqualTo(staff);
  }
}
