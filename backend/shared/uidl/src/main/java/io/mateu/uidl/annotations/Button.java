package io.mateu.uidl.annotations;

import io.mateu.uidl.data.ButtonColor;
import io.mateu.uidl.data.ButtonSize;
import io.mateu.uidl.data.ButtonStyle;
import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Puts the annotated method (or action-holding field) as a button in the row BELOW the page's
 * content — the form's own buttons (Save, Cancel…). Its label is the method name humanised, or
 * {@code @Label}. Combine with {@link Action} to configure how it behaves.
 *
 * <pre>{@code
 * @Button
 * @Action(validationRequired = true)
 * public Object save() { ... }
 * }</pre>
 *
 * <p>Use {@link Toolbar} instead for a button in the page header. Not to be confused with the
 * fluent {@code io.mateu.uidl.data.Button} component.
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.METHOD, ElementType.ANNOTATION_TYPE})
@Documented
public @interface Button {
  /** The emphasis: primary, secondary, tertiary… {@code none} keeps the renderer's default. */
  ButtonStyle buttonStyle() default ButtonStyle.none;

  /** The colour role (e.g. success, error, contrast). {@code none}: the default colour. */
  ButtonColor buttonColor() default ButtonColor.none;

  /** The size. {@code none}: the default size. */
  ButtonSize buttonSize() default ButtonSize.none;

  /**
   * Buttons sharing a non-blank group are collapsed into ONE dropdown button labelled with the
   * group name. Blank (the default): a button of its own. A {@code /} nests ({@code
   * "Documents/Print"}: the submenu "Print" of the group "Documents").
   */
  String group() default "";

  /**
   * This button is its group's PRIMARY action: the group renders as a SPLIT button — this button
   * runs from the button itself and an adjacent ▾ opens the group's other buttons — instead of a
   * dropdown labelled with the group name. Only meaningful with a non-blank {@link #group()}; when
   * several members claim it, the first (by {@link #order()}) wins.
   */
  @Experimental
  boolean groupPrimary() default false;

  /** Draws a separator before this button (or its group). */
  boolean separatorBefore() default false;

  /** Position among its siblings, ascending — reflection does not keep declaration order. */
  int order() default 0;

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

  /**
   * The grid field (its name, e.g. {@code "lines"}) whose BULK BAR this button joins instead of the
   * page's button row: the bar shows above that grid once rows are selected ("2 selected ·
   * [Confirm] [Cancel] [More ▾] · Clear"), and a {@code List<Row>} parameter of the method receives
   * that grid's selected rows. The button's expressions see that grid's selection. Not validated
   * unless an {@link Action} says so — acting on child rows is no submit of the record. Blank: a
   * page button.
   */
  @Experimental("bulk bar (since 3.0.23)")
  String forGrid() default "";

  /**
   * What the button says beside its spinner while its action runs ({@code "Saving…"}); blank: its
   * own label. Declared here rather than with {@link Action#busyLabel()}, the button keeps checking
   * the form before it runs: an {@link Action} on a button replaces everything the button does by
   * default, its {@code validationRequired} included.
   */
  @Experimental("busy label on the button itself (since 3.3)")
  String busyLabel() default "";
}
