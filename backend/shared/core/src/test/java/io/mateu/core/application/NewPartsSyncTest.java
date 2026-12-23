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
import io.mateu.uidl.annotations.PrimaryKey;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.persistence.CascadeType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.ManyToOne;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * An object that is part of a new record, or of a new row, asks for its id: only a database's is
 * not asked for.
 */
class NewPartsSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  public static class Address {
    public String id;
    public String name;
  }

  public static class Keyed {
    @PrimaryKey public String code;
    public String name;
  }

  public static class Generated {
    @GeneratedValue public Long id;
    public String name;
  }

  public static class Customer {
    public String id;
    public String name;
    public String city;
  }

  public static class Country {
    @jakarta.persistence.Id public String code;
    public String name;
  }

  public static class Line {
    public String what;
    public Address address = new Address();
    public Keyed keyed = new Keyed();
    public Generated generated = new Generated();
  }

  public static class Order implements Identifiable {
    public String id = "9";
    public Address address = new Address();
    public Keyed keyed = new Keyed();
    public Generated generated = new Generated();

    @ManyToOne(cascade = CascadeType.MERGE)
    public Customer customer;

    @ManyToOne(cascade = CascadeType.ALL)
    public Country country;

    public List<Line> lines = new ArrayList<>();

    @Override
    public String id() {
      return id;
    }
  }

  static Order saved;

  @UI("/new-parts")
  public static class Orders extends AutoCrud<Order> {
    @Override
    public CrudStore<Order> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Order> findById(String id) {
          return Optional.empty();
        }

        @Override
        public String save(Order entity) {
          saved = entity;
          return entity.id;
        }

        @Override
        public List<Order> findAll() {
          return List.of();
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @BeforeEach
  void nothingSaved() {
    saved = null;
  }

  private static JsonNode ask(String action, Object state, Map<String, Object> parameters) {
    try (var mateu = TestMateu.withUis(Orders.class)) {
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route("/new-parts/new")
                  .consumedRoute("/new-parts")
                  .serverSideType(Orders.class.getName())
                  .actionId(action)
                  .initiatorComponentId("x")
                  .componentState(JSON.convertValue(state, Map.class))
                  .parameters(parameters)
                  .build(),
              TestIdentities.headersWithRoles("staff")));
    }
  }

  private static JsonNode create(ObjectNode state) {
    return ask("create", Map.of(), Map.of("initiatorState", JSON.convertValue(state, Map.class)));
  }

  @Test
  void aNewRecordAsksForIt() {
    var inputs = ask("", Map.of(), Map.of()).findValuesAsText("fieldId");
    assertTrue(
        inputs.containsAll(List.of("address-id", "address-name", "keyed-code")), "" + inputs);
    assertTrue(inputs.contains("generated-name"), "" + inputs);
    assertTrue(!inputs.contains("generated-id") && !inputs.contains("id"), "" + inputs);
    create(JSON.createObjectNode().put("address-id", "ES").put("keyed-code", "K1"));
    assertEquals("ES/K1", saved.address.id + "/" + saved.keyed.code);
  }

  @Test
  void aNewRowAsksForIt() {
    var inputs = ask("lines_add", Map.of("lines", List.of()), Map.of()).findValuesAsText("fieldId");
    assertTrue(
        inputs.containsAll(List.of("address-id", "address-name", "keyed-code")), "" + inputs);
    assertTrue(inputs.contains("generated-name") && !inputs.contains("generated-id"), "" + inputs);
    var typed = Map.of("what", "w", "address-id", "ES", "keyed-code", "K1");
    var answer = ask("lines_create", Map.of("lines", List.of()), Map.of("initiatorState", typed));
    var lines = answer.findValue("lines");
    assertEquals(1, lines == null ? 0 : lines.size(), "" + answer);
    var state = JSON.createObjectNode();
    state.set("lines", lines);
    create(state);
    var line = saved.lines.get(0);
    assertEquals("w/ES/K1", line.what + "/" + line.address.id + "/" + line.keyed.code);
  }

  /** The store would write what the form says over whoever has that id. */
  @ParameterizedTest
  @ValueSource(strings = {"", "Zed"})
  void norByAnyOtherName(String name) {
    var answer =
        create(JSON.createObjectNode().put("country-code", "ES").put("country-name", name));
    assertNull(saved);
    assertTrue(answer.toString().contains("would be written over"), "" + answer);
    // the client that says which one it is, whole
    var state = JSON.createObjectNode();
    state.set("country", JSON.createObjectNode().put("code", "ES").put("name", "Spain"));
    create(state);
    assertEquals("ES/Spain", saved.country.code + "/" + saved.country.name);
  }

  @ParameterizedTest
  @ValueSource(strings = {"", "Zed"})
  void anIdThatMayBeOfOneThereIsIsNotWrittenOver(String name) {
    var answer =
        create(
            JSON.createObjectNode()
                .put("customer-id", "2")
                .put("customer-name", name)
                .put("customer-city", ""));
    assertNull(saved);
    assertTrue(answer.toString().contains("would be written over"), "" + answer);
  }
}
