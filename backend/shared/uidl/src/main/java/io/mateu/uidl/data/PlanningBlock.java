package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import java.time.LocalDate;
import java.time.LocalTime;
import lombok.Builder;

/**
 * One block of a {@link PlanningBoard}: a booking/assignment spanning {@code start} to {@code end}
 * (inclusive) on the resource identified by {@code resourceId}, with an optional color and status
 * caption (shown in the tooltip).
 *
 * <p>In a board by hours it also says {@code startTime} and {@code endTime}; without {@code end} it
 * ends the day it starts.
 */
@Builder
public record PlanningBlock(
    String id,
    String resourceId,
    LocalDate start,
    LocalDate end,
    String label,
    String color,
    String status,
    /** Icon shown before the label (e.g. "vaadin:star" for a VIP); null for none. */
    @Experimental("planning board interactions (since 3.0)") String icon,
    /** What hovering the block shows (several lines separated by \n); null = label + dates. */
    @Experimental("planning board interactions (since 3.0)") String summary,
    /** The time it starts and ends, in a board by hours ({@link PlanningBoard#slotMinutes()}). */
    @Experimental("planning board by hours (since 3.13)") LocalTime startTime,
    @Experimental("planning board by hours (since 3.13)") LocalTime endTime) {

  public PlanningBlock(
      String id,
      String resourceId,
      LocalDate start,
      LocalDate end,
      String label,
      String color,
      String status) {
    this(id, resourceId, start, end, label, color, status, null, null, null, null);
  }

  /** The constructor of earlier versions. */
  public PlanningBlock(
      String id,
      String resourceId,
      LocalDate start,
      LocalDate end,
      String label,
      String color,
      String status,
      String icon,
      String summary) {
    this(id, resourceId, start, end, label, color, status, icon, summary, null, null);
  }
}
