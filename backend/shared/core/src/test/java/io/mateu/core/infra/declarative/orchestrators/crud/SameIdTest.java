package io.mateu.core.infra.declarative.orchestrators.crud;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** An id is the same however it is written, once it is what its field is of. */
class SameIdTest {

  static class Numbered {
    public long id;
  }

  static class Named {
    public String id;
  }

  static class Unique {
    public UUID id;
  }

  @ParameterizedTest
  @CsvSource({
    "1,1,true",
    "01,1,true",
    "1.0,1,true",
    "1e0,1,true",
    "2,1,false",
    "x,1,false",
    "1e999999999,1,false",
    "1.5,1,false",
  })
  void aNumber(String one, long other, boolean same) {
    assertEquals(same, HeldObjects.isSameId(Numbered.class, one, other));
  }

  @ParameterizedTest
  @CsvSource({"a1,a1,true", "A1,a1,false", "01,1,false", "' a1',a1,false"})
  void aText(String one, String other, boolean same) {
    assertEquals(same, HeldObjects.isSameId(Named.class, one, other));
  }

  @ParameterizedTest
  @CsvSource({
    "a0000000-0000-4000-8000-000000000001,true", "A0000000-0000-4000-8000-000000000001,true",
    "a0000000-0000-4000-8000-000000000002,false", "none,false",
  })
  void aUniqueOne(String one, boolean same) {
    var stored = UUID.fromString("a0000000-0000-4000-8000-000000000001");
    assertEquals(same, HeldObjects.isSameId(Unique.class, one, stored));
  }
}
