package io.mateu.uidl.interfaces;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.data.Direction;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.Sort;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/**
 * The field a search sorts by comes from the client, and the default {@code find} reads it from
 * each row. It reads PROPERTIES: a field of the row, or a bean getter's property.
 *
 * <p>It used to try a method literally named like the sort field first, so {@code sort: [{fieldId:
 * "archive"}]} ran {@code archive()} on every row of the store — any public no-arg method of the
 * row class, from a request — and {@code fieldId: "getSalaryBand"} (or {@code "SalaryBand"}) sorted
 * by a column the listing guard had just refused to sort by under its real name, {@code
 * salaryBand}.
 */
class CrudStoreSortFieldTest {

  public static class Invoice implements Identifiable {
    private final String id;
    private final int amount;
    private final String salaryBand;
    int archived;
    int purged;

    Invoice(String id, int amount, String salaryBand) {
      this.id = id;
      this.amount = amount;
      this.salaryBand = salaryBand;
    }

    @Override
    public String id() {
      return id;
    }

    public int getAmount() {
      return amount;
    }

    public String getSalaryBand() {
      return salaryBand;
    }

    /** A computed property: no field behind it. */
    public int getAmountWithTax() {
      return -amount;
    }

    /** Business methods of the row: not properties. */
    public Invoice archive() {
      archived++;
      return this;
    }

    public void purge() {
      purged++;
    }
  }

  private final List<Invoice> rows =
      new ArrayList<>(
          List.of(new Invoice("a", 2, "Z"), new Invoice("b", 3, "A"), new Invoice("c", 1, "M")));

  private final CrudStore<Invoice> store =
      new CrudStore<>() {
        @Override
        public Optional<Invoice> findById(String id) {
          return Optional.empty();
        }

        @Override
        public String save(Invoice entity) {
          return null;
        }

        @Override
        public List<Invoice> findAll() {
          return rows;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };

  private List<String> idsSortedBy(String field) {
    var pageable = new Pageable(0, 10, List.of(new Sort(field, Direction.ascending)));
    return store.find("", null, pageable).content().stream().map(Invoice::id).toList();
  }

  @Test
  void sortingByAMethodNameDoesNotRunTheMethod() {
    assertThat(idsSortedBy("archive")).containsExactly("a", "b", "c");
    assertThat(idsSortedBy("purge")).containsExactly("a", "b", "c");
    assertThat(rows).allSatisfy(row -> assertThat(row.archived + row.purged).isZero());
  }

  @Test
  void aGetterNameOrACapitalisedNameIsNotAProperty() {
    assertThat(idsSortedBy("getSalaryBand")).containsExactly("a", "b", "c");
    assertThat(idsSortedBy("SalaryBand")).containsExactly("a", "b", "c");
    assertThat(idsSortedBy("id")).containsExactly("a", "b", "c");
  }

  @Test
  void fieldsAndComputedPropertiesStillSort() {
    assertThat(idsSortedBy("amount")).containsExactly("c", "a", "b");
    assertThat(idsSortedBy("salaryBand")).containsExactly("b", "c", "a");
    assertThat(idsSortedBy("amountWithTax")).containsExactly("b", "a", "c");
  }

  public record Line(String id, int position) implements Identifiable {}

  @Test
  void aRecordSortsByItsComponents() {
    var lines = List.of(new Line("x", 2), new Line("y", 1));
    var lineStore =
        new CrudStore<Line>() {
          @Override
          public Optional<Line> findById(String id) {
            return Optional.empty();
          }

          @Override
          public String save(Line entity) {
            return null;
          }

          @Override
          public List<Line> findAll() {
            return lines;
          }

          @Override
          public void deleteAllById(List<String> selectedIds) {}
        };
    var pageable = new Pageable(0, 10, List.of(new Sort("position", Direction.ascending)));
    assertThat(lineStore.find("", null, pageable).content())
        .extracting(Line::id)
        .containsExactly("y", "x");
  }
}
