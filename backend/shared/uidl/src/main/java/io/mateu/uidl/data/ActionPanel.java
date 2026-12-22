package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.Component;
import java.util.List;
import lombok.Builder;

/**
 * A categorised ACTION PANEL: a trigger button that opens a layer over the page with the actions of
 * the record grouped in columns, one per category (e.g. Modify, Create, View, Go to) — the "I want
 * to…" menu of back-office suites. Each column shows up to {@code maxPerCategory} actions (0 = 10)
 * and a "Show more" for the rest; populated actions (those with data behind them) are listed first
 * and emphasised, and {@code hideUnpopulatedToggle} offers to hide the others.
 *
 * <p>The actions depend on the record's state simply because the server builds the panel: include
 * (or disable) what applies to the current record. {@code shortcut} (e.g. {@code "ctrl+i"}) opens
 * the panel from the keyboard. Each action dispatches its {@code actionId} (with its {@code
 * parameters}) through the standard action mechanism, like any button.
 *
 * <p>An ACTION may also answer with a panel: it opens at once as a layer over the page (no
 * trigger), and closing it removes it. Answered by a ROW action ({@code ColumnAction} → a method
 * taking the row and returning the panel), it is built for that row only when the user opens it —
 * its counts cost queries, so they are never computed for every row of the listing — and each of
 * its actions runs as a row action of that row ({@code action-on-row-<actionId>} with the row).
 */
@Builder
@Experimental("action panel (since 3.0)")
public record ActionPanel(
    String id,
    String label,
    String shortcut,
    List<ActionPanelCategory> categories,
    int maxPerCategory,
    boolean hideUnpopulatedToggle,
    String style,
    String cssClasses)
    implements Component {}
