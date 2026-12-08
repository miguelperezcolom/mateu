package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.ActionDto;
import io.mateu.dtos.ButtonDto;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.DialogDto;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.TabDto;
import io.mateu.dtos.UIFragmentActionDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import jakarta.validation.constraints.NotEmpty;
import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The deep-nesting reference screen (design/backoffice-components.md §A, wave 0): a record whose
 * tabs hold sub-tabs whose content has its own action bar and a grid, one level opening a dialog
 * with tabs of editable tables. Pins the wave-0 rules:
 *
 * <ul>
 *   <li>A4 — a tab path in the URL ({@code /hotel/42/conditions/prices}) opens EVERY strip on the
 *       way, not only the innermost; a record route tolerates any number of trailing tab keys;
 *   <li>A6 — an action declared on a level's model runs on that level ({@code
 *       nested-form-action-conditions-prices-applyRate}), with that level's state and the selection
 *       of its own grids, and is advertised like a first-level one; the level's fields are named
 *       {@code conditions-prices-…}, exactly as the flattened state carries them.
 * </ul>
 */
class DeepNestingSyncTest {

  // ---------------------------------------------------------------- the reference screen

  @Title("Hotel")
  public static class Hotel {
    public String id;

    @Tab(value = "General", key = "general")
    @NotEmpty
    public String name = "Hotel 42";

    @Tab(value = "Billing", key = "billing")
    public String taxId = "B-42";

    @Tab(value = "Conditions", key = "conditions")
    public Conditions conditions = new Conditions();

    @Tab(value = "Notes", key = "notes")
    public String notes;

    @Toolbar
    public Message save() {
      return new Message("Saved " + name + " / " + conditions.prices.season);
    }
  }

  public static class Conditions {
    @Tab(value = "Prices", key = "prices")
    public Prices prices = new Prices();

    @Tab(value = "Offers", key = "offers")
    public String offers = "none";
  }

  public static class Prices {
    @NotEmpty public String season = "High";

    @Label("Rates")
    @Stereotype(FieldStereotype.grid)
    public List<Rate> rates = new ArrayList<>(List.of(new Rate("BAR", 120), new Rate("NRF", 99)));

    @Toolbar
    public Message applyRate(HttpRequest httpRequest) {
      var selected = httpRequest.getSelectedRows("rates", Rate.class);
      return new Message(
          "Applied "
              + selected.stream().map(r -> r.code).toList()
              + " in "
              + season
              + " ("
              + rates.size()
              + " rates)");
    }

    @Toolbar
    public Dialog editRate() {
      return Dialog.builder()
          .id("edit-rate")
          .headerTitle("Edit rate")
          .content(new io.mateu.uidl.data.ModelViewComponent(new RateEditor()))
          .build();
    }
  }

  public static class Rate {
    public String code;
    public int price;

    public Rate() {}

    Rate(String code, int price) {
      this.code = code;
      this.price = price;
    }
  }

  public static class RateEditor {
    @Tab(value = "Double", key = "double")
    @Stereotype(FieldStereotype.grid)
    public List<Rate> doubleRoom = new ArrayList<>(List.of(new Rate("BAR", 120)));

    @Tab(value = "Single", key = "single")
    @Stereotype(FieldStereotype.grid)
    public List<Rate> singleRoom = new ArrayList<>(List.of(new Rate("BAR", 90)));
  }

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return List.of(RouteEntry.of("_bo/hotel/:id", Hotel.class.getName()));
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUisAndBeans(List.of(new Routes()));
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  // ---------------------------------------------------------------- A4: tab paths

  @Test
  void aTabPathOpensEveryStripOnTheWay() {
    var tabs = all(mateu.sync("/_bo/hotel/42/conditions/prices"), TabDto.class);
    assertThat(tabs)
        .filteredOn(TabDto::active)
        .extracting(TabDto::routeKey)
        .containsExactly("conditions", "prices");
  }

  @Test
  void aPathStoppingAtTheOuterTabOpensItAndTheInnerStripsDefault() {
    var tabs = all(mateu.sync("/_bo/hotel/42/conditions"), TabDto.class);
    assertThat(tabs)
        .filteredOn(TabDto::active)
        .extracting(TabDto::routeKey)
        .containsExactly("conditions");
  }

  @Test
  void anInnerKeyUnderAnotherOuterTabOpensNothing() {
    var tabs = all(mateu.sync("/_bo/hotel/42/billing/prices"), TabDto.class);
    assertThat(tabs)
        .filteredOn(TabDto::active)
        .extracting(TabDto::routeKey)
        .containsExactly("billing");
  }

  @Test
  void theRecordRouteToleratesTrailingTabKeysAndKeepsItsParameter() {
    var increment = mateu.sync("/_bo/hotel/42/conditions/prices");
    assertThat(increment.toString()).doesNotContain("Not found.");
    assertThat(state(increment)).containsEntry("id", "42");
  }

  // ---------------------------------------------------------------- A6: actions scoped to their
  // level

  @Test
  void aNestedLevelsFieldsAreNamedAsTheStateCarriesThem() {
    var increment = mateu.sync("/_bo/hotel/42");
    var ids = all(increment, FormFieldDto.class).stream().map(FormFieldDto::fieldId).toList();
    assertThat(ids)
        .contains("conditions-prices-season", "conditions-offers", "conditions-prices-rates");
    assertThat(ids).noneMatch(id -> id.contains("--"));
    assertThat(state(increment)).containsKey("conditions-prices-season");
  }

