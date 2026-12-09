package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Groups the listing rows by this column: the column becomes the implicit primary sort so rows of
 * the same value are contiguous, and the grid renders a group subtotal row whenever the value
 * changes — showing the group value, its row count over the WHOLE filtered set, and the per-group
 * value of every {@link Aggregate} column. One {@code @GroupBy} column per row class.
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.ANNOTATION_TYPE})
@Documented
public @interface GroupBy {
  /**
   * {@link GroupDisplay#HEADER} (the default): a heading row per group. {@link GroupDisplay#SPAN}:
   * one row per child item with the group's columns ({@link #columns()}) shown once — blank on the
   * rows that repeat the group. Since 3.0.23.
   */
  @Experimental("parent-span grouping (3.0.23)")
  GroupDisplay display() default GroupDisplay.HEADER;

  /**
   * With {@link GroupDisplay#SPAN}: the PARENT's columns, shown once per group (blank on the rows
   * that repeat it). Empty (the default) = this column alone. Since 3.0.23.
   */
  @Experimental("parent-span grouping (3.0.23)")
  String[] columns() default {};
}
