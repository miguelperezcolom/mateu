package io.mateu.core.infra.uploads;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.FakeHttpRequest;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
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
}
