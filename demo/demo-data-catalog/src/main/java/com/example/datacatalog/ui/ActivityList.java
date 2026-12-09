package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import com.example.datacatalog.Catalog.Query;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.Locale;

/** The activities of one folder, last modified first, 25 per page. */
@Title("SQL queries")
public class ActivityList implements Listing<ActivityList.Row>, Searchable {

  static final DateTimeFormatter WHEN =
      DateTimeFormatter.ofPattern("MM/dd/yyyy h:mm a", Locale.ENGLISH);

  public record Row(
      @Hidden String id,
      String name,
      @Label("External key") String externalKey,
      @Label("Target data extension") String target,
      @Label("Update type") String updateType,
      @Label("Date created") String created,
      @Label("Date modified") String modified) {

    static Row of(Query q) {
      return new Row(q.id(), q.name(), q.externalKey(), q.target(), q.updateType(),
          WHEN.format(q.created()), WHEN.format(q.modified()));
    }
  }

  @Hidden String folder;

  String folder(HttpRequest httpRequest) {
    if (folder == null && httpRequest != null && httpRequest.runActionRq() != null) {
      var route = httpRequest.runActionRq().route();
      var marker = "folders/";
      if (route != null && route.contains(marker)) {
        folder = route.substring(route.indexOf(marker) + marker.length()).split("[/?]")[0];
      }
    }
    return folder;
  }

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var text = request.searchText() == null ? "" : request.searchText().toLowerCase();
    var rows =
        Catalog.queriesIn(folder(httpRequest)).stream()
            .filter(q -> (q.name() + " " + q.target()).toLowerCase().contains(text))
            .sorted(Comparator.comparing(Query::modified).reversed())
            .map(Row::of)
            .toList();
    var pageable = request.pageable();
    var size = pageable == null || pageable.size() <= 0 ? 25 : pageable.size();
    var page = pageable == null ? 0 : pageable.page();
    var from = Math.min(page * size, rows.size());
    return new ListingData<>(
        new Page<>("", size, page, rows.size(), rows.subList(from, Math.min(from + size, rows.size()))));
  }
}
