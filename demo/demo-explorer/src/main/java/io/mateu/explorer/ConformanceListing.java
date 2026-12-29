package io.mateu.explorer;

import io.mateu.explorer.catalog.ConformanceCases;
import io.mateu.explorer.catalog.ConformanceCases.Case;
import io.mateu.uidl.annotations.ColumnWidth;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.RowRoute;
import io.mateu.uidl.annotations.Subtitle;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.Filterable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;
import java.util.stream.Collectors;

/** The conformance cases, to find one by its name, its words or the servers that hold it. */
@Title("Conformance cases")
@Subtitle("The same screen in every server, with the answer they all have to give")
@RowRoute(ConformancePage.ROUTE + "/${row.id}")
public class ConformanceListing
    implements Listing<ConformanceListing.Row>, Searchable, Filterable<ConformanceListing.Filters> {

  public record Row(@Label("Case") String id, @ColumnWidth("36rem") String about, @Label("Written in") String sources) {}

  public record Filters(@Label("Written in") Source source) {}

  public enum Source {
    @Label("Five languages")
    fiveLanguages,
    @Label("Shared YAML")
    sharedYaml,
    @Label("Java only")
    javaOnly;

    boolean has(Case found) {
      return switch (this) {
        case fiveLanguages -> found.sources().containsAll(ConformanceCases.LANGUAGES.keySet());
        case sharedYaml -> found.sharedYaml();
        case javaOnly -> found.sources().equals(java.util.List.of("java"));
      };
    }
  }

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var text = request.searchText() == null ? "" : request.searchText().toLowerCase().trim();
    var filters = filters(request);
    var rows =
        ConformanceCases.all().stream()
            .filter(c -> (c.id() + " " + c.description()).toLowerCase().contains(text))
            .filter(c -> filters == null || filters.source() == null || filters.source().has(c))
            .map(ConformanceListing::row)
            .toList();
    var page = request.pageable();
    int from = Math.min(page.page() * page.size(), rows.size());
    int to = Math.min(from + page.size(), rows.size());
    return new ListingData<>(
        new Page<>("", page.size(), page.page(), rows.size(), rows.subList(from, to)));
  }

  private static Row row(Case found) {
    return new Row(
        found.id(),
        summary(found.description()),
        found.sharedYaml()
            ? "YAML"
            : found.sources().stream()
                .map(ConformanceCases.LANGUAGES::get)
                .collect(Collectors.joining(", ")));
  }

  /** The first sentence, without its Markdown. */
  static String summary(String description) {
    var plain =
        description
            .replaceAll("[*`]", "")
            .replaceAll("\\[([^]]*)]\\([^)]*\\)", "$1")
            .replaceFirst("^Pins:?\\s*(-\\s+)?", "")
            .replaceAll("\\s+", " ")
            .replaceFirst(": - ", ": ");
    var sentence = plain.split("(?<=[.;])\\s", 2)[0];
    return sentence.isEmpty() ? "" : Character.toUpperCase(sentence.charAt(0)) + sentence.substring(1);
  }
}
