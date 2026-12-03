package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import com.example.datacatalog.Catalog.Automation;
import com.example.datacatalog.Catalog.RunStatus;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Status;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.Filterable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/** The automations of one folder, newest run first; search by name, filter by run status. */
@Title("Automations")
public class AutomationList
    implements Listing<AutomationList.Row>,
        Searchable,
        Filterable<AutomationList.Filters>,
        io.mateu.uidl.interfaces.Navigable<Object, String> {

  /** A row opens the automation's workflow. */
  @Override
  public Object view(String id, HttpRequest httpRequest) {
    return java.net.URI.create("/automations/a/" + id);
  }


  static final DateTimeFormatter WHEN =
      DateTimeFormatter.ofPattern("MMM d, yyyy h:mm a", Locale.ENGLISH);

  /** "View by Status". */
  public record Filters(@Label("Status") Set<RunStatus> status) {}

  public record Row(
      @Hidden String id,
      @Label("Name") String name,
      @Hidden String description,
      @Label("Progress") String progress,
      @Label("Last run") String lastRun,
      @Label("Status") Status status) {

    static Row of(Automation a) {
      return new Row(
          a.id(),
          a.name(),
          a.description(),
          a.steps().stream().map(Row::icon).collect(Collectors.joining("  ")),
          AutomationList.WHEN.format(a.lastRun()),
          new Status(tone(a.status()), label(a.status())));
    }

    private static String icon(String step) {
      return switch (step) {
        case "Import" -> "📥";
        case "SQL Query" -> "🗄️";
        default -> "📤";
      };
    }

    private static StatusType tone(RunStatus s) {
      return switch (s) {
        case Completed -> StatusType.SUCCESS;
        case Running -> StatusType.INFO;
        case Error -> StatusType.DANGER;
        case Paused -> StatusType.WARNING;
        case NeverRun -> StatusType.NONE;
      };
    }

    private static String label(RunStatus s) {
      return s == RunStatus.NeverRun ? "Never run" : s.name();
    }
  }

  @Hidden String folder;

  String folder(HttpRequest httpRequest) {
    if (folder == null && httpRequest != null && httpRequest.runActionRq() != null) {
      var route = httpRequest.runActionRq().route();
      var marker = "folders/";
      if (route != null && route.contains(marker)) {
        var v = route.substring(route.indexOf(marker) + marker.length()).split("[/?]")[0];
        if (!v.isBlank()) {
          folder = v;
        }
      }
    }
    return folder == null ? "auto-root" : folder;
  }

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var text = request.searchText() == null ? "" : request.searchText().toLowerCase();
    var filters = filters(request);
    var statuses = filters == null || filters.status() == null ? Set.<RunStatus>of() : filters.status();
    var rows =
        Catalog.automationsIn(folder(httpRequest)).stream()
            .filter(a -> (a.name() + " " + a.description()).toLowerCase().contains(text))
            .filter(a -> statuses.isEmpty() || statuses.contains(a.status()))
            .sorted(Comparator.comparing(Automation::lastRun).reversed())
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
