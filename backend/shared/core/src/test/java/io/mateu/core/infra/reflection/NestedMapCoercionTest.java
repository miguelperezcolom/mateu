package io.mateu.core.infra.reflection;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * A map inside a row record — a list of rows inside the form — must come back from the JSON state
 * as the map it was. It used to be dropped (an empty map / null), so a CRUD save of such a record,
 * even unchanged, wiped every row's map (EventConductor's forms console, Mateu 3.0.13).
 */
class NestedMapCoercionTest {

  public record Row(String id, Map<String, String> attributes, Map<String, Object> extra) {}

  public record Doc(String id, Map<String, String> top, List<Row> rows) {}

  /** The shape that lost it: a compact constructor copying the map, plus shorter constructors. */
  public record Entry(String id, String tag, Map<String, String> attributes, String src) {
    public Entry {
      attributes =
          attributes == null
              ? Map.of()
              : java.util.Collections.unmodifiableMap(new LinkedHashMap<>(attributes));
    }

    public Entry(String id, String tag) {
      this(id, tag, null, null);
    }
  }

  public record Page(String id, String name, List<Entry> entries) {
    public Page(String id) {
      this(id, null, List.of());
    }
  }

  @Test
  void aMapInsideARowWithSeveralConstructorsComesBack() {
    var row = new HashMap<String, Object>();
    row.put("id", "a");
    row.put("tag", "star-rating");
    row.put("attributes", Map.of("value", "4"));
    var data = new HashMap<String, Object>();
    data.put("id", "f");
    data.put("name", "F");
    data.put("entries", List.of(row));

    Page page = factory.newInstance(Page.class, data, null);

    assertThat(page.entries().get(0).tag()).isEqualTo("star-rating");
    assertThat(page.entries().get(0).attributes()).containsEntry("value", "4");
  }

  private final ReflectionInstanceFactory factory =
      new ReflectionInstanceFactory(new RecordStateCoercionTest.NoBeans());

  @Test
  void aMapInsideARowOfAListComesBack() {
    var data = new HashMap<String, Object>();
    data.put("id", "f");
    data.put("top", Map.of("k", "v"));
    data.put(
        "rows",
        List.of(
            Map.of(
                "id",
                "a",
                "attributes",
                Map.of("value", "4", "max", "5"),
                "extra",
                Map.of("n", 3, "nested", Map.of("x", "y"))),
            Map.of("id", "b", "attributes", Map.of())));

    Doc doc = factory.newInstance(Doc.class, data, null);

    assertThat(doc.top()).containsEntry("k", "v");
    assertThat(doc.rows()).hasSize(2);
    assertThat(doc.rows().get(0).attributes())
        .containsEntry("value", "4")
        .containsEntry("max", "5");
    assertThat(doc.rows().get(0).extra()).containsEntry("n", 3);
    assertThat((Map<String, Object>) doc.rows().get(0).extra().get("nested"))
        .containsEntry("x", "y");
    assertThat(doc.rows().get(1).attributes()).isEmpty();
  }
}
