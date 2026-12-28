package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** A search that arrives with no parameters is an empty search. */
class SearchWithoutParametersSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());

  /** Says what it was asked. */
  public static class Cities implements LookupOptionsSupplier {
    @Override
    public ListingData<Option> search(
        String fieldName, String searchText, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.of(
          new Option("PMI", "'" + searchText + "' " + pageable.page() + " of " + fieldName));
    }
  }

  public static class Address {
    @Lookup(search = Cities.class)
    public String city;
  }

  @UI("/search-bare")
  public static class Page {
    @Lookup(search = Cities.class)
    public String city;

    public Address address = new Address();
  }

  public static class First implements WizardStep {
    @Lookup(search = Cities.class)
    public String city;

    public Address address = new Address();
  }

  public static class Done implements WizardStep {
    public String thanks = "";
  }

  @UI("/search-bare-steps")
  public static class Steps extends Wizard {
    public First first = new First();
    public Done done = new Done();

    @WizardCompletionAction
    public Object finish() {
      return this;
    }
  }

  @ParameterizedTest(name = "{0} {2}")
  @CsvSource({
    "/search-bare,io.mateu.core.application.SearchWithoutParametersSyncTest$Page,city",
    "/search-bare,io.mateu.core.application.SearchWithoutParametersSyncTest$Page,address-city",
    "/search-bare-steps,io.mateu.core.application.SearchWithoutParametersSyncTest$Steps,address-city",
  })
  void itIsAnEmptySearch(String route, String type, String field) {
    try (var mateu = TestMateu.withUis(Page.class, Steps.class)) {
      JsonNode answer =
          JSON.valueToTree(
              mateu.run(
                  RunActionRqDto.builder()
                      .route(route)
                      .serverSideType(type)
                      .actionId("search-" + field)
                      .build()));
      assertThat(answer.at("/fragments/0/data/" + field + "/content/0/label").asText())
          .as("" + answer)
          .startsWith("'' 0 of ");
    }
  }
}
