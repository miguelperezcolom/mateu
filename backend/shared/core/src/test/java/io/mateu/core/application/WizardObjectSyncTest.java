package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.Message;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * An object in a step of a wizard is the form of its fields, as in any other page: what its inputs
 * read is in the state by the names they have, and what is typed in them reaches the object.
 */
class WizardObjectSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  public static class Geo {
    public String zone = "z1";
  }

  public static class Address {
    public String street = "Sol";
    public String city = "Palma";
    public Geo geo = new Geo();
  }

  public static class Where implements WizardStep {
    public String note = "n";
    public Address address = new Address();
  }

  public record Recorded(String note, Address address) implements WizardStep {}

  public static class Done implements WizardStep {
    public String thanks = "";
  }

  private static String said(Address one) {
    return one.street + "/" + one.city + "/" + one.geo.zone;
  }

  @UI("/wizard-object")
  public static class InAClass extends Wizard {
    public Where first = new Where();
    public Done done = new Done();
    public Done last = new Done();

    @WizardCompletionAction
    public Object finish() {
      return new Message("finished " + said(first.address));
    }
  }

  @UI("/wizard-object-record")
  public static class InARecord extends Wizard {
    public Recorded first = new Recorded("n", new Address());
    public Done done = new Done();
    public Done last = new Done();

    @WizardCompletionAction
    public Object finish() {
      return new Message("finished " + said(first.address()));
    }
  }

  private static JsonNode ask(TestMateu mateu, Class<?> type, String action, ObjectNode state) {
    var route = type == InAClass.class ? "/wizard-object" : "/wizard-object-record";
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route)
                .serverSideType(type.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(Map.of())
                .build()));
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

  @ParameterizedTest
  @ValueSource(classes = {InAClass.class, InARecord.class})
  void itsFieldsAreFilledAndWhatIsTypedReachesIt(Class<?> type) {
    try (var mateu = TestMateu.withUis(type)) {
      var opened = ask(mateu, type, "", JSON.createObjectNode());
      var inputs = opened.findValuesAsText("fieldId");
      assertTrue(
          inputs.containsAll(List.of("address-street", "address-city", "address-geo-zone")),
          "" + inputs);
      assertTrue(!inputs.contains("address"), "" + inputs);
      var state = state(opened);
      assertEquals("Palma", state.path("address-city").asText(), "" + state);
      assertEquals("z1", state.path("address-geo-zone").asText(), "" + state);
      assertEquals("Sol", state.path("address").path("street").asText(), "" + state);

      state = state(ask(mateu, type, "next", state.put("address-city", "Inca")));
      state = state(ask(mateu, type, "back", state));
      assertEquals("Inca", state.path("address-city").asText(), "" + state);
      assertEquals("Sol", state.path("address-street").asText(), "" + state);
      state = state(ask(mateu, type, "next", state.put("address-geo-zone", "z2")));
      state = state(ask(mateu, type, "next", state));
      assertTrue(
          ask(mateu, type, "finish", state).toString().contains("finished Sol/Inca/z2"),
          "" + state);
    }
  }
}
