package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.CodeDto;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.Code;
import io.mateu.uidl.data.CodeNote;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.Test;

/** A piece of code travels as it is written, and a line of it can run an action. */
class CodeComponentSyncTest {

  static final String SOURCE = "if (a) {\n\tb = \"${state.x} <b>\";\n}\n";

  @UI("/code")
  public static class Page {
    Callable<?> file =
        () ->
            Code.builder()
                .id("file")
                .code(SOURCE)
                .before("")
                .fileName("A.java")
                .lineActionId("comment")
                .build();

    Callable<?> bare = () -> Code.builder().code(null).build();

    @Action
    Object comment(HttpRequest httpRequest) {
      return this;
    }
  }

  @UI("/review")
  public static class Review implements ComponentTreeSupplier {
    public String comment = "";
    public String said = "";

    @Override
    public Component component(HttpRequest httpRequest) {
      return Code.builder()
          .code("a")
          .before("b")
          .sideBySide(true)
          .notes(
              List.of(
                  CodeNote.builder()
                      .line(1)
                      .content(
                          VerticalLayout.builder()
                              .content(
                                  List.of(
                                      FormField.builder()
                                          .id("comment")
                                          .dataType(FieldDataType.string)
                                          .build(),
                                      new Button("Say", "say"),
                                      new Text(said)))
                              .build())
                      .build()))
          .build();
    }

    @Action
    Object say() {
      said = "Said: " + comment;
      return this;
    }
  }

  @Test
  void aNoteHoldsAFormWhoseFieldAndActionAreThePages() {
    var mateu = TestMateu.withUis(Review.class);
    var code =
        FieldKindsSyncTest.collect(
                mateu.sync("/review").fragments().get(0).component(), CodeDto.class)
            .get(0);
    assertThat(code.sideBySide()).isTrue();
    assertThat(code.notes()).hasSize(1);
    assertThat(code.notes().get(0).endLine()).isNull();
    assertThat(FieldKindsSyncTest.collect(code.notes().get(0).content(), FormFieldDto.class))
        .extracting(FormFieldDto::fieldId)
        .containsExactly("comment");

    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route("/review")
                .consumedRoute("/review")
                .serverSideType(Review.class.getName())
                .actionId("say")
                .initiatorComponentId("t")
                .componentState(java.util.Map.of("comment", "Why?"))
                .build());
    assertThat(answer.toString()).contains("Said: Why?");
  }

  @Test
  void theTextTravelsUntouchedAndTheLineActionIsAdvertised() {
    var component = TestMateu.withUis(Page.class).sync("/code").fragments().get(0).component();
    var codes = FieldKindsSyncTest.collect(component, CodeDto.class);
    assertThat(codes)
        .containsExactly(
            CodeDto.builder()
                .code(SOURCE)
                .before("")
                .fileName("A.java")
                .lineActionId("comment")
                .build(),
            CodeDto.builder().code("").build());
    assertThat(((io.mateu.dtos.ServerSideComponentDto) component).actions())
        .extracting(io.mateu.dtos.ActionDto::id)
        .contains("comment");
  }
}
