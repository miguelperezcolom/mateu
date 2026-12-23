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
 * <p>{@code inline} draws the same panel IN the page instead of behind a trigger: a "link cloud"
 * for a record page (Notes 3 · Payments 12 · Documents…), one block per category laid out in up to
 * {@code columns} columns (0 = 3; fewer on narrow screens), populated links first and in bold,
 * empty ones dimmed, and — with {@code hideUnpopulatedToggle} — a "Hide empty / Show all" toggle.
 * {@code label} is then an optional heading, and {@code shortcut} is ignored. An item's action can
 * answer with a {@link Dialog} or a {@link Drawer} to open the related panel as an overlay.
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
    String cssClasses,
    boolean inline,
    int columns)
    implements Component {

  /** The overlay panel (no inline mode): the constructor before {@code inline}/{@code columns}. */
  public ActionPanel(
      String id,
      String label,
      String shortcut,
      List<ActionPanelCategory> categories,
      int maxPerCategory,
      boolean hideUnpopulatedToggle,
      String style,
      String cssClasses) {
    this(
        id,
        label,
        shortcut,
        categories,
        maxPerCategory,
        hideUnpopulatedToggle,
        style,
        cssClasses,
        false,
        0);
  }
}
