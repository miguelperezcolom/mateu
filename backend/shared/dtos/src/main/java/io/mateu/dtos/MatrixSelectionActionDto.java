package io.mateu.dtos;

import java.util.Map;

/**
 * A bulk action over a matrix grid's selected cells.
 *
 * @param actionId the action to run, with {@code _selection} and {@code parameters}
 * @param label what it says
 * @param icon an optional icon
 * @param parameters fixed parameters sent with the selection; absent when none
 * @param group the menu it is an item of; absent for a button of its own
 * @param confirmation the question asked before it runs ({@code {count}} in the message is the
 *     number of cells selected); absent to run at once
 */
public record MatrixSelectionActionDto(
    String actionId,
    String label,
    String icon,
    Map<String, Object> parameters,
    String group,
    ConfirmationTextsDto confirmation) {

  public MatrixSelectionActionDto(String actionId, String label, String icon) {
    this(actionId, label, icon, null, null, null);
  }
}
