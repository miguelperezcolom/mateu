package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.importwizard.ImportWizard;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.AppContext;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** A CSV gives a user no field that their roles do not, and the answer does not say which. */
class ImportByRoleSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  public static class Product {
    public String name;

    @EyesOnly(roles = "boss")
    public String margin = "m-class";

    @ReadOnlyUnless(roles = "boss")
    public String lock = "l-class";

    @ReadOnly public String fixed = "f-class";
    @Hidden public String code = "c-class";

    @Override
    public String toString() {
      return String.join("/", name, margin, lock, fixed, code);
    }
  }

  public static class Needy {
    public String name;

    @EyesOnly(roles = "boss")
    @NotBlank
    public String margin;

    @ReadOnlyUnless(roles = "boss")
    @Max(3)
    public int limit = 5;
  }

  static List<?> imported;

  @UI("/import-roles")
  public static class Products extends ImportWizard<Product> {
    @Override
    protected void importRows(List<Product> rows, HttpRequest httpRequest) {
      imported = rows;
    }
  }

  @UI("/import-needy")
  public static class Needies extends ImportWizard<Needy> {
    @Override
    protected void importRows(List<Needy> rows, HttpRequest httpRequest) {
      imported = rows;
    }
  }

  public static class Customer {
    public String name = "Ana";

    @EyesOnly(roles = "boss")
    public String credit = "HUSH";
  }

  public static class Customers implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(new Option(new Customer(), "Ana"));
    }
  }

  @UI("/context-roles")
  public static class ContextApp {
    @Menu String home = "/";
    @AppContext Customers customer;
  }

  @BeforeEach
  void nothingImported() {
    imported = null;
  }

  private static JsonNode ask(Class<?> type, String role, String action, Object state) {
    var route = type.getAnnotation(UI.class).value();
    try (var mateu = TestMateu.withUis(type)) {
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route(route)
                  .consumedRoute(action.isEmpty() ? "" : route)
                  .serverSideType(type.getName())
                  .actionId(action)
                  .initiatorComponentId("x")
                  .componentState(state == null ? Map.of() : JSON.convertValue(state, Map.class))
                  .parameters(Map.of())
                  .build(),
              TestIdentities.headersWithRoles(role)));
    }
  }

  private static ObjectNode state(JsonNode answer) {
    for (var key : List.of("initialData", "state")) {
      for (var one : answer.findValues(key)) {
        if (one.has("position")) {
          return (ObjectNode) one.deepCopy();
        }
      }
    }
    throw new AssertionError("" + answer);
  }

  private static JsonNode mapped(Class<?> type, String role, String csv) {
    return ask(type, role, "next", state(ask(type, role, "", null)).put("pasted", csv));
  }

  private static final String CSV = "name,margin,lock,fixed,code\nA,M,L,F,C\n";

  @ParameterizedTest
  @CsvSource({"staff,A/m-class/l-class/F/C,2", "boss,A/M/L/F/C,0"})
  void onlyWhatTheirRolesGiveIsImported(String role, String is, int leftOut) {
    var mapping = mapped(Products.class, role, CSV);
    assertEquals(
        role.equals("boss"), mapping.toString().contains("\"value\":\"margin\""), "" + mapping);
    assertEquals(
        role.equals("boss"), mapping.toString().contains("\"value\":\"lock\""), "" + mapping);
    var checked = state(ask(Products.class, role, "next", state(mapping)));
    assertEquals(leftOut, checked.path("columnsLeftOut").asInt(-1), "" + checked);
    ask(Products.class, role, "doImport", checked);
    assertEquals("[" + is + "]", "" + imported);
  }

  @Test
  void aNameTheirRolesDoNotGiveIsAnsweredAsOneThatIsNoField() {
    var answers = new java.util.ArrayList<String>();
    for (var name : List.of("margin", "nothing", "lock")) {
      var state = state(mapped(Products.class, "staff", CSV));
      ((ObjectNode) state.withArray("mappings").get(1)).put("targetField", name);
      var checked = state(ask(Products.class, "staff", "next", state));
      assertEquals(0, checked.path("validRows").asInt(-1), "" + checked);
      answers.add(
          checked.path("columnsLeftOut")
              + checked.path("issues").toString().replace("\"value\":\"" + name + "\"", "NAME"));
      ask(Products.class, "staff", "doImport", checked);
      assertEquals("[]", "" + imported);
    }
    assertTrue(answers.get(0).contains("Unknown target field"), answers.get(0));
    assertEquals(answers.get(1), answers.get(0));
    assertEquals(answers.get(1), answers.get(2));
  }

  @Test
  void aRowThatNeedsWhatTheyMayNotGiveIsNotImported() {
    var mapping = state(mapped(Needies.class, "staff", "name,margin\nA,M\n"));
    var checked = state(ask(Needies.class, "staff", "next", mapping));
    var issues = checked.path("issues");
    assertEquals(2, issues.size(), "" + issues);
    assertTrue(issues.toString().contains("Must be at most 3"), "" + issues);
    var unseen = issues.get(1);
    assertEquals("This row needs a value that you can't give", unseen.path("problem").asText());
    assertEquals("", unseen.path("column").asText() + unseen.path("value").asText());
    assertTrue(!issues.toString().contains("margin"), "" + issues);
    ask(Needies.class, "staff", "doImport", checked);
    assertEquals("[]", "" + imported);
  }

  @ParameterizedTest
  @CsvSource({"staff,''", "staff,_appcontext-search-customer", "boss,_appcontext-search-customer"})
  void theContextsOptionsSayWhatTheirUserMayRead(String role, String action) {
    var answer = ask(ContextApp.class, role, action, null).toString();
    assertTrue(answer.contains("\"name\":\"Ana\""), answer);
    assertEquals(role.equals("boss"), answer.contains("HUSH"), answer);
  }
}
