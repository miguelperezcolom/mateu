package io.mateu.core.infra.security.stepup;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** The signed challenge and proof of step-up authentication, and the TOTP reference provider. */
class StepUpTokensTest {

  final StepUpTokens.Binding binding = new StepUpTokens.Binding("caller", "view", "pay", "payload");

  @AfterEach
  void restoreClock() {
    StepUpTokens.clock = Clock.systemUTC();
    StepUpGate.reset();
  }

  private static void at(long epochSecond) {
    StepUpTokens.clock = Clock.fixed(Instant.ofEpochSecond(epochSecond), ZoneOffset.UTC);
  }

  @Test
  void aProofCarriesItsBindingAndExpiresAfterTheMaxAge() {
    at(1_000);
    var challenge = StepUpTokens.readChallenge(StepUpTokens.challenge("totp", 60, binding));
    assertThat(challenge.binding()).isEqualTo(binding);
    var proof = StepUpTokens.proof(challenge);
    at(1_060);
    assertThat(StepUpTokens.readProof(proof).binding()).isEqualTo(binding);
    at(1_061);
    assertThat(StepUpTokens.readProof(proof)).isNull();
  }

  @Test
  void aChallengeCarriesTheAuthorityAndAProofItsApprover() {
    at(1_000);
    var challenge =
        StepUpTokens.readChallenge(
            StepUpTokens.challenge(
                "supervisor", 60, binding, List.of("supervisor"), List.of("rates.override")));
    assertThat(challenge.roles()).containsExactly("supervisor");
    assertThat(challenge.permissions()).containsExactly("rates.override");
    var proof =
        StepUpTokens.readProof(
            StepUpTokens.proof(
                challenge, new StepUpTokens.Approver("ana", "Ana | Supervisor", true)));
    assertThat(proof.approver())
        .isEqualTo(new StepUpTokens.Approver("ana", "Ana | Supervisor", true));
  }

  @Test
  void aChallengeExpires() {
    at(1_000);
    var challenge = StepUpTokens.challenge("totp", 60, binding);
    at(1_000 + StepUpTokens.CHALLENGE_TTL_SECONDS + 1);
    assertThat(StepUpTokens.readChallenge(challenge)).isNull();
  }

  @Test
  void aTamperedTokenOrOneOfAnotherKindIsRefused() {
    var challenge = StepUpTokens.challenge("totp", 60, binding);
    var proof = StepUpTokens.proof(StepUpTokens.readChallenge(challenge));
    assertThat(StepUpTokens.readProof(challenge)).isNull();
    assertThat(StepUpTokens.readChallenge(proof)).isNull();
    var tampered = "x" + proof.substring(1);
    assertThat(StepUpTokens.readProof(tampered)).isNull();
    assertThat(StepUpTokens.readProof(null)).isNull();
    assertThat(StepUpTokens.readProof("no-dot")).isNull();
  }

  @Test
  void aProofIsUsedOnceAndOnlyForItsBinding() {
    var proof =
        StepUpTokens.proof(StepUpTokens.readChallenge(StepUpTokens.challenge("totp", 60, binding)));
    assertThat(StepUpGate.consume(proof, "password", binding)).isNull();
    assertThat(
            StepUpGate.consume(
                proof, "totp", new StepUpTokens.Binding("caller", "view", "pay", "other")))
        .isNull();
    assertThat(StepUpGate.consume(proof, "totp", binding)).isNotNull();
    assertThat(StepUpGate.consume(proof, "totp", binding)).isNull();
  }

  /** Every other spelling of a token's signature that Base64 decodes to the same bytes. */
  static java.util.List<String> respellings(String token) {
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    var out = new java.util.ArrayList<String>();
    var head = token.substring(0, token.length() - 1);
    // the last character of an unpadded 32-byte signature carries 4 bits: 2 are not read
    int last = alphabet.indexOf(token.charAt(token.length() - 1));
    for (int spare = 0; spare < 4; spare++) {
      var respelled = head + alphabet.charAt((last & ~3) | spare);
      if (!respelled.equals(token)) {
        out.add(respelled);
      }
      out.add(respelled + "=");
    }
    return out;
  }

  @Test
  void aUsedProofIsNotAcceptedAgainInAnotherSpelling() {
    var proof =
        StepUpTokens.proof(StepUpTokens.readChallenge(StepUpTokens.challenge("totp", 60, binding)));
    assertThat(StepUpGate.consume(proof, "totp", binding)).isNotNull();
    // the same proof, its signature spelled with other unread bits or with padding: single use
    // is remembered by the token's text, so each spelling ran the confirmed action once more
    for (var respelled : respellings(proof)) {
      assertThat(StepUpGate.consume(respelled, "totp", binding)).isNull();
    }
  }

  @Test
  void totpMatchesTheRfc6238Vector() {
    // RFC 6238 appendix B, SHA-1 secret "12345678901234567890", T = 59 s: 94287082 (8 digits)
    var secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    assertThat(Totp.code(secret, 59)).isEqualTo("287082");
    assertThat(Totp.matchingStep(secret, "287082", 59)).isEqualTo(1);
    // one step of drift either side, no more
    assertThat(Totp.matchingStep(secret, "287082", 59 + 30)).isEqualTo(1);
    assertThat(Totp.matchingStep(secret, "287082", 59 + 60)).isEqualTo(-1);
    assertThat(Totp.matchingStep(secret, "28708", 59)).isEqualTo(-1);
    assertThat(Totp.matchingStep("not base32 !", "287082", 59)).isEqualTo(-1);
  }

  @Test
  void aMaxAgeThatIsNotADurationFallsBackToFiveMinutes() {
    assertThat(StepUpGate.maxAgeSeconds("PT90S")).isEqualTo(90);
    assertThat(StepUpGate.maxAgeSeconds("soon")).isEqualTo(300);
  }
}
