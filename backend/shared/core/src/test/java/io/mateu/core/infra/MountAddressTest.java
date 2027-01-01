package io.mateu.core.infra;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.application.MountPaths;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class MountAddressTest {

  @Test
  void theAddressIsAsManySegmentsOfTheRequestAsTheDeclaredPathHas() {
    assertThat(MountAddress.of("/orders/:id", "/orders/7", "")).isEqualTo("/orders/7");
    assertThat(MountAddress.of("/orders/:id", "/orders/7/", null)).isEqualTo("/orders/7");
    assertThat(MountAddress.of("/orders/:id", "/orders/7/mateu/v3/sync/x", ""))
        .isEqualTo("/orders/7");
    assertThat(MountAddress.of("/orders/:id/lines/:line", "/orders/7/lines/2/edit", ""))
        .isEqualTo("/orders/7/lines/2");
    assertThat(MountAddress.of("/:id", "/7", "")).isEqualTo("/7");
  }

  @Test
  void theContextPathIsNotPartOfIt() {
    assertThat(MountAddress.of("/orders/:id", "/crm/orders/7/x", "/crm")).isEqualTo("/orders/7");
    assertThat(MountAddress.of("/:a/:b", "/crmx/7", "/crm")).isEqualTo("/crmx/7");
  }

  @Test
  void whatDoesNotFitTheDeclaredPathHasNoAddress() {
    assertThat(MountAddress.of("/orders/:id", "/orders", "")).isNull();
    assertThat(MountAddress.of("/orders/:id", "/orders/", "")).isNull();
    assertThat(MountAddress.of("/orders/:id", "/rooms/7", "")).isNull();
    assertThat(MountAddress.of("/orders/:id", null, "")).isNull();
  }

  @ParameterizedTest
  @ValueSource(strings = {"7", "a.b", "A-1_~", "ana@acme", "x:1", "a+b", "Jos%C3%A9", "%22%3E"})
  void aPlainSegmentIsTaken(String id) {
    assertThat(MountAddress.of("/orders/:id", "/orders/" + id, "")).isEqualTo("/orders/" + id);
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "\"><script>",
        "a'b",
        "a&b",
        "a<b",
        "a b",
        "a;b=c",
        "%",
        "%2",
        "%zz",
        ".",
        "..",
        "%2e%2E",
        "a%2Fb",
        "a%5Cb",
        "a%3Fb",
        "a%23b",
        "%00",
        "a%0Ab",
        "%FF",
        "é",
        "logo.png"
      })
  void anythingElseIsNot(String id) {
    assertThat(MountAddress.of("/orders/:id", "/orders/" + id + "/x", "")).isNull();
  }

  @Test
  void anAddressIsNeverAnotherHost() {
    assertThat(MountAddress.of("/:id", "//evil.example/x", "")).isNull();
  }

  @Test
  void theValueOfAParameterIsDecoded() {
    assertThat(MountPaths.decoded("/orders/Jos%C3%A9+1")).isEqualTo("/orders/José+1");
  }

  @Test
  void aDeepLinkBelongsToTheConcreteAddress() {
    var bases = List.of("", "/orders", "/orders/:id", "/orders/new");
    assertThat(SpaFallback.target("/orders/7/lines", bases)).isEqualTo("/orders/7");
    assertThat(SpaFallback.target("/orders/new/lines", bases)).isEqualTo("/orders/new");
    assertThat(SpaFallback.target("/other/7", bases)).isEqualTo("/");
    assertThat(SpaFallback.isIndex("/orders/7", bases)).isTrue();
    assertThat(SpaFallback.isIndex("/orders/7/lines", bases)).isFalse();
  }
}
