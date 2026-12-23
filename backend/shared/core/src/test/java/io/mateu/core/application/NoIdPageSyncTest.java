package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;

import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** An object of a class with no id, on a page that may have loaded another. */
class NoIdPageSyncTest {
  public static class Pass {
    public String name;
    public String city;

    @EyesOnly(roles = "boss")
    public String pin = "none";

    static Pass ana() {
      var ana = new Pass();
      ana.name = "Ana";
      ana.city = "Palma";
      ana.pin = "HUSH1";
      return ana;
    }
  }

  static String seen;

  @UI("/no-id")
  public static class Page {
    public Pass pass = Pass.ana();

    @Button
    public void take() {
      seen = pass == null ? "null" : pass.name + "/" + pass.city + "/" + pass.pin;
    }
  }

  @ParameterizedTest(name = "{0} {1}")
  @CsvSource({
    "staff,Ana,Ana,Ana/Palma/HUSH1",
    "staff,Ana,Eve,Eve/Palma/HUSH1",
    "staff,Cid,Cid,Cid/Palma/none",
    "staff,Cid,Eve,Eve/Palma/none",
    // drawn again after an edit, it is no longer what the page was made with
    "staff,Eve,Eve,Eve/Palma/none",
    "boss,Ana,Eve,Eve/Palma/HUSH1",
    "boss,Cid,Cid,Cid/Palma/HUSH2",
  })
  void whatIsKeptOfOneIsNotOfAnother(String user, String object, String input, String is) {
    var sent = new HashMap<String, Object>(Map.of("name", object, "city", "Palma"));
    if (user.equals("boss")) {
      sent.put("pin", object.equals("Ana") ? "HUSH1" : "HUSH2"); // who sees it is sent it
    }
    seen = "not run";
    try (var mateu = TestMateu.withUis(Page.class)) {
      mateu.run(
          RunActionRqDto.builder()
              .route("/no-id")
              .consumedRoute("/no-id")
              .serverSideType(Page.class.getName())
              .actionId("take")
              .initiatorComponentId("x")
              .componentState(
                  new HashMap<>(Map.of("pass", sent, "pass-name", input, "pass-city", "Palma")))
              .parameters(Map.of())
              .build(),
          TestIdentities.headersWithRoles(user));
      assertEquals(is, seen);
    }
  }

  // ── what is not the user's to change also tells one from another ───────────────────────────

  public static class Card {
    @EyesOnly(roles = "boss")
    public Long id;

    public String name;

    @ReadOnlyUnless(roles = "boss")
    public String lock = "free";

    @EyesOnly(roles = "boss")
    public String pin = "none";

    static Card ana() {
      var ana = new Card();
      ana.id = 1L;
      ana.name = "Ana";
      ana.lock = "L1";
      ana.pin = "HUSH1";
      return ana;
    }
  }

  @UI("/card")
  public static class CardPage {
    public Card card = Card.ana();

    @Button
    public void take() {
      seen = card.id + "/" + card.name + "/" + card.lock + "/" + card.pin;
    }
  }

  @ParameterizedTest(name = "{0} {1} {2} {3}")
  @CsvSource({
    "Ana,L1,Ana,L1,1/Ana/L1/HUSH1",
    "Ana,L1,Eve,L1,1/Eve/L1/HUSH1",
    "Ana,L1,Ana,forged,1/Ana/L1/HUSH1",
    "Ana,L9,Ana,L9,null/Ana/free/none",
    "Cid,L1,Cid,L1,null/Cid/free/none",
  })
  void whatIsLockedTellsToo(String name, String lock, String input, String typed, String is) {
    seen = "not run";
    try (var mateu = TestMateu.withUis(CardPage.class)) {
      mateu.run(
          RunActionRqDto.builder()
              .route("/card")
              .consumedRoute("/card")
              .serverSideType(CardPage.class.getName())
              .actionId("take")
              .initiatorComponentId("x")
              .componentState(
                  new HashMap<>(
                      Map.of(
                          "card",
                          Map.of("name", name, "lock", lock),
                          "card-name",
                          input,
                          "card-lock",
                          typed)))
              .parameters(Map.of())
              .build(),
          TestIdentities.headersWithRoles("staff"));
      assertEquals(is, seen);
    }
  }
}
