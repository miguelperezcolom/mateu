package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.UISpec;
import io.mateu.uidl.data.Message;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * A definition that cannot be read may have been closing something: what depends on it is refused,
 * and the rest of the application works.
 */
class UnreadableFilesSyncTest {

  public static class UnPage {
    public String open = "OPENVAL";
    public String own = "HUSH-own";

    @Button
    public Message act() {
      return new Message("HUSH-acted");
    }
  }

  @UI("/p-ui")
  public static class UnUi {
    public String own = "HUSH-ui";

    @Button
    public Message act() {
      return new Message("HUSH-acted");
    }
  }

  @UI("/un-shown")
  public static class UnShown {
    @Button
    public Message act() {
      return new Message("ACTED");
    }
  }

  @UI("/p-spec")
  @UISpec("specs/ui/spec.yaml")
  public static class UnSpec {
    public String own = "HUSH-spec";
  }

  private static final String PAGE = UnPage.class.getName();
  private static final String OWN =
      "{type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}";
  private static final String FIELD = "{type: FormField, id: open, dataType: string}";

  private static final Map<String, String> FILES =
      Map.ofEntries(
          Map.entry(
              "routes.yaml",
              """
              type: Routes
              routes:
                - {route: p-layout, viewModel: "%1$s", layout: lay.yaml}
                - {route: p-only, layout: only.yaml}
                - {route: p-part, viewModel: "%1$s", layout: part.yaml}
                - {route: p-act, viewModel: "%1$s", layout: act.yaml}
                - {route: p-src, layout: src.yaml}
                - {route: p-ui, viewModel: "%2$s", access: {roles: [boss]}}
                - {route: p-fine, layout: fine.yaml}
              """
                  .formatted(PAGE, UnUi.class.getName())),
          Map.entry("lay.yaml", stack(FIELD + ", " + OWN)),
          Map.entry(
              "only.yaml",
              stack(
                  "{type: Text, text: OPEN}, {type: Text, text: HUSH-only, eyesOnly: {roles: [boss]}}")),
          Map.entry("part.yaml", stack("{type: Partial, ref: bit}")),
          Map.entry("partials/bit.yaml", "type: Partial\ncontent: [" + FIELD + ", " + OWN + "]\n"),
          Map.entry("act.yaml", stack("{type: Button, label: Act, actionId: act}, " + OWN)),
          Map.entry(
              "actions.yaml",
              "type: Actions\nactions:\n  - {id: act, access: {roles: [boss]}, steps: [{type:"
                  + " Navigate, route: p-only}]}\n"),
          Map.entry(
              "src.yaml",
              stack("{type: FormField, id: pick, dataType: string, optionsSource: {ref: src}}")),
          Map.entry(
              "sources.yaml",
              "type: Sources\nsources:\n  - {name: src, stepUp: true, source: {url:"
                  + " 'http://127.0.0.1:9/x', proxy: true}}\n"),
          Map.entry("spec.yaml", stack(FIELD)),
          Map.entry("fine.yaml", stack("{type: Text, text: FINE}")));

  private static final List<String> PAGES =
      List.of("/p-layout", "/p-only", "/p-part", "/p-act", "/p-src", "/p-ui", "/p-fine");

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  private static String stack(String content) {
    return "layout: {type: VerticalLayout, content: [" + content + "]}\n";
  }

  private interface Ask {
    String of(String route, String type, String action);
  }

  @TempDir Path dir;

  private <T> T app(
      String file,
      String how,
      Map<String, String> changed,
      java.util.function.Function<Ask, T> body)
      throws Exception {
    var files = new HashMap<>(FILES);
    files.putAll(changed);
    if (how.equals("missing")) {
      files.remove(file);
    } else if (how.equals("syntax")) {
      files.computeIfPresent(file, (n, text) -> text + "\n  : [unclosed {\n");
    }
    SpecsDir.write(dir, files);
    if (how.equals("locked")) {
      var path = dir.resolve("specs/ui").resolve(file);
      Assumptions.assumeTrue(path.toFile().setReadable(false) && !Files.isReadable(path));
    }
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    return SpecsDir.over(
        dir,
        cl -> {
          try (var mateu = TestMateu.withUis(UnUi.class, UnSpec.class, UnShown.class)) {
            return body.apply(
                (route, type, action) -> {
                  var rq =
                      RunActionRqDto.builder()
                          .route(route)
                          .consumedRoute("_empty")
                          .serverSideType(type)
                          .actionId(action)
                          .initiatorComponentId("x")
                          .build();
                  try {
                    return JSON.valueToTree(mateu.run(rq, TestIdentities.headersWithRoles("staff")))
                        .toString();
                  } catch (UserFacingException e) {
                    return e.getMessage();
                  } catch (MateuForbiddenException e) {
                    return "403";
                  }
                });
          }
        });
  }

  private String answer(
      String file,
      String how,
      Map<String, String> changed,
      java.util.function.Function<Ask, String> body)
      throws Exception {
    return app(file, how, changed, body);
  }

  @ParameterizedTest
  @CsvSource({
    "lay.yaml,syntax,/p-layout",
    "lay.yaml,missing,/p-layout",
    "lay.yaml,locked,/p-layout",
    "only.yaml,syntax,/p-only",
    "only.yaml,missing,/p-only",
    "partials/bit.yaml,syntax,/p-part",
    "partials/bit.yaml,locked,/p-part",
    "partials/bit.yaml,missing,/p-part",
    "actions.yaml,syntax,/p-act",
    "actions.yaml,locked,/p-act",
    "sources.yaml,syntax,/p-src",
    "routes.yaml,syntax,",
    "routes.yaml,locked,",
  })
  void whatDependsOnItIsRefusedAndOnlyThat(String file, String how, String page) throws Exception {
    var answers =
        app(
            file,
            how,
            Map.of(),
            ask -> {
              var out = new LinkedHashMap<String, String>();
              PAGES.forEach(p -> out.put(p, ask.of(p, "", "")));
              return out;
            });
    assertThat(PAGES.stream().filter(p -> answers.get(p).contains("HUSH"))).isEmpty();
    assertThat(PAGES.stream().filter(p -> answers.get(p).contains("This page is not available.")))
        .isEqualTo(page == null ? PAGES : List.of(page));
  }

