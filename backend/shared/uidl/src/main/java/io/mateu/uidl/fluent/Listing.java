package io.mateu.uidl.fluent;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.GridContent;
import java.util.List;
import lombok.Builder;
import lombok.Singular;

/** A searchable, filterable, paginated list of rows with columns, a toolbar and row actions. */
@Builder(toBuilder = true)
public record Listing(
    ListingType listingType,
    String id,
    String title,
    String subtitle,
    @Singular List<Trigger> triggers,
    @Singular("toolbarItem") List<UserTrigger> toolbar,
    @Singular List<GridContent> columns,
    boolean searchable,
    @Singular List<FormField> filters,
    String style,
    String cssClasses,
    String emptyStateMessage,
    Boolean searchOnEnter,
    Boolean autoFocusOnSearchText,
    boolean allRowsVisible,
    int size,
    boolean lazyLoading,
    boolean lazyColumnRendering,
    boolean infiniteScrolling,
    boolean useButtonForDetail,
    boolean columnReorderingAllowed,
    int pageSize,
    boolean rowsSelectionEnabled,
    @Singular("headerItem") List<Component> header,
    @Singular("footerItem") List<Component> footer,
    /**
     * What the listing shows BEFORE the first search has run (the Redwood smart-filter-search
     * {@code dashboard} slot): a dashboard, recent items, tips… — replaced by the results as soon
     * as the user searches. Only meaningful on a listing that does not search on opening.
     */
    @Experimental("listing pattern gaps (since 3.0)") @Singular("preSearchItem")
        List<Component> preSearch,
    boolean wrapCellContent,
    boolean compact,
    boolean noBorder,
    boolean noRowBorder,
    boolean columnBorders,
    boolean rowStripes,
    String vaadinGridCellBackground,
    String vaadinGridCellPadding,
    String gridStyle,
    String detailPath,
    /**
     * Where a row click goes, as a template over the row: {@code "people/${row.id}"}.
     *
     * <p>This is what makes a listing the entrance to a record rather than the whole of it. Without
     * it the only detail a listing without a view model could offer was {@code gridLayout:
     * masterDetail}, which paints a pane from the row already fetched — not addressable, not
     * shareable, and gone on reload. A route is all three.
     *
     * <p>Interpolated against the clicked row (as {@code row}) and the listing state, so a row's
     * own id picks the record. Empty means a row click does nothing, which stays the default.
     */
    String rowRoute,
    String onRowSelectionChangedActionId,
    String contentHeight,
    int initialPage,
    FiltersLayout filtersLayout,
    GridLayout gridLayout,
    String groupBy,
    @Singular("groupAction") List<UserTrigger> groupActions,
    io.mateu.uidl.data.RestDataSource rowsSource,
    /** The row field whose value tones the whole row (@RowStatus); null = no row tones. */
    @Experimental("listing pattern gaps (since 3.0)") String rowStatusField,
    /**
     * Rows can be dragged onto a DropZone accepting this type (@DragRows); null = not draggable.
     */
    @Experimental("listing pattern gaps (since 3.0)") String dragType,
    /**
     * The toolbar actions that need a selection (selection rule or {@code rowsSelectedRequired})
     * leave the toolbar for a BULK BAR shown above the rows while some are selected ("3 selected ·
     * [actions] · Clear"), like a grid field's (design/backoffice-components.md §4).
     */
    @Experimental("bulk bar (since 3.0.23)") boolean bulkBar,
    /**
     * Row tones by RULE (@ToneWhen on the row class): the first expression over the row that holds
     * tones the row, before {@code rowStatusField}. Null = none.
     */
    @Experimental("tone by rule (3.0.23)") List<io.mateu.uidl.data.ToneRule> rowToneWhen,
    /** How the {@code groupBy} groups are shown: HEADER (null, the default) or SPAN. */
    @Experimental("parent-span grouping (3.0.23)")
        io.mateu.uidl.annotations.GroupDisplay groupDisplay,
    /** With {@code groupDisplay: SPAN}, the parent's columns shown once per group. */
    @Experimental("parent-span grouping (3.0.23)") List<String> groupColumns,
    /** Where the summary band (@Summary) is drawn: TOP (null, the default) or BOTTOM. */
    @Experimental("listing summary band (3.0.23)")
        io.mateu.uidl.annotations.SummaryPosition summaryPosition,
    /**
     * The layouts the USER may switch the results between ({@code table}, {@code list}, {@code
     * cards}, {@code masterDetail}): the renderer draws a view switcher in the listing's toolbar
     * and remembers the choice per listing. The default is {@link #gridLayout()} when declared,
     * else the first one listed. Fewer than two (or {@code tree}, which is a shape of the data, not
     * a way of looking at it) = no switcher.
     */
    @Experimental("user-switchable grid layouts (3.4)") List<GridLayout> gridLayouts)
    implements Component, PageMainContent {

  /** The shape before 3.4: the developer picks the layout, the user cannot switch it. */
  public Listing(
      ListingType listingType,
      String id,
      String title,
      String subtitle,
      List<Trigger> triggers,
      List<UserTrigger> toolbar,
      List<GridContent> columns,
      boolean searchable,
      List<FormField> filters,
      String style,
      String cssClasses,
      String emptyStateMessage,
      Boolean searchOnEnter,
      Boolean autoFocusOnSearchText,
      boolean allRowsVisible,
      int size,
      boolean lazyLoading,
      boolean lazyColumnRendering,
      boolean infiniteScrolling,
      boolean useButtonForDetail,
      boolean columnReorderingAllowed,
      int pageSize,
      boolean rowsSelectionEnabled,
      List<Component> header,
      List<Component> footer,
      List<Component> preSearch,
      boolean wrapCellContent,
      boolean compact,
      boolean noBorder,
      boolean noRowBorder,
      boolean columnBorders,
      boolean rowStripes,
      String vaadinGridCellBackground,
      String vaadinGridCellPadding,
      String gridStyle,
      String detailPath,
      String rowRoute,
      String onRowSelectionChangedActionId,
      String contentHeight,
      int initialPage,
      FiltersLayout filtersLayout,
      GridLayout gridLayout,
      String groupBy,
      List<UserTrigger> groupActions,
      io.mateu.uidl.data.RestDataSource rowsSource,
      String rowStatusField,
      String dragType,
      boolean bulkBar,
      List<io.mateu.uidl.data.ToneRule> rowToneWhen,
      io.mateu.uidl.annotations.GroupDisplay groupDisplay,
      List<String> groupColumns,
      io.mateu.uidl.annotations.SummaryPosition summaryPosition) {
    this(
        listingType,
        id,
        title,
        subtitle,
        triggers,
        toolbar,
        columns,
        searchable,
        filters,
        style,
        cssClasses,
        emptyStateMessage,
        searchOnEnter,
        autoFocusOnSearchText,
        allRowsVisible,
        size,
        lazyLoading,
        lazyColumnRendering,
        infiniteScrolling,
        useButtonForDetail,
        columnReorderingAllowed,
        pageSize,
        rowsSelectionEnabled,
        header,
        footer,
        preSearch,
        wrapCellContent,
        compact,
        noBorder,
        noRowBorder,
        columnBorders,
        rowStripes,
        vaadinGridCellBackground,
        vaadinGridCellPadding,
        gridStyle,
        detailPath,
        rowRoute,
        onRowSelectionChangedActionId,
        contentHeight,
        initialPage,
        filtersLayout,
        gridLayout,
        groupBy,
        groupActions,
        rowsSource,
        rowStatusField,
        dragType,
        bulkBar,
        rowToneWhen,
        groupDisplay,
        groupColumns,
        summaryPosition,
        null);
  }

  /** The shape before 3.0.23: no bulk bar, tone rules, parent-span grouping nor summary band. */
  public Listing(
      ListingType listingType,
      String id,
      String title,
      String subtitle,
      List<Trigger> triggers,
      List<UserTrigger> toolbar,
      List<GridContent> columns,
      boolean searchable,
      List<FormField> filters,
      String style,
      String cssClasses,
      String emptyStateMessage,
      Boolean searchOnEnter,
      Boolean autoFocusOnSearchText,
      boolean allRowsVisible,
      int size,
      boolean lazyLoading,
      boolean lazyColumnRendering,
      boolean infiniteScrolling,
      boolean useButtonForDetail,
      boolean columnReorderingAllowed,
      int pageSize,
      boolean rowsSelectionEnabled,
      List<Component> header,
      List<Component> footer,
      List<Component> preSearch,
      boolean wrapCellContent,
      boolean compact,
      boolean noBorder,
      boolean noRowBorder,
      boolean columnBorders,
      boolean rowStripes,
      String vaadinGridCellBackground,
      String vaadinGridCellPadding,
      String gridStyle,
      String detailPath,
      String rowRoute,
      String onRowSelectionChangedActionId,
      String contentHeight,
      int initialPage,
      FiltersLayout filtersLayout,
      GridLayout gridLayout,
      String groupBy,
      List<UserTrigger> groupActions,
      io.mateu.uidl.data.RestDataSource rowsSource,
      String rowStatusField,
      String dragType) {
    this(
        listingType,
        id,
        title,
        subtitle,
        triggers,
        toolbar,
        columns,
        searchable,
        filters,
        style,
        cssClasses,
        emptyStateMessage,
        searchOnEnter,
        autoFocusOnSearchText,
        allRowsVisible,
        size,
        lazyLoading,
        lazyColumnRendering,
        infiniteScrolling,
        useButtonForDetail,
        columnReorderingAllowed,
        pageSize,
        rowsSelectionEnabled,
        header,
        footer,
        preSearch,
        wrapCellContent,
        compact,
        noBorder,
        noRowBorder,
        columnBorders,
        rowStripes,
        vaadinGridCellBackground,
        vaadinGridCellPadding,
        gridStyle,
        detailPath,
        rowRoute,
        onRowSelectionChangedActionId,
        contentHeight,
        initialPage,
        filtersLayout,
        gridLayout,
        groupBy,
        groupActions,
        rowsSource,
        rowStatusField,
        dragType,
        false,
        null,
        null,
        null,
        null,
        null);
  }

  public Boolean autoFocusOnSearchText() {
    return autoFocusOnSearchText != null ? autoFocusOnSearchText : true;
  }

  @Override
  public Boolean searchOnEnter() {
    return searchOnEnter != null ? searchOnEnter : true;
  }

  @Override
  public List<Component> header() {
    return header != null ? header : List.of();
  }

  @Override
  public List<Component> footer() {
    return footer != null ? footer : List.of();
  }

  public List<Component> preSearch() {
    return preSearch != null ? preSearch : List.of();
  }

  @Override
  public List<Trigger> triggers() {
    return triggers != null ? triggers : List.of();
  }

  @Override
  public List<UserTrigger> toolbar() {
    return toolbar != null ? toolbar : List.of();
  }

  public List<GridContent> columns() {
    return columns != null ? columns : List.of();
  }

  @Override
  public int pageSize() {
    return pageSize > 0 ? pageSize : 10;
  }

  public FiltersLayout filtersLayout() {
    return filtersLayout != null ? filtersLayout : FiltersLayout.auto;
  }

  public GridLayout gridLayout() {
    return gridLayout != null ? gridLayout : GridLayout.auto;
  }

  public List<GridLayout> gridLayouts() {
    return gridLayouts != null ? gridLayouts : List.of();
  }
}
