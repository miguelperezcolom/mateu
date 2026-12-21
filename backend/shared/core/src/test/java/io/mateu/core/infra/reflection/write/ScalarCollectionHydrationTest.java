package io.mateu.core.infra.reflection.write;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * A field holding several plain values gets them as the type it declares.
 *
 * <p>The browser sends a JSON list, whatever the field is: numbers arrive as {@code Integer} (or
 * {@code Double}), dates and UUIDs as strings. Only {@code List<Integer>}, {@code List<Double>},
 * enums and {@code @Lookup} ids were converted. Everything else was either poured in as it came — a
 * {@code List<Long>} holding {@code Integer}s, a {@code List<LocalDate>} holding strings, which
 * compile, hydrate, and throw {@code ClassCastException} in the first line of application code that
 * reads an element — or not written at all: a {@code Set} of anything but enums (the shape the docs
 * name for a multiple {@code @FileUpload}) kept the value it had, so the user's change was lost
 * without a word, and a {@code List<UUID>} came back empty.
 */
class ScalarCollectionHydrationTest {

  static class Form {
    List<Long> ids = new ArrayList<>();
    List<BigDecimal> prices = new ArrayList<>();
    List<LocalDate> days = new ArrayList<>();
    List<UUID> contracts = new ArrayList<>();
    List<Integer> counts = new ArrayList<>();
    List<String> names = new ArrayList<>();
    Set<String> attachments = new HashSet<>(Set.of("old"));
    Set<Long> channels = new HashSet<>(Set.of(99L));
    long[] codes = {99L};
    Long[] boxedCodes = {99L};
  }

  private static Form hydrated(String field, Object value) {
    return Hydrater.hydrate(new Form(), Map.of(field, value), null, null);
  }

  @Test
  void aListOfLongsHoldsLongs() {
    var form = hydrated("ids", List.of(1, 2, 3_000_000_000L, "4"));
    assertThat(form.ids).containsExactly(1L, 2L, 3_000_000_000L, 4L);
    long total = 0;
    for (Long id : form.ids) { // the line that threw ClassCastException
      total += id;
    }
    assertThat(total).isEqualTo(3_000_000_007L);
  }

  @Test
  void aListOfBigDecimalsHoldsBigDecimals() {
    assertThat(hydrated("prices", List.of(1, 2.5, "3.75")).prices)
        .containsExactly(new BigDecimal("1"), new BigDecimal("2.5"), new BigDecimal("3.75"));
  }

  @Test
  void aListOfDatesHoldsDates() {
    assertThat(hydrated("days", List.of("2026-01-02", "2026-12-31")).days)
        .containsExactly(LocalDate.of(2026, 1, 2), LocalDate.of(2026, 12, 31));
  }

  @Test
  void aListOfUuidsIsNotEmptied() {
    var id = UUID.fromString("123e4567-e89b-12d3-a456-426614174000");
    assertThat(hydrated("contracts", List.of(id.toString())).contracts).containsExactly(id);
  }

  @Test
  void aListOfIntegersHoldsIntegersWhateverTheJsonNumber() {
    assertThat(hydrated("counts", List.of(1, "2", 3.0)).counts).containsExactly(1, 2, 3);
  }

  @Test
  void aListOfStringsKeepsItsBlanks() {
    assertThat(hydrated("names", List.of("a", "", "b")).names).containsExactly("a", "", "b");
  }

  @Test
  void aSetOfStringsIsWritten() {
    var form = hydrated("attachments", List.of("mateu-file:a", "mateu-file:b", "mateu-file:a"));
    assertThat(form.attachments).containsExactly("mateu-file:a", "mateu-file:b");
    assertThat(form.attachments).isInstanceOf(LinkedHashSet.class);
  }

  @Test
  void aSetOfLongsIsWritten() {
    assertThat(hydrated("channels", List.of(1, 2)).channels).containsExactly(1L, 2L);
  }

  @Test
  void anEmptiedSetIsEmptied() {
    assertThat(hydrated("attachments", List.of()).attachments).isEmpty();
  }

  @Test
  void nullsAndBlanksAmongNumbersAreNotValues() {
    assertThat(hydrated("ids", java.util.Arrays.asList(1, null, " ", 2)).ids)
        .containsExactly(1L, 2L);
    assertThat(hydrated("names", java.util.Arrays.asList("a", null, 7)).names)
        .containsExactly("a", "7");
  }

  @Test
  void anElementThatCannotBeReadKeepsTheFieldAsItWas() {
    // hydration never half-writes a collection: the field keeps its value (and it is logged)
    assertThat(hydrated("channels", List.of(1, "not-a-number")).channels).containsExactly(99L);
  }

  @Test
  void arraysOfLongsAreWritten() {
    assertThat(hydrated("codes", List.of(1, 2)).codes).containsExactly(1L, 2L);
    assertThat(hydrated("boxedCodes", List.of(1, 2)).boxedCodes).containsExactly(1L, 2L);
  }
}
