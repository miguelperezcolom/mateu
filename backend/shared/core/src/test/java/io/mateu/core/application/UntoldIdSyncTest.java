package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.*;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.*;
import jakarta.persistence.*;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** An object whose id its user is not told. */
class UntoldIdSyncTest {
  static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();
  static final String[] NAMES = {"", "Ana", "Bea"};
  static final String[] CITIES = {"", "Palma", "Soller"};

  public static class R {
    @EyesOnly(roles = "boss")
    public Long id;

    public String name;
    public String city;

    @EyesOnly(roles = "boss")
    public String credit = "none";

    @Override
    public String toString() {
      return id + "/" + name + "/" + city + "/" + credit;
    }
  }

  public static class N {
    @io.mateu.uidl.annotations.Hidden public Long id;
    public String name;
    public String city;

    @EyesOnly(roles = "boss")
    public String credit = "none";

    @Override
    public String toString() {
      return id + "/" + name + "/" + city + "/" + credit;
    }
  }

  static R r(int n) {
    var o = new R();
    o.id = (long) n;
    o.name = NAMES[n];
    o.city = CITIES[n];
    o.credit = "HUSH" + n;
    return o;
  }

  static R twin(int n) {
    var o = new R();
    o.id = (long) n;
    o.name = "Twin";
    o.city = "Inca";
    o.credit = "HUSH" + n;
    return o;
  }

  static N n(int n) {
    var o = new N();
    o.id = (long) n;
    o.name = NAMES[n];
    o.city = CITIES[n];
    o.credit = "HUSH" + n;
    return o;
  }

