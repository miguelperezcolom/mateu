package io.mateu.uidl.interfaces;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.data.Direction;
import io.mateu.uidl.data.FilterCriterion;
import io.mateu.uidl.data.FilterOperator;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.Sort;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** Equality, ranges and sorting of {@link CrudStore#find} compare numbers the same way. */
class CrudStoreNumericComparisonTest {

  record Line(String id, BigDecimal amount, Long number, Double ratio, Float weight)
      implements Identifiable {}

  static final long BIG = 9007199254740992L; // 2^53

  static final CrudStore<Line> STORE =
      new CrudStore<>() {
        final List<Line> rows =
            List.of(
                new Line("a", new BigDecimal("9.00"), BIG + 1, 0.1, 0.1f),
                new Line("b", new BigDecimal("9.0"), BIG, 0.30000000000000004, 2.5f),
                new Line("c", new BigDecimal("10"), -1L, Double.NaN, 3f));

        @Override
        public Optional<Line> findById(String id) {
          return rows.stream().filter(r -> r.id().equals(id)).findFirst();
        }

        @Override
        public String save(Line entity) {
          return entity.id();
        }

        @Override
        public List<Line> findAll() {
          return rows;
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };

  private static List<String> find(
      Line filters, FilterOperator operator, String field, Object... v) {
    var criteria =
        operator == null
            ? List.<FilterCriterion>of()
            : List.of(new FilterCriterion(field, operator, List.of(v)));
    return STORE.find(null, filters, criteria, new Pageable(0, 10, List.of())).content().stream()
        .map(Line::id)
        .toList();
  }

  private static List<String> where(String field, FilterOperator operator, Object... values) {
    return find(null, operator, field, values);
  }

  @Test
  void theScaleOfADecimalDoesNotChangeWhatMatches() {
    var nine = new BigDecimal("9");
    assertThat(find(new Line(null, nine, null, null, null), null, null)).containsExactly("a", "b");
    assertThat(where("amount", FilterOperator.between, nine, nine)).containsExactly("a", "b");
    assertThat(where("amount", FilterOperator.in, nine)).containsExactly("a", "b");
  }

  @Test
  void integersBeyondWhatADoubleHoldsStayApart() {
    assertThat(where("number", FilterOperator.lte, BIG)).containsExactly("b", "c");
    assertThat(where("number", FilterOperator.gte, BIG + 1)).containsExactly("a");
    assertThat(where("number", FilterOperator.in, BIG)).containsExactly("b");
    var sorted =
        STORE
            .find(
                null,
                null,
                List.of(),
                new Pageable(0, 10, List.of(new Sort("number", Direction.ascending))))
            .content();
    assertThat(sorted).extracting(Line::id).containsExactly("c", "b", "a");
  }

  @Test
  void numbersOfDifferentTypesCompareByValue() {
    assertThat(where("number", FilterOperator.in, BigInteger.valueOf(-1))).containsExactly("c");
    assertThat(where("number", FilterOperator.in, -1)).containsExactly("c");
    assertThat(where("number", FilterOperator.between, (double) BIG, new BigDecimal(BIG)))
        .containsExactly("b");
    assertThat(where("amount", FilterOperator.between, 9, 9.0)).containsExactly("a", "b");
    assertThat(where("weight", FilterOperator.in, 0.1)).containsExactly("a");
    assertThat(where("weight", FilterOperator.between, 0.1, 0.1)).containsExactly("a");
    assertThat(where("ratio", FilterOperator.in, new BigDecimal("0.10"))).containsExactly("a");
    // a double that is not 0.3 is not equal to it, and not a number is above every number
    assertThat(where("ratio", FilterOperator.lte, new BigDecimal("0.3"))).containsExactly("a");
    assertThat(where("ratio", FilterOperator.gte, 1)).containsExactly("c");
  }
}
