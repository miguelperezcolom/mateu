package io.mateu.core.infra.security.stepup;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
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
    assertThat(StepUpGate.consume(proof, "password", binding)).isFalse();
    assertThat(
            StepUpGate.consume(
                proof, "totp", new StepUpTokens.Binding("caller", "view", "pay", "other")))
        .isFalse();
    assertThat(StepUpGate.consume(proof, "totp", binding)).isTrue();
    assertThat(StepUpGate.consume(proof, "totp", binding)).isFalse();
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
