package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Repeatable;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * An action of a form field: a button drawn with the field that runs a method of the class
 * declaring it, like any other action (it may answer a message, commands, a drawer, the view…).
 * Repeatable, and usable on any field.
 *
 * <p>The method may take the {@link io.mateu.uidl.interfaces.HttpRequest} and/or a {@link
 * io.mateu.uidl.data.FieldActionEvent}, which says which field it was pressed on, the value it held
 * and where the action came from. Naming it here declares it as an action, so it needs no other
 * marker: it must be public, or take the event.
 *
 * <pre>{@code
 * @FieldAction(method = "review", label = "Review")
 * String description;
 *
 * Object review(FieldActionEvent event) {
 *   return Message.success("Reviewing " + event.value());
 * }
 * }</pre>
 */
@Experimental("field actions (since 3.1)")
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.ANNOTATION_TYPE})
@Repeatable(FieldActions.class)
@Documented
public @interface FieldAction {

  /** Name of the method to run, on the class declaring the field. */
  String method();

  /** The button's label; the method's name, humanized, when empty. */
  String label() default "";

  /** The button's icon (e.g. {@code vaadin:globe}); none when empty. */
  String icon() default "";
}