  @Test
  void theActionsOfThosePagesDoNotRunEither() throws Exception {
    assertThat(answer("actions.yaml", "syntax", Map.of(), a -> a.of("/p-act", PAGE, "act")))
        .doesNotContain("HUSH");
    assertThat(answer("lay.yaml", "syntax", Map.of(), a -> a.of("/p-fine", PAGE, "act")))
        .doesNotContain("HUSH");
    assertThat(
            answer(
                "routes.yaml", "syntax", Map.of(), a -> a.of("/p-ui", UnUi.class.getName(), "act")))
        .doesNotContain("HUSH");
  }

  @Test
  void oneThatIsYamlButNoPageIsNoDifferent() throws Exception {
    var changed = Map.of("lay.yaml", stack("{type: NoSuchThing, id: x}, " + OWN));
    assertThat(answer("", "", changed, a -> a.of("/p-layout", "", "")))
        .isEqualTo("This page is not available.");
  }

  @Test
  void theFileAClassNamesIsNoDifferent() throws Exception {
    for (var how : List.of("syntax", "missing")) {
      assertThat(answer("spec.yaml", how, Map.of(), a -> a.of("/p-spec", "", "")))
          .doesNotContain("HUSH");
    }
  }

  @Test
  void theAnswerNamesTheFileOnlyInDevelopmentMode() throws Exception {
    assertThat(answer("lay.yaml", "syntax", Map.of(), a -> a.of("/p-layout", "", "")))
        .doesNotContain("lay.yaml");
    var before = System.getProperty("mateu.dev");
    System.setProperty("mateu.dev", "true");
    try {
      assertThat(answer("lay.yaml", "syntax", Map.of(), a -> a.of("/p-layout", "", "")))
          .contains("lay.yaml, line ");
    } finally {
      if (before == null) {
        System.clearProperty("mateu.dev");
      } else {
        System.setProperty("mateu.dev", before);
      }
    }
  }

  @ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(
      strings = {
        "\"type\": Routes",
        "type : Routes",
        "type: !!str Routes",
        "{type: Routes, routes: [",
        "  type: Routes",
        "\ufefftype: Routes",
        "'type': 'UI'",
        "- one"
      })
  void aFileOfRoutesIsOneHoweverItsTypeIsWritten(String head) throws Exception {
    assertThat(
            answer("more.yaml", "syntax", Map.of("more.yaml", head), a -> a.of("/p-fine", "", "")))
        .isEqualTo("This page is not available.");
  }

  @Test
  void aFileKnownByItsNameNotToBeOneOfRoutesClosesNothing() throws Exception {
    assertThat(
            answer(
                "offline.yaml",
                "syntax",
                Map.of("offline.yaml", "datasets:"),
                a -> a.of("/p-fine", "", "")))
        .isNotEqualTo("This page is not available.");
  }

  private static Stream<JsonNode> table(String of) throws Exception {
    var corpus = Path.of("../../../conformance/client/unreadable-files.json");
    return StreamSupport.stream(JSON.readTree(corpus.toFile()).get(of).spliterator(), false);
  }

  static Stream<JsonNode> kinds() throws Exception {
    return table("files");
  }

  static Stream<JsonNode> views() throws Exception {
    return table("views");
  }

  /** However the kind is written; a file that is something else closes nothing but itself. */
  @ParameterizedTest
  @MethodSource("kinds")
  void itClosesWhatDependsOnItsKindAndOnlyThat(JsonNode one) throws Exception {
    var changed =
        Map.of(
            "more.yaml",
            one.get("text").asText(),
            "uses-component.yaml",
            stack("{type: ComponentRef, ref: bit}"),
            "components.yaml",
            "type: Components\ncomponents:\n  - {id: bit, name: bit, component: {type: VerticalLayout,"
                + " content: [{type: Button, label: Act, actionId: act}, {type: FormField, id: pick,"
                + " dataType: string, optionsSource: {ref: src}}]}}\n");
    var asked = Stream.concat(PAGES.stream(), Stream.of("/uses-component")).toList();
    var closed =
        app(
            "more.yaml",
            "syntax",
            changed,
            ask ->
                asked.stream()
                    .filter(p -> ask.of(p, "", "").contains("This page is not available."))
                    .toList());
    var refused =
        StreamSupport.stream(one.get("refused").spliterator(), false)
            .map(JsonNode::asText)
            .toList();
    assertThat(closed).isEqualTo(refused.equals(List.of("all")) ? asked : refused);
  }

  /** The view it names is not served at another route either, and one it does not name is. */
  @ParameterizedTest
  @MethodSource("views")
  void theViewItNamesWaitsForItHoweverItIsNamed(JsonNode one) throws Exception {
    var name = UnShown.class.getName();
    var text = one.get("text").asText().replace("{VIEW}", name) + "\nlayout: {";
    assertThat(
            answer(
                "shown.yaml",
                "syntax",
                Map.of("shown.yaml", text),
                a -> a.of("/un-shown", name, "act")))
        .contains(one.get("binds").asBoolean() ? "This page is not available." : "ACTED");
  }
}
