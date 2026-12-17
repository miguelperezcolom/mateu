package io.mateu.core.infra;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;

class SecurityHeadersTest {

  @Test
  void defaultsBreakNoFeature() {
    var h = SecurityHeaders.defaults().headers();
    assertThat(h.get("Content-Security-Policy"))
        .isEqualTo(
            "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'");
    assertThat(h)
        .containsEntry("X-Content-Type-Options", "nosniff")
        .containsEntry("Referrer-Policy", "strict-origin-when-cross-origin")
        .containsEntry("Cross-Origin-Opener-Policy", "same-origin-allow-popups")
        .doesNotContainKey("Cross-Origin-Resource-Policy")
        .doesNotContainKey("X-Frame-Options");
    // the camera field (@PhotoCapture), voice input and location stay usable by the app itself
    assertThat(h.get("Permissions-Policy"))
        .contains("camera=(self)", "microphone=(self)", "geolocation=(self)", "payment=()");
  }

  @Test
  void strictCspOnRequest() {
    var csp =
        SecurityHeaders.of(Map.of("mateu.security-headers.strict-csp", "true")::get)
            .headers()
            .get("Content-Security-Policy");
    assertThat(csp)
        .startsWith("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';")
        .contains("object-src 'none'", "frame-ancestors 'self'", "connect-src 'self';")
        .doesNotContain("unsafe-eval", "frame-src");
  }

  @Test
  void addsTheConfiguredSourcesToTheStrictPolicy() {
    var config =
        Map.of(
            "mateu.security-headers.strict-csp", "true",
            "mateu.security-headers.script-src", "https://kc.example.com 'wasm-unsafe-eval'",
            "mateu.security-headers.connect-src", "https://api.example.com,https://kc.example.com",
            "mateu.security-headers.frame-src", "https://kc.example.com",
            "mateu.security-headers.frame-ancestors", "'self' https://portal.example.com");
    var csp = SecurityHeaders.of(config::get).headers().get("Content-Security-Policy");
    assertThat(csp)
        .contains(
            "script-src 'self' https://kc.example.com 'wasm-unsafe-eval';",
            "connect-src 'self' https://api.example.com https://kc.example.com;",
            "frame-src 'self' https://kc.example.com;",
            "frame-ancestors 'self' https://portal.example.com");
  }

  @Test
  void blankLeavesAHeaderOutAndReportOnlyRenames() {
    var config =
        Map.of(
            "mateu.security-headers.cross-origin-opener-policy", "",
            "mateu.security-headers.csp-report-only", "true");
    var h = SecurityHeaders.of(config::get).headers();
    assertThat(h).doesNotContainKey("Cross-Origin-Opener-Policy");
    assertThat(h).doesNotContainKey("Content-Security-Policy");
    assertThat(h).containsKey("Content-Security-Policy-Report-Only");
  }

  @Test
  void canBeTurnedOff() {
    assertThat(SecurityHeaders.of(Map.of("mateu.security-headers.enabled", "false")::get).headers())
        .isEmpty();
  }
}
