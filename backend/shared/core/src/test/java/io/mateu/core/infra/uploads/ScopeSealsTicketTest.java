package io.mateu.core.infra.uploads;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.FakeHttpRequest;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.interfaces.HttpRequest;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;

/**
 * The seal of what a page fixes for a list it embeds (ScopeSeals): bound to the caller and a
 * lifetime, signed for its own purpose (never a file-upload ticket, nor a ticket a seal).
 */
class ScopeSealsTicketTest {

  private static HttpRequest caller(String name) {
    var rq = new FakeHttpRequest(RunActionRqDto.builder().build());
    rq.setAttribute(
        "mateu.callerIdentity",
        new io.mateu.uidl.security.CallerIdentity(
            name, List.of("agent"), List.of(), List.of(), List.of()));
    return rq;
  }

  @Test
  void aSealOpensWithWhatItWasIssuedFor() {
    var ana = caller("ana");
    var seal =
        UploadTickets.issueSeal("app.Notes", "BookingPage.notes", Map.of("bookingId", "7"), ana);
    var opened = UploadTickets.openSeal(seal, ana);
    assertThat(opened.islandType()).isEqualTo("app.Notes");
    assertThat(opened.origin()).isEqualTo("BookingPage.notes");
    assertThat(opened.scope()).isEqualTo(Map.of("bookingId", "7"));
  }

  @Test
  void aSealIsTheCallersOwn() {
    var seal = UploadTickets.issueSeal("app.Notes", "BookingPage.notes", Map.of(), caller("ana"));
    assertThat(UploadTickets.openSeal(seal, caller("luis"))).isNull();
  }

  @Test
  void aSealExpires() {
    var ana = caller("ana");
    var seal = UploadTickets.issueSeal("app.Notes", "BookingPage.notes", Map.of(), ana);
    var original = UploadTickets.clock;
    try {
      UploadTickets.clock =
          Clock.fixed(
              Instant.now().plus(Duration.ofSeconds(UploadTickets.TTL_SECONDS + 60)),
              ZoneOffset.UTC);
      assertThat(UploadTickets.openSeal(seal, ana)).isNull();
    } finally {
      UploadTickets.clock = original;
    }
  }

  @Test
  void anUploadTicketIsNoSealAndASealNoTicket() {
    var ana = caller("ana");
    var ticket = UploadTickets.issue("", "f", 0, "", false, ana);
    var seal = UploadTickets.issueSeal("app.Notes", "BookingPage.notes", Map.of(), ana);
    assertThat(UploadTickets.openSeal(ticket, ana)).isNull();
    assertThat(UploadTickets.verify(seal, ana)).isNull();
  }

  @Test
  void garbageIsNoSeal() {
    for (var garbage : new String[] {null, "", "x", "a.b.c", "Zm9v.YmFy"}) {
      assertThat(UploadTickets.openSeal(garbage, caller("ana"))).isNull();
    }
  }

  // ── what the caller may not read of a seal ──────────────────────────────────────────────────

  private static final Map<String, Object> SCOPE =
      Map.of("bookingId", "7", "tenant", "HUSH-tenant");

  private static String hiding(
      String island, String origin, Map<String, Object> scope, String who) {
    return UploadTickets.issueSeal(island, origin, scope, Set.of("tenant"), caller(who));
  }

  private static List<String> partsOf(String seal) {
    var body = Base64.getUrlDecoder().decode(seal.split("\\.")[0]);
    return List.of(new String(body, StandardCharsets.UTF_8).split("\\|", -1));
  }

