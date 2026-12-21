package io.mateu.uidl.interfaces;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.data.Pageable;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/**
 * The default free-text match never searches a value some callers may not read — whatever the row's
 * {@code toString()} says.
 *
 * <p>The match skips {@code @EyesOnly} fields when it collects the row's values, because the store
 * does not know the caller and "rows came back or not" answers guesses about a hidden column. But
 * it also searched {@code toString()}, and the GENERATED one of a record (or of a Lombok {@code
 * Data}/{@code @Value} class) prints every component — {@code Employee[id=1, name=Ana,
 * salaryBand=BAND-Z9]} — so for exactly the rows the docs recommend, the hidden value was searched
 * after all.
 */
class CrudStoreSearchTextRestrictedRecordTest {

  public record Employee(String id, String name, @EyesOnly(roles = "manager") String salaryBand)
      implements Identifiable {}

  /** A hand-written class whose toString dumps its fields the way Lombok's does. */
  public static class Contractor implements Identifiable {
    final String id;
    final String name;

    @EyesOnly(roles = "manager")
    final String dayRate;

    Contractor(String id, String name, String dayRate) {
      this.id = id;
      this.name = name;
      this.dayRate = dayRate;
    }

    @Override
    public String id() {
      return id;
    }

    @Override
    public String toString() {
      return "Contractor(id=" + id + ", name=" + name + ", dayRate=" + dayRate + ")";
    }
  }

  private static <T extends Identifiable> CrudStore<T> storeOf(List<T> rows) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return Optional.empty();
      }

      @Override
      public String save(T entity) {
        return null;
      }

      @Override
      public List<T> findAll() {
        return rows;
      }

      @Override
      public void deleteAllById(List<String> selectedIds) {}
    };
  }

  private static final Pageable FIRST_PAGE = new Pageable(0, 10, List.of());

  @Test
  void aRecordsRestrictedComponentIsNotSearched() {
    var store =
        storeOf(List.of(new Employee("1", "Ana", "BAND-Z9"), new Employee("2", "Luis", "BAND-A1")));
    assertThat(store.find("BAND-Z9", null, FIRST_PAGE).content()).isEmpty();
    assertThat(store.find("z9", null, FIRST_PAGE).content()).isEmpty();
  }

  @Test
  void aRecordIsStillFoundByWhatItShows() {
    var store =
        storeOf(List.of(new Employee("1", "Ana", "BAND-Z9"), new Employee("2", "Luis", "BAND-A1")));
    assertThat(store.find("ana", null, FIRST_PAGE).content())
        .extracting(Employee::name)
        .containsExactly("Ana");
  }

  @Test
  void aFieldDumpToStringDoesNotBringTheRestrictedValueBack() {
    var store = storeOf(List.of(new Contractor("1", "Eva", "RATE-777")));
    assertThat(store.find("RATE-777", null, FIRST_PAGE).content()).isEmpty();
    assertThat(store.find("eva", null, FIRST_PAGE).content()).hasSize(1);
  }
}
