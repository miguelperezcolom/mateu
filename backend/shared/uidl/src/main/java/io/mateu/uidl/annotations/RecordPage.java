package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * How a listing's record page behaves. On a listing (a crud, or a capability listing that is both
 * {@code Navigable} and {@code Editable} on the same model) {@code editInPlace = true} makes the
 * record's page ({@code /orders/7}) its edit form: Save and Reload in the record's toolbar, the
 * unsaved-changes guard on, no {@code /edit} hop. Opt-in; the default record page stays read-only.
 *
 * <pre>{@code
 * @RecordPage(editInPlace = true)
 * public class Orders extends AutoCrud<Order> { ... }
 * }</pre>
 */
@Experimental("edit-in-place record pages (since 3.0.23)")
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.TYPE, ElementType.ANNOTATION_TYPE})
@Documented
public @interface RecordPage {

  /** The record's page is its edit form (Save / Reload), with no separate {@code /edit} route. */
  boolean editInPlace() default false;
}
