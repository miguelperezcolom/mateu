package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import lombok.Builder;

/**
 * A bulk action over the selected cells of a {@link MatrixGrid}, shown (with the selection's size)
 * while something is selected. It runs {@code actionId} with {@code _selection} as a parameter —
 * read it with {@link MatrixSelection#from}.
 */
@Experimental("matrix grid wave 2 (since 3.0)")
@Builder
public record MatrixSelectionAction(String actionId, String label, String icon) {

  public MatrixSelectionAction(String actionId, String label) {
    this(actionId, label, null);
  }
}
