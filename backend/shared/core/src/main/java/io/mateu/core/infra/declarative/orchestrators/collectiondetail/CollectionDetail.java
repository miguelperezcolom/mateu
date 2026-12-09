package io.mateu.core.infra.declarative.orchestrators.collectiondetail;

import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.data.Chip;
import io.mateu.uidl.data.EmptyState;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.GridColumn;
import io.mateu.uidl.data.GridContent;
import io.mateu.uidl.data.GridTrack;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.ResponsiveGrid;
import io.mateu.uidl.data.Slotted;
import io.mateu.uidl.fluent.AutoSaveTrigger;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.GridLayout;
import io.mateu.uidl.fluent.Trigger;
import io.mateu.uidl.fluent.TriggersSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.Callable;

/**
 * Collection-detail page (the Oracle Redwood "Collection Detail" template): navigation through a
 * dataset — which may or may not have a hierarchy — on the left, and the selected item's detail on
 * the right, re-rendered in place on every selection without leaving the page.
 *
 * <p>Extend it, implement {@link #rows}, {@link #idOf}, {@link #titleOf} and {@link #detail}, and
 * route the class with {@code @UI}. The search box filters as the user types (debounced); {@link
 * #captionOf}/{@link #badgesOf} enrich each row, {@link #emptyDetail} customizes the right pane
 * before any selection, {@link #listWidth} sizes the list column.
 *
 * <p>The collection is drawn by the one listing every renderer has (wire {@code Crud}, id {@value
 * #COLLECTION_ID}): its {@code list} layout for a flat dataset, its {@code tree} layout as soon as
 * {@link #childrenOf} gives any row children — the same listing contract either way (rows, each
 * with its optional {@code children}). Opening a row is the listing's {@code view}; {@link
 * #selectable} keeps a group node from opening.
 *
 * <p>The detail pane can be any component — from a simple property card to an embedded routed
 * island (the {@code DetailIsland} pattern) when the detail must run its own actions.
 */
