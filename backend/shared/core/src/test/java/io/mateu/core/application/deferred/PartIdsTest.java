package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Load;
import io.mateu.uidl.data.LoadedPart;
import io.mateu.uidl.data.RestDataSource;
import io.mateu.uidl.data.ServerSideComponent;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** A part is asked for by its id: its author's, the same at every drawing, and one per view. */
class PartIdsTest {

  private static final Load FIGURES =
      Load.builder().source(RestDataSource.builder().url("/figures").proxy(true).build()).build();

  private static Component part(String id, Component content) {
    return new LoadedPart(id, content, FIGURES);
  }

  private static ServerSideComponent island(Component content) {
    return ServerSideComponent.builder()
        .id("island")
        .serverSideType(Inside.class.getName())
        .route("")
        .children(List.of(content))
        .actions(List.of())
        .triggers(List.of())
        .rules(List.of())
        .validations(List.of())
        .build();
  }

  public static class Inside {
    public String notes;
  }

  abstract static class Drawn implements ComponentTreeSupplier {
    abstract List<Component> parts();

    @Override
    public Component component(HttpRequest httpRequest) {
      return VerticalLayout.builder().content(parts()).build();
    }
  }

  /** The mapper makes an id up for a text without one: never the part's. */
  @UI("/without")
  public static class Without extends Drawn {
    @Override
    List<Component> parts() {
      return List.of(part(null, new Text("one")), part(" ", new Text("two")));
    }
  }

  @UI("/authored")
  public static class Authored extends Drawn {
    @Override
    List<Component> parts() {
      return List.of(part(null, Text.builder().id("mine").text("one").build()));
    }
  }

  @UI("/twice")
  public static class Twice extends Drawn {
    @Override
    List<Component> parts() {
      return List.of(
          part("open", new Text("one")),
          part("open", new Text("two")),
          part("closed", new Text("three")));
    }
  }

  @UI("/islands")
  public static class Islands extends Drawn {
    @Override
    List<Component> parts() {
      return List.of(part("open", new Text("one")), island(part("open", new Text("two"))));
    }
  }

  @UI("/island-part")
  public static class IslandPart extends Drawn {
    @Override
    List<Component> parts() {
      return List.of(part(null, island(new Text("two"))));
    }
  }

  /** The same id as one that only finance is drawn. */
  @UI("/hidden")
  public static class Hidden {
    @EyesOnly(roles = "finance")
    public Component secret = part("open", new Text("of finance"));

    public Component shown = part("open", new Text("of everybody"));
  }

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final AtomicInteger ASKED = new AtomicInteger();
  private HttpServer upstream;
  private TestMateu mateu;

  @BeforeEach
  void boot() throws Exception {
    ASKED.set(0);
    upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/",
        exchange -> {
          ASKED.incrementAndGet();
          var bytes = "42".getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, bytes.length);
          exchange.getResponseBody().write(bytes);
          exchange.close();
        });
    upstream.start();
    System.setProperty(
        "mateu.self-base-url", "http://127.0.0.1:" + upstream.getAddress().getPort());
    mateu =
        TestMateu.withUis(
                Without.class,
                Authored.class,
                Twice.class,
                Islands.class,
                IslandPart.class,
                Hidden.class)
            .renderer(TestMateu.LOADS_LATER);
  }

  @AfterEach
  void close() {
    mateu.close();
    upstream.stop(0);
    System.clearProperty("mateu.self-base-url");
  }

  private JsonNode run(
      Class<?> page, String action, Map<String, Object> parameters, String... roles) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(page.getAnnotation(UI.class).value())
                .serverSideType(page.getName())
                .actionId(action)
                .componentState(Map.of())
                .parameters(parameters)
                .build(),
            roles.length == 0 ? Map.of() : TestIdentities.headersWithRoles(roles)));
  }

  private String ask(Class<?> page, String id, String... roles) {
    return run(page, "__restfetch__", Map.of("_sourceKind", "part", "_sourceId", id), roles)
        .path("appData")
        .toString();
  }

  private List<String> idsOf(Class<?> page) {
    return run(page, "", Map.of()).findParents("load").stream()
        .filter(node -> node.path("load").isObject())
        .map(node -> node.path("id").isNull() ? "none" : node.path("id").asText())
        .toList();
  }

  @Test
  void aPartWithoutAnIdOfItsAuthorTravelsWithNone() {
    assertThat(idsOf(Without.class)).containsExactly("none", "none");
    assertThat(idsOf(IslandPart.class)).containsExactly("none");
    assertThat(ask(Without.class, "")).contains("_restfetchError");
    assertThat(ASKED).hasValue(0);
  }

  @Test
  void theIdOfItsContentIsThePartsWhenItsAuthorGaveIt() {
    assertThat(idsOf(Authored.class)).containsExactly("mine");
    assertThat(ask(Authored.class, "mine")).contains("42");
  }

  @Test
  void ofTwoPartsWithOneIdNeitherIsServed() {
    assertThat(ask(Twice.class, "open"))
        .contains("\"reason\":\"invalid\"", "Two parts have the id open.");
    assertThat(ASKED).hasValue(0);
    assertThat(ask(Twice.class, "closed")).contains("42");
  }

  @Test
  void anIslandIsAnotherView() {
    assertThat(idsOf(Islands.class)).containsExactly("open", "open");
    assertThat(ask(Islands.class, "open")).contains("42");
  }

  @Test
  void onlyThePartsDrawnForTheCallerCount() {
    assertThat(ask(Hidden.class, "open")).contains("42").doesNotContain("Two parts");
    assertThat(ask(Hidden.class, "open", "finance")).contains("Two parts have the id open.");
  }
}
