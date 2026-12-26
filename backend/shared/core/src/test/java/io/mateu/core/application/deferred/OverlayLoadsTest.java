package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.GridColumn;
import io.mateu.uidl.data.Load;
import io.mateu.uidl.data.LoadedPart;
import io.mateu.uidl.data.RestDataSource;
import io.mateu.uidl.data.ServerSideComponent;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * A dialog an action opens is not in the page when it is drawn again: its loads stay, so that the
 * browser shows they are not available and does not save. A form's grid field has none at all.
 */
class OverlayLoadsTest {

  private static Load fills(String... keys) {
    return Load.builder()
        .source(RestDataSource.builder().url("/filled").proxy(true).build())
        .into(List.of(keys))
        .build();
  }

  /** What the dialog asks for: a role locks one of the fields its part would fill. */
  public static class Asked {
    @ReadOnlyUnless(roles = "editor")
    public String name = "stored";

    public String notes = "stored notes";
  }

  @UI("/opens-a-dialog")
  public static class Opener implements ComponentTreeSupplier {
    @Button
    public Dialog open() {
      return Dialog.builder()
          .id("ask")
          .headerTitle("Ask")
          .content(
              ServerSideComponent.builder()
                  .id("asked")
                  .serverSideType(Asked.class.getName())
                  .route("")
                  .children(
                      List.of(
                          new LoadedPart(
                              "person",
                              FormField.builder()
                                  .id("notes")
                                  .dataType(FieldDataType.string)
                                  .build(),
                              fills("name", "notes"))))
                  .actions(List.of())
                  .triggers(List.of())
                  .rules(List.of())
                  .validations(List.of())
                  .build())
          .build();
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      return FormField.builder()
          .id("lines")
          .dataType(FieldDataType.array)
          .columns(
              List.of(
                  GridColumn.builder().id("product").label("Product").build(),
                  GridColumn.builder().id("stock").label("Stock").load(fills("stock")).build(),
                  new io.mateu.uidl.data.GridGroupColumn(
                      "prices",
                      "Prices",
                      "",
                      "",
                      List.of(
                          GridColumn.builder().id("net").label("Net").load(fills("net")).build()))))
          .build();
    }
  }

  private static final ObjectMapper JSON = new ObjectMapper();
  private TestMateu mateu;

  @BeforeEach
  void boot() {
    mateu = TestMateu.withUis(Opener.class).renderer(TestMateu.LOADS_LATER);
  }

  @AfterEach
  void close() {
    mateu.close();
  }

  private String run(String action, Map<String, Object> parameters, String... roles) {
    return JSON.valueToTree(
            mateu.run(
                RunActionRqDto.builder()
                    .route("/opens-a-dialog")
                    .consumedRoute("")
                    .serverSideType(Opener.class.getName())
                    .actionId(action)
                    .componentState(Map.of())
                    .parameters(parameters)
                    .build(),
                roles.length == 0 ? Map.of() : TestIdentities.headersWithRoles(roles)))
        .toString();
  }

  @Test
  void aDialogKeepsItsLoadForEverybodyAndTheServerRefusesIt() {
    Map<String, Object> part = Map.of("_sourceKind", "part", "_sourceId", "person");
    for (var roles : List.of(new String[0], new String[] {"editor"})) {
      assertThat(run("open", Map.of(), roles)).contains("\"id\":\"person\"").contains("/filled");
      assertThat(run("__restfetch__", part, roles)).contains("\"message\":\"Not available.\"");
    }
  }

  @Test
  void aRendererThatDoesNotLoadLaterGetsANoticeInsteadOfTheDialogsForm() {
    mateu.renderer(null);
    assertThat(run("open", Map.of(), "editor"))
        .contains("This part isn't available in this version of the app yet.")
        .doesNotContain("/filled", "\"load\":{", "\"fieldId\":\"notes\"");
  }

  @Test
  void aColumnOfAGridFieldIsDrawnWithoutItsLoad() {
    assertThat(run("", Map.of()))
        .contains("\"id\":\"stock\"", "\"id\":\"net\"")
        .doesNotContain("/filled");
  }
}
