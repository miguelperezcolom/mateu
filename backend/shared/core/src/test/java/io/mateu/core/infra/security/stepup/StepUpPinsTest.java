package io.mateu.core.infra.security.stepup;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.uidl.security.StepUpPins;
import org.junit.jupiter.api.Test;

/** PINs are stored as PBKDF2 hashes and compared in constant time. */
class StepUpPinsTest {

  @Test
  void aPinMatchesItsHashOnly() {
    var hash = StepUpPins.hash("4321", 1_000);
    assertThat(hash).startsWith("pbkdf2-sha256$1000$").doesNotContain("4321");
    assertThat(StepUpPins.matches(hash, "4321")).isTrue();
    assertThat(StepUpPins.matches(hash, "4322")).isFalse();
    assertThat(StepUpPins.hash("4321", 1_000)).isNotEqualTo(hash);
  }

  @Test
  void malformedHashesMatchNothing() {
    assertThat(StepUpPins.matches(null, "4321")).isFalse();
    assertThat(StepUpPins.matches("4321", "4321")).isFalse();
    assertThat(StepUpPins.matches("pbkdf2-sha256$x$y$z", "4321")).isFalse();
    assertThat(StepUpPins.matches("md5$1$a$b", "4321")).isFalse();
    assertThat(StepUpPins.matches(StepUpPins.hash("1", 1_000), "")).isFalse();
  }

  @Test
  void theUnknownUserHashIsWellFormedAndMatchesNothing() {
    assertThat(StepUpPins.unknownUserHash().split("\\$")).hasSize(4);
    assertThat(StepUpPins.matches(StepUpPins.unknownUserHash(), "0000")).isFalse();
  }
}
