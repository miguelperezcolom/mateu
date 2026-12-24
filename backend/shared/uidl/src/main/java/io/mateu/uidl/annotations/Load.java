package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * The field loads AFTER the page: the page is shown without it, the field shows a placeholder, then
 * its content. On a field of a page it is that field (or the component it holds), on a field of a
 * listing's row it is the column: each cell is filled by the source, which reads the row as {@code
 * ${row.customer.id}}.
 *
 * <pre>{@code
 * @Load(source = "customer-name")            // a row's field: one GET per row on screen
 * String customerName;
 *
 * @Load(action = "loadKpis", into = {"open", "closed"})
 * MetricCard incidents;
 * }</pre>
 *
 * <p>The annotation twin of {@link io.mateu.uidl.data.Load}.
 */
@Experimental("parts that load after the page (since 3.4)")
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.ANNOTATION_TYPE})
@Documented
public @interface Load {

  /** The name of the REST catalogue entry that fills it. */
  String source() default "";

  /** The endpoint, when it is not (or not all) in the catalogue; wins over the entry's. */
  String url() default "";

  /** Called by the Mateu server, not by the browser. */
  boolean proxy() default false;

  /** A column's list in the answer, for {@link #batchKey()}. */
  String itemsPath() default "";

  /** A column's value in the answer (or in a batch's item), as a dot path. */
  String valuePath() default "";

  /** One call per page: the field of the answer's items the rows are matched by. Columns only. */
  String batchKey() default "";

  /** The field of the row whose values go into {@code ${ids}}; none = {@link #batchKey()}. */
  String batchRowKey() default "";

  /** The action of the page that fills it, instead of a source. */
  String action() default "";

  /** Where the value is in a source's answer, as a dot path. Not for columns. */
  String resultPath() default "";

  /** The state keys it fills; none = the field. */
  String[] into() default {};

  /** {@code afterPaint} (default) or {@code shown}. */
  String on() default "";

  /** {@code skeleton} (default), {@code spinner} or {@code none}. */
  String placeholder() default "";

  /** How many lines, cards or rows the skeleton draws; 0 = by shape. */
  int placeholderCount() default 0;

  /** The actions after whose success it loads again. */
  String[] reloadAfter() default {};

  /**
   * It is the whole {@code @Section} the field is in that loads, not the field: its title is drawn
   * at once, and the placeholder takes the place of its body.
   */
  boolean section() default false;
}
