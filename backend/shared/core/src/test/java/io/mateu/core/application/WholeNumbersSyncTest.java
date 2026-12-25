package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * A number that a whole-number field can't hold is refused with a message on its field or its row,
 * on every way in; it is never saved as another number. What does fit is saved as it was sent.
 */
class WholeNumbersSyncTest {

  static final long TOO_BIG = 2147483648L;
  static final String INT = "Must be a whole number between -2147483648 and 2147483647";

  public record Line(String id, int quantity) implements Identifiable {}

  public record Size(int width) {}

  public record Order(
      String id,
      int units,
      Integer boxed,
      long total,
      Short few,
      Byte tiny,
      BigInteger huge,
      Optional<Integer> maybe,
      List<Integer> codes,
      Size size,
      List<Line> lines)
      implements Identifiable {}

  public static class Item {
    public String name;
    public int quantity;
  }

  public static class Stock implements Identifiable {
    public String id;
    public int units = 4;
    public Long total = 4L;
    public List<Item> items = new ArrayList<>();

    @Override
    public String id() {
      return id;
    }
  }

  static final Map<String, Object> SAVED = new LinkedHashMap<>();

  static <T extends Identifiable> CrudStore<T> storeOf(T stored) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return Optional.of(stored);
      }

      @Override
      public String save(T entity) {
        SAVED.put(entity.id(), entity);
        return entity.id();
      }

      @Override
      public List<T> findAll() {
        return List.of(stored);
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  static Order order() {
    return new Order(
        "a",
        4,
        4,
        4,
        null,
        null,
        BigInteger.TWO,
        Optional.of(4),
        List.of(4),
        new Size(4),
        List.of(new Line("1", 4), new Line("2", 5)));
  }

  @UI("/orders")
  public static class Orders extends AutoCrud<Order> {
    @Override
    public CrudStore<Order> store() {
      return storeOf(order());
    }
  }

  @UI("/drawer-orders")
  public static class DrawerOrders extends Orders {
    @Override
    public boolean editInDrawer() {
      return true;
    }
  }

  @UI("/stocks")
  public static class Stocks extends AutoCrud<Stock> {
    @Override
    public CrudStore<Stock> store() {
      var stored = new Stock();
      stored.id = "s";
      return storeOf(stored);
    }
  }

  @UI("/page")
  public static class Page {
    public int units = 4;

    public List<Item> items = new ArrayList<>();

    @Toolbar
    void store() {
      SAVED.put("page", units);
      SAVED.put("items", items);
    }

    @io.mateu.uidl.annotations.Action
    public void onRow(Item item) {
      SAVED.put("row", item);
    }
  }

  public static class Small {
    public short few = 4;
    public byte tiny = 4;
    public int[] codes = {4};
  }

  public static class Count implements WizardStep {
    public int units = 4;
  }

  public static class End implements WizardStep {
    public String text;
  }

  @UI("/count-wizard")
  public static class CountWizard extends Wizard {
    Count count = new Count();
    End end;

    @WizardCompletionAction
    Object finish() {
      SAVED.put("wizard", count.units);
      return null;
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUis(
            Orders.class, DrawerOrders.class, Stocks.class, Page.class, CountWizard.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void reset() {
    SAVED.clear();
  }

  private static UIIncrementDto run(
      Class<?> type,
      String route,
      String action,
      Map<String, Object> state,
      Map<String, Object> parameters) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(route)
            .serverSideType(type.getName())
            .actionId(action)
            .componentState(asJson(state))
            .parameters(asJson(parameters))
            .build());
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> asJson(Map<String, Object> values) {
    try {
      var json = new com.fasterxml.jackson.databind.ObjectMapper();
      return json.readValue(json.writeValueAsString(values), Map.class);
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
  }

  private static UIIncrementDto save(Class<?> type, String route, Map<String, Object> values) {
    var typed = new HashMap<>(values);
    typed.putIfAbsent("id", "a");
    return run(type, route, "save", typed, Map.of());
  }

  private static String said(UIIncrementDto increment) {
    return String.valueOf(increment.messages());
  }

  @Test
  void aRecordsNumberOutOfRangeIsRefusedNamingItsField() {
    var refused = save(Orders.class, "/orders", Map.of("units", TOO_BIG));
    assertThat(SAVED).isEmpty();
    assertThat(said(refused)).contains("There are validation errors").contains("Units: " + INT);
  }

  @Test
  void aNumberOutOfRangeInARowIsRefusedNamingTheRow() {
    var refused =
        save(
            Orders.class,
            "/orders",
            Map.of(
                "units",
                8,
                "lines",
                List.of(Map.of("id", "1", "quantity", 5), Map.of("id", "2", "quantity", TOO_BIG))));
    assertThat(SAVED).isEmpty();
    assertThat(said(refused)).contains("Lines 2 · Quantity: " + INT);
  }

  @Test
  void everyKindOfWholeNumberIsChecked() {
    var refused =
        save(
            Orders.class,
            "/orders",
            Map.of(
                "units",
                3.75,
                "boxed",
                "2147483648",
                "total",
                new BigInteger("9223372036854775808"),
                "few",
                70000,
                "tiny",
                200,
                "huge",
                1.5,
                "maybe",
                TOO_BIG,
                "codes",
                List.of(1, TOO_BIG),
                "size",
                Map.of("width", TOO_BIG)));
    assertThat(SAVED).isEmpty();
    assertThat(said(refused))
        .contains("Units: " + INT)
        .contains("Boxed: " + INT)
        .contains("Total: Must be a whole number between -9223372036854775808 and")
        .contains("Few: Must be a whole number between -32768 and 32767")
        .contains("Tiny: Must be a whole number between -128 and 127")
        .contains("Huge: Must be a whole number\n")
        .contains("Maybe: " + INT)
        .contains("Codes: " + INT)
        .contains("Width: " + INT);
  }

  @Test
  void whatFitsIsSavedAsItWasSent() {
    save(
        Orders.class,
        "/orders",
        Map.of(
            "units",
            Integer.MAX_VALUE,
            "boxed",
            "7",
            "total",
            Long.MIN_VALUE,
            "few",
            343.0,
            "tiny",
            -128,
            "huge",
            new BigInteger("9223372036854775808"),
            "maybe",
            8L,
            "codes",
            List.of(8, 9.0),
            "size",
            Map.of("width", "6"),
            "lines",
            List.of(Map.of("id", "1", "quantity", 5.0))));
    assertThat(SAVED.get("a"))
        .isEqualTo(
            new Order(
                "a",
                Integer.MAX_VALUE,
                7,
                Long.MIN_VALUE,
                (short) 343,
                (byte) -128,
                new BigInteger("9223372036854775808"),
                Optional.of(8),
                List.of(8, 9),
                new Size(6),
                List.of(new Line("1", 5))));
  }

  @Test
  void anEmptiedNumberIsStillAnAbsence() {
    var values = new HashMap<String, Object>();
    values.put("units", null);
    values.put("boxed", "");
    save(Orders.class, "/orders", values);
    var saved = (Order) SAVED.get("a");
    assertThat(saved.units()).isZero();
    assertThat(saved.boxed()).isNull();
  }

  @ParameterizedTest
  @ValueSource(strings = {"create", "save"})
  void aDrawerStaysOpenWithTheFieldMarked(String action) {
    var refused =
        run(
            DrawerOrders.class,
            "/drawer-orders",
            action,
            Map.of(),
            Map.of("initiatorState", Map.of("id", "a", "units", TOO_BIG)));
    assertThat(SAVED).isEmpty();
    assertThat(String.valueOf(refused)).contains("Units: " + INT).doesNotContain("CloseModal");
    if ("save".equals(action)) {
      assertThat(refused.fragments())
          .anySatisfy(f -> assertThat(String.valueOf(f.data())).contains("units=[" + INT + "]"));
    }
  }

  @Test
  void aClassIsCheckedAsARecordIsAndItsRowIsNotLeftOut() {
    for (var wrong :
        List.<Map<String, Object>>of(
            Map.of("units", TOO_BIG),
            Map.of("total", 3.75),
            Map.of("items", List.of(Map.of("name", "x", "quantity", TOO_BIG))))) {
      var refused = save(Stocks.class, "/stocks", wrong);
      assertThat(SAVED).as("" + wrong).isEmpty();
      assertThat(said(refused)).contains("Must be a whole number between");
    }
    save(
        Stocks.class,
        "/stocks",
        Map.of(
            "units",
            7.0,
            "total",
            9,
            "few",
            3,
            "items",
            List.of(Map.of("name", "x", "quantity", 2))));
    var saved = (Stock) SAVED.get("s");
    assertThat(saved.units).isEqualTo(7);
    assertThat(saved.total).isEqualTo(9L);
    assertThat(saved.items).extracting(item -> item.quantity).containsExactly(2);
  }

  @Test
  void aPagesActionDoesNotRunWithAnotherNumberThanTheOneTyped() {
    var refused = run(Page.class, "/page", "store", Map.of("units", TOO_BIG), Map.of());
    assertThat(SAVED).isEmpty();
    assertThat(said(refused)).contains("Units: " + INT);

    refused =
        run(
            Page.class,
            "/page",
            "store",
            Map.of("units", 1, "items", List.of(Map.of("name", "x", "quantity", 1.5))),
            Map.of());
    assertThat(SAVED).isEmpty();
    assertThat(said(refused)).contains("Items 1 · Quantity: " + INT);

    run(Page.class, "/page", "store", Map.of("units", 8), Map.of());
    assertThat(SAVED).containsEntry("page", 8);
  }

  @Test
  void aWizardStepIsNotLeftWithANumberItCannotHold() {
    var refused =
        run(
            CountWizard.class,
            "/count-wizard",
            "finish",
            Map.of("position", 0, "units", TOO_BIG),
            Map.of());
    assertThat(SAVED).isEmpty();
    assertThat(said(refused)).contains("Units: " + INT);
    run(CountWizard.class, "/count-wizard", "finish", Map.of("position", 0, "units", 9), Map.of());
    assertThat(SAVED).containsEntry("wizard", 9);
  }

  @Test
  void aShortAByteAndAnArrayOfAClassAreCheckedToo() {
    for (var wrong :
        List.<Map<String, Object>>of(
            Map.of("few", 70000), Map.of("tiny", 1.5), Map.of("codes", List.of(1, TOO_BIG)))) {
      assertThatThrownBy(() -> MateuInstanceFactory.newInstance(Small.class, wrong, null))
          .as("" + wrong)
          .isInstanceOf(UserFacingException.class);
    }
    var small =
        MateuInstanceFactory.newInstance(
            Small.class, Map.of("few", 9.0, "tiny", 1, "codes", List.of(1, 2L)), null);
    assertThat(small.few).isEqualTo((short) 9);
    assertThat(small.tiny).isEqualTo((byte) 1);
    assertThat(small.codes).containsExactly(1, 2);
  }

  @Test
  void theClickedRowOfAnActionIsCheckedToo() {
    var wrong = Map.<String, Object>of("_clickedRow", Map.of("name", "x", "quantity", TOO_BIG));
    var refused = run(Page.class, "/page", "onRow", Map.of(), wrong);
    assertThat(SAVED).isEmpty();
    assertThat(said(refused)).contains("Quantity: " + INT);
    run(
        Page.class,
        "/page",
        "onRow",
        Map.of(),
        Map.of("_clickedRow", Map.of("name", "x", "quantity", 3)));
    assertThat(((Item) SAVED.get("row")).quantity).isEqualTo(3);
  }

  @Test
  void anAddressWithANumberThatDoesNotFitStillOpensThePage() {
    assertThat(unitsOpenedWith("99999999999")).isEqualTo(4);
    assertThat(unitsOpenedWith("7")).isEqualTo(7);
  }

  private static Object unitsOpenedWith(String said) {
    var opened =
        mateu.runWithQuery(
            RunActionRqDto.builder()
                .route("/page")
                .consumedRoute("/page")
                .serverSideType(Page.class.getName())
                .actionId("")
                .componentState(Map.of())
                .build(),
            Map.of("units", said));
    assertThat(opened.fragments()).as("" + opened).isNotEmpty();
    return ((Map<?, ?>) opened.fragments().getFirst().state()).get("units");
  }

  @Test
  void theMessageIsInTheUsersLanguage() {
    var refused =
        mateu.run(
            RunActionRqDto.builder()
                .route("/page")
                .consumedRoute("/page")
                .serverSideType(Page.class.getName())
                .actionId("store")
                .componentState(Map.of("units", TOO_BIG))
                .build(),
            Map.of("Accept-Language", "es"));
    assertThat(said(refused)).contains("Debe ser un número entero entre -2147483648 y 2147483647");
  }
}
