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
          Stream.of(r(1), r(2))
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

    @Lookup(search = Ns.class)
    @ManyToOne(cascade = CascadeType.MERGE)
    public N hiddenChosen;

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
