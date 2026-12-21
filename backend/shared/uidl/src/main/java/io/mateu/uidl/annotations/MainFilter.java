package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * A filter of a listing the user reaches for first: a QUICK filter, drawn as a field above the rows
 * instead of behind the "Filter by" panel. On a field of the listing's filters class, or of a
 * crud's entity.
 *
 * <pre>{@code
 * public record InvoiceFilters(@MainFilter(foldsToChip = true) Status status, String supplier) {}
 * }</pre>
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.ANNOTATION_TYPE})
@Documented
public @interface MainFilter {
  /**
   * The field is there BEFORE a search and gives its place to the rows afterwards: once a search
   * applied any of the listing's folding filters they travel as chips beside the search text, and
   * clearing the chips brings the fields back. False (the default): the field stays. Drawn by the
   * Redwood renderer; the others keep the field.
   */
  @Experimental("quick filters as chips (since 3.3)")
  boolean foldsToChip() default false;
}
