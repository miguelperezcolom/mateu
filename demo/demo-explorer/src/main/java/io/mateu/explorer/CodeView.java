package io.mateu.explorer;

import io.mateu.explorer.catalog.ConformanceCases;
import io.mateu.explorer.catalog.Entry;
import io.mateu.explorer.catalog.ExplorerCatalog;
import io.mateu.uidl.data.Element;
import io.mateu.uidl.fluent.Component;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * A source file in colour: an {@link Element} that loads a web component of our own ({@code
 * static/explorer/code-view.js}, which uses highlight.js). It asks for the file itself, so the text
 * never goes through the client's templates and a {@code ${…}} in the code stays as written.
 */
@RestController
public class CodeView {

  private static final String CASE = "conformance:";

  static Component of(Entry.CodeFile file) {
    return Element.builder()
        .name("explorer-code-view")
        .attributes(
            Map.of(
                "import", "/explorer/code-view.js",
                "path", file.path(),
                "language", file.language(),
                "style", "display: block; width: 100%;"))
        .build();
  }

  /**
   * A source of a conformance case, or its request or answer. The strip it is in tells it from the
   * same source in the other one: Mateu 3.9 draws only the first of two identical elements.
   */
  static Component of(String strip, String conformanceCase, String key, ConformanceCases.Source source) {
    return Element.builder()
        .name("explorer-code-view")
        .attributes(
            Map.of(
                "import", "/explorer/code-view.js",
                "path", source.file(),
                "strip", strip,
                "source", CASE + conformanceCase + "/" + key,
                "language", source.language(),
                "style", "display: block; width: 100%;"))
        .build();
  }

  /** The text of a file, only if a Code tab shows it. */
  @GetMapping("/explorer-api/source")
  public ResponseEntity<String> source(@RequestParam String path) {
    if (path.startsWith(CASE)) {
      var parts = path.substring(CASE.length()).split("/", 2);
      return parts.length < 2
          ? ResponseEntity.notFound().build()
          : answer(ConformanceCases.source(parts[0], parts[1]).map(ConformanceCases.Source::text));
    }
    var shown =
        ExplorerCatalog.get().entries().stream()
            .flatMap(entry -> entry.code().stream())
            .anyMatch(file -> file.path().equals(path));
    return answer(shown ? ExplorerCatalog.source(path) : Optional.empty());
  }

  private static ResponseEntity<String> answer(Optional<String> source) {
    return source
        .map(text -> ResponseEntity.ok().contentType(new MediaType("text", "plain", StandardCharsets.UTF_8)).body(text))
        .orElse(ResponseEntity.notFound().build());
  }
}
