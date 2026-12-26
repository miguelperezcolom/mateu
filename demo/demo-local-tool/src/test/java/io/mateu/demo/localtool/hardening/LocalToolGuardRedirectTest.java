package io.mateu.demo.localtool.hardening;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class LocalToolGuardRedirectTest {

  @Test
  void theRedirectAfterTheTokenStaysOnThisHost() {
    assertThat(LocalToolGuard.samePagePath("/")).isEqualTo("/");
    assertThat(LocalToolGuard.samePagePath("/orders/42")).isEqualTo("/orders/42");
    assertThat(LocalToolGuard.samePagePath("//other.example/x")).isEqualTo("/other.example/x");
    assertThat(LocalToolGuard.samePagePath("/\\other.example")).isEqualTo("/other.example");
    assertThat(LocalToolGuard.samePagePath("/a\r\nSet-Cookie: x")).isEqualTo("/aSet-Cookie: x");
    assertThat(LocalToolGuard.samePagePath(null)).isEqualTo("/");
  }
}
