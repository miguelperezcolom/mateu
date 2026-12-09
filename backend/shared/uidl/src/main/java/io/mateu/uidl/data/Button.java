package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.Actionable;
import java.util.concurrent.Callable;
import lombok.Builder;

/**
 * A button of a component tree (the fluent counterpart of {@code @Button}/{@code @Toolbar}): a
 * label and/or icons, an appearance ({@link ButtonStyle}, {@link ButtonColor}, {@link ButtonSize})
 * and what it does — an {@code actionId} the enclosing component runs (an action method of the same
 * name), or a handler of its own ({@code runnable}/{@code callable}). {@code parameters} travel to
 * the action. Build it with {@code Button.builder()}.
 *
 * <p>Not to be confused with the {@code io.mateu.uidl.annotations.Button} annotation.
 */
@Builder(toBuilder = true)
public record Button(
    String id,
    String label,
    String iconOnLeft,
    String iconOnRight,
    String image,
    ButtonColor color,
    ButtonVariant variant,
    ButtonStyle buttonStyle,
    ButtonSize size,
    boolean autofocus,
    boolean disabled,
    String actionId,
    Actionable actionable,
    Runnable runnable,
    Callable<?> callable,
    String style,
    String cssClasses,
    Object parameters,
    String shortcut,
    boolean separatorBefore,
    /**
     * The button's action only makes sense over selected listing rows (a bulk action): the renderer
     * disables it while nothing is selected. Carried by the BUTTON so the client needs no lookup of
     * the advertised action by id — the id a toolbar dispatches and the one an action is advertised
     * under are not always the same string.
     */
    boolean rowsSelectedRequired,
    /**
     * The heading of the section this button belongs to inside its menu (a {@link ButtonGroup}'s
     * items): consecutive items sharing it are drawn under that heading, apart from the rest.
     */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)") String section,
    /**
     * An expression (scope {@code state}, {@code data}, {@code appState}, {@code appData}, {@code
     * selection}, {@code selectionCount}): falsy, the button is disabled. The client evaluates it
     * as the screen changes; the server re-checks it before running the action.
     */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
        String enabledWhen,
    /** An expression, same scope as {@link #enabledWhen}: falsy, the button is not drawn. */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
        String visibleWhen,
    /**
     * Why the button is disabled ({@code ${…}} interpolated): its tooltip and accessible
     * description, and the server's answer when the action is refused.
     */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)")
        String disabledReason,
    /** A question ({@code ${…}} interpolated) the user confirms before the action is sent. */
    @io.mateu.uidl.annotations.Experimental("hierarchical actions (since 3.0.22)") String confirm)
    implements Component, UserTrigger {

  /** The shape before hierarchical actions (3.0.21): no section, enablement nor confirmation. */
  public Button(
      String id,
      String label,
      String iconOnLeft,
      String iconOnRight,
      String image,
      ButtonColor color,
      ButtonVariant variant,
      ButtonStyle buttonStyle,
      ButtonSize size,
      boolean autofocus,
      boolean disabled,
      String actionId,
      Actionable actionable,
      Runnable runnable,
      Callable<?> callable,
      String style,
      String cssClasses,
      Object parameters,
      String shortcut,
      boolean separatorBefore,
      boolean rowsSelectedRequired) {
    this(
        id,
        label,
        iconOnLeft,
        iconOnRight,
        image,
        color,
        variant,
        buttonStyle,
        size,
        autofocus,
        disabled,
        actionId,
        actionable,
        runnable,
        callable,
        style,
        cssClasses,
        parameters,
        shortcut,
        separatorBefore,
        rowsSelectedRequired,
        null,
        null,
        null,
        null,
        null);
  }

  @Override
  public ButtonColor color() {
    return color != null ? color : ButtonColor.normal;
  }

  public Button(String label, String actionId) {
    this(
        actionId, label, null, null, null, null, null, null, null, false, false, actionId, null,
        null, null, null, null, null, null, false, false);
  }

  public Button(String label, String actionId, String shortcut) {
    this(
        actionId, label, null, null, null, null, null, null, null, false, false, actionId, null,
        null, null, null, null, null, shortcut, false, false);
  }

  public Button(String label, Runnable runnable) {
    this(
        camelcasize(label),
        label,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        false,
        false,
        camelcasize(label),
        null,
        runnable,
        null,
        null,
        null,
        null,
        null,
        false,
        false);
  }

  public Button(String label, Callable<?> callable) {
    this(
        camelcasize(label),
        label,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        false,
        false,
        camelcasize(label),
        null,
        null,
        callable,
        null,
        null,
        null,
        null,
        false,
        false);
  }

  private static String camelcasize(String s) {
    if (s == null || "".equals(s)) return s;
    s = s.replaceAll("\\.", " ");
    String c =
        s.replaceAll(
                String.format(
                    "%s|%s|%s",
                    "(?<=[A-Z])(?=[A-Z][a-z])",
                    "(?<=[^A-Z])(?=[A-Z])",
                    "(?<=[A-Za-z])(?=[^A-Za-z])"),
                " ")
            .toLowerCase();
    c = c.replaceAll("[ ]+", " ");
    if (c.length() > 1) {
      String aux = c;
      var sb = new StringBuilder();
      int pos = 0;
      for (String z : aux.split(" ")) {
        if (pos++ > 0 && !isEmpty(z))
          sb.append(z.substring(0, 1).toUpperCase()).append(z.substring(1));
        else sb.append(z);
      }
      c = sb.toString();
    }

    return c;
  }

  private static boolean isEmpty(String z) {
    return z.trim().isEmpty();
  }

  public Button(String label) {
    this(
        camelcasize(label),
        label,
        "",
        "",
        "",
        null,
        null,
        null,
        null,
        false,
        false,
        camelcasize(label),
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        false,
        false);
  }

  /**
   * The action id this button dispatches — the one that reaches the wire: the declared {@link
   * #actionId()} when set, else derived from the label ("Save draft" → {@code saveDraft}), else
   * {@code null}. Use {@link #actionId()} for the declared value only.
   */
  public String resolvedActionId() {
    if (actionId != null) {
      return actionId;
    }
    if (label != null) {
      return camelcasize(label);
    }
    return null;
  }
}
