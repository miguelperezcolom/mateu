package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Repeatable;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Draws a listing cell as an ICON chosen by the cell's VALUE ({@code HOTEL} → a bed): repeat it
 * once per value. The cell keeps its value (sorting and filtering are unchanged); the label is the
 * icon's accessible name and tooltip (the humanized value when blank). A value with no entry is
 * drawn as text. Carried on the wire as {@code GridColumn.icons}. Since 3.0.23.
 *
 * <pre>{@code
 * @IconFor(value = "HOTEL", icon = "vaadin:bed", label = "Hotel")
 * @IconFor(value = "FLIGHT", icon = "vaadin:airplane", tone = "info")
 * ProductType type;
 * }</pre>
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.ANNOTATION_TYPE})
@Repeatable(IconCell.class)
@Documented
@Experimental("icon by value (3.0.23)")
public @interface IconFor {
  /** The cell value (an enum's constant name, a boolean's {@code true}/{@code false}, the text). */
  String value();

  /** The icon, a Mateu icon name ({@code vaadin:bed}). */
  String icon();

  /** Its tone: success, warning, danger, info or neutral; blank = the text colour. */
  String tone() default "";

  /** Its accessible name and tooltip; blank = the value, humanized. */
  String label() default "";
}
