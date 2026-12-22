package io.mateu.core.infra.security.stepup;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

/** RFC 6238 time-based one-time codes, the secrets and the enrolment URI. */
class TotpTest {

  /** RFC 6238 Appendix B, SHA-1, key "12345678901234567890": time → 8-digit code. */
  static final Object[][] RFC_6238_SHA1 = {
    {59L, "94287082"},
    {1111111109L, "07081804"},
    {1111111111L, "14050471"},
    {1234567890L, "89005924"},
    {2000000000L, "69279037"},
    {20000000000L, "65353130"},
  };

  @Test
  void theRfc6238TestVectorsGiveTheirCodes() {
    var key = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);
    var base32 = Totp.base32Encode(key);
    assertThat(base32).isEqualTo("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    for (var vector : RFC_6238_SHA1) {
      long time = (long) vector[0];
      var eight = (String) vector[1];
      // a 6-digit code is the same truncation modulo 10^6: the vector's last six digits
      assertThat(Totp.code(base32, time)).as("T=%d", time).isEqualTo(eight.substring(2));
      assertThat(Totp.matchingStep(base32, eight.substring(2), time, 0))
          .isEqualTo(Math.floorDiv(time, 30));
    }
  }

  @Test
  void theSkewWindowAcceptsNeighbouringStepsOnly() {
    var secret = Totp.newSecret();
    long now = 1_700_000_000L;
    var previous = Totp.code(secret, now - 30);
    var twoBack = Totp.code(secret, now - 60);
    assertThat(Totp.matchingStep(secret, previous, now, 1)).isEqualTo(Math.floorDiv(now, 30) - 1);
    assertThat(Totp.matchingStep(secret, previous, now, 0)).isEqualTo(-1);
    assertThat(Totp.matchingStep(secret, twoBack, now, 1)).isEqualTo(-1);
    assertThat(Totp.matchingStep(secret, twoBack, now, 2)).isEqualTo(Math.floorDiv(now, 30) - 2);
  }

  @Test
  void malformedAnswersMatchNothing() {
    var secret = Totp.newSecret();
    assertThat(Totp.matchingStep(secret, "12345", 0, 1)).isEqualTo(-1);
    assertThat(Totp.matchingStep(secret, "abcdef", 0, 1)).isEqualTo(-1);
    assertThat(Totp.matchingStep(secret, null, 0, 1)).isEqualTo(-1);
    assertThat(Totp.matchingStep("not base32!", "123456", 0, 1)).isEqualTo(-1);
  }

  @Test
  void aNewSecretIs160BitsOfBase32() {
    var secret = Totp.newSecret();
    assertThat(secret).matches("[A-Z2-7]{32}");
    assertThat(Totp.base32(secret)).hasSize(20);
    assertThat(Totp.newSecret()).isNotEqualTo(secret);
  }

  @Test
  void theEnrolmentUriIsWhatAuthenticatorAppsRead() {
    var uri = Totp.otpauthUri("Demo Bank", "ana@example.com", "JBSWY3DPEHPK3PXP");
    assertThat(uri)
        .isEqualTo(
            "otpauth://totp/Demo%20Bank:ana%40example.com?secret=JBSWY3DPEHPK3PXP"
                + "&issuer=Demo%20Bank&algorithm=SHA1&digits=6&period=30");
  }
}
