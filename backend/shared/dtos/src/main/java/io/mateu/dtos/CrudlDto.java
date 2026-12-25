package io.mateu.dtos;

import java.util.Collections;
import java.util.List;
import lombok.Builder;

/**
 * A crud
 *
 * @param title The title
 * @param subtitle The subtitle
 * @param canEdit If records can be edited. This make the Edit button visible
 * @param searchable If list can be searched
 * @param columns The columns
 * @param child This crud is a child of another view. This makes the title smaller
 */
@Builder
public record CrudlDto(
    CrudlTypeDto crudlType,
    String title,
    String subtitle,
    boolean canEdit,
    boolean selectionListened,
    boolean hasActionOnSelectedRow,
    boolean multipleRowSelectionEnabled,
    boolean searchable,
    boolean showCards,
    List<FormFieldDto> filters,
    List<ComponentDto> columns,
    List<ButtonDto> toolbar,
    boolean child,
    String emptyStateMessage,
    boolean searchOnEnter,
    boolean autoFocusOnSearchText,
    boolean allRowsVisible,
    int size,
    boolean lazyLoading,
    boolean lazyColumnRendering,
    boolean infiniteScrolling,
    boolean useButtonForDetail,
    boolean columnReorderingAllowed,
    int pageSize,
    boolean rowsSelectionEnabled,
    List<ComponentDto> header,
    List<ComponentDto> footer,
    /**
     * Shown in place of the results until the first search has run (the Redwood smart-filter-search
     * {@code dashboard} slot); {@code null} = none.
     */
    List<ComponentDto> preSearch,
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
    String filtersLayout,
    String gridLayout,
    String groupBy,
    List<ButtonDto> groupActions,
    RestDataSourceDto rowsSource,
    // the row field whose value (success | warning | danger | info | neutral) tones the row
    String rowStatusField,
    // rows can be dragged onto a DropZone accepting this type (@DragRows)
    String dragType,
    // the toolbar actions that need a selection are drawn in a bulk bar shown while rows are
    // selected
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
        boolean bulkBar,
    // row tones by rule (@ToneWhen on the row class): the first expression over the row that holds
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        List<ToneRuleDto> rowToneWhen,
    // "span": one row per child, the groupColumns blank on rows that repeat the group; null =
    // headers
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String groupDisplay,
    // the parent's columns shown once per group (groupDisplay "span")
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        List<String> groupColumns,
    // where the summary band is drawn: "bottom"; null = top
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String summaryPosition,
    // the layouts the USER may switch the results between (table | list | cards | masterDetail),
    // gridLayout being the default; null = no view switcher
    @com.fasterxml.jackson.annotation.JsonInclude(
            com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        List<String> gridLayouts)
    implements ComponentMetadataDto {

  public CrudlDto {
    columns = Collections.unmodifiableList(columns != null ? columns : Collections.emptyList());
  }

  public List<ComponentDto> columns() {
    return Collections.unmodifiableList(columns);
  }
}
