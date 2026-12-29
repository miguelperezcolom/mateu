package io.mateu.explorer;

import io.mateu.explorer.catalog.Entry;
import io.mateu.explorer.catalog.ExplorerCatalog;
import io.mateu.uidl.data.Element;
import io.mateu.uidl.fluent.Component;
import java.nio.charset.StandardCharsets;
import java.util.Map;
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

  /** The text of a file, only if a Code tab shows it. */
  @GetMapping("/explorer-api/source")
  public ResponseEntity<String> source(@RequestParam String path) {
    var shown =
        ExplorerCatalog.get().entries().stream()
            .flatMap(entry -> entry.code().stream())
            .anyMatch(file -> file.path().equals(path));
    return (shown ? ExplorerCatalog.source(path) : java.util.Optional.<String>empty())
        .map(text -> ResponseEntity.ok().contentType(new MediaType("text", "plain", StandardCharsets.UTF_8)).body(text))
        .orElse(ResponseEntity.notFound().build());
  }
}
