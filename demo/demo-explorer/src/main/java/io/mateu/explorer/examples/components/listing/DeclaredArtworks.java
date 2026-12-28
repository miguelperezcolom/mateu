package io.mateu.explorer.examples.components.listing;

import io.mateu.uidl.annotations.PageSize;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.Filterable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;
import java.util.Comparator;
import java.util.List;

/** The listing DECLARED: the row's fields are its columns; each interface adds one thing. */
@Title("Artworks")
@PageSize(5)
public class DeclaredArtworks
    implements Listing<DeclaredArtworks.Row>, Searchable, Filterable<DeclaredArtworks.Filters> {

  public record Row(
      String title,
      String artist,
      int year,
      @Status(
              mappings = {
                @StatusMapping(from = "On display", to = StatusType.SUCCESS),
                @StatusMapping(from = "On loan", to = StatusType.INFO),
                @StatusMapping(from = "In conservation", to = StatusType.WARNING)
              },
              defaultStatus = StatusType.NONE)
          String status) {}

  public record Filters(String artist) {}

  static final List<Row> ROWS =
      new ArtworksApi()
          .artworks().stream()
              .map(a -> new Row(a.title(), a.artist(), a.year(), a.status()))
              .toList();

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var text = request.searchText().toLowerCase();
    var filters = filters(request);
    var artist = filters == null || filters.artist() == null ? "" : filters.artist().toLowerCase();
    var rows =
        new java.util.ArrayList<>(
            ROWS.stream()
                .filter(r -> (r.title() + " " + r.artist()).toLowerCase().contains(text))
                .filter(r -> r.artist().toLowerCase().contains(artist))
                .toList());
    // a listing of your own sorts and pages what it answers
    var page = request.pageable();
    for (var sort : page.sort().reversed()) {
      Comparator<Row> by =
          switch (sort.field()) {
            case "year" -> Comparator.comparingInt(Row::year);
            case "artist" -> Comparator.comparing(Row::artist);
            case "status" -> Comparator.comparing(Row::status);
            default -> Comparator.comparing(Row::title);
          };
      rows.sort("descending".equals(sort.direction().name()) ? by.reversed() : by);
    }
    int from = Math.min(page.page() * page.size(), rows.size());
    var shown = rows.subList(from, Math.min(from + page.size(), rows.size()));
    return new ListingData<>(new Page<>("", page.size(), page.page(), rows.size(), shown));
  }
}
