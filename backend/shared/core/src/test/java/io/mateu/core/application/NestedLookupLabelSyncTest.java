package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** A lookup of a nested form shows its label when the page loads. */
class NestedLookupLabelSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());

  public static class Cities implements LookupLabelSupplier {
    @Override
    public String label(String fieldName, Object id, HttpRequest httpRequest) {
      return "Palma (" + id + ")";
    }
  }

  public static class Address {
    @Lookup(label = Cities.class)
    public String city = "PMI";
  }

  public static class Supplier implements LookupLabelSupplier {
    @Lookup(label = Cities.class)
    public String city = "PMI";

    @Lookup public String own = "o1";

    public Address address = new Address();

    @Hidden public Address undrawn = new Address();

    @Override
    public String label(String fieldName, Object id, HttpRequest httpRequest) {
      return "own " + fieldName + " " + id;
    }
  }

  @UI("/nested-label")
  public static class Page {
    public Supplier supplier = new Supplier();
  }

  public static class Purchase implements Identifiable {
    public String id = "1";
    public Supplier supplier = new Supplier();

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/nested-label-crud")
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

  @UI("/nested-label-view")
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
  }

  public static class Done implements WizardStep {
    public String thanks = "thanks";
  }

  @UI("/nested-label-wizard")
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
    if (route.startsWith("/nested-label-crud")) {
      rq.consumedRoute("/nested-label-crud").serverSideType(Purchases.class.getName());
    }
    if (route.startsWith("/nested-label-view")) {
      rq.consumedRoute("/nested-label-view").serverSideType(Editable.class.getName());
    }
    return JSON.valueToTree(mateu.run(rq.build()));
  }

  @ParameterizedTest(name = "{0}")
  @CsvSource({
    "/nested-label",
    "/nested-label-crud/1",
    "/nested-label-crud/1/edit",
    "/nested-label-view",
    "/nested-label-view/edit",
    "/nested-label-wizard",
  })
  void theLabelsOfNestedLookupsComeWithThePage(String route) {
    var answer = load(route);
    for (var expected :
        List.of(
            List.of("supplier-city", "Palma (PMI)"),
            List.of("supplier-own", "own own o1"),
            List.of("supplier-address-city", "Palma (PMI)"))) {
      var id = expected.get(0);
      assertThat(answer.findValues(id + "-label"))
          .as(id + " in " + answer)
          .extracting(JsonNode::asText)
          .contains(expected.get(1));
    }
  }

  @Test
  void whatIsNotDrawnHasNoLabel() {
    assertThat(load("/nested-label").findValue("supplier-undrawn-city-label")).isNull();
  }
}
