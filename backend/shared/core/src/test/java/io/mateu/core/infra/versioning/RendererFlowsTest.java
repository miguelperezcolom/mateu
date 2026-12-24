package io.mateu.core.infra.versioning;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/**
 * A renderer built before 3.4 ignores a flow that waits (its button does nothing, which is safe):
 * the server tells the operator once which version to upgrade it to. A 3.4 renderer says it runs
 * them with a {@code flows/1} token in X-Mateu-Renderer; its package version says nothing.
 */
class RendererFlowsTest {

  @Test
  void aFirstPartyRendererWithoutTheTokenPredatesFlows() {
    assertThat(RendererCompatibility.predatesFlows("vaadin/0.0.15 wire/3.0")).isTrue();
    assertThat(RendererCompatibility.predatesFlows("react-native/1.0.0 wire/3.0")).isTrue();
  }

  @Test
  void aRendererThatSaysItRunsFlowsDoesNot() {
    assertThat(RendererCompatibility.predatesFlows("vaadin/0.0.16 wire/3.0 flows/1")).isFalse();
  }

  @Test
  void nothingIsSaidWithoutAFirstPartyHeader() {
    assertThat(RendererCompatibility.predatesFlows(null)).isFalse();
    assertThat(RendererCompatibility.predatesFlows("")).isFalse();
    assertThat(RendererCompatibility.predatesFlows("curl/8.0")).isFalse();
  }

  @Test
  void theWarningNamesTheVersionToUpgradeTo() {
    assertThat(RendererCompatibility.FLOWS_SINCE).isEqualTo("3.4.0");
    RendererCompatibility.reset();
    // once per renderer value, and never throws on odd input
    RendererCompatibility.noteFlowFor("vaadin/0.0.15 wire/3.0");
    RendererCompatibility.noteFlowFor("vaadin/0.0.15 wire/3.0");
    RendererCompatibility.noteFlowFor("x".repeat(500) + " wire/3.0\r\n");
  }
}
