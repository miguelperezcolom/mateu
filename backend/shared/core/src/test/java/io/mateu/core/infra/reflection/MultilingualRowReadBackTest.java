package io.mateu.core.infra.reflection;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.annotations.Multilingual;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * A listing cell carries ONE text of a multilingual value (DataMapper); a selected row read back
 * into the row record must not fail on it (it threw "argument type mismatch" and the listing's
 * toolbar action answered "Something went wrong").
 */
class MultilingualRowReadBackTest {

  private final ReflectionInstanceFactory factory =
      new ReflectionInstanceFactory(new RecordStateCoercionTest.NoBeans());

  record Row(String id, @Multilingual(languages = {"es", "en"}) Map<String, String> description) {}

  @Test
  void aCellTextComesBackAsTheTextOfTheMainLanguage() throws Exception {
    var con = Row.class.getDeclaredConstructors()[0];
    var params =
        ConstructorResolver.buildConstructorParams(
            con, Map.of("id", "1", "description", "Mesa"), factory, null);
    assertThat(params[0]).isEqualTo("1");
    assertThat(params[1]).isEqualTo(Map.of("es", "Mesa"));
  }

  @Test
  void aMapStaysAMap() throws Exception {
    var con = Row.class.getDeclaredConstructors()[0];
    var params =
        ConstructorResolver.buildConstructorParams(
            con,
            Map.of("id", "1", "description", Map.of("es", "Mesa", "en", "Table")),
            factory,
            null);
    assertThat(params[1]).isEqualTo(Map.of("es", "Mesa", "en", "Table"));
  }
}
