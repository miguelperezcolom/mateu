package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import jakarta.persistence.CascadeType;
import jakarta.persistence.ManyToOne;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** A reference inside a part, a part inside a reference, and ids of other types. */
class DeepReferencesSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  public static class Card {
    public Long id;
    public String number;

    @EyesOnly(roles = "boss")
    public String pin = "none";
  }

  public static class Customer {
    public Long id;
    public String name;
    public Card card;

    @Override
    public String toString() {
      return id
          + "/"
          + name
          + "/"
          + (card == null ? null : card.id + "/" + card.number + "/" + card.pin);
    }
  }

  public static class Trip {
    public String place;

    @ManyToOne(cascade = CascadeType.MERGE)
    public Customer guest;
  }

  public static class Order implements Identifiable {
    public String id = "9";

    @ManyToOne(cascade = CascadeType.MERGE)
    public Customer customer;

    public Trip trip;
    public List<Card> cards;

    @Override
    public String id() {
      return id;
    }
  }

  static Card card(long id) {
    var card = new Card();
    card.id = id;
    card.number = "n" + id;
    card.pin = "HUSH" + id;
    return card;
  }

  static Order stored() {
    var order = new Order();
    order.id = "1";
    order.customer = new Customer();
    order.customer.id = 1L;
    order.customer.name = "Ana";
    order.customer.card = card(7);
    order.trip = new Trip();
    order.trip.place = "Inca";
    order.trip.guest = new Customer();
    order.trip.guest.id = 1L;
    order.trip.guest.name = "Ana";
    order.trip.guest.card = card(7);
    order.cards = List.of(card(1), card(2));
    return order;
  }

  static Order saved;

  @UI("/deep")
  public static class Orders extends AutoCrud<Order> {
    @Override
    public CrudStore<Order> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Order> findById(String id) {
          return "1".equals(id) ? Optional.of(stored()) : Optional.empty();
        }

        @Override
        public String save(Order entity) {
          saved = entity;
          return entity.id;
        }

        @Override
        public List<Order> findAll() {
          return List.of(stored());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  private static JsonNode save(String body) throws Exception {
    saved = null;
    try (var mateu = TestMateu.withUis(Orders.class)) {
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route("/deep/1/edit")
                  .consumedRoute("/deep")
                  .serverSideType(Orders.class.getName())
                  .actionId("save")
                  .initiatorComponentId("x")
                  .componentState(Map.of())
                  .parameters(Map.of("initiatorState", JSON.readValue(body, Map.class)))
                  .build(),
              TestIdentities.headersWithRoles("staff")));
    }
  }

  /** Another one outside has nothing of what was inside the one before, whatever it says of it. */
  @ParameterizedTest(name = "{0} / {1}")
  @CsvSource({
    "1,7,true",
    "01,07,true",
    "1,8,false",
    "2,7,false",
    "2,8,false",
    "2,,false",
    ",7,false",
    ",,false",
  })
  void whatIsInsideAnotherOneIsNotOfTheOneBefore(String outer, String inner, boolean keeps)
      throws Exception {
    var one =
        "{\"id\":"
            + quoted(outer)
            + ",\"name\":\"Bea\",\"card\":{\"id\":"
            + quoted(inner)
            + ",\"number\":\"x\",\"pin\":\"F\"}}";
    for (var body :
        List.of(
            "{\"customer\":" + one + "}",
            "{\"trip\":{\"place\":\"Inca\",\"guest\":" + one + "}}")) {
      var answer = save(body);
      assertTrue(!answer.toString().contains("HUSH"), "" + answer);
      if (keeps) {
        assertTrue(saved != null, "" + answer);
      }
      if (saved != null) {
        var is = "" + (body.startsWith("{\"trip") ? saved.trip.guest : saved.customer);
        assertEquals(keeps, is.contains("HUSH7"), body + " " + is);
        assertTrue(!is.contains("/F"), is);
        assertTrue(keeps ? is.startsWith("1/Bea/7/x/") : !is.startsWith("1/Bea/7"), is);
      }
    }
  }

  private static String quoted(String id) {
    return id == null ? "null" : "\"" + id + "\"";
  }

  @ParameterizedTest
  @CsvSource({"1,true", "01,true", "1.0,true", "' 1',true", "+1,true", "1e0,true", "3,false"})
  void soIsTheOneOfARow(String id, boolean same) throws Exception {
    save("{\"cards\":[{\"id\":2,\"number\":\"b\"},{\"id\":\"" + id + "\",\"number\":\"a\"}]}");
    var row = saved.cards.get(1);
    assertEquals("HUSH2", saved.cards.get(0).pin);
    assertEquals(same ? "1/HUSH1" : "3/none", row.id + "/" + row.pin);
  }

  /** The one that is read is the one that is saved. */
  @Test
  void aKeySaidTwiceIsOneValue() throws Exception {
    save("{\"cards\":[{\"id\":1,\"id\":2,\"number\":\"b\"}]}");
    assertEquals("2/HUSH2", saved.cards.get(0).id + "/" + saved.cards.get(0).pin);
    save("{\"customer\":{\"id\":2,\"id\":1,\"name\":\"Bea\"}}");
    assertEquals("1/Bea/7/n7/HUSH7", "" + saved.customer);
  }
}
