package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;

/**
 * How a {@link Calendar} shows its period: the {@code month} grid, the {@code week} (Monday to
 * Sunday around the anchor date), a single {@code day}, or a {@code list} — the agenda of the
 * month, grouped by date.
 *
 * <p>Since 3.4: the {@code year} — twelve mini-months, the dates with entries or a tone marked, a
 * click on a day or a month drilling into that day or month —, and two rolling windows: {@code
 * rolling}, the {@link Calendar#rollingDays} days STARTING at the anchor date ("the next 30 days"),
 * and {@code past}, the {@link Calendar#pastDays} days ENDING at it ("the past 14 days"), shown as
 * a compact strip of day cells that list several entries each.
 */
@Experimental("calendar views (since 3.0)")
public enum CalendarView {
  month,
  week,
  day,
  list,
  @Experimental("calendar year and rolling views (since 3.4)")
  year,
  @Experimental("calendar year and rolling views (since 3.4)")
  rolling,
  @Experimental("calendar year and rolling views (since 3.4)")
  past
}
