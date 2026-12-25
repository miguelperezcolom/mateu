package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Keeps a listing/CRUD row field's column in view while a wide table scrolls sideways — the
 * customer of an order, the room of a booking: what says whose row it is when its other columns are
 * past the edge. Since 3.4.
 *
 * <p>{@code @Frozen} keeps the column at the start edge; {@code @Frozen(FrozenEdge.END)} at the end
 * edge (a total, a status). Carried on the wire as {@code GridColumn.frozen} / {@code
 * GridColumn.frozenToEnd}.
 *
 * <p><b>Order.</b> A frozen column has to be at its edge, so the listing MOVES it there: the
 * start-frozen columns come first, then the others, then the end-frozen ones — each group in
 * declaration order — and a row's trailing action columns (already frozen to the end) stay last.
 * The row's first column, the one that opens the record in a navigable listing, is then the first
 * start-frozen column.
 *
 * <p>Only the columns of the table: a field on a line greater than 1 ({@link Line}) is not a column
 * and ignores it, and a layout without horizontal scroll (cards, list, the phone's list items) has
 * nothing to freeze. Composable ({@code ANNOTATION_TYPE}) like the other field annotations.
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.RECORD_COMPONENT, ElementType.ANNOTATION_TYPE})
@Documented
public @interface Frozen {
  /** The edge the column is kept at: {@link FrozenEdge#START} unless said otherwise. */
  FrozenEdge value() default FrozenEdge.START;
}
