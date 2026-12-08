package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Repeatable;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Tones a listing CELL (on a row field) or a whole ROW (on the row class) when an expression over
 * the row holds — {@code @ToneWhen(expr = "row.amount < 0", tone = "danger")}. Evaluated in the
 * browser by the sandboxed expression engine, which sees the row as {@code row}; the first rule
 * that holds wins, and wins over the column's value tones and {@link RowStatus}. Tones: success,
 * warning, danger, info, neutral. Carried on the wire as {@code GridColumn.toneWhen} / {@code
 * Crudl.rowToneWhen}. Since 3.0.23.
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.TYPE, ElementType.ANNOTATION_TYPE})
@Repeatable(ToneWhens.class)
@Documented
@Experimental("tone by rule (3.0.23)")
public @interface ToneWhen {
  /** The condition, e.g. {@code row.amount < 0 && row.status == 'OPEN'}. */
  String expr();

  /** The tone it gives: success, warning, danger, info or neutral. */
  String tone();
}
