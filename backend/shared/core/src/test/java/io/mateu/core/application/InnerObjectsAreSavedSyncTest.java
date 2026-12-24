package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * An object a record has is drawn as part of its form, and the browser says what was changed by the
 * flattened name ({@code address-city}) next to the object as it was sent.
 */
class InnerObjectsAreSavedSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  public static class Geo {
    public String zone = "z1";

    @ReadOnlyUnless(roles = "boss")
    public String grid = "g1";
  }

  public static class Address {
    public String street = "s1";
    public String city = "c1";

    @EyesOnly(roles = "boss")
    public String secret = "x1";

    @ReadOnlyUnless(roles = "boss")
    public String fixed = "f1";

    public Geo geo = new Geo();
  }

  public record Phone(String country, @ReadOnlyUnless(roles = "boss") String number) {}

  public static class Base implements Identifiable {
    public String id = "1";
    public String name = "n1";
    public Address address = new Address();
    public Phone phone = new Phone("34", "971");
    public Optional<Geo> maybe = Optional.of(new Geo());
    public Address none;
    public Map<String, String> texts = new LinkedHashMap<>(Map.of("es-ES", "hola"));

    @Override
    public String id() {
      return id;
    }

    String said() {
      return String.join(
          " ",
          name,
          said(address),
          phone.country + "/" + phone.number,
          maybe.map(g -> g.zone + "/" + g.grid).orElse("-"),
          none == null ? "-" : said(none),
          texts.toString());
    }

    private static String said(Address a) {
      return String.join("/", a.street, a.city, a.secret, a.fixed, a.geo.zone, a.geo.grid);
    }
  }

  static Base saved;

  @UI("/inner-crud")
  public static class InnerCrud extends AutoCrud<Base> {
    @Override
    public CrudStore<Base> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Base> findById(String id) {
          return "1".equals(id) ? Optional.of(new Base()) : Optional.empty();
        }

        @Override
        public String save(Base entity) {
          saved = entity;
          return entity.id;
        }

        @Override
        public List<Base> findAll() {
          return List.of(new Base());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @UI("/inner-view")
  public static class InnerView extends AutoEditableView<Base> {
    @Override
    public Base load(HttpRequest httpRequest) {
      return new Base();
    }

    @Override
    public void persist(Base entity, HttpRequest httpRequest) {
      saved = entity;
    }
  }

  @BeforeEach
  void nothingSaved() {
    saved = null;
  }

  private static JsonNode ask(
      TestMateu mateu, String role, String route, Class<?> type, String action, Object state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("/" + route.split("/")[1])
                .serverSideType(type.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(Map.of())
                .parameters(state == null ? Map.of() : Map.of("initiatorState", state))
                .build(),
            TestIdentities.headersWithRoles(role)));
  }

  static final String STORED = "n1 s1/c1/x1/f1/z1/g1 34/971 z1/g1 - {es-ES=hola}";

  @ParameterizedTest(name = "{0} {1} {2}={3}")
  @CsvSource({
    "crud,staff,name,n2,n1 s1,n2 s1",
    "crud,staff,address-city,c2,/c1/,/c2/",
    "crud,boss,address-city,c2,/c1/,/c2/",
    "crud,staff,address-city,'',/c1/,//",
    "crud,staff,address-geo-zone,z2,f1/z1,f1/z2",
    "crud,staff,phone-country,35,34/,35/",
    "crud,staff,maybe-zone,z2,971 z1,971 z2",
    "crud,staff,none-city,c2,- {,s1/c2/x1/f1/z1/g1 {",
    "crud,staff,none-city,'',- {,- {",
    // a client that edits the object itself, and leaves the other as it came
    "crud,staff,address/city,c2,/c1/,/c2/",
    "crud,staff,address/geo/zone,z2,f1/z1,f1/z2",
    "crud,staff,address/fixed,forged,-,-",
    // what is not theirs is not theirs by this name either
    "crud,staff,address-secret,forged,-,-",
    "crud,staff,address-fixed,forged,-,-",
    "crud,staff,address-geo-grid,forged,-,-",
    "crud,staff,phone-number,forged,-,-",
    "crud,staff,maybe-grid,forged,-,-",
    "crud,boss,address-secret,x2,/x1/,/x2/",
    "crud,boss,address-geo-grid,g2,z1/g1 34,z1/g2 34",
    "crud,boss,phone-number,972,971,972",
    "view,staff,address-city,c2,/c1/,/c2/",
    "view,staff,address-geo-zone,z2,f1/z1,f1/z2",
    "view,staff,address-fixed,forged,-,-",
  })
  void whatWasChangedInsideIsSaved(
      String kind, String role, String key, String value, String was, String is) {
    var type = kind.equals("crud") ? InnerCrud.class : InnerView.class;
    var route = kind.equals("crud") ? "/inner-crud/1/edit" : "/inner-view";
    try (var mateu = TestMateu.withUis(type)) {
      var form = ask(mateu, role, route, type, "", null);
      ObjectNode state = null;
      for (var one : form.findValues("initialData")) {
        if (one.has("address")) {
          state = (ObjectNode) one.deepCopy();
        }
      }
      if (state == null) {
        for (var one : form.findValues("state")) {
          if (one.has("address")) {
            state = (ObjectNode) one.deepCopy();
          }
        }
      }
      var at = state;
      var path = key.split("/");
      for (int i = 0; i < path.length - 1; i++) {
        at = (ObjectNode) at.get(path[i]);
      }
      at.put(path[path.length - 1], value);
      if (key.contains("-") && !key.startsWith("none") && !key.startsWith("maybe")) {
        // and with the object changed too, to something else: the input is what the user wrote
        var both = state.deepCopy();
        var inside = (ObjectNode) both;
        var steps = key.split("-");
        for (int i = 0; i < steps.length - 1; i++) {
          inside = (ObjectNode) inside.get(steps[i]);
        }
        inside.put(steps[steps.length - 1], "other");
        ask(mateu, role, route, type, "save", JSON.convertValue(both, Map.class));
        assertEquals(STORED.replace(was, is), saved == null ? null : saved.said(), "" + both);
        saved = null;
      }
      if (key.contains("-")) {
        // and with the flattened names alone
        var alone = state.deepCopy();
        alone.remove(List.of("address", "phone", "maybe", "none"));
        ask(mateu, role, route, type, "save", JSON.convertValue(alone, Map.class));
        assertEquals(STORED.replace(was, is), saved == null ? null : saved.said(), "" + alone);
        saved = null;
      }
      ask(mateu, role, route, type, "save", JSON.convertValue(state, Map.class));
      assertEquals(STORED.replace(was, is), saved == null ? null : saved.said(), "" + state);
    }
  }
}
