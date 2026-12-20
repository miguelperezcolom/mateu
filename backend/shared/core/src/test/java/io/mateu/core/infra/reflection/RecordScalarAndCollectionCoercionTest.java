package io.mateu.core.infra.reflection;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.domain.ports.BeanProvider;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * A record is built from the browser's state through its canonical constructor, so one component
 * the state cannot be turned into fails the WHOLE record — the action answers "Something went
 * wrong" and nothing the user typed is kept.
 *
 * <p>That happened for a time ({@code LocalTime}, what a time picker sends as {@code "09:30"}), a
 * {@code UUID}, a {@code short}/{@code byte}, an array of numbers or of enum constants, and for an
 * enum select the user CLEARED (it sends {@code ""}). And the collections that did not fail were
 * filled with whatever JSON brought: a {@code List<Long>} of {@code Integer}s, a {@code Set<Level>}
 * or {@code List<LocalDate>} of strings — a {@code ClassCastException} in the first line of
 * application code that reads an element.
 */
class RecordScalarAndCollectionCoercionTest {

  enum Level {
    LOW,
    HIGH
  }

  public record Shift(
      UUID id,
      LocalTime opensAt,
      short floor,
      Byte mask,
      Level level,
      Optional<Level> fallback,
      List<Long> staffIds,
      Set<Long> channels,
      List<BigDecimal> rates,
      List<LocalDate> days,
      Set<Level> levels,
      List<Level> order,
      Long[] codes,
      int[] counts,
      Level[] path,
      List<String> notes) {}

  static class NoBeans implements BeanProvider {
    @Override
    public <T> T getBean(Class<T> clazz) {
      return null;
    }

    @Override
    public <T> Collection<T> getBeans(Class<T> clazz) {
      return List.of();
    }
  }

  private final ReflectionInstanceFactory factory = new ReflectionInstanceFactory(new NoBeans());

  private Shift shift(String component, Object value) {
    var data = new HashMap<String, Object>();
    data.put(component, value);
    return factory.newInstance(Shift.class, data, null);
  }

  @Test
  void scalarsAreParsedFromWhatTheirWidgetsSend() {
    var id = UUID.randomUUID();
    assertThat(shift("id", id.toString()).id()).isEqualTo(id);
    assertThat(shift("opensAt", "09:30").opensAt()).isEqualTo(LocalTime.of(9, 30));
    assertThat(shift("floor", 5).floor()).isEqualTo((short) 5);
    assertThat(shift("mask", 7).mask()).isEqualTo((byte) 7);
    assertThat(shift("level", "HIGH").level()).isEqualTo(Level.HIGH);
    assertThat(shift("fallback", "LOW").fallback()).contains(Level.LOW);
  }

  @Test
  void aClearedControlIsAnAbsenceNotAFailure() {
    assertThat(shift("level", "").level()).isNull();
    assertThat(shift("fallback", "").fallback()).isEmpty();
    assertThat(shift("opensAt", "").opensAt()).isNull();
    assertThat(shift("id", " ").id()).isNull();
    assertThat(shift("floor", "").floor()).isZero();
    assertThat(shift("floor", null).floor()).isZero();
  }

  @Test
  void collectionsHoldTheElementTypeTheyDeclare() {
    assertThat(shift("staffIds", List.of(1, 2, "3")).staffIds()).containsExactly(1L, 2L, 3L);
    long total = 0;
    for (Long id : shift("staffIds", List.of(1, 2)).staffIds()) { // threw ClassCastException
      total += id;
    }
    assertThat(total).isEqualTo(3);
    assertThat(shift("channels", List.of(1, 2, 1)).channels()).containsExactly(1L, 2L);
    assertThat(shift("rates", List.of(1, 2.5)).rates())
        .containsExactly(new BigDecimal("1"), new BigDecimal("2.5"));
    assertThat(shift("days", List.of("2026-01-02")).days())
        .containsExactly(LocalDate.of(2026, 1, 2));
    assertThat(shift("levels", List.of("HIGH", "LOW")).levels())
        .containsExactly(Level.HIGH, Level.LOW);
    assertThat(shift("order", List.of("HIGH", "GONE", "LOW")).order())
        .as("a constant that no longer exists is dropped, as in a class's field")
        .containsExactly(Level.HIGH, Level.LOW);
    assertThat(shift("notes", List.of("a", "")).notes()).containsExactly("a", "");
  }

  @Test
  void blanksAndNullsAmongTheElementsAreNotValues() {
    assertThat(shift("staffIds", java.util.Arrays.asList(1, " ", "", 2)).staffIds())
        .containsExactly(1L, 2L);
    assertThat(shift("levels", java.util.Arrays.asList("HIGH", "")).levels())
        .containsExactly(Level.HIGH);
    assertThat(shift("days", java.util.Arrays.asList("2026-01-02", " ")).days())
        .containsExactly(LocalDate.of(2026, 1, 2));
  }

  @Test
  void valuesAlreadyOfTheRightTypeAreKept() {
    assertThat(shift("level", Level.HIGH).level()).isEqualTo(Level.HIGH);
    assertThat(shift("levels", Set.of(Level.LOW)).levels()).containsExactly(Level.LOW);
    assertThat(shift("staffIds", List.of(5L)).staffIds()).containsExactly(5L);
    assertThat(shift("opensAt", LocalTime.NOON).opensAt()).isEqualTo(LocalTime.NOON);
    assertThat(shift("floor", (short) 3).floor()).isEqualTo((short) 3);
    assertThat(shift("floor", "7").floor()).isEqualTo((short) 7);
    assertThat(shift("mask", "9").mask()).isEqualTo((byte) 9);
    assertThat(shift("mask", "").mask()).isNull();
    assertThat(shift("counts", List.of(4)).counts()).containsExactly(4);
    assertThat(shift("level", java.util.Map.of("value", "LOW", "label", "Low")).level())
        .isEqualTo(Level.LOW);
  }

  @Test
  void aConstantThatDoesNotExistStillFailsAScalarComponent() {
    // a single select has no "the rest of the selection" to keep: the request is refused
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> shift("level", "GONE"))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void arraysHoldTheirComponentType() {
    assertThat(shift("codes", List.of(1, 2)).codes()).containsExactly(1L, 2L);
    assertThat(shift("counts", List.of(1, "2")).counts()).containsExactly(1, 2);
    assertThat(shift("path", List.of("LOW", "HIGH")).path()).containsExactly(Level.LOW, Level.HIGH);
  }
}
