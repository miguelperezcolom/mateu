package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * A panel that slides in from a side of the viewport, overlaying the current page. Return one from
 * any action to open its {@code content} (typically a form) without leaving the page underneath.
 *
 * <p>Closes on the header button, on Esc, on a backdrop click (unless {@code modeless}), or when
 * the action run from inside it returns {@link UICommand#closeModal()}. Use {@link
 * UICommand#closeModal(String, Object)} to also emit a custom event on close so the host page can
 * refresh or receive a result via {@code @SubscribeTo}.
 */
@Builder
public record Drawer(
    String id,
    String headerTitle,
    String subtitle,
    Component header,
    Component content,
    Component footer,
    DrawerPosition position,
    String width,
    DrawerSize size,
    boolean maximizable,
    boolean collapsible,
    PeerNav peerNav,
    boolean noPadding,
    boolean modeless,
    /**
     * Layout (non-overlay) mode: instead of floating over the page with a backdrop, the drawer
     * docks to its edge and PUSHES the page content aside (reflow) so both stay usable at once —
     * the Redwood drawer "layout" variant. Implies non-modal (no backdrop). Works for every {@link
     * DrawerPosition} (start/end push horizontally, bottom pushes vertically).
     */
    boolean layout,
    String style,
    String cssClasses,
    Object initialData,
    /**
     * Binds the drawer to a sub-tree of the HOST's state, like {@link Dialog#bind()}: it edits a
     * copy, Apply writes it back into the host, Cancel drops it. Null: its own state.
     */
    @io.mateu.uidl.annotations.Experimental("drawers bound to the host's state (since 3.0.23)")
        String bind)
    implements Component {

  public Drawer(
      String id,
      String headerTitle,
      String subtitle,
      Component header,
      Component content,
      Component footer,
      DrawerPosition position,
      String width,
      DrawerSize size,
      boolean maximizable,
      boolean collapsible,
      PeerNav peerNav,
      boolean noPadding,
      boolean modeless,
      boolean layout,
      String style,
      String cssClasses,
      Object initialData) {
    this(
        id,
        headerTitle,
        subtitle,
        header,
        content,
        footer,
        position,
        width,
        size,
        maximizable,
        collapsible,
        peerNav,
        noPadding,
        modeless,
        layout,
        style,
        cssClasses,
        initialData,
        null);
  }
}
