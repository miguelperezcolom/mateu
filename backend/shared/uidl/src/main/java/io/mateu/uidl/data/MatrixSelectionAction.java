package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.ConfirmationTexts;
import java.util.Map;
import lombok.Builder;

/**
 * A bulk action over the selected cells of a {@link MatrixGrid}, shown (with the selection's size)
 * while something is selected. It runs {@code actionId} with {@code _selection} as a parameter —
 * read it with {@link MatrixSelection#from}.
 *
 * <p>{@code parameters} travel with it (read them with {@link MatrixSelection#parameter}), so one
 * method serves several entries: "Move to season" → High, Mid, Low, each with its {@code season}.
 * Actions with the same {@code group} are shown as one menu named by it. A {@code confirmation}
 * asks before the action runs; its message may say {@code {count}}, the number of cells selected.
 *
 * @param actionId the action to run (a method of the page, or an {@code ActionHandler} id)
 * @param label what the button or menu item says
 * @param icon an optional icon
 * @param parameters fixed parameters sent with {@code _selection}
 * @param group the menu this action is an item of, or null for a button of its own
 * @param confirmation the question asked before running it, or null to run at once
 */
@Experimental("matrix grid wave 2 (since 3.0)")
@Builder
public record MatrixSelectionAction(
    String actionId,
    String label,
    String icon,
    Map<String, Object> parameters,
    String group,
    ConfirmationTexts confirmation) {

  public MatrixSelectionAction(String actionId, String label) {
    this(actionId, label, null);
  }

  public MatrixSelectionAction(String actionId, String label, String icon) {
    this(actionId, label, icon, null, null, null);
  }
}
