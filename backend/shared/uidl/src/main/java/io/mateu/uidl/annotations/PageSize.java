package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * The DEFAULT page size of a listing (a CRUD, a capability listing, a selector): how many rows a
 * page holds until the user picks another size in the pager, in the URL ({@code ?size=50}) or
 * through a saved view — the user's pick always wins over it.
 *
 * <pre>{@code
 * @PageSize(100)
 * public class Bookings extends AutoCrud<Booking> { ... }
 * }</pre>
 *
 * <p>{@link io.mateu.uidl.interfaces.PageSizeSupplier} is its programmatic twin and wins over it.
 * The fluent {@code Listing.pageSize} and YAML {@code pageSize:} are the same declaration for a
 * listing built as data. Undeclared: the renderer's default (10).
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.TYPE, ElementType.ANNOTATION_TYPE})
@Documented
public @interface PageSize {
  /** Rows per page, greater than 0. */
  int value();
}
