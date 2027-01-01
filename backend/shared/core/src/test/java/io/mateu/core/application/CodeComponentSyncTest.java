package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.CodeDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Code;
import io.mateu.uidl.interfaces.HttpRequest;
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
