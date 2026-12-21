package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * One tab of a {@link TabLayout}: a {@code label} (with an optional {@code badge}) and the {@code
 * content} it shows. {@code active} makes it the tab selected on first render; {@code shortcut}
 * (e.g. {@code "alt+1"}) selects it from the keyboard; {@code lazy} builds it when first opened.
 */
@Builder
public record Tab(
    String label,
    Component content,
    String style,
    String cssClasses,
    String shortcut,
    boolean active,
    String routeKey,
    String badge,
    /**
     * Built when first opened, not with the page ({@code @Tab(load = ON_OPEN)}): renderers draw the
     * tab's panel the first time it is shown, so the islands inside it load then.
     */
    @io.mateu.uidl.annotations.Experimental("lazy tabs (since 3.0.23)") boolean lazy,
    /** info, success, warning or danger (the last two draw a warning sign); null for none. */
    @io.mateu.uidl.annotations.Experimental("tone of a tab (since 3.2.1)") String tone)
    implements Component {

  public Tab(
      String label,
      Component content,
      String style,
      String cssClasses,
      String shortcut,
      boolean active,
      String routeKey,
      String badge,
      boolean lazy) {
    this(label, content, style, cssClasses, shortcut, active, routeKey, badge, lazy, null);
  }

  public Tab(
      String label,
      Component content,
      String style,
      String cssClasses,
      String shortcut,
      boolean active,
      String routeKey,
      String badge) {
    this(label, content, style, cssClasses, shortcut, active, routeKey, badge, false);
  }

  public Tab(String label, Component content) {
    this(label, content, "", "", "", false, null, null, false);
  }

  public Tab(
      String label,
      Component content,
      String style,
      String cssClasses,
      String shortcut,
      boolean active) {
    this(label, content, style, cssClasses, shortcut, active, null, null, false);
  }
}
