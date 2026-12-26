package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.ActionDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** A row edited in place while a column of it still loads: what was not there yet is not stored. */
class InlineRowLoadsTest {

  static final List<Line> SAVED = new ArrayList<>();

  public record Line(
      String id,
      String notes,
      @Load(url = "/names/${row.id}", proxy = true, valuePath = "name") String name,
      @ReadOnly @Load(url = "/cities/${row.id}", proxy = true, valuePath = "name") String city)
      implements Identifiable {}

  @UI("/lines")
  @InlineEditing
  public static class Lines extends AutoCrud<Line> {
    @Override
    public CrudStore<Line> store() {
      return new CrudStore<>() {
        private final Line only = new Line("L-1", "stored", "stored name", "stored city");

        @Override
        public Optional<Line> findById(String id) {
          return Optional.of(only);
        }

        @Override
        public String save(Line line) {
          SAVED.add(line);
          return line.id();
        }

        @Override
        public List<Line> findAll() {
          return List.of(only);
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  /** The browser sends only what the list says it has. */
  @Test
  void aListWithAColumnTheServerLoadsHasTheActionThatAsksForIt() {
    try (var mateu = TestMateu.withUis(Lines.class).renderer(TestMateu.LOADS_LATER)) {
      var list =
          mateu.run(
              RunActionRqDto.builder()
                  .route("/lines")
                  .consumedRoute("/lines")
                  .serverSideType(Lines.class.getName())
                  .actionId("")
                  .componentState(Map.of())
                  .build());
      var component = (ServerSideComponentDto) list.fragments().get(0).component();
      assertThat(component.actions()).extracting(ActionDto::id).containsOnlyOnce("__restfetch__");
    }
  }

  /** {@code names}: whether the request says which cell was edited, as newer renderers do. */
  @ParameterizedTest
  @CsvSource({"true,true", "true,false", "false,true", "false,false"})
  void theStoredValueOfAColumnThatLoadsStays(boolean names, boolean loadsLater) {
    SAVED.clear();
    var row = new HashMap<String, Object>();
    row.put("id", "L-1");
    row.put("notes", "typed");
    row.put("name", null);
    row.put("city", null);
    var parameters = new HashMap<String, Object>(Map.of("_editedRow", row));
    if (names) {
      parameters.put("_editedField", "notes");
    }
    try (var mateu =
        TestMateu.withUis(Lines.class).renderer(loadsLater ? TestMateu.LOADS_LATER : null)) {
      mateu.run(
          RunActionRqDto.builder()
              .route("/lines")
              .consumedRoute("/lines")
              .serverSideType(Lines.class.getName())
              .actionId("update-row")
              .componentState(Map.of())
              .parameters(parameters)
              .build());
    }
    assertThat(SAVED).containsExactly(new Line("L-1", "typed", "stored name", "stored city"));
  }
}
