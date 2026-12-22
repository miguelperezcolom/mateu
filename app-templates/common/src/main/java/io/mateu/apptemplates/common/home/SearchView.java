package io.mateu.apptemplates.common.home;

import java.util.List;

/** The {@code search} view of the contract: what the ⌘K palette finds in the data. */
public record SearchView(List<Hit> hits) {

  public SearchView {
    hits = hits == null ? List.of() : List.copyOf(hits);
  }

  public record Hit(String title, String text, String route, String category) {}
}
