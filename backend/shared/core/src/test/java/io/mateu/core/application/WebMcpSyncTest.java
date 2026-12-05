package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.AppDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * {@code @App(webMcp = true)} (fluent {@code AppShell.webMcp}, YAML {@code webMcp: true}) tells the
 * browser to offer WebMCP tools: {@code AppDto.webMcp}. Off unless the app asks for it.
 */
class WebMcpSyncTest {

  @SuppressWarnings("unused")
  @UI("/webmcp-desk")
  @App(webMcp = true)
  public static class Desk {
    @Menu String home = "/";
  }

  @SuppressWarnings("unused")
  @UI("/webmcp-off")
  @App
  public static class PlainDesk {
    @Menu String home = "/";
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Desk.class, PlainDesk.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @Test
  void theAppSaysWhetherWebMcpIsOn() {
    assertThat(app("/webmcp-desk").webMcp()).isTrue();
    assertThat(app("/webmcp-off").webMcp()).isFalse();
  }

  private AppDto app(String route) {
    return FullSyncPipelineTest.findMetadata(
        mateu.sync(route).fragments().get(0).component(), AppDto.class);
  }
}
