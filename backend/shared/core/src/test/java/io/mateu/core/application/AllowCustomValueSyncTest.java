package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.AllowCustomValue;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.UICommand;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** {@code @AllowCustomValue} travels with the field; {@code UICommand.focus} as a command. */
class AllowCustomValueSyncTest {

  @UI("/mail")
  public static class Mail {
    @Stereotype(FieldStereotype.combobox)
    @AllowCustomValue
    List<String> to;

    @Stereotype(FieldStereotype.combobox)
    List<String> folders;

    @Button
    @Action
    Object next() {
      return UICommand.focus("folders");
    }
  }

  private static FormFieldDto field(UIIncrementDto answer, String id) {
    var fields = new ArrayList<FormFieldDto>();
    FieldKindsSyncTest.walk(answer.fragments().get(0).component(), FormFieldDto.class, fields);
    return fields.stream().filter(f -> id.equals(f.fieldId())).findFirst().orElseThrow();
  }

  @Test
  void aComboboxSaysWhetherWhatIsTypedIsAValue() {
    try (var mateu = TestMateu.withUis(Mail.class)) {
      var answer = mateu.sync("/mail");
      assertThat(field(answer, "to").allowCustomValue()).isTrue();
      assertThat(field(answer, "folders").allowCustomValue()).isFalse();
    }
  }

  @Test
  void anActionSendsTheUserToAField() {
    try (var mateu = TestMateu.withUis(Mail.class)) {
      var answer =
          mateu.run(
              RunActionRqDto.builder()
                  .route("/mail")
                  .consumedRoute("")
                  .actionId("next")
                  .componentState(Map.of())
                  .parameters(Map.of())
                  .serverSideType(Mail.class.getName())
                  .initiatorComponentId("x")
                  .build());
      assertThat(answer.commands())
          .anySatisfy(
              command -> {
                assertThat(command.type()).isEqualTo(UICommandTypeDto.Focus);
                assertThat(command.data()).isEqualTo("folders");
              });
    }
  }
}
