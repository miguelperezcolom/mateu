package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.DialogDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.Version;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Optimistic locking on a RECORD row: a record's fields are final, so the version cannot be set on
 * the incoming entity — the lock rebuilds the record with the version it settles on (3.0.19: every
 * save answered "Something went wrong", {@code IllegalAccessException: Can not set final … field
 * version}). A record behaves like a class: a save bumps Mateu's {@code @Version}, a store-managed
 * JPA version is left to the store, a stale save opens the conflict dialog and the overwrite adopts
 * the stored version; inline editing ({@code update-row}) too.
 */
class RecordVersionSyncTest {

  /** A record row with Mateu's own version. */
  public record Note(String id, String text, @Hidden @Version Integer version)
      implements Identifiable {}

  /** A record row with a store-managed (JPA) version: the store increments it, never Mateu. */
  public record JpaNote(String id, String text, @Hidden @jakarta.persistence.Version Long version)
      implements Identifiable {}

  /** A record row with a primitive version. */
  public record PrimitiveNote(String id, String text, @Version long version)
      implements Identifiable {}

  /** A record row with a component the state never carries (a secret the form never shows). */
  public record Account(
      String id,
      String name,
      @com.fasterxml.jackson.annotation.JsonIgnore String passwordHash,
      @Hidden @Version Integer version)
      implements Identifiable {}

  static final Map<String, Account> ACCOUNTS = new ConcurrentHashMap<>();

  @UI("/record-accounts")
  @Title("Accounts")
  public static class AccountsCrud extends AutoCrud<Account> {
    @Override
    public CrudStore<Account> store() {
      return storeOver(ACCOUNTS);
    }
  }

  static final Map<String, Note> NOTES = new ConcurrentHashMap<>();
  static final Map<String, JpaNote> JPA_NOTES = new ConcurrentHashMap<>();
  static final Map<String, PrimitiveNote> PRIMITIVE_NOTES = new ConcurrentHashMap<>();

