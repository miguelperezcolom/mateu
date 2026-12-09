package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.ActionOriginDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.FieldAction;
import io.mateu.uidl.annotations.Inline;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.FieldActionEvent;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/** {@code @FieldAction}: buttons of a field, dispatched like any other action. */
class FieldActionSyncTest {

  @Retention(RetentionPolicy.RUNTIME)
  @Target(ElementType.FIELD)
  @FieldAction(method = "review", label = "Check")
  @interface Reviewable {}

  public static class Address {
    @FieldAction(method = "locate")
    String street = "Main";

    Object locate(FieldActionEvent event) {
      return new Message("located " + event.value());
    }
  }

  @UI("/field-actions")
  public static class FieldActionForm {
    @FieldAction(method = "review", label = "Review", icon = "vaadin:eye")
    @FieldAction(method = "cleanUp")
    String description = "x";

    @Reviewable String composed = "y";

    @EyesOnly(roles = "admin")
    @FieldAction(method = "review")
    String secret = "z";

    String plain = "p";

    @Inline Address address = new Address();

    Object review(FieldActionEvent event, HttpRequest httpRequest) {
      return new Message(
          event.fieldId()
              + "|"
              + event.value()
              + "|"
              + event.language()
              + "|"
              + event.origin().trigger()
              + "|"
              + (httpRequest != null));
    }

    public void cleanUp() {
      description = "cleaned";
    }

    Object undeclared() {
      return new Message("never");
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void start() {
    mateu = TestMateu.withUis(FieldActionForm.class);
  }

  @AfterAll
  static void stop() {
    mateu.close();
  }

  private static UIIncrementDto run(String actionId) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/field-actions")
            .consumedRoute("")
            .actionId(actionId)
            .serverSideType(FieldActionForm.class.getName())
            .componentState(Map.of("description", "x"))
            .parameters(Map.of("_fieldId", "description", "_value", "typed", "_language", "es"))
            .origin(new ActionOriginDto("click", "b1", "description"))
            .build());
  }

  @Test
  void theMethodIsToldTheFieldItsValueAndWhereItCameFrom() {
    assertThat(run("fieldaction-description-review").messages().get(0).text())
        .isEqualTo("description|typed|es|click|true");
    assertThat(run("fieldaction-composed-review").messages()).hasSize(1);
  }

  @Test
  void aMethodThatAnswersNothingSendsTheStateBack() {
    var increment = run("fieldaction-description-cleanUp");
    assertThat(String.valueOf(increment.fragments())).contains("cleaned");
  }

  @Test
  void aNestedFormsFieldRunsOnTheNestedForm() {
    assertThat(run("nested-form-action-address-fieldaction-street-locate").messages().get(0).text())
        .isEqualTo("located typed");
  }

  @Test
  void theFieldCarriesItsButtonsAndTheViewAdvertisesThem() {
    var wire = String.valueOf(mateu.sync("/field-actions"));
    assertThat(wire)
        .contains(
            "FieldActionDto[actionId=fieldaction-description-review, label=Review, icon=vaadin:eye]")
        .contains(
            "FieldActionDto[actionId=fieldaction-description-cleanUp, label=Clean up, icon=null]")
        .contains("FieldActionDto[actionId=fieldaction-composed-review, label=Check, icon=null]")
        .contains("actionId=nested-form-action-address-fieldaction-street-locate")
        .contains("ActionDto[id=fieldaction-description-review")
        .contains("ActionDto[id=nested-form-action-address-fieldaction-street-locate");
  }

  @Test
  void onlyADeclaredActionOfAFieldTheCallerSeesRuns() {
    for (var id :
        new String[] {
          "fieldaction-description-undeclared",
          "fieldaction-plain-review",
          "fieldaction-secret-review",
          "fieldaction-",
          "undeclared"
        }) {
      assertThatThrownBy(() -> run(id)).as(id).isInstanceOf(MateuForbiddenException.class);
    }
  }
}
