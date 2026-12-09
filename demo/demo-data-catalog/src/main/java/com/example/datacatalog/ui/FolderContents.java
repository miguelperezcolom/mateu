package com.example.datacatalog.ui;

import io.mateu.uidl.annotations.FieldAction;
import io.mateu.uidl.annotations.Multilingual;
import io.mateu.uidl.data.FieldActionEvent;
import io.mateu.uidl.data.Message;
import java.util.Map;

import com.example.datacatalog.Catalog;
import com.example.datacatalog.Catalog.DataExtension;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.Breadcrumb;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.EmbeddedView;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Sort;
import io.mateu.uidl.interfaces.BreadcrumbsSupplier;
import io.mateu.uidl.interfaces.Creatable;
import io.mateu.uidl.interfaces.Deletable;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Searchable;
import io.mateu.uidl.interfaces.TitleSupplier;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/** The data extensions of one folder: searchable, sortable, paged, deletable, movable. */
@Title("Data Extensions")
// a Move (or a settings change) closes its dialog with this event: search the folder again
@io.mateu.uidl.annotations.SubscribeTo(event = MoveForm.MOVED, action = "search")
public class FolderContents
    implements Listing<FolderContents.Row>,
        Searchable,
        Deletable<String>,
        Creatable<FolderContents.NewDataExtension, String>,
        Navigable<Object, String>,
        TitleSupplier,
        BreadcrumbsSupplier {

  static final DateTimeFormatter WHEN =
      DateTimeFormatter.ofPattern("MM/dd/yyyy, h:mm a", Locale.ENGLISH);

  public record Row(
      @Hidden String id,
      String name,
      String externalKey,
      @Multilingual Map<String, String> description,
      String lastModified,
      int fieldCount,
      long recordCount) {

    static Row of(DataExtension e) {
      return new Row(
          e.id(),
          e.name(),
          e.externalKey(),
          e.description(),
          WHEN.format(e.lastModified()),
          e.fieldCount(),
          e.recordCount());
    }
  }

  /** What the New form asks for; the rest is the store's. */
  public record NewDataExtension(
      @jakarta.validation.constraints.NotEmpty String name,
      String externalKey,
      @Multilingual(multiline = true, autoTranslate = true)
          @FieldAction(method = "review", label = "Review")
          Map<String, String> description) {

    /** The «Review» button of the description: what the user is looking at, in its language. */
    public Message review(FieldActionEvent event) {
      @SuppressWarnings("unchecked")
      var texts = event.value() instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.<String, Object>of();
      var language = event.language() == null ? "en" : event.language();
      var text = texts.get(language) == null ? "" : texts.get(language).toString().trim();
      if (text.isEmpty()) {
        return new Message("Nothing written in " + language + " yet");
      }
      var words = text.split("\\s+").length;
      var missing = Catalog.LANGUAGES.stream().filter(l -> texts.get(l) == null || texts.get(l).toString().isBlank()).toList();
      return new Message(
          language + ": " + words + " word(s)" + (missing.isEmpty() ? ", every language written" : ", missing " + String.join(", ", missing)));
    }
  }

  /** The read-only detail a row opens. */
  @Title("Data extension")
  public record Detail(
      String name,
      String externalKey,
      @Multilingual Map<String, String> description,
      String folder,
      String lastModified,
      int fieldCount,
      long recordCount) {}

  @Hidden String folder;

  public FolderContents() {}

  public FolderContents(String folder) {
    this.folder = folder;
  }

  /** The folder comes on the route ({@code ?folder=…}); the field keeps it once read. */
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
    return folder == null ? "root" : folder;
  }

  @Override
  public String title() {
    return Catalog.folder(folder).map(Catalog.Folder::name).orElse("Data Extensions");
  }

  @Override
  public List<Breadcrumb> breadcrumbs(HttpRequest httpRequest) {
    return Catalog.path(folder(httpRequest)).stream().map(f -> new Breadcrumb(f.name(), null)).toList();
  }

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    var text = request.searchText() == null ? "" : request.searchText().toLowerCase();
    var rows =
        Catalog.in(folder(httpRequest)).stream()
            .filter(
                e -> (e.name() + " " + String.join(" ", e.description().values())).toLowerCase().contains(text))
            .map(Row::of)
            .sorted(order(request))
            .toList();
    var pageable = request.pageable();
    var size = pageable == null || pageable.size() <= 0 ? 25 : pageable.size();
    var page = pageable == null ? 0 : pageable.page();
    var from = Math.min(page * size, rows.size());
    var content = rows.subList(from, Math.min(from + size, rows.size()));
    return new ListingData<>(new Page<>("", size, page, rows.size(), content));
  }

  private static Comparator<Row> order(SearchRequest request) {
    Comparator<Row> byName = Comparator.comparing(Row::name, String.CASE_INSENSITIVE_ORDER);
    var sorts = request.pageable() == null ? List.<Sort>of() : request.pageable().sort();
    if (sorts == null || sorts.isEmpty()) {
      return byName;
    }
    var s = sorts.get(0);
    Comparator<Row> c =
        switch (s.field()) {
          case "externalKey" -> Comparator.comparing(Row::externalKey);
          case "description" -> Comparator.comparing(r -> String.valueOf(r.description().get(Catalog.LANGUAGES.get(0))));
          case "lastModified" -> Comparator.comparing(r -> r.lastModified());
          case "fieldCount" -> Comparator.comparingInt(Row::fieldCount);
          case "recordCount" -> Comparator.comparingLong(Row::recordCount);
          default -> byName;
        };
    return s.direction() == io.mateu.uidl.data.Direction.descending ? c.reversed() : c;
  }

  @Override
  public void deleteAllById(List<String> selectedIds, HttpRequest httpRequest) {
    Catalog.delete(selectedIds);
  }

  @Override
  public NewDataExtension creationForm(HttpRequest httpRequest) {
    return new NewDataExtension("", "", new java.util.LinkedHashMap<>());
  }

  @Override
  public String create(HttpRequest httpRequest) {
    var form = httpRequest.getComponentState(NewDataExtension.class);
    var id = Catalog.newId();
    var key = form.externalKey() == null || form.externalKey().isBlank() ? form.name() : form.externalKey();
    Catalog.save(
        new DataExtension(
            id,
            form.name(),
            key,
            form.description() == null ? Map.of() : Map.copyOf(form.description()),
            java.time.LocalDateTime.now(),
            0,
            0,
            folder(httpRequest)));
    return id;
  }

  /** A row opens the data extension's own page. */
  @Override
  public Object view(String id, HttpRequest httpRequest) {
    return java.net.URI.create("/data-extensions/de/" + id);
  }

  @ListToolbarButton
  Object move(List<Row> selection) {
    return Dialog.builder()
        .headerTitle("Move " + selection.size() + " data extension(s)")
        .content(new EmbeddedView(new MoveForm(selection.stream().map(Row::id).toList())))
        .width("30rem")
        .closeButtonOnHeader(true)
        .build();
  }
}