  static <T extends Identifiable> CrudStore<T> storeOver(Map<String, T> table) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return Optional.ofNullable(table.get(id));
      }

      @Override
      public String save(T entity) {
        table.put(entity.id(), entity);
        return entity.id();
      }

      @Override
      public List<T> findAll() {
        return List.copyOf(table.values());
      }

      @Override
      public void deleteAllById(List<String> ids) {
        ids.forEach(table::remove);
      }
    };
  }

  @UI("/record-notes")
  @Title("Notes")
  @InlineEditing
  public static class NotesCrud extends AutoCrud<Note> {
    @Override
    public CrudStore<Note> store() {
      return storeOver(NOTES);
    }
  }

  @UI("/record-jpa-notes")
  @Title("Notes")
  public static class JpaNotesCrud extends AutoCrud<JpaNote> {
    @Override
    public CrudStore<JpaNote> store() {
      return storeOver(JPA_NOTES);
    }
  }

  @UI("/record-primitive-notes")
  @Title("Notes")
  public static class PrimitiveNotesCrud extends AutoCrud<PrimitiveNote> {
    @Override
    public CrudStore<PrimitiveNote> store() {
      return storeOver(PRIMITIVE_NOTES);
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUis(
            NotesCrud.class, JpaNotesCrud.class, PrimitiveNotesCrud.class, AccountsCrud.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void seed() {
    NOTES.clear();
    NOTES.put("1", new Note("1", "hello", 1));
    JPA_NOTES.clear();
    JPA_NOTES.put("1", new JpaNote("1", "hello", 1L));
    PRIMITIVE_NOTES.clear();
    PRIMITIVE_NOTES.put("1", new PrimitiveNote("1", "hello", 1));
    ACCOUNTS.clear();
    ACCOUNTS.put("1", new Account("1", "ana", "s3cret-hash", 1));
  }

  private static UIIncrementDto save(
      Class<?> crud, String mount, String text, Object version, Map<String, Object> parameters) {
    var state = new HashMap<String, Object>();
    state.put("id", "1");
    state.put("text", text);
    state.put("version", version);
    return mateu.run(
        RunActionRqDto.builder()
            .route(mount + "/1")
            .consumedRoute(mount)
            .serverSideType(crud.getName())
            .actionId("save")
            .initiatorComponentId("c1_app")
            .componentState(state)
            .parameters(parameters)
            .build());
  }

  private static UIIncrementDto updateRow(Map<String, Object> row, Map<String, Object> extra) {
    var parameters = new HashMap<String, Object>(extra);
    parameters.put("_editedRow", row);
    return mateu.run(
        RunActionRqDto.builder()
            .route("/record-notes")
            .consumedRoute("/record-notes")
            .serverSideType(NotesCrud.class.getName())
            .actionId("update-row")
            .initiatorComponentId("c1")
            .componentState(Map.of())
            .parameters(parameters)
            .build());
  }

  private static DialogDto dialogIn(UIIncrementDto increment) {
    for (var fragment : increment.fragments()) {
      var found = dialogIn(fragment.component());
      if (found != null) {
        return found;
      }
    }
    return null;
  }

  private static DialogDto dialogIn(Object component) {
    if (component instanceof io.mateu.dtos.ClientSideComponentDto client) {
      if (client.metadata() instanceof DialogDto dialog) {
        return dialog;
      }
      for (var child : client.children()) {
        var found = dialogIn(child);
        if (found != null) {
          return found;
        }
      }
    }
    if (component instanceof io.mateu.dtos.ServerSideComponentDto server) {
      for (var child : server.children()) {
        var found = dialogIn(child);
        if (found != null) {
          return found;
        }
      }
    }
    return null;
  }

  private static void assertNoFailure(UIIncrementDto increment) {
    assertThat(increment.toString()).doesNotContain("Something went wrong");
  }

  @Test
  void savingARecordWithMateusVersionStoresTheEditAndBumpsTheVersion() {
    var increment = save(NotesCrud.class, "/record-notes", "hello again", 1, null);
    assertNoFailure(increment);
    assertThat(dialogIn(increment)).isNull();
    assertThat(NOTES.get("1")).isEqualTo(new Note("1", "hello again", 2));
  }

  @Test
  void aPrimitiveVersionOnARecordBumpsToo() {
    var increment = save(PrimitiveNotesCrud.class, "/record-primitive-notes", "again", 1, null);
    assertNoFailure(increment);
    assertThat(PRIMITIVE_NOTES.get("1")).isEqualTo(new PrimitiveNote("1", "again", 2));
  }

  @Test
  void savingARecordWithAJpaVersionStoresTheEditAndLeavesTheVersionToTheStore() {
    var increment = save(JpaNotesCrud.class, "/record-jpa-notes", "hello again", 1, null);
    assertNoFailure(increment);
    assertThat(dialogIn(increment)).isNull();
    // the persistence provider increments a store-managed version itself
    assertThat(JPA_NOTES.get("1")).isEqualTo(new JpaNote("1", "hello again", 1L));
  }

  @Test
  void aVersionAheadOfTheStoredOneIsSavedFromTheStoredOne() {
    save(NotesCrud.class, "/record-notes", "crafted", 999, null);
    assertThat(NOTES.get("1")).isEqualTo(new Note("1", "crafted", 2));
  }

  @Test
  void aStaleSaveOfARecordOpensTheConflictDialogAndPersistsNothing() {
    save(NotesCrud.class, "/record-notes", "their change", 1, null);
    var increment = save(NotesCrud.class, "/record-notes", "my change", 1, null);
    var dialog = dialogIn(increment);
    assertThat(dialog).isNotNull();
    assertThat(dialog.headerTitle()).isEqualTo("Modified by another user");
    assertThat(NOTES.get("1")).isEqualTo(new Note("1", "their change", 2));
  }

  @Test
  void aStaleSaveOfARecordWithAJpaVersionOpensTheConflictDialogToo() {
    // someone else saved and the store moved the version on
    JPA_NOTES.put("1", new JpaNote("1", "their change", 2L));
    var increment = save(JpaNotesCrud.class, "/record-jpa-notes", "my change", 1, null);
    assertThat(dialogIn(increment)).isNotNull();
    assertThat(JPA_NOTES.get("1")).isEqualTo(new JpaNote("1", "their change", 2L));
  }

  @Test
  void overwritingFromTheDialogAdoptsTheStoredVersionOfTheRecordThenBumpsIt() {
    save(NotesCrud.class, "/record-notes", "their change", 1, null);
    var increment =
        save(NotesCrud.class, "/record-notes", "my change", 1, Map.of("_forceOverwrite", true));
    assertNoFailure(increment);
    assertThat(dialogIn(increment)).isNull();
    assertThat(NOTES.get("1")).isEqualTo(new Note("1", "my change", 3));
  }

  @Test
  void anInlineEditOfARecordRowSavesTheCellAndBumpsTheVersion() {
    var increment =
        updateRow(
            Map.of("id", "1", "text", "inline", "version", 1), Map.of("_editedField", "text"));
    assertNoFailure(increment);
    assertThat(NOTES.get("1")).isEqualTo(new Note("1", "inline", 2));
  }

  @Test
  void aStaleInlineEditOfARecordRowOpensTheConflictDialog() {
    NOTES.put("1", new Note("1", "their change", 2));
    var increment =
        updateRow(Map.of("id", "1", "text", "mine", "version", 1), Map.of("_editedField", "text"));
    assertThat(dialogIn(increment)).isNotNull();
    assertThat(NOTES.get("1")).isEqualTo(new Note("1", "their change", 2));
  }

  @Test
  void theListingRowCarriesTheHiddenVersionThatGuardsAnInlineEdit() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/record-notes")
                .consumedRoute("/record-notes")
                .serverSideType(NotesCrud.class.getName())
                .actionId("search")
                .initiatorComponentId("c1")
                .componentState(Map.of("page", 0, "size", 10, "searchText", ""))
                .build());
    assertNoFailure(increment);
    assertThat(increment.toString()).contains("version=1");
  }

  @Test
  void aRecordComponentTheStateNeverCarriesKeepsItsStoredValueOnASave() {
    var state = new HashMap<String, Object>();
    state.put("id", "1");
    state.put("name", "ana maría");
    state.put("version", 1);
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/record-accounts/1")
                .consumedRoute("/record-accounts")
                .serverSideType(AccountsCrud.class.getName())
                .actionId("save")
                .initiatorComponentId("c1_app")
                .componentState(state)
                .build());
    assertNoFailure(increment);
    assertThat(ACCOUNTS.get("1")).isEqualTo(new Account("1", "ana maría", "s3cret-hash", 2));
  }
}
