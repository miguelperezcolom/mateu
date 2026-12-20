package io.mateu.core.infra.reflection.write;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalTime;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * What the user picks or types reaches the field, for the types a form draws an editor for.
 *
 * <p>An {@code Optional<X>} field is a field of type X: X's widget, X's value on the wire, wrapped
 * again on the way back. The way back only knew the conversions of the plain writer, which has no
 * enum, time or UUID in it (the reader does them for a plain field before the writer is reached):
 * an {@code Optional<Level>} select, an {@code Optional<LocalTime>} time picker and an {@code
 * Optional<UUID>} threw inside hydration, which swallows, and the field kept what it had. So did a
 * {@code short} or {@code byte} field, for which neither side had a conversion.
 */
class OptionalAndSmallNumberHydrationTest {

  enum Level {
    LOW,
    HIGH
  }

  static class Form {
    Optional<Level> level = Optional.empty();
    Optional<LocalTime> opensAt = Optional.empty();
    Optional<UUID> contract = Optional.empty();
    Optional<Long> points = Optional.empty();
    short floor = 1;
    Short floors = 1;
    byte flags = 1;
    Byte mask = 1;
  }

  private static Form hydrated(String field, Object value) {
    var state = new HashMap<String, Object>();
    state.put(field, value);
    return Hydrater.hydrate(new Form(), state, null, null);
  }

  @Test
  void anOptionalEnumTakesThePickedConstant() {
    assertThat(hydrated("level", "HIGH").level).contains(Level.HIGH);
  }

  @Test
  void anOptionalTimeTakesTheTime() {
    assertThat(hydrated("opensAt", "09:30").opensAt).contains(LocalTime.of(9, 30));
  }

  @Test
  void anOptionalUuidTakesTheUuid() {
    var id = UUID.randomUUID();
    assertThat(hydrated("contract", id.toString()).contract).contains(id);
  }

  @Test
  void anOptionalNumberStillWorksAndClears() {
    assertThat(hydrated("points", 7).points).contains(7L);
    assertThat(hydrated("points", "").points).isEmpty();
    assertThat(hydrated("level", null).level).isEmpty();
  }

  @Test
  void anOptionalKeepsWhatItHeldWhenTheValueIsNotOne() {
    assertThat(hydrated("level", "GONE").level).isEmpty();
    assertThat(hydrated("level", Optional.of(Level.LOW)).level).contains(Level.LOW);
    assertThat(hydrated("level", Level.HIGH).level).contains(Level.HIGH);
  }

  @Test
  void shortsAndBytesFromText() {
    assertThat(hydrated("floor", "5").floor).isEqualTo((short) 5);
    assertThat(hydrated("flags", "7").flags).isEqualTo((byte) 7);
    assertThat(hydrated("mask", " 8 ").mask).isEqualTo((byte) 8);
    assertThat(hydrated("floors", "").floors).isNull();
    assertThat(hydrated("flags", "").flags).isZero();
  }

  @Test
  void shortsAndBytesAreWritten() {
    assertThat(hydrated("floor", 5).floor).isEqualTo((short) 5);
    assertThat(hydrated("floors", "6").floors).isEqualTo((short) 6);
    assertThat(hydrated("flags", 7).flags).isEqualTo((byte) 7);
    assertThat(hydrated("mask", 8).mask).isEqualTo((byte) 8);
    assertThat(hydrated("floor", null).floor).isZero();
    assertThat(hydrated("floors", Map.of()).floors).isEqualTo((short) 1); // not a number: kept
  }
}
