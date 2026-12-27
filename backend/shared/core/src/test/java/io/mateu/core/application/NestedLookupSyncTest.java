package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.Searchable;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * A lookup of a nested form is searched as one of the page's own: the page declares the action the
 * field draws, and the server answers it, at any depth and wherever the form is.
 */
class NestedLookupSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());

  /** Says which field it is asked for. */
  public static class Cities implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(new Option("PMI", "Palma of " + fieldName));
    }
  }

  public static class Line {
    public String text = "t";

    @Lookup(search = Cities.class)
    public String place;
  }

  public static class Address {
    @Lookup(search = Cities.class)
    public String city;

    @Searchable(selector = SearchableMultiSyncTest.HotelSelector.class)
    public String hotel;
  }

  /** Answers with what it holds, so the state it is given shows. */
  public static class Supplier implements LookupOptionsSupplier {
    public String name = "none";

    @Lookup public String city;

    @Lookup(search = Cities.class)
    @EyesOnly(roles = "boss")
    public String secret;

    @Lookup(search = Cities.class)
    @Hidden
    public String undrawn;

    public Address address = new Address();

    @InlineEditing public List<Line> lines = new ArrayList<>(List.of(new Line()));

    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(new Option("own", fieldName + " of " + name));
    }
  }

  @UI("/nested-lookup")
  public static class Page {
    public Supplier supplier = new Supplier();

    @EyesOnly(roles = "boss")
    public Address closed = new Address();

    @Hidden public Address undrawn = new Address();
  }

  public static class Purchase implements Identifiable {
    public String id = "1";
    public Supplier supplier = new Supplier();

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/nested-lookup-crud")
  public static class Purchases extends AutoCrud<Purchase> {
    @Override
    public CrudStore<Purchase> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Purchase> findById(String id) {
          return Optional.of(new Purchase());
        }

        @Override
        public String save(Purchase entity) {
          return entity.id;
        }

        @Override
        public List<Purchase> findAll() {
          return List.of(new Purchase());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @UI("/nested-lookup-view")
  public static class Editable extends AutoEditableView<Purchase> {
    @Override
    public Purchase load(HttpRequest httpRequest) {
      return new Purchase();
    }

    @Override
    public void persist(Purchase entity, HttpRequest httpRequest) {}
  }

  public static class First implements WizardStep {
    public Supplier supplier = new Supplier();

    @Searchable(selector = SearchableMultiSyncTest.HotelSelector.class)
    public List<String> hotels = new ArrayList<>(List.of("h1"));
  }

  public static class Done implements WizardStep {
    public String thanks = "thanks";
  }

  @UI("/nested-lookup-wizard")
  public static class Steps extends Wizard {
    public First first = new First();
    public Done done = new Done();

    @WizardCompletionAction
    public Object finish() {
      return this;
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Page.class, Purchases.class, Editable.class, Steps.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static JsonNode load(String route) {
    var rq = RunActionRqDto.builder().route(route).initiatorComponentId("x");
    if (route.startsWith("/nested-lookup-crud")) {
      rq.consumedRoute("/nested-lookup-crud").serverSideType(Purchases.class.getName());
    }
    if (route.startsWith("/nested-lookup-view")) {
      rq.consumedRoute("/nested-lookup-view").serverSideType(Editable.class.getName());
    }
    return JSON.valueToTree(mateu.run(rq.build()));
  }

  /** The innermost server-side component around the field: the one its actions go to. */
  private static JsonNode around(JsonNode node, String fieldId, JsonNode within) {
    if (node.isObject()) {
      if (node.hasNonNull("serverSideType") && node.has("actions")) {
        within = node;
      }
      if (fieldId.equals(node.path("fieldId").asText())) {
        return within;
      }
    }
    for (var child : node) {
      var found = around(child, fieldId, within);
      if (found != null) {
        return found;
      }
    }
    return null;
  }

  @SuppressWarnings("unchecked")
  private static JsonNode ask(String route, String type, String action, Object state, String role) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .serverSideType(type)
                .actionId(action)
                .componentState(state == null ? null : JSON.convertValue(state, Map.class))
                .parameters(Map.of("searchText", "", "page", 0, "size", 10))
                .build(),
            TestIdentities.headersWithRoles(role)));
  }

  @ParameterizedTest(name = "{0} {1}")
  @CsvSource({
    "/nested-lookup,supplier-city,city of Acme",
    "/nested-lookup,supplier-address-city,Palma of city",
    "/nested-lookup-crud/new,supplier-city,city of Acme",
    "/nested-lookup-crud/new,supplier-address-city,Palma of city",
    "/nested-lookup-crud/1/edit,supplier-city,city of Acme",
    "/nested-lookup-crud/1/edit,supplier-address-city,Palma of city",
    "/nested-lookup-view/edit,supplier-city,city of Acme",
    "/nested-lookup-view/edit,supplier-address-city,Palma of city",
    "/nested-lookup-wizard,supplier-city,city of Acme",
    "/nested-lookup-wizard,supplier-address-city,Palma of city",
  })
  void theFieldsSearchIsDeclaredAndAnswered(String route, String field, String option) {
    var page = around(load(route), field, null);
    assertThat(page).as("the form drawing " + field).isNotNull();
    var action = "search-" + field;
    assertThat(page.path("actions").findValuesAsText("id")).contains(action);
    var state =
        (com.fasterxml.jackson.databind.node.ObjectNode) page.path("initialData").deepCopy();
    state.put("supplier-name", "Acme");
    var answer = ask(route, page.path("serverSideType").asText(), action, state, "bob");
    assertThat(answer.at("/fragments/0/data/" + field + "/content/0/label").asText())
        .as("" + answer)
        .isEqualTo(option);
  }

  @ParameterizedTest(name = "{0}")
  @CsvSource({
    "/nested-lookup",
    "/nested-lookup-crud/new",
    "/nested-lookup-crud/1/edit",
    "/nested-lookup-view/edit",
    "/nested-lookup-wizard",
  })
  void theFieldsSelectorOpens(String route) {
    var field = "supplier-address-hotel";
    var page = around(load(route), field, null);
    assertThat(page.path("actions").findValuesAsText("id"))
        .contains("codesearch-" + field, "code-" + field);
    var answer =
        ask(
            route,
            page.path("serverSideType").asText(),
            "codesearch-" + field,
            page.path("initialData"),
            "bob");
    assertThat(answer.toString()).contains("Dialog").contains("\"" + field + "\"");
  }

  @Test
  void aStepsOwnSelectorOpensToo() {
    var state = around(load("/nested-lookup-wizard"), "hotels", null).path("initialData");
    var answer =
        ask("/nested-lookup-wizard", Steps.class.getName(), "codesearch-hotels", state, "bob");
    assertThat(answer.toString()).contains("Dialog").contains("Add selected");
  }

  @Test
  void theColumnOfItsListIsSearchedToo() {
    var page = around(load("/nested-lookup"), "supplier-lines", null);
    assertThat(page.path("actions").findValuesAsText("id")).contains("search-supplier-lines-*");
    var answer =
        ask(
            "/nested-lookup",
            Page.class.getName(),
            "search-supplier-lines-place",
            page.path("initialData"),
            "bob");
    assertThat(answer.at("/fragments/0/data/supplier-lines-place/content/0/value").asText())
        .isEqualTo("PMI");
  }

  @ParameterizedTest(name = "{0}")
  @CsvSource({
    "search-closed-city",
    "codesearch-closed-hotel",
    "code-closed-hotel",
    "search-supplier-secret",
    "search-undrawn-city",
    "search-supplier-undrawn",
    "search-supplier-name",
    "search-supplier-nothing",
    "search-nothing-city",
  })
  void whatIsNotDrawnForTheCallerIsRefused(String action) {
    assertThat(load("/nested-lookup").toString()).doesNotContain("\"" + action + "\"");
    assertThatThrownBy(() -> ask("/nested-lookup", Page.class.getName(), action, Map.of(), "bob"))
        .isInstanceOf(MateuForbiddenException.class);
  }

  @ParameterizedTest(name = "{0}")
  @CsvSource({"search-closed-city", "search-supplier-secret"})
  void whoMaySeeItSearchesIt(String action) {
    var answer = ask("/nested-lookup", Page.class.getName(), action, Map.of(), "boss");
    assertThat(answer.toString()).contains("PMI");
  }
}
