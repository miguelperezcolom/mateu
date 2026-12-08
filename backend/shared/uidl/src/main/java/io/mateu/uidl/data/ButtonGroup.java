package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.UserTrigger;
import java.util.List;
import lombok.Builder;

/**
 * A group of buttons shown together: a dropdown — one trigger labelled {@code label} opening its
 * {@code buttons} — or, when it has a {@code primary}, a SPLIT button: the primary action runs from
 * the button itself and an adjacent ▾ opens the other {@code buttons} (the group's {@code label} is
 * not drawn then). It sits wherever a button does: page toolbars, a form's buttons, listing
 * toolbars and content.
 *
 * <pre>{@code
 * ButtonGroup.of("Export", new Button("CSV", "exportCsv"), new Button("PDF", "exportPdf"));
 * ButtonGroup.split(new Button("Save", "save"), new Button("Save as draft", "saveDraft"));
 * }</pre>
 */
@Builder
public record ButtonGroup(
    String id,
    String label,
    String iconOnLeft,
    String iconOnRight,
    boolean separatorBefore,
    List<Button> buttons,
    /**
     * The action the button itself runs: set, the group is a SPLIT button (the primary + a ▾ with
     * the other {@code buttons}); null, a dropdown whose trigger only opens the menu.
     */
    Button primary,
    /**
     * More entries of the menu, after {@code buttons}: a {@link Button}, a nested {@link
     * ButtonGroup} (a submenu), an {@link ActionSection} (its items under a heading) or a {@link
     * MenuSeparator} (a line before the next item).
     */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
        List<? extends UserTrigger> items,
    /** The heading of the section this group belongs to inside its parent menu. */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)") String section,
    /** Falsy (same scope as {@link Button#enabledWhen()}): the group is not drawn. */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
        String visibleWhen,
    /** Falsy: the group's trigger is disabled. */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
        String enabledWhen,
    /** Why the group is disabled ({@code ${…}} interpolated). */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
        String disabledReason)
    implements Component, UserTrigger {

  /** The shape before hierarchical actions (3.0.21): buttons only, one level. */
  public ButtonGroup(
      String id,
      String label,
      String iconOnLeft,
      String iconOnRight,
      boolean separatorBefore,
      List<Button> buttons,
      Button primary) {
    this(
        id,
        label,
        iconOnLeft,
        iconOnRight,
        separatorBefore,
        buttons,
        primary,
        null,
        null,
        null,
        null,
        null);
  }

  /** The dropdown form (no primary) — the constructor this record had before split buttons. */
  public ButtonGroup(
      String id,
      String label,
      String iconOnLeft,
      String iconOnRight,
      boolean separatorBefore,
      List<Button> buttons) {
    this(
        id,
        label,
        iconOnLeft,
        iconOnRight,
        separatorBefore,
        buttons,
        null,
        null,
        null,
        null,
        null,
        null);
  }

  /** A dropdown: one trigger labelled {@code label} opening {@code buttons}. */
  public static ButtonGroup of(String label, Button... buttons) {
    return new ButtonGroup(null, label, null, null, false, List.of(buttons), null);
  }

  /**
   * A dropdown whose menu holds any entries: buttons, nested groups (submenus), {@link
   * ActionSection}s and {@link MenuSeparator}s.
   */
  @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
  public static ButtonGroup menu(String label, UserTrigger... items) {
    return new ButtonGroup(
        null, label, null, null, false, List.of(), null, List.of(items), null, null, null, null);
  }

  /** A split button: {@code primary} runs from the button, the ▾ opens {@code more}. */
  public static ButtonGroup split(Button primary, Button... more) {
    return new ButtonGroup(null, null, null, null, false, List.of(more), primary);
  }
}
