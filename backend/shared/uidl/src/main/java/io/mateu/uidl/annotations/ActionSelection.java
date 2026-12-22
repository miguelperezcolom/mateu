package io.mateu.uidl.annotations;

/**
 * Which selection of rows an action needs — sugar the server compiles into the button's {@code
 * enabledWhen} (and a default {@code disabledReason}): {@link #NONE} nothing selected, {@link #ONE}
 * exactly one row, {@link #MANY} at least one, {@link #ANY} no rule.
 *
 * <p>On a collection-detail page (a list with the picked item beside it) the selection is the OPEN
 * item: {@link #ONE} and {@link #MANY} enable the button once an item is open.
 */
@Experimental("hierarchical actions (since 3.0.22)")
public enum ActionSelection {
  ANY,
  NONE,
  ONE,
  MANY
}
