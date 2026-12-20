package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.VerticalLayout;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * {@code VerticalLayout.hiddenOverflow} (documented: "Hides overflow content") was never mapped:
 * the wire had no trace of it. It travels as {@code overflow: hidden} in the layout's style.
 */
class VerticalLayoutHiddenOverflowTest {

  private static String styleOnTheWire(VerticalLayout layout) {
    return VerticalLayoutMapper.mapVerticalLayoutToDto(layout, null, null, null, null, null)
        .style();
  }

  @Test
  void hiddenOverflowHidesTheOverflow() {
    var layout =
        VerticalLayout.builder()
            .content(List.of(new Text("a")))
            .flexGrows(List.of())
            .hiddenOverflow(true)
            .build();

    assertThat(styleOnTheWire(layout)).isEqualTo("overflow: hidden;");
  }

  @Test
  void itIsAddedToTheAuthoredStyle() {
    var layout =
        VerticalLayout.builder()
            .content(List.of(new Text("a")))
            .flexGrows(List.of())
            .hiddenOverflow(true)
            .style("height: 10rem")
            .build();

    assertThat(styleOnTheWire(layout)).isEqualTo("height: 10rem; overflow: hidden;");
  }

  @Test
  void withoutTheFlagTheStyleIsUntouched() {
    assertThat(styleOnTheWire(new VerticalLayout(new Text("a")))).isEqualTo("");
  }
}
