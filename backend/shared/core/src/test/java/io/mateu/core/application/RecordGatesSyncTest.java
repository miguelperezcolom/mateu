package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentSkipListMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * The Java half of {@code conformance/lists-in-tabs/record-gates.json}: a button on a crud's record
 * is enabled by the stored record, never by what the request says of it.
 */
class RecordGatesSyncTest {

  static final String OPEN = "state.status == 'open'";
  static final String NOTED = "state.note == 'ok'";
  static final String FIRST_OPEN = "selection[0].status == 'open'";
  static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();
  static final JsonNode SPEC = spec();
  static final List<String> RAN = new CopyOnWriteArrayList<>();
  static final Map<String, Rec> STORED = new ConcurrentSkipListMap<>();

  public static class Part {
    public String text = "";

    @Button(enabledWhen = OPEN, disabledReason = "closed")
    public void settle() {
      RAN.add("settle");
    }

    @Button(enabledWhen = NOTED, disabledReason = "closed")
    public void check() {
      RAN.add("check");
    }
  }

  public static class Rec implements Identifiable {
    public String id = "";
    @ReadOnly public String status = "closed";
    public String note = "";
    public Part part = new Part();

    @Override
    public String id() {
      return id;
    }

    @ViewToolbarButton(enabledWhen = OPEN, disabledReason = "closed")
    public void pay() {
      RAN.add("pay");
    }

    @ViewToolbarButton(enabledWhen = NOTED, disabledReason = "closed")
    public void refund() {
      RAN.add("refund");
    }

    @ViewToolbarButton
    public void touch() {
      RAN.add("touch");
    }
  }

  @UI("/gates/records")
  public static class Records extends AutoCrud<Rec> {
    @ListToolbarButton(enabledWhen = FIRST_OPEN, disabledReason = "closed")
    public void bulk() {
      RAN.add("bulk");
    }

    @Override
    public CrudStore<Rec> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Rec> findById(String id) {
          return Optional.ofNullable(STORED.get(id));
        }

        @Override
        public List<Rec> findAll() {
          return List.copyOf(STORED.values());
        }

        @Override
        public String save(Rec entity) {
          return entity.id;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  @BeforeEach
  void clear() {
    RAN.clear();
    STORED.clear();
    store("1", "closed", "");
    store("2", "open", "ok");
  }

  private static void store(String id, String status, String note) {
    var rec = new Rec();
    rec.id = id;
    rec.status = status;
    rec.note = note;
    STORED.put(id, rec);
  }

  static Stream<Arguments> cases() {
    return StreamSupport.stream(SPEC.path("cases").spliterator(), false)
        .map(c -> Arguments.of(c.path("name").asText(), c));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("cases")
  void aRecordsButtonIsEnabledByTheStoredRecord(String name, JsonNode c) {
    assertThat(SPEC.path("enabledWhen"))
        .extracting(JsonNode::asText)
        .containsExactly(OPEN, NOTED, FIRST_OPEN);
    var id = c.path("id").asText();
    var row = JSON.createObjectNode().put("id", id);
    row.setAll((ObjectNode) c.path("request"));
    var button = c.path("button").asText();
    var mateu = TestMateu.withUis(Records.class);
    var answer =
        switch (c.path("on").asText()) {
          case "view" ->
              run(
                  mateu,
                  "/gates/records/" + id,
                  Records.class.getName(),
                  "action-on-view-" + button,
                  row.put("_componentRoute", "/gates/records"));
          case "rows" -> {
            var state = JSON.createObjectNode().put("_componentRoute", "/gates/records");
            state.putArray("crud_selected_items").add(row);
            yield run(
                mateu, "/gates/records", Records.class.getName(), "action-on-row-" + button, state);
          }
          default -> {
            // the form is a page of its own, opened when the record was as the request says
            var now = STORED.get(id);
            store(id, row.path("status").asText(), row.path("note").asText());
            var route = "/gates/records/" + id + "/edit";
            var form =
                run(mateu, route, Records.class.getName(), "", JSON.createObjectNode())
                    .path("fragments")
                    .path(0);
            STORED.put(id, now);
            // what a browser holds: what the page was drawn with, and its state over it
            var state = JSON.createObjectNode();
            for (var part :
                List.of(form.path("component").path("initialData"), form.path("state"))) {
              if (part instanceof ObjectNode values) {
                state.setAll(values);
              }
            }
            assertThat(state.path("_recordId").asText()).isEqualTo(id);
            yield run(
                mateu,
                route,
                form.path("component").path("serverSideType").asText(),
                "nested-form-action-part-" + button,
                state);
          }
        };
    var said = answer.path("messages").path(0).path("text").asText();
    var then = c.path("then").asText();
    if (then.equals("runs")) {
      assertThat(RAN).as(said).containsExactly(button);
    } else {
      assertThat(said).isEqualTo(SPEC.path(then).asText());
      assertThat(RAN).isEmpty();
    }
  }

  @SuppressWarnings("unchecked")
  private static JsonNode run(
      TestMateu mateu, String route, String type, String action, ObjectNode state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("/gates/records")
                .serverSideType(type)
                .actionId(action)
                .initiatorComponentId("t")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(Map.of())
                .build()));
  }

  private static JsonNode spec() {
    var dir = Path.of("").toAbsolutePath();
    while (!dir.resolve("conformance/lists-in-tabs").toFile().isDirectory()) {
      dir = dir.getParent();
    }
    try {
      return JSON.readTree(dir.resolve("conformance/lists-in-tabs/record-gates.json").toFile());
    } catch (IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }
}
