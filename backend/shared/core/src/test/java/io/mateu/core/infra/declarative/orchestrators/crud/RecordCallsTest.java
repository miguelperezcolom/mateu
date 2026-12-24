package io.mateu.core.infra.declarative.orchestrators.crud;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** What a list does with its records is called in one place: {@link RecordCalls}. */
class RecordCallsTest {

  private static final Pattern CALL =
      Pattern.compile(
          "\\b(?:orchestrator|crud|bound|target|list|listing)\\s*\\.\\s*"
              + "(view|edit|save|create|deleteAllById|restoreDeleted|restoreAllById)\\s*\\(");

  /** The adapter of a listing that declares what it can do: a Crud itself, called through here. */
  private static final List<String> THEMSELVES = List.of("RecordCalls.java", "CapabilityCrud.java");

  @Test
  void theMethodsOfARecordAreCalledInOnePlace() throws IOException {
    try (var sources = Files.walk(Path.of("src/main/java"))) {
      var others =
          sources
              .filter(file -> file.toString().endsWith(".java"))
              .filter(file -> !THEMSELVES.contains(file.getFileName().toString()))
              .filter(file -> CALL.matcher(read(file)).find())
              .toList();
      assertThat(others).isEmpty();
    }
    assertThat(
            CALL.matcher(
                    read(
                        Path.of(
                            "src/main/java",
                            RecordCalls.class.getName().replace('.', '/') + ".java")))
                .results())
        .hasSize(8);
  }

  private static String read(Path file) {
    try {
      return Files.readString(file);
    } catch (IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }
}
