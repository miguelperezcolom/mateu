package io.mateu.uidl.annotations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.METHOD, ElementType.ANNOTATION_TYPE})
@Documented
public @interface ListToolbarButton {

  /**
   * Whether the user is asked before it runs. Off: only an action that destroys or cannot be undone
   * should ask. An {@code @Action} with a confirmation text on the same method asks too.
   */
  boolean confirmationRequired() default false;

  boolean rowsSelectedRequired() default true;

  /** The heading of the section this button belongs to inside its group's menu. Blank: none. */
  @Experimental("hierarchical actions (since 3.0.22)")
  String section() default "";

  /**
   * An expression (scope {@code state}, {@code data}, {@code appState}, {@code appData}, {@code
   * selection}, {@code selectionCount}): falsy, the button is disabled. Re-checked by the server
   * before the method runs. Blank: always enabled.
   */
  @Experimental("hierarchical actions (since 3.0.22)")
  String enabledWhen() default "";

  /** An expression, same scope as {@link #enabledWhen()}: falsy, the button is not drawn. */
  @Experimental("hierarchical actions (since 3.0.22)")
  String visibleWhen() default "";

  /**
   * Why the button is disabled ({@code ${…}} interpolated): tooltip, accessible description and the
   * server's answer when the action is refused.
   */
  @Experimental("hierarchical actions (since 3.0.22)")
  String disabledReason() default "";

  /** The rows the action needs selected, compiled into {@link #enabledWhen()}. */
  @Experimental("hierarchical actions (since 3.0.22)")
  ActionSelection selection() default ActionSelection.ANY;

  /** A question ({@code ${…}} interpolated) the user confirms before the action is sent. */
  @Experimental("hierarchical actions (since 3.0.22)")
  String confirm() default "";
}
