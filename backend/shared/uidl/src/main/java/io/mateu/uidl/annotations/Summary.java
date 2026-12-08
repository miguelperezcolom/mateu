package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * An always-visible SUMMARY BAND above a listing: one line per distinct value of {@link #by()}
 * (e.g. totals per currency), each with the value of every {@link Aggregate} column over the WHOLE
 * filtered result set — recomputed with every search, so it always follows the filters. Unlike the
 * totals footer, it does not add up amounts in different currencies.
 *
 * <pre>{@code
 * @Summary(by = "currency")
 * public record Order(String ref, String currency, @Aggregate(sum) @Stereotype(money) BigDecimal total) {}
 * }</pre>
 *
 * <p>An AutoCrud computes it through {@code CrudStore.summaries} (one aggregate query when the
 * store is backed by a database); a custom {@code Listing} may return its own lines with {@code
 * ListingData.withSummary(...)}, otherwise they are computed from the rows it returned. Since
 * 3.0.23.
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.TYPE, ElementType.ANNOTATION_TYPE})
@Documented
@Experimental("listing summary band (3.0.23)")
public @interface Summary {
  /** The row field each line stands for (one line per distinct value); blank = one line. */
  String by() default "";

  /** Where the band is drawn. */
  SummaryPosition position() default SummaryPosition.TOP;
}
