package io.mateu.core.domain.out.componentmapper;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

/**
 * The server's half of the tab-path corpus (conformance/client/tab-paths.json): the tab it marks
 * {@code active} on a fresh load is the one every renderer selects from the same URL.
 */
class TabPathsCorpusTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  @TestFactory
  List<DynamicTest> theServerOpensTheTabTheUrlNames() throws Exception {
    var corpus =
        JSON.readTree(
            Path.of(System.getProperty("user.dir"))
                .resolve("../../../conformance/client/tab-paths.json")
                .normalize()
                .toFile());
    var tests = new ArrayList<DynamicTest>();
    for (var c : corpus.get("selected")) {
      tests.add(
          DynamicTest.dynamicTest(
              c.get("name").asText(),
              () ->
                  assertThat(
                          TabPaths.selectedIndex(
                              c.get("path").asText(),
                              strings(c.get("ancestors")),
                              strings(c.get("keys"))))
                      .isEqualTo(c.get("expected").asInt())));
    }
    return tests;
  }

  private static List<String> strings(JsonNode array) {
    var out = new ArrayList<String>();
    array.forEach(n -> out.add(n.isNull() ? null : n.asText()));
    return out;
  }
}
