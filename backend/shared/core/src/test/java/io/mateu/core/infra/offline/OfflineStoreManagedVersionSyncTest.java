package io.mateu.core.infra.offline;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.WireMapper;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.offline.OfflineDataset;
import io.mateu.uidl.offline.SyncDirection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * A version the store increments by itself (JPA's, Spring Data's) is handed to the store as it was
 * read, and the device is told the one the store ended up with.
 */
class OfflineStoreManagedVersionSyncTest {

  public static class Note implements Identifiable {
    public String id;
    public String text;
    @jakarta.persistence.Version public Long version;

    public Note() {}

    Note(String id, String text, Long version) {
      this.id = id;
      this.text = text;
      this.version = version;
    }

    Note copy() {
      return new Note(id, text, version);
    }

    @Override
    public String id() {
      return id;
    }
  }

  static final Map<String, Note> ROWS = new LinkedHashMap<>();

  /** As JPA's merge: a detached copy is saved only at the stored version, which it then moves. */
  static final CrudStore<Note> STORE =
      new CrudStore<>() {
        @Override
        public Optional<Note> findById(String id) {
          return Optional.ofNullable(ROWS.get(id)).map(Note::copy);
        }

        @Override
        public String save(Note entity) {
          var stored = ROWS.get(entity.id);
          if (stored != null && !Objects.equals(stored.version, entity.version)) {
            throw new IllegalStateException(
                "OptimisticLockException: " + entity.version + " != " + stored.version);
          }
          var next = entity.copy();
          next.version = stored == null ? 0L : stored.version + 1;
          ROWS.put(next.id, next);
          return next.id;
        }

        @Override
        public List<Note> findAll() {
          return ROWS.values().stream().map(Note::copy).toList();
        }

        @Override
        public void deleteAllById(List<String> ids) {
          ids.forEach(ROWS::remove);
        }
      };

  @UI("")
  public static class Field {
    @Menu String nothing;
  }

  @OfflineDataset(name = "notes", direction = SyncDirection.BOTH)
  public static class NotesSync extends CrudStoreSyncSource<Note> {
    public NotesSync() {
      super(Note.class, STORE);
    }
  }

  private TestMateu mateu;

  @BeforeEach
  void boot() {
    ROWS.clear();
    ROWS.put("1", new Note("1", "B", 1L));
    OfflineManifests.reset();
    mateu = TestMateu.withUisAndBeans(List.of(new NotesSync()), Field.class);
  }

  @AfterEach
  void shutdown() {
    mateu.close();
    OfflineManifests.reset();
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> push(String key, String op, String text, Object base) {
    var change = new HashMap<String, Object>();
    change.put("key", key);
    change.put("op", op);
    change.put("record", Map.of("id", key, "text", text));
    change.put("changedFields", Map.of("text", text));
    change.put("baseVersion", base);
    change.put("changeId", key + op + text + base);
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route("")
                .consumedRoute("")
                .serverSideType(Field.class.getName())
                .actionId(OfflineActions.PUSH)
                .initiatorComponentId("app")
                .componentState(Map.of())
                .parameters(Map.of("dataset", "notes", "change", change))
                .build(),
            Map.of());
    var said = (Map<String, Object>) WireMapper.shared().convertValue(answer, Map.class);
    return outcome(said);
  }

  private static Map<String, Object> outcome(Object node) {
    if (node instanceof Map<?, ?> map) {
      if (map.containsKey("result")) {
        @SuppressWarnings("unchecked")
        var found = (Map<String, Object>) map;
        return found;
      }
      return outcome(new java.util.ArrayList<>(map.values()));
    }
    if (node instanceof List<?> list) {
      for (var item : list) {
        var found = item == null ? null : outcome(item);
        if (found != null) {
          return found;
        }
      }
    }
    return null;
  }

  @Test
  void anUpdateFromTheStoredVersionIsSavedAndAnswersTheStoresVersion() {
    var answer = push("1", "update", "C", 1);

    assertThat(answer).containsEntry("result", "accepted").containsEntry("newVersion", 2L);
    assertThat(((Map<?, ?>) answer.get("stored")).get("version")).isEqualTo(2L);
    assertThat(ROWS.get("1").text).isEqualTo("C");
    // the next change continues from what was answered
    assertThat(push("1", "update", "D", answer.get("newVersion")))
        .containsEntry("result", "accepted")
        .containsEntry("newVersion", 3L);
  }

  @Test
  void aChangeFromAnOlderVersionIsStillAConflict() {
    var answer = push("1", "update", "C", 0);

    assertThat(answer).containsEntry("result", "conflict").containsEntry("currentVersion", 1L);
    assertThat(ROWS.get("1").text).isEqualTo("B");
  }

  @Test
  void aCreateAnswersTheVersionTheStoreGaveIt() {
    var answer = push("2", "create", "N", null);

    assertThat(answer).containsEntry("result", "accepted").containsEntry("newVersion", 0L);
    assertThat(push("2", "update", "M", answer.get("newVersion")))
        .containsEntry("result", "accepted")
        .containsEntry("newVersion", 1L);
  }
}
