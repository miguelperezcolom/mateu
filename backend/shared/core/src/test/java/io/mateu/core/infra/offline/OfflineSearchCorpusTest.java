package io.mateu.core.infra.offline;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.core.util.DefaultIndenter;
import com.fasterxml.jackson.core.util.DefaultPrettyPrinter;
import com.fasterxml.jackson.core.util.Separators;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.uidl.data.Direction;
import io.mateu.uidl.data.FilterCriterion;
import io.mateu.uidl.data.FilterOperator;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.Sort;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.SearchableText;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * The Java reference of {@code conformance/client/offline-search.json}: every case's records run
 * through {@link CrudStore#find}'s DEFAULT (the in-memory search every AutoCrud uses), so the
 * device's offline search (libs/mateu {@code offlineSearch.ts}, later .NET/Python) is held to what
 * the server answers online. The inputs are curated in the file; {@code expected} is Java's.
 *
 * <pre>
 * mvn -pl shared/core test -Dtest=OfflineSearchCorpusTest -Doffline.corpus.write=true
 * </pre>
 */
class OfflineSearchCorpusTest {

  static final Path CORPUS = Path.of("../../../conformance/client/offline-search.json");
  static final ObjectMapper OM = new ObjectMapper();

  /** The one enum of the corpus, in declaration order. */
  public enum CorpusStatus {
    OPEN,
    REOPENED,
    CLOSED
  }

  /** Every field a case may declare; a case's {@code fields} say which it uses. */
  public static class CorpusRow implements Identifiable, SearchableText {
    String id;
    String title;
    String customer;
    Integer priority;
    Double cost;
    CorpusStatus status;
    LocalDate due;
    Boolean urgent;
    boolean done;
    int visits;
    transient List<String> searchable = List.of();

    public CorpusRow() {}

    @Override
    public String id() {
      return id;
    }

    /**
     * The space-joined values of the case's searchable fields, as Java prints them; nulls left out.
     */
    @Override
    public String searchableText() {
      var out = new StringBuilder();
      for (var name : searchable) {
        var value = read(this, name);
        if (value != null) {
          out.append(value).append(' ');
        }
      }
      return out.toString();
    }
  }

  static final Set<String> TYPES =
      Set.of(
          "string",
          "integer",
          "number",
          "enum",
          "date",
          "boolean",
          "booleanPrimitive",
          "integerPrimitive");

  @Test
  void everyCaseAnswersWhatCrudStoreFindAnswers() throws Exception {
    var root = (ObjectNode) OM.readTree(Files.readString(CORPUS));
    var write = Boolean.getBoolean("offline.corpus.write");
    var failures = new ArrayList<String>();
    for (var c : root.get("cases")) {
      var expected = run(c);
      if (write) {
        ((ObjectNode) c).set("expected", expected);
      } else if (!expected.equals(c.get("expected"))) {
        failures.add(c.get("name").asText() + ": Java answers " + expected);
      }
    }
    if (write) {
      var printer =
          new DefaultPrettyPrinter()
              .withSeparators(
                  Separators.createDefaultInstance()
                      .withObjectFieldValueSpacing(Separators.Spacing.AFTER))
              .withArrayIndenter(DefaultIndenter.SYSTEM_LINEFEED_INSTANCE);
      Files.writeString(CORPUS, OM.writer(printer).writeValueAsString(root) + "\n");
    }
    assertThat(failures).isEmpty();
    assertThat(root.get("cases").size()).isGreaterThanOrEqualTo(25);
  }

  static JsonNode run(JsonNode c) throws Exception {
    var fields = c.get("fields");
    fields
        .fieldNames()
        .forEachRemaining(name -> assertThat(TYPES).contains(fields.get(name).asText()));
    if (c.has("enums") && c.get("enums").has("status")) {
      var declared = new ArrayList<String>();
      c.get("enums").get("status").forEach(v -> declared.add(v.asText()));
      assertThat(declared).containsExactly("OPEN", "REOPENED", "CLOSED");
    }
    var searchable = new ArrayList<String>();
    if (c.has("searchable")) {
      c.get("searchable").forEach(v -> searchable.add(v.asText()));
    } else {
      fields
          .fieldNames()
          .forEachRemaining(
              name -> {
                if (!fields.get(name).asText().startsWith("boolean")) {
                  searchable.add(name);
                }
              });
    }
    var records = new ArrayList<CorpusRow>();
    for (var node : c.get("records")) {
      var row = rowOf(node, fields);
      row.searchable = searchable;
      records.add(row);
    }
    CorpusRow filters = null;
    if (c.has("filters") && !c.get("filters").isNull()) {
      filters = rowOf(c.get("filters"), fields);
    }
    var criteria = new ArrayList<FilterCriterion>();
    if (c.has("criteria")) {
      for (var node : c.get("criteria")) {
        var field = node.get("field").asText();
        var values = new ArrayList<Object>();
        for (var v : node.get("values")) {
          values.add(valueOf(v, fields.path(field).asText()));
        }
        criteria.add(
            new FilterCriterion(
                field, FilterOperator.valueOf(node.get("operator").asText()), values));
      }
    }
    var sort = new ArrayList<Sort>();
    if (c.has("sort")) {
      for (var node : c.get("sort")) {
        sort.add(
            new Sort(
                node.get("field").asText(), Direction.valueOf(node.get("direction").asText())));
      }
    }
    var pageable = new Pageable(c.path("page").asInt(0), c.path("size").asInt(0), sort);
    CrudStore<CorpusRow> store =
        new CrudStore<>() {
          @Override
          public Optional<CorpusRow> findById(String id) {
            return records.stream().filter(r -> r.id.equals(id)).findFirst();
          }

          @Override
          public String save(CorpusRow entity) {
            return entity.id;
          }

          @Override
          public List<CorpusRow> findAll() {
            return records;
          }

          @Override
          public void deleteAllById(List<String> ids) {}
        };
    var page =
        store.find(
            c.hasNonNull("searchText") ? c.get("searchText").asText() : null,
            filters,
            criteria,
            pageable);
    var expected = OM.createObjectNode();
    var keys = expected.putArray("keys");
    page.content().forEach(r -> keys.add(r.id));
    expected.put("total", (int) page.totalElements());
    return expected;
  }

  static CorpusRow rowOf(JsonNode node, JsonNode fields) throws Exception {
    var row = new CorpusRow();
    var it = node.fields();
    while (it.hasNext()) {
      var entry = it.next();
      var name = entry.getKey();
      var type = "id".equals(name) ? "string" : fields.path(name).asText("string");
      var value = valueOf(entry.getValue(), type);
      if (value == null && (type.endsWith("Primitive"))) {
        continue;
      }
      Field field = CorpusRow.class.getDeclaredField(name);
      field.setAccessible(true);
      field.set(row, value);
    }
    return row;
  }

  static Object valueOf(JsonNode v, String type) {
    if (v == null || v.isNull()) {
      return null;
    }
    return switch (type) {
      case "integer", "integerPrimitive" -> v.asInt();
      case "number" -> v.asDouble();
      case "enum" -> CorpusStatus.valueOf(v.asText());
      // a date FILTER is not a basic value in Java and is ignored; criteria compare dates
      case "date" -> LocalDate.parse(v.asText());
      case "boolean", "booleanPrimitive" -> v.asBoolean();
      default -> v.asText();
    };
  }

  static Object read(Object target, String name) {
    try {
      var field = CorpusRow.class.getDeclaredField(name);
      field.setAccessible(true);
      return field.get(target);
    } catch (ReflectiveOperationException e) {
      return null;
    }
  }
}
