package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;

/**
 * When an edited cell of a {@link MatrixGrid} reaches the server: {@code immediate} (each commit
 * runs the grid's editActionId — the default) or {@code batch} (edits stay in the page's state as
 * {@code <gridId>_edits}, mark the page as changed and travel with its Save; read them with {@link
 * MatrixEdits#from}).
 */
@Experimental("matrix grid wave 2 (since 3.0)")
public enum MatrixEditMode {
  immediate,
  batch
}
