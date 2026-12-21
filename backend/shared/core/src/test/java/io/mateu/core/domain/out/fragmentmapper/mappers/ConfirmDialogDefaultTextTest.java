package io.mateu.core.domain.out.fragmentmapper.mappers;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.dtos.ConfirmDialogDto;
import io.mateu.uidl.data.ConfirmDialog;
import org.junit.jupiter.api.Test;

/**
 * A ConfirmDialog without {@code confirmText} got a "Save" button — wrong on most confirmations
 * ("Delete order?" → Save). The default is a neutral "OK".
 */
class ConfirmDialogDefaultTextTest {

  private static String confirmTextOf(ConfirmDialog dialog) {
    return ((ConfirmDialogDto)
            ConfirmDialogMapper.mapConfirmDialogToDto(dialog, null, null, null, null, null)
                .metadata())
        .confirmText();
  }

  @Test
  void noConfirmTextIsANeutralOk() {
    assertThat(confirmTextOf(ConfirmDialog.builder().header("Delete order?").build()))
        .isEqualTo("OK");
    assertThat(confirmTextOf(ConfirmDialog.builder().header("Sure?").confirmText(" ").build()))
        .isEqualTo("OK");
  }

  @Test
  void aDeclaredConfirmTextWins() {
    assertThat(
            confirmTextOf(
                ConfirmDialog.builder().header("Delete order?").confirmText("Delete").build()))
        .isEqualTo("Delete");
  }
}
