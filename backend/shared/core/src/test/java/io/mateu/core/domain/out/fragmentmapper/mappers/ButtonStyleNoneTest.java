package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.dtos.ButtonDto;
import io.mateu.dtos.ButtonStyleDto;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonStyle;
import org.junit.jupiter.api.Test;

/**
 * {@code buttonStyle: none} is valid in the YAML schema (uidl {@code ButtonStyle.none}) but the
 * wire enum has no {@code none}: the strict {@code ButtonStyleDto.valueOf} threw {@code
 * IllegalArgumentException} and took the whole page down. {@code none} means "not set".
 */
class ButtonStyleNoneTest {

  @Test
  void aContentButtonWithStyleNoneIsMappedAsUnstyled() {
    var button =
        Button.builder().label("Plain").actionId("go").buttonStyle(ButtonStyle.none).build();

    var dto = (ButtonDto) ButtonMapper.mapButtonToDto(button).metadata();

    assertThat(dto.buttonStyle()).isNull();
    assertThat(dto.label()).isEqualTo("Plain");
  }

  @Test
  void aToolbarButtonWithStyleNoneFallsBackToTheInferredStyle() {
    var plain = Button.builder().label("Go").actionId("go").buttonStyle(ButtonStyle.none).build();
    var save =
        Button.builder().label("Save").actionId("save").buttonStyle(ButtonStyle.none).build();

    assertThat(FormMapper.mapToButtonDto(plain).buttonStyle()).isNull();
    assertThat(FormMapper.mapToButtonDto(save).buttonStyle()).isEqualTo(ButtonStyleDto.primary);
  }

  @Test
  void theOtherStylesStillMapOneToOne() {
    for (var style : ButtonStyle.values()) {
      if (style == ButtonStyle.none) continue;
      var button = Button.builder().label("x").actionId("x").buttonStyle(style).build();
      assertThat(((ButtonDto) ButtonMapper.mapButtonToDto(button).metadata()).buttonStyle())
          .isEqualTo(ButtonStyleDto.valueOf(style.name()));
    }
  }

  @Test
  void wireEnumsMatchIgnoringCaseAndNeverThrow() {
    assertThat(WireEnums.toWire("TertiaryInline", ButtonStyleDto.class))
        .isEqualTo(ButtonStyleDto.tertiaryInline);
    assertThat(WireEnums.toWire("no-such-style", ButtonStyleDto.class)).isNull();
    assertThat(WireEnums.toWire((Enum<?>) null, ButtonStyleDto.class)).isNull();
  }
}