  private static String signed(List<String> parts) throws Exception {
    var encoder = Base64.getUrlEncoder().withoutPadding();
    var body = encoder.encodeToString(String.join("|", parts).getBytes(StandardCharsets.UTF_8));
    var mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec("s".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    return body
        + "."
        + encoder.encodeToString(mac.doFinal(("seal|" + body).getBytes(StandardCharsets.UTF_8)));
  }

  private static List<String> with(List<String> parts, String secret) {
    var out = new ArrayList<>(parts.subList(0, 6));
    out.add(secret);
    return out;
  }

  private interface Work {
    void run() throws Exception;
  }

  private static void withSecret(String secret, Work work) throws Exception {
    var before = System.getProperty(UploadTickets.SECRET_PROPERTY);
    System.setProperty(UploadTickets.SECRET_PROPERTY, secret);
    try {
      work.run();
    } finally {
      if (before == null) {
        System.clearProperty(UploadTickets.SECRET_PROPERTY);
      } else {
        System.setProperty(UploadTickets.SECRET_PROPERTY, before);
      }
    }
  }

  @Test
  void aSealWithNothingToHideIsTheOneItWas() throws Exception {
    withSecret(
        "s",
        () -> {
          var parts = partsOf(hiding("app.Notes", "P.notes", Map.of("bookingId", "7"), "ana"));
          assertThat(parts).hasSize(6).first().isEqualTo("s1");
          // one a page open since before the update carries
          var before =
              List.of(
                  "s1",
                  "app.Notes",
                  "P.notes",
                  "%7B%22tenant%22%3A%22x%22%7D",
                  parts.get(4),
                  parts.get(5));
          assertThat(UploadTickets.openSeal(signed(before), caller("ana")).scope())
              .isEqualTo(Map.of("tenant", "x"));
        });
  }

  @Test
  void whatTheCallerMayNotReadTravelsEncrypted() {
    var ana = caller("ana");
    var seal = hiding("app.Notes", "P.notes", SCOPE, "ana");
    var parts = partsOf(seal);
    assertThat(parts).first().isEqualTo("s2");
    assertThat(String.join("|", parts)).doesNotContain("HUSH");
    assertThat(new String(Base64.getUrlDecoder().decode(parts.get(6)), StandardCharsets.ISO_8859_1))
        .doesNotContain("HUSH");
    // a nonce of its own
    assertThat(partsOf(hiding("app.Notes", "P.notes", SCOPE, "ana")).get(6))
        .isNotEqualTo(parts.get(6));
    var opened = UploadTickets.openSeal(seal, ana);
    assertThat(opened.scope()).containsAllEntriesOf(SCOPE);
    // issued again with what it opened with, it still hides it
    var again = UploadTickets.issueSeal("app.Notes", "P.notes", opened.scope(), ana);
    assertThat(String.join("|", partsOf(again))).doesNotContain("HUSH");
    assertThat(UploadTickets.openSeal(again, ana).scope()).containsAllEntriesOf(SCOPE);
  }

  @Test
  void itsLengthDoesNotTellTheValue() {
    var values = java.util.Arrays.asList(true, false, null, 5, 50000, "", "GOLD", "x".repeat(200));
    var lengths = new java.util.HashSet<Integer>();
    for (var value : values) {
      var scope = new java.util.HashMap<String, Object>();
      scope.put("bookingId", "7");
      scope.put("tenant", value);
      var seal = hiding("app.Notes", "P.notes", scope, "ana");
      lengths.add(seal.length());
      assertThat(UploadTickets.openSeal(seal, caller("ana")).scope().get("tenant"))
          .isEqualTo(value);
    }
    assertThat(lengths).hasSize(1);
    // one that takes more than a block opens too
    var many = "ñ".repeat(900);
    var seal = hiding("app.Notes", "P.notes", Map.of("tenant", many), "ana");
    assertThat(UploadTickets.openSeal(seal, caller("ana")).scope()).containsEntry("tenant", many);
  }

  @Test
  void anEncryptedValueOpensWithItsOwnSealOnly() throws Exception {
    withSecret(
        "s",
        () -> {
          var taken = partsOf(hiding("app.Notes", "P.notes", SCOPE, "ana"));
          assertThat(UploadTickets.openSeal(signed(taken), caller("ana"))).isNotNull();
          var others =
              new ArrayList<>(
                  List.of(
                      Map.entry(hiding("app.Calls", "P.notes", SCOPE, "ana"), "ana"),
                      Map.entry(hiding("app.Notes", "Other.notes", SCOPE, "ana"), "ana"),
                      Map.entry(
                          hiding(
                              "app.Notes",
                              "P.notes",
                              Map.of("bookingId", "8", "tenant", "HUSH-tenant"),
                              "ana"),
                          "ana"),
                      Map.entry(hiding("app.Notes", "P.notes", SCOPE, "luis"), "luis")));
          var original = UploadTickets.clock;
          try {
            UploadTickets.clock = Clock.offset(original, Duration.ofSeconds(-60));
            others.add(Map.entry(hiding("app.Notes", "P.notes", SCOPE, "ana"), "ana"));
          } finally {
            UploadTickets.clock = original;
          }
          for (var other : others) {
            var reader = caller(other.getValue());
            assertThat(UploadTickets.openSeal(other.getKey(), reader)).isNotNull();
            var moved = signed(with(partsOf(other.getKey()), taken.get(6)));
            assertThat(UploadTickets.openSeal(moved, reader)).isNull();
          }
          var broken = (taken.get(6).charAt(0) == 'x' ? "y" : "x") + taken.get(6).substring(1);
          assertThat(UploadTickets.openSeal(signed(with(taken, broken)), caller("ana"))).isNull();
          assertThat(UploadTickets.openSeal(signed(with(taken, "")), caller("ana"))).isNull();
        });
  }

  @Test
  void onlyWhoHoldsTheSecretOpensIt() throws Exception {
    // none configured: one per process, as for the tickets
    var ours = hiding("app.Notes", "P.notes", SCOPE, "ana");
    assertThat(UploadTickets.openSeal(ours, caller("ana"))).isNotNull();
    withSecret(
        "another instance's",
        () -> assertThat(UploadTickets.openSeal(ours, caller("ana"))).isNull());
  }
}
