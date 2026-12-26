package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * A wizard field with an initial value that the user empties stays empty: on the next step, on the
 * way back and in the completion action. A step not visited yet still has its initial values.
 */
class WizardEmptiedFieldsSyncTest {

  public static class Address {
    public String city = "Palma";
    public Integer floor = 3;
  }

  public static class Order implements WizardStep {
    public Integer quantity = 12;
    public int guests = 2;
    public LocalDate day = LocalDate.of(2026, 1, 2);
    public Optional<Integer> discount = Optional.of(5);
    public List<String> tags = new ArrayList<>(List.of("a"));
    public String note = "A";
    public Address address = new Address();

    @Toolbar
    void clear() {
      quantity = null;
      note = "cleared";
    }
  }

  public static class Extras implements WizardStep {
    public Integer beds = 1;
    public String note = "B";
  }

  public static class Last implements WizardStep {
    public Integer nights = 7;
    public String comment;
  }

  public static class Result implements WizardStep {
    public String text;
  }

  static OrderWizard confirmed;

  @UI("/emptied-wizard")
  public static class OrderWizard extends Wizard {
    Order order = new Order();
    Extras extras = new Extras();
    Last last = new Last();
    Result result;

    @WizardCompletionAction
    Object finish() {
      confirmed = this;
      return null;
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(OrderWizard.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void reset() {
    confirmed = null;
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(strings = "")
  void whatWasEmptiedArrivesEmptyAtTheEnd(String emptied) throws Exception {
    var first = open();
    for (var field : List.of("quantity", "guests", "day", "discount", "address-floor")) {
      first.put(field, emptied);
    }
    first.put("address-city", "Inca");
    first.put("tags", List.of());
    first.put("note", "X");
    var second = run("next", first);
    second.put("note", "Y");
    run("finish", run("next", second));

    var order = confirmed.order;
    assertThat(order.quantity).isNull();
    assertThat(order.guests).isZero();
    assertThat(order.day).isNull();
    assertThat(order.discount).isEmpty();
    assertThat(order.tags).isEmpty();
    assertThat(order.note).isEqualTo("X");
    assertThat(order.address.city).isEqualTo("Inca");
    assertThat(order.address.floor).isNull();
    assertThat(confirmed.extras.note).isEqualTo("Y");
    assertThat(confirmed.extras.beds).isEqualTo(1);
    assertThat(confirmed.last.nights).isEqualTo(7);
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(strings = "")
  void whatWasEmptiedIsStillEmptyOnTheWayBack(String emptied) throws Exception {
    var first = open();
    first.put("quantity", emptied);
    first.put("address-floor", emptied);
    var second = run("next", first);
    second.put("beds", emptied);
    var third = run("next", second);
    var secondAgain = run("back", third);
    assertThat(secondAgain).containsEntry("beds", null).containsEntry("note", "B");
    var firstAgain = run("back", secondAgain);
    assertThat(firstAgain).containsEntry("quantity", null).containsEntry("note", "A");

    run("finish", run("next", run("next", firstAgain)));
    assertThat(confirmed.order.quantity).isNull();
    assertThat(confirmed.order.address.floor).isNull();
    assertThat(confirmed.order.address.city).isEqualTo("Palma");
    assertThat(confirmed.extras.beds).isNull();
    assertThat(confirmed.last.nights).isEqualTo(7);
  }

  @Test
  void whatWasEmptiedOnTheLastStepIsEmptyInTheCompletionAction() throws Exception {
    var third = run("next", run("next", open()));
    third.put("nights", null);
    run("finish", third);
    assertThat(confirmed.last.nights).isNull();
    assertThat(confirmed.order.quantity).isEqualTo(12);
  }

  @Test
  void aStepNotVisitedYetHasItsInitialValuesAndAnEmptiedFieldTakesANewOne() throws Exception {
    var first = open();
    first.put("quantity", null);
    var second = run("next", first);
    assertThat(second).containsEntry("beds", 1).containsEntry("note", "B");
    var firstAgain = run("back", second);
    firstAgain.put("quantity", 7);
    run("finish", run("next", run("next", firstAgain)));
    assertThat(confirmed.order.quantity).isEqualTo(7);
    assertThat(confirmed.order.guests).isEqualTo(2);
    assertThat(confirmed.order.day).isEqualTo(LocalDate.of(2026, 1, 2));
    assertThat(confirmed.order.address.floor).isEqualTo(3);
    assertThat(confirmed.last.nights).isEqualTo(7);
    assertThat(confirmed.last.comment).isNull();
  }

  @Test
  void whatAStepsOwnCodeEmptiesOrSetsStays() throws Exception {
    var cleared = run("clear", open());
    run("finish", run("next", run("next", cleared)));
    assertThat(confirmed.order.quantity).isNull();
    assertThat(confirmed.order.note).isEqualTo("cleared");
  }

  private static Map<String, Object> open() throws Exception {
    return state(mateu.sync("/emptied-wizard"));
  }

  private static Map<String, Object> run(String actionId, Map<String, Object> state)
      throws Exception {
    return state(
        mateu.run(
            RunActionRqDto.builder()
                .route("/emptied-wizard")
                .actionId(actionId)
                .serverSideType(OrderWizard.class.getName())
                .componentState(state)
                .build()));
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> state(UIIncrementDto increment) throws Exception {
    return ImportWizardSyncTest.wire(
        (Map<String, Object>) increment.fragments().getFirst().state());
  }
}
