package io.mateu.apptemplates.common.home;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.uidl.data.GlobalSearchResult;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** The ⌘K palette's data search over the {@code search} view; shells delegate here. */
@Component
public class GlobalSearchBridge {

  private final Backend backend;

  public GlobalSearchBridge(Backend backend) {
    this.backend = backend;
  }

  public List<GlobalSearchResult> search(String text) {
    if (text == null || text.isBlank()) {
      return List.of();
    }
    return backend.view("search", Map.of("q", text), SearchView.class).hits().stream()
        .limit(8)
        .map(h -> new GlobalSearchResult(h.title(), h.text(), h.route(), h.category()))
        .toList();
  }
}