public abstract class CollectionDetail<Row>
    implements io.mateu.core.domain.RequestBound, TriggersSupplier {

  @Hidden public String _selectedId;

  @Label("Search")
  public String search;

  @io.mateu.uidl.annotations.Colspan(2)
  @Label("")
  public Callable<Component> _collectionDetail = this::build;

  // ── Developer API ─────────────────────────────────────────────────────────

  /**
   * The (already filtered) rows to list, in display order. For a hierarchical dataset (see {@link
   * #childrenOf}) the top-level rows — the archetype keeps the matches of the search and their
   * ancestors.
   */
  protected abstract List<Row> rows(String searchText, HttpRequest httpRequest);

  /** Stable id of a row (used to track the selection). */
  protected abstract String idOf(Row row);

  /** Main line of the row's list card. */
  protected abstract String titleOf(Row row);

  /** The detail pane for the selected row. */
  protected abstract Component detail(Row row, HttpRequest httpRequest);

  /** Secondary line of the row's list card. Null for none. */
  protected String captionOf(Row row) {
    return null;
  }

  /** Badges of the row's list card. */
  protected List<Chip> badgesOf(Row row) {
    return List.of();
  }

  /**
   * Label over the list. Default: a results counter — "1 item", "3 items" (the built-in texts
   * {@code item} / {@code items}, through the app's translator).
   */
  protected String listLabel(int count) {
    return count
        + " "
        + io.mateu.core.infra.declarative.BuiltInTexts.translate(
            count == 1 ? "item" : "items", currentRequest);
  }

  /** What the right pane shows before any selection. */
  protected Component emptyDetail() {
    return EmptyState.builder()
        .icon("vaadin:list-select")
        .title(
            io.mateu.core.infra.declarative.BuiltInTexts.translate(
                "Select an item", currentRequest))
        .description(
            io.mateu.core.infra.declarative.BuiltInTexts.translate(
                "Pick an item from the list to see its detail.", currentRequest))
        .style("flex: 1; margin-top: 3rem;")
        .build();
  }

  /**
   * The rows under a row — the next level of a hierarchical dataset. Empty (the default) for a flat
   * one. As soon as any row has children the collection is drawn as a tree (the listing's {@code
   * tree} layout): {@link #rows} then returns the top-level rows, and the search keeps every row
   * that {@link #matches} plus the ancestors of each match.
   */
  protected List<Row> childrenOf(Row row) {
    return List.of();
  }

  /**
   * Whether a row can be selected to show its detail. True by default; a tree whose inner nodes are
   * only groups answers false for them (they expand and collapse, nothing else).
   */
  protected boolean selectable(Row row) {
    return true;
  }

  /**
   * Whether a row of a tree matches the search text — every word of it is in the row's title or
   * caption, case-insensitive. A flat collection is filtered by {@link #rows} alone.
   */
  protected boolean matches(Row row, String searchText) {
    if (searchText == null || searchText.isBlank()) {
      return true;
    }
    var text = (titleOf(row) + " " + Objects.toString(captionOf(row), "")).toLowerCase();
    for (var word : searchText.toLowerCase().trim().split("\\s+")) {
      if (!text.contains(word)) {
        return false;
      }
    }
    return true;
  }

  /** The header of the title column (blank: the list needs none). */
  protected String titleLabel() {
    return "";
  }

  /** CSS flex-basis of the list column. */
  protected String listWidth() {
    return "24rem";
  }

  // ── Wiring ────────────────────────────────────────────────────────────────

  // the request of the call being served: wiring, not state — transient keeps it off the wire
  private transient HttpRequest currentRequest;

  /** The request being served, handed over before the tree is built (see {@code RequestBound}). */
  @Internal
  @Override
  public void bindRequest(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    // the URL is the selection: a reload, a shared link or Back/forward load ?item=<id>
    if (io.mateu.core.infra.declarative.orchestrators.SelectionInUrl.isLoad(httpRequest)) {
      var fromUrl =
          io.mateu.core.infra.declarative.orchestrators.SelectionInUrl.fromUrl(
              httpRequest, URL_PARAMETER);
      if (fromUrl != null) {
        _selectedId = fromUrl;
      }
    }
  }

  /**
   * The query parameter of the page's URL that carries the selection ({@code /hotels?item=h2}):
   * selecting a row writes it (a history entry per selection), loading the page reads it.
   */
  public static final String URL_PARAMETER = "item";

  /** The id the collection listing travels under ({@code data[COLLECTION_ID]}). */
  public static final String COLLECTION_ID = "collection";

  // the rows of the request being served, computed once (the tree and its data both need them)
  private transient List<Map<String, Object>> renderedRows;

  private transient Row selectedRow;

  private transient boolean rendered;

  /**
   * Walks the dataset once per request: the matching rows (a tree keeps the ancestors of every
   * match), as the listing rows the one listing renderer draws — {@code id}, {@code title}, {@code
   * caption}, {@code badges}, {@code viewable} and, for a tree, {@code children}.
   */
  private void render() {
    if (rendered) {
      return;
    }
    rendered = true;
    selectedRow = null;
    var roots = rows(search, currentRequest);
    var tree = roots.stream().anyMatch(row -> !childrenOrEmpty(row).isEmpty());
    renderedRows = new ArrayList<>();
    for (var row : roots) {
      var mapped = tree ? treeRow(row) : listRow(row, false);
      if (mapped != null) {
        renderedRows.add(mapped);
      }
    }
    isTree = tree;
  }

  private transient boolean isTree;

  private List<Row> childrenOrEmpty(Row row) {
    var children = childrenOf(row);
    return children == null ? List.of() : children;
  }

  private Map<String, Object> listRow(Row row, boolean withChildren) {
    var id = idOf(row);
    if (id != null && id.equals(_selectedId)) {
      selectedRow = row;
    }
    var map = new LinkedHashMap<String, Object>();
    map.put("id", id);
    map.put("title", titleOf(row));
    var caption = captionOf(row);
    if (caption != null) {
      map.put("caption", caption);
    }
    var badges = badgesOf(row);
    if (badges != null && !badges.isEmpty()) {
      map.put(
          "badges",
          String.join(" · ", badges.stream().map(Chip::label).filter(Objects::nonNull).toList()));
    }
    if (!selectable(row)) {
      map.put("viewable", false);
    }
    if (withChildren) {
      map.put("children", new ArrayList<Map<String, Object>>());
    }
    return map;
  }

  /** A node when it matches the search or any of its descendants does; null otherwise. */
  @SuppressWarnings("unchecked")
  private Map<String, Object> treeRow(Row row) {
    var children = new ArrayList<Map<String, Object>>();
    for (var child : childrenOrEmpty(row)) {
      var mapped = treeRow(child);
      if (mapped != null) {
        children.add(mapped);
      }
    }
    if (children.isEmpty() && !matches(row, search)) {
      return null;
    }
    var map = listRow(row, true);
    ((List<Map<String, Object>>) map.get("children")).addAll(children);
    return map;
  }

  private static int count(List<Map<String, Object>> rows) {
    var count = 0;
    for (var row : rows) {
      count++;
      if (row.get("children") instanceof List<?> children && !children.isEmpty()) {
        @SuppressWarnings("unchecked")
        var typed = (List<Map<String, Object>>) children;
        count += count(typed);
      }
    }
    return count;
  }

  private Component build() {
    render();
    var columns = new ArrayList<GridContent>();
    // the first column is the row's title — the tree's expandable column — and OPENS the row: a
    // click (or Enter) on a node runs "view" with the row, which selects it here
    columns.add(
        GridColumn.builder()
            .id("title")
            .label(titleLabel())
            .dataType(FieldDataType.string)
            .priority(1)
            .actionId("view")
            .build());
    if (renderedRows.stream()
        .anyMatch(row -> row.containsKey("caption") || hasDeep(row, "caption"))) {
      columns.add(
          GridColumn.builder()
              .id("caption")
              .label("")
              .dataType(FieldDataType.string)
              .priority(2)
              .build());
    }
    if (renderedRows.stream()
        .anyMatch(row -> row.containsKey("badges") || hasDeep(row, "badges"))) {
      columns.add(
          GridColumn.builder()
              .id("badges")
              .label("")
              .dataType(FieldDataType.status)
              .priority(2)
              .build());
    }
    var list =
        io.mateu.uidl.fluent.Listing.builder()
            .id(COLLECTION_ID)
            // the counter is a quiet line over the rows (not a page-sized heading); every row is on
            // screen and on one page — a dataset navigated whole — so there is no pager either
            .subtitle(listLabel(count(renderedRows)))
            .allRowsVisible(true)
            .searchable(false)
            .gridLayout(isTree ? GridLayout.tree : GridLayout.list)
            .columns(columns)
            .style("display: block; width: 100%;")
            .build();
    publishData();
    var detail = selectedRow == null ? emptyDetail() : detail(selectedRow, currentRequest);
    // The screen IS a template + slots (coherence-plan #7) on the one responsive grid (#9): a
    // "list detail" template whose fixed-width list column and free-space detail column are the #8
    // sizing vocabulary, stacking to one column on a narrow container. The list and the detail land
    // in their named slots — layout (the areas) separated from content (the slots).
    return new ResponsiveGrid(
        "collection-detail",
        List.of(GridTrack.fixed(listWidth()), GridTrack.fill()),
        null,
        List.of(new Slotted("list", list), new Slotted("detail", detail)),
        null,
        "48rem",
        "\"list detail\"",
        null);
  }

  private static boolean hasDeep(Map<String, Object> row, String key) {
    if (row.get("children") instanceof List<?> children) {
      for (var child : children) {
        if (child instanceof Map<?, ?> map
            && (map.containsKey(key) || hasDeep(castRow(map), key))) {
          return true;
        }
      }
    }
    return false;
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> castRow(Map<?, ?> map) {
    return (Map<String, Object>) map;
  }

  /**
   * The collection's rows for the listing that draws them — {@code data[collection]}, the same
   * envelope a listing's {@code search} answers — next to whatever data the page already carries
   * (the request's {@code data}, else the form's own).
   */
  private void publishData() {
    if (currentRequest == null) {
      return;
    }
    var data = new HashMap<String, Object>();
    var existing =
        io.mateu.core.domain.out.fragmentmapper.UIFragmentAssembler.getData(currentRequest);
    if (existing instanceof Map<?, ?> map) {
      map.forEach((key, value) -> data.put(String.valueOf(key), value));
    } else if (existing == null) {
      data.putAll(
          io.mateu.core.infra.declarative.orchestrators.crud.DataLayer.createData(
              this, currentRequest));
    }
    data.put(COLLECTION_ID, collectionPage());
    currentRequest.setAttribute("data", data);
  }

  private ListingData<Map<String, Object>> collectionPage() {
    var total = renderedRows.size();
    return new ListingData<>(new Page<>("", Math.max(total, 1), 0, total, renderedRows));
  }

  /**
   * The listing asking for its rows again (a re-render, a sort): the same dataset, answered like
   * any listing's {@code search}.
   */
  @Internal
  @io.mateu.uidl.annotations.Action
  public Object search(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    rendered = false;
    render();
    return new io.mateu.uidl.data.Data(Map.of(COLLECTION_ID, collectionPage()));
  }

  /**
   * A row of the collection opened — the listing's {@code view}, carrying the row: selects it, and
   * the detail re-renders in place.
   */
  @Internal
  @io.mateu.uidl.annotations.Action
  public Object view(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    var parameters = httpRequest.runActionRq().parameters();
    Object id = parameters == null ? null : parameters.get("id");
    if (id == null
        && parameters != null
        && parameters.get("_clickedRow") instanceof Map<?, ?> row) {
      id = row.get("id");
    }
    if (id == null && parameters != null) {
      id = parameters.get("_item");
    }
    rendered = false;
    if (id != null) {
      _selectedId = String.valueOf(id);
      return selectedInPlace(httpRequest);
    }
    return this;
  }

  /** This page re-rendered with the new selection, and the selection written into the URL. */
  private Object selectedInPlace(HttpRequest httpRequest) {
    io.mateu.core.infra.declarative.orchestrators.SelectionInUrl.pushWith(
        httpRequest, URL_PARAMETER, _selectedId);
    return this;
  }

  @io.mateu.uidl.annotations.Action
  public Object selectCollectionItem(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    _selectedId = String.valueOf(httpRequest.runActionRq().parameters().get("_item"));
    rendered = false;
    return selectedInPlace(httpRequest);
  }

  @io.mateu.uidl.annotations.Action
  public Object filterCollection(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    rendered = false;
    return this;
  }

  @Override
  public List<Trigger> triggers(HttpRequest httpRequest) {
    currentRequest = httpRequest;
    // typing in the search box re-filters the list (debounced), like @AutoSave — declared here
    // because class annotations are not inherited by subclasses of this archetype
    return List.of(new AutoSaveTrigger("filterCollection", 400));
  }
}