  public static class Rs implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(String f, String t, Pageable p, HttpRequest q) {
      return ListingData.of(
          Stream.of(r(1), r(2), twin(3), twin(4))
              .filter(o -> o.name.toLowerCase().contains(t.toLowerCase()))
              .map(o -> new Option(o, o.name))
              .toArray(Option[]::new));
    }
  }

  public static class Ns implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(String f, String t, Pageable p, HttpRequest q) {
      return ListingData.of(
          Stream.of(n(1), n(2))
              .filter(o -> o.name.toLowerCase().contains(t.toLowerCase()))
              .map(o -> new Option(o, o.name))
              .toArray(Option[]::new));
    }
  }

  public static class Order implements Identifiable {
    public String id = "9";
    @ManyToOne public R relation;

    @ManyToOne(cascade = CascadeType.MERGE)
    public R merged;

    @Lookup(search = Rs.class)
    @ManyToOne
    public R chosen;

    @Lookup(search = Rs.class)
    @ManyToOne(cascade = CascadeType.MERGE)
    public R chosenMerged;

    @ManyToOne(cascade = CascadeType.MERGE)
    public N hiddenMerged;

    public R part;

    @Lookup(search = Ns.class)
    @ManyToOne(cascade = CascadeType.MERGE)
    public N hiddenChosen;

    @io.mateu.uidl.annotations.Button
    @io.mateu.uidl.annotations.Action
    public Object press() {
      saved = this;
      return this;
    }

    @Override
    public String id() {
      return id;
    }
  }

  static Order stored() {
    var o = new Order();
    o.id = "1";
    o.relation = r(1);
    o.merged = r(1);
    o.chosen = r(1);
    o.chosenMerged = r(1);
    o.hiddenMerged = n(1);
    o.hiddenChosen = n(1);
    return o;
  }

  static Order saved;

  @UI("/untold")
  public static class Orders extends AutoCrud<Order> {
    @Override
    public CrudStore<Order> store() {
      return new CrudStore<>() {
        public Optional<Order> findById(String id) {
          return "1".equals(id) ? Optional.of(stored()) : Optional.empty();
        }

        public String save(Order e) {
          saved = e;
          return e.id;
        }

        public List<Order> findAll() {
          return List.of(stored());
        }

        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  static JsonNode ask(TestMateu m, String route, String action, Map<String, Object> more) {
    return JSON.valueToTree(
        m.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("/untold")
                .serverSideType(Orders.class.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(Map.of())
                .parameters(more)
                .build(),
            TestIdentities.headersWithRoles("staff")));
  }

  @UI("/untold-page")
  public static class Page extends Order {
    public Page() {
      var there = stored();
      relation = there.relation;
      merged = there.merged;
      chosen = there.chosen;
      chosenMerged = there.chosenMerged;
      part = r(1);
    }

    @io.mateu.uidl.annotations.Button
    public void take() {
      saved = this;
    }
  }

  public static class Step
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    @Lookup(search = Rs.class)
    public R chosen = r(1);

    @ManyToOne public R relation = r(1);

    @EyesOnly(roles = "boss")
    public String own = "HUSH9";
  }

  public static class Last
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public String note = "";
  }

  @UI("/untold-steps")
  public static class Steps extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public Step first = new Step();
    public Last last = new Last();

    @io.mateu.uidl.annotations.WizardCompletionAction
    public Object finish() {
      saved = new Order();
      saved.chosen = first.chosen;
      saved.relation = first.relation;
      return new io.mateu.uidl.data.Message("finished");
    }
  }

  public static class Trip {
    public String place = "p";

    @Lookup(search = Rs.class)
    public R chosen = r(1);

    @ManyToOne public R relation = r(1);

    @EyesOnly(roles = "boss")
    public String own = "HUSH9";
  }

  @UI("/untold-trip")
  public static class Around {
    public Trip trip = new Trip();

    @io.mateu.uidl.annotations.Button
    public void take() {
      saved = new Order();
      saved.chosen = trip.chosen;
      saved.relation = trip.relation;
    }
  }

  /** The button of a record's form reads its inputs: they say which one, or a new one. */
  @ParameterizedTest
  @CsvSource({
    "chosen,Bea,Soller,2/Bea/Soller/HUSH2", "chosen,Ana,Palma,1/Ana/Palma/HUSH1",
    "chosen,Zoe,Palma,null/Zoe/Palma/none", "relation,Bea,Soller,null/Bea/Soller/none",
    "relation,Ana,Palma,null/Ana/Palma/none",
  })
  void andInTheFormOfARecord(String field, String name, String city, String is) throws Exception {
    var state =
        new java.util.HashMap<String, Object>(
            Map.of("id", "1", field + "-name", name, field + "-city", city));
    saved = null;
    try (var m = TestMateu.withUis(Orders.class)) {
      var answer =
          JSON.valueToTree(
              m.run(
                  RunActionRqDto.builder()
                      .route("/untold/1/edit")
                      .consumedRoute("_empty")
                      .serverSideType(Orders.class.getName())
                      .actionId("action-on-editor-press")
                      .initiatorComponentId("x")
                      .componentState(Map.of("_route", "/1/edit", "_componentRoute", "/untold"))
                      .parameters(Map.of("initiatorState", state))
                      .build(),
                  TestIdentities.headersWithRoles("staff")));
      assertTrue(!answer.toString().contains("HUSH"), "" + answer);
      assertEquals(is, saved == null ? "" + answer : "" + Order.class.getField(field).get(saved));
    }
  }

  /** And in a step of a wizard, and inside an object of the page. */
  @ParameterizedTest(name = "{0} {1} {2}")
  @CsvSource({
    "steps,chosen,untouched,1/Ana/Palma/HUSH1", "steps,chosen,typed,1/Zoe/Palma/HUSH1",
    "steps,chosen,picked,2/Bea/Soller/HUSH2", "steps,chosen,beside,2/Bea/Soller/HUSH2",
    "steps,chosen,stranger,null/Eve/Inca/none", "steps,relation,untouched,1/Ana/Palma/HUSH1",
    "steps,relation,typed,1/Zoe/Palma/HUSH1", "steps,relation,picked,null/Bea/Soller/none",
    "trip,chosen,untouched,1/Ana/Palma/HUSH1", "trip,chosen,typed,1/Zoe/Palma/HUSH1",
    "trip,chosen,picked,2/Bea/Soller/HUSH2", "trip,chosen,beside,2/Bea/Soller/HUSH2",
    "trip,chosen,stranger,null/Eve/Inca/none", "trip,relation,untouched,1/Ana/Palma/HUSH1",
    "trip,relation,typed,1/Zoe/Palma/HUSH1", "trip,relation,picked,null/Bea/Soller/none",
  })
  void andWhereverAPageHasIt(String where, String field, String how, String is) throws Exception {
    var ana = Map.of("name", "Ana", "city", "Palma");
    var sent =
        switch (how) {
          case "picked", "beside" -> Map.of("name", "Bea", "city", "Soller", "credit", "F");
          case "stranger" -> Map.of("name", "Eve", "city", "Inca");
          default -> ana;
        };
    var state = new java.util.HashMap<String, Object>();
    var trip = where.equals("trip");
    var fields = new java.util.HashMap<String, Object>(Map.of("chosen", ana, "relation", ana));
    fields.put(field, sent);
    if (trip) {
      fields.put("place", "p");
      state.put("trip", fields);
    } else {
      state.putAll(fields);
      state.put("position", 0);
    }
    var name = (trip ? "trip-" : "") + field;
    if (how.equals("beside")) {
      state.put(name + "-name", "Ana");
      state.put(name + "-city", "Palma");
    } else if (how.equals("typed")) {
      state.put(name + "-name", "Zoe");
    }
    var ui = trip ? Around.class : Steps.class;
    var route = ui.getAnnotation(UI.class).value();
    saved = null;
    try (var mateu = TestMateu.withUis(ui)) {
      var answer = "";
      for (var action : trip ? List.of("take") : List.of("finish")) {
        answer =
            JSON.valueToTree(
                    mateu.run(
                        RunActionRqDto.builder()
                            .route(route)
                            .consumedRoute(route)
                            .serverSideType(ui.getName())
                            .actionId(action)
                            .initiatorComponentId("x")
                            .componentState(state)
                            .parameters(Map.of())
                            .build(),
                        TestIdentities.headersWithRoles("staff")))
                .toString();
      }
      assertTrue(!answer.contains("HUSH"), answer);
      if (is == null) {
        assertNull(saved, () -> "" + saved.chosen + saved.relation);
        assertTrue(answer.contains("can't") || answer.contains("could not be found"), answer);
      } else {
        assertEquals(is, saved == null ? answer : "" + Order.class.getField(field).get(saved));
      }
    }
  }

  /** The one a save would take, in the action of a page too; and with none it does not run. */
  @ParameterizedTest(name = "{0} {1}")
  @CsvSource({
    "relation,untouched,1/Ana/Palma/HUSH1",
    "relation,typed,1/Zoe/Palma/HUSH1",
    "relation,picked,null/Bea/Soller/none",
    "relation,beside,null/Bea/Soller/none",
    "relation,removed,null",
    "relation,loadedTyped,null/Zoe/Inca/none",
    "merged,picked,null/Bea/Soller/none",
    "merged,typed,1/Zoe/Palma/HUSH1",
    "part,untouched,1/Ana/Palma/HUSH1",
    "part,typed,1/Zoe/Palma/HUSH1",
    "part,picked,null/Bea/Soller/none",
    "part,loadedTyped,null/Zoe/Inca/none",
    "chosen,loadedTyped,null/Zoe/Inca/none",
    "chosen,twins,",
    "chosen,loadedOffered,2/Bea/Zed/HUSH2",
    "relation,loadedOffered,null/Bea/Zed/none",
    "part,loadedOffered,null/Bea/Zed/none",
    "chosen,loadedBack,2/Bea/Palma/HUSH2",
    "part,beside,null/Bea/Soller/none",
    // one that looks as the page's does is taken for it: nothing tells them apart
    "part,lookAlike,1/Ana/Palma/HUSH1",
    "relation,lookAlike,1/Ana/Palma/HUSH1",
    "chosen,untouched,1/Ana/Palma/HUSH1",
    "chosen,typed,1/Zoe/Palma/HUSH1",
    "chosen,picked,2/Bea/Soller/HUSH2",
    "chosen,pickedId,2/Bea/Soller/HUSH2",
    "chosen,beside,2/Bea/Soller/HUSH2",
    "chosen,stranger,null/Eve/Inca/none",
    "chosen,removed,null",
    "chosenMerged,picked,2/Bea/Soller/HUSH2",
    "chosenMerged,beside,2/Bea/Soller/HUSH2",
    "chosenMerged,stranger,null/Eve/Inca/none",
  })
  void soIsItInAPage(String field, String how, String is) throws Exception {
    var ana = Map.of("name", "Ana", "city", "Palma");
    var bea = Map.of("name", "Bea", "city", "Soller");
    var state = new java.util.HashMap<String, Object>();
    for (var one : java.util.List.of("relation", "merged", "chosen", "chosenMerged", "part")) {
      state.put(one, ana);
    }
    switch (how) {
      case "typed" -> state.put(field + "-name", "Zoe");
      case "picked" -> state.put(field, bea);
      case "pickedId" -> state.put(field, Map.of("id", 2, "name", "Bea", "city", "Soller"));
      case "beside" -> {
        state.put(field, bea);
        state.put(field + "-name", "Ana");
        state.put(field + "-city", "Palma");
      }
      case "stranger" -> state.put(field, Map.of("name", "Eve", "city", "Inca"));
      case "lookAlike" ->
          state.putAll(Map.of(field, ana, field + "-name", "Ana", field + "-city", "Palma"));
      case "twins" -> state.put(field, Map.of("name", "Twin", "city", "Inca"));
      case "loadedOffered", "loadedBack" -> {
        // the inputs are of the one that was loaded, and one of them was edited
        state.put(field, bea);
        state.put(field + "-name", "Bea");
        state.put(field + "-city", how.equals("loadedBack") ? "Palma" : "Zed");
      }
      case "loadedTyped" -> {
        state.put(field, Map.of("name", "Eve", "city", "Inca"));
        state.put(field + "-name", "Zoe");
        state.put(field + "-city", "Inca");
      }
      case "removed" -> state.put(field, null);
      default -> {}
    }
    saved = null;
    try (var mateu = TestMateu.withUis(Page.class)) {
      var answer =
          JSON.valueToTree(
                  mateu.run(
                      RunActionRqDto.builder()
                          .route("/untold-page")
                          .consumedRoute("/untold-page")
                          .serverSideType(Page.class.getName())
                          .actionId("take")
                          .initiatorComponentId("x")
                          .componentState(state)
                          .parameters(Map.of())
                          .build(),
                      TestIdentities.headersWithRoles("staff")))
              .toString();
      assertTrue(!answer.contains("HUSH"), answer);
      if (is == null) {
        assertNull(saved, answer);
        assertTrue(answer.contains("can't") || answer.contains("could not be found"), answer);
      } else {
        assertEquals(is, saved == null ? answer : "" + Order.class.getField(field).get(saved));
      }
    }
  }

  @ParameterizedTest(name = "{0} {1} {2}")
  @CsvSource({
    // R: may not read the id; N: it is not drawn, and is told
    "edit,relation,untouched,1/Ana/Palma/HUSH1",
    "edit,relation,typed,1/Zoe/Palma/HUSH1",
    "edit,relation,picked,",
    "edit,relation,pickedId,",
    "edit,relation,removed,null",
    "edit,merged,untouched,1/Ana/Palma/HUSH1",
    "edit,merged,typed,1/Zoe/Palma/HUSH1",
    "edit,merged,picked,",
    "edit,merged,pickedId,",
    "edit,merged,removed,null",
    "edit,chosen,untouched,1/Ana/Palma/HUSH1",
    "edit,chosen,typed,1/Zoe/Palma/HUSH1",
    "edit,chosen,picked,2/Bea/Soller/HUSH2",
    "edit,chosen,pickedId,2/Bea/Soller/HUSH2",
    "edit,chosen,removed,null",
    "edit,chosen,stranger,",
    "edit,chosenMerged,untouched,1/Ana/Palma/HUSH1",
    "edit,chosenMerged,typed,1/Zoe/Palma/HUSH1",
    "edit,chosenMerged,picked,2/Bea/Soller/HUSH2",
    "edit,chosenMerged,pickedId,2/Bea/Soller/HUSH2",
    "edit,chosenMerged,removed,null",
    "edit,hiddenMerged,untouched,1/Ana/Palma/HUSH1",
    "edit,hiddenMerged,typed,1/Zoe/Palma/HUSH1",
    "edit,hiddenMerged,picked,",
    "edit,hiddenMerged,pickedId,",
    "edit,hiddenChosen,untouched,1/Ana/Palma/HUSH1",
    "edit,hiddenChosen,picked,",
    "edit,hiddenChosen,pickedId,2/Bea/Soller/HUSH2",
    "create,chosen,picked,2/Bea/Soller/HUSH2",
    "create,chosenMerged,picked,2/Bea/Soller/HUSH2",
    "create,chosenMerged,stranger,null/Eve/Inca/none",
    "create,hiddenChosen,pickedId,2/Bea/Soller/HUSH2",
  })
  void oneThatWasPickedIsNeverWrittenOverTheOneThereWas(
      String action, String field, String how, String is) throws Exception {
    try (var m = TestMateu.withUis(Orders.class)) {
      var route = action.equals("create") ? "/untold/new" : "/untold/1/edit";
      ObjectNode state = null;
      for (var one : ask(m, route, "", Map.of()).findValues("initialData")) {
        if (one.has("relation")) {
          state = one.deepCopy();
        }
      }
      var bea = JSON.createObjectNode().put("name", "Bea").put("city", "Soller");
      switch (how) {
        case "typed" -> state.put(field + "-name", "Zoe");
        case "picked" -> state.set(field, bea);
        case "pickedId" -> state.set(field, bea.put("id", 2));
        case "stranger" -> state.set(field, bea.put("name", "Eve").put("city", "Inca"));
        case "removed" -> state.putNull(field);
        default -> {}
      }
      saved = null;
      var answer =
          ask(
              m,
              route,
              action.equals("create") ? "create" : "save",
              Map.of("initiatorState", JSON.convertValue(state, Map.class)));
      assertTrue(!answer.toString().contains("HUSH"), "" + answer);
      if (is == null) {
        assertNull(saved, "" + answer);
      } else {
        assertEquals(is, saved == null ? "" + answer : "" + Order.class.getField(field).get(saved));
      }
    }
  }
}