  @Test
  void aNestedLevelsActionBarIsAdvertisedUnderItsPath() {
    var increment = mateu.sync("/_bo/hotel/42");
    var advertised = all(increment, ActionDto.class).stream().map(ActionDto::id).toList();
    assertThat(advertised)
        .contains(
            "nested-form-action-conditions-prices-applyRate",
            "nested-form-action-conditions-prices-editRate");
    var buttons = all(increment, ButtonDto.class).stream().map(ButtonDto::actionId).toList();
    assertThat(buttons).contains("nested-form-action-conditions-prices-applyRate");
  }

  @Test
  void aNestedLevelsActionRunsOnThatLevelWithItsStateAndItsGridsSelection() {
    var state = new LinkedHashMap<String, Object>();
    state.put("id", "42");
    state.put("name", "Hotel 42");
    state.put("conditions-prices-season", "Low");
    state.put(
        "conditions-prices-rates",
        List.of(Map.of("code", "BAR", "price", 120), Map.of("code", "NRF", "price", 99)));
    state.put(
        "conditions-prices-rates_selected_items", List.of(Map.of("code", "NRF", "price", 99)));
    var increment = run("nested-form-action-conditions-prices-applyRate", state);
    assertThat(increment.messages())
        .anySatisfy(m -> assertThat(m.text()).isEqualTo("Applied [NRF] in Low (2 rates)"));
  }

  @Test
  void theFlattenedKeysWinOverTheStaleNestedCopiesAClientSendsBesideThem() {
    // what the web client sends for three levels: nested copies at every prefix, taken before the
    // edit, next to the flattened key the user edited — in any order
    var state = new LinkedHashMap<String, Object>();
    state.put("id", "42");
    state.put("conditions", Map.of("prices-season", "", "prices", Map.of("season", "")));
    state.put("conditions-prices", Map.of("season", ""));
    state.put("conditions-prices-season", "Low");
    var increment = run("nested-form-action-conditions-prices-applyRate", state);
    assertThat(increment.messages())
        .anySatisfy(m -> assertThat(m.text()).startsWith("Applied [] in Low"));
  }

  @Test
  void aNestedLevelsActionOpensItsDialogWithTabsOfTables() {
    var increment =
        run(
            "nested-form-action-conditions-prices-editRate",
            Map.of("id", "42", "name", "Hotel 42"));
    var fragment = increment.fragments().get(0);
    assertThat(fragment.action()).isEqualTo(UIFragmentActionDto.Add);
    var dialogs = all(increment, DialogDto.class);
    assertThat(dialogs).hasSize(1);
    assertThat(dialogs.get(0).headerTitle()).isEqualTo("Edit rate");
    var tabs = all(increment, TabDto.class);
    assertThat(tabs).extracting(TabDto::routeKey).contains("double", "single");
  }

  @Test
  void aCraftedPathNamingNoFieldIsRefused() {
    assertThatThrownBy(() -> run("nested-form-action-nowhere-prices-applyRate", Map.of()))
        .hasMessageContaining("not found");
  }

  @Test
  void theOldDoubleDashSpellingStillReachesTheLevel() {
    var increment =
        run(
            "nested-form-action-conditions--prices-applyRate",
            Map.of("conditions-prices-season", "Mid"));
    assertThat(increment.messages())
        .anySatisfy(m -> assertThat(m.text()).startsWith("Applied [] in Mid"));
  }

  // ---------------------------------------------------------------- helpers

  private static UIIncrementDto run(String actionId, Map<String, Object> state) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/_bo/hotel/42")
            .consumedRoute("/_bo/hotel/42")
            .serverSideType(Hotel.class.getName())
            .actionId(actionId)
            .componentState(state)
            .parameters(Map.of())
            .initiatorComponentId("hotel")
            .build());
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> state(UIIncrementDto increment) {
    var found = new ArrayList<Map<String, Object>>();
    increment
        .fragments()
        .forEach(
            f -> {
              if (f.state() instanceof Map<?, ?> m && !m.isEmpty())
                found.add((Map<String, Object>) m);
            });
    all(increment, ServerSideComponentDto.class)
        .forEach(
            s -> {
              if (s.initialData() instanceof Map<?, ?> m && !m.isEmpty())
                found.add((Map<String, Object>) m);
            });
    var out = new LinkedHashMap<String, Object>();
    found.forEach(out::putAll);
    return out;
  }

  private static <T> List<T> all(Object root, Class<T> type) {
    var out = new ArrayList<T>();
    walk(
        root,
        node -> {
          if (type.isInstance(node)) out.add(type.cast(node));
        },
        new IdentityHashMap<>());
    return out;
  }

  private static void walk(
      Object node, Consumer<Object> visitor, IdentityHashMap<Object, Boolean> seen) {
    if (node == null || seen.put(node, true) != null) return;
    visitor.accept(node);
    if (node instanceof Iterable<?> it) {
      it.forEach(child -> walk(child, visitor, seen));
    } else if (node instanceof Map<?, ?> map) {
      map.values().forEach(child -> walk(child, visitor, seen));
    } else if (node.getClass().isRecord()) {
      for (var component : io.mateu.core.domain.Records.components(node.getClass())) {
        try {
          walk(component.getAccessor().invoke(node), visitor, seen);
        } catch (Exception ignored) {
          // skip
        }
      }
    } else if (node instanceof ClientSideComponentDto c) {
      walk(c.metadata(), visitor, seen);
    }
  }
}
