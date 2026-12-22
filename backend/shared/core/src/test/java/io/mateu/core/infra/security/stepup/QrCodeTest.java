package io.mateu.core.infra.security.stepup;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The enrolment QR code: the same symbols as the web lib's encoder (qr-golden.json, written by
 * libs/mateu/.../ui/qr/qrEncoder.ts — the Maven plugin's copy is pinned to the same file).
 */
class QrCodeTest {

  @Test
  void everySymbolMatchesTheWebEncoder() throws Exception {
    JsonNode golden;
    try (var in = getClass().getResourceAsStream("/stepup/qr-golden.json")) {
      golden = new ObjectMapper().readTree(in);
    }
    assertThat(golden.get("cases")).isNotEmpty();
    for (var c : golden.get("cases")) {
      var qr = QrCode.encode(c.get("text").asText(), QrCode.Ecc.valueOf(c.get("ecc").asText()));
      assertThat(qr.version).isEqualTo(c.get("version").asInt());
      var expected = new ArrayList<String>();
      c.get("rows").forEach(r -> expected.add(r.asText()));
      assertThat(rows(qr)).isEqualTo(expected);
    }
  }

  @Test
  void theSvgDrawsEveryDarkModuleInsideAQuietZone() {
    var qr = QrCode.encode("otpauth://totp/Mateu:ana?secret=JBSWY3DPEHPK3PXP", QrCode.Ecc.M);
    var url = qr.toSvgDataUrl(4);
    assertThat(url).startsWith("data:image/svg+xml;base64,");
    var svg =
        new String(
            Base64.getDecoder().decode(url.substring(url.indexOf(',') + 1)),
            StandardCharsets.UTF_8);
    int dim = qr.size + 8;
    assertThat(svg).contains("viewBox=\"0 0 " + dim + " " + dim + "\"");
    int dark = 0;
    for (var row : qr.modules) {
      for (var cell : row) {
        dark += cell ? 1 : 0;
      }
    }
    assertThat(svg.split("h1v1h-1z", -1)).hasSize(dark + 1);
    // the top-left finder pattern starts at the quiet zone's edge
    assertThat(svg).contains("M4,4h1v1h-1z");
  }

  private static List<String> rows(QrCode qr) {
    var out = new ArrayList<String>();
    for (var row : qr.modules) {
      var line = new StringBuilder();
      for (var cell : row) {
        line.append(cell ? '1' : '0');
      }
      out.add(line.toString());
    }
    return out;
  }
}
