package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.Component;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import lombok.Builder;

/**
 * A planning board / tape chart: one row per {@link PlanningResource}, one column per day between
 * {@code from} and {@code to}, and colored {@link PlanningBlock}s spanning their date ranges on
 * their resource's row — the rooms × days grid every hotel/rental/staffing back-office needs.
 *
 * <p>When {@code selectActionId} is set, clicking a block runs that action with the block's id in
 * {@code parameters._blockId}. When {@code moveActionId} is set, blocks can be dragged to another
 * row/day; dropping runs the action with {@code parameters._blockId}, {@code _resourceId} (the
 * target row), {@code _start} and {@code _end} (the new ISO dates, same duration).
 *
 * <p>With {@code slotMinutes} the columns are pieces of the hours of a day ({@code from}, {@code
 * dayStart} to {@code dayEnd}): vehicles, rooms or people against the clock. The blocks say their
 * {@code startTime} and {@code endTime}, those at the same time go one under another, and {@code
 * _start} and {@code _end} are local dates and times ({@code 2027-01-04T08:30}).
 */
@Builder
public record PlanningBoard(
    String id,
    List<PlanningResource> resources,
    List<PlanningBlock> blocks,
    LocalDate from,
    LocalDate to,
    String moveActionId,
    String selectActionId,
    String style,
    String cssClasses,
    /**
     * Headers of the attribute columns shown next to each resource's label (e.g. "Type", "Status");
     * each resource carries its values in {@link PlanningResource#attributes()}.
     */
    @Experimental("planning board interactions (since 3.0)") List<String> attributeColumns,
    /**
     * Action run when a block's start or end edge is dragged: parameters {@code _blockId,
     * _resourceId, _start, _end} (ISO dates, end inclusive like the block). Null = not resizable.
     */
    @Experimental("planning board interactions (since 3.0)") String resizeActionId,
    /** Action run on double click on a block: parameter {@code _blockId}. */
    @Experimental("planning board interactions (since 3.0)") String openActionId,
    /**
     * Action run when the user drags across EMPTY cells of a resource: parameters {@code
     * _resourceId, _start, _end} (the selected days, end inclusive). Null = no range selection.
     */
    @Experimental("planning board interactions (since 3.0)") String rangeSelectActionId,
    /** The minutes of a column. With it the board goes by hours instead of by days. */
    @Experimental("planning board by hours (since 3.13)") int slotMinutes,
    /** The first and the last hour shown of each day; the whole day when it does not say. */
    @Experimental("planning board by hours (since 3.13)") LocalTime dayStart,
    @Experimental("planning board by hours (since 3.13)") LocalTime dayEnd)
    implements Component {

  public PlanningBoard(
      String id,
      List<PlanningResource> resources,
      List<PlanningBlock> blocks,
      LocalDate from,
      LocalDate to,
      String moveActionId,
      String selectActionId,
      String style,
      String cssClasses) {
    this(
        id,
        resources,
        blocks,
        from,
        to,
        moveActionId,
        selectActionId,
        style,
        cssClasses,
        null,
        null,
        null,
        null,
        0,
        null,
        null);
  }

  /** The constructor of earlier versions. */
  public PlanningBoard(
      String id,
      List<PlanningResource> resources,
      List<PlanningBlock> blocks,
      LocalDate from,
      LocalDate to,
      String moveActionId,
      String selectActionId,
      String style,
      String cssClasses,
      List<String> attributeColumns,
      String resizeActionId,
      String openActionId,
      String rangeSelectActionId) {
    this(
        id,
        resources,
        blocks,
        from,
        to,
        moveActionId,
        selectActionId,
        style,
        cssClasses,
        attributeColumns,
        resizeActionId,
        openActionId,
        rangeSelectActionId,
        0,
        null,
        null);
  }
}
