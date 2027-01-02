package io.mateu.core.application.runaction;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.data.Code;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import org.junit.jupiter.api.Test;

/** The notes of a {@code type: Code} hold components, like any other container. */
class CodeNotesYamlTest {

  @Test
  void aNoteHoldsAComponent() throws Exception {
    var code =
        (Code)
            YamlUidlMapperFactory.create()
                .readValue(
                    """
                    type: Code
                    before: a
                    code: b
                    sideBySide: true
                    notes:
                      - line: 1
                        side: before
                        content: {type: Text, text: why}
                    """,
                    Component.class);
    assertThat(code.sideBySide()).isTrue();
    assertThat(code.notes().get(0).side()).isEqualTo("before");
    assertThat(code.notes().get(0).content()).isInstanceOf(Text.class);
  }
}
