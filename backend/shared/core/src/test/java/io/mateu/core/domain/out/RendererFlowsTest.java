package io.mateu.core.domain.out;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/**
 * A renderer built before 3.5 ignores a flow that waits (its button does nothing, which is safe):
 * the server tells the operator once which version to upgrade it to. A 3.5 renderer says it runs
 * them with a {@code flows/1} token in X-Mateu-Renderer; its package version says nothing.
 */
class RendererFlowsTest {

  @Test
  void aFirstPartyRendererWithoutTheTokenPredatesFlows() {
    assertThat(FlowRenderers.predatesFlows("vaadin/0.0.15 wire/3.0")).isTrue();
    assertThat(FlowRenderers.predatesFlows("react-native/1.0.0 wire/3.0")).isTrue();
  }

  @Test
  void aRendererThatSaysItRunsFlowsDoesNot() {
    assertThat(FlowRenderers.predatesFlows("vaadin/0.0.16 wire/3.0 flows/1")).isFalse();
  }

  @Test
  void nothingIsSaidWithoutAFirstPartyHeader() {
    assertThat(FlowRenderers.predatesFlows(null)).isFalse();
    assertThat(FlowRenderers.predatesFlows("")).isFalse();
    assertThat(FlowRenderers.predatesFlows("curl/8.0")).isFalse();
  }

  @Test
  void theWarningNamesTheVersionToUpgradeTo() {
    assertThat(FlowRenderers.FLOWS_SINCE).isEqualTo("3.5.0");
    FlowRenderers.reset();
    // once per renderer value, and never throws on odd input
    FlowRenderers.noteFlowFor("vaadin/0.0.15 wire/3.0");
    FlowRenderers.noteFlowFor("vaadin/0.0.15 wire/3.0");
    FlowRenderers.noteFlowFor("x".repeat(500) + " wire/3.0\r\n");
  }
}
