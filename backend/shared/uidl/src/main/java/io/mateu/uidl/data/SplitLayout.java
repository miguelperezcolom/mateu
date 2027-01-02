package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * A two-pane layout separated by a draggable splitter.
 *
 * <p>{@code masterWidth} is the width the master starts with ({@code "18rem"}). {@code masterLabel}
 * says what the master is ("Conversations"): with it, where there is no room for both, the master
 * folds behind a button with that name and opens over the page.
 */
@Builder
public record SplitLayout(
    String id,
    Component master,
    Component detail,
    Orientation orientation,
    SplitLayoutVariant variant,
    boolean fullWidth,
    String style,
    String cssClasses,
    String masterWidth,
    String masterLabel)
    implements Component {

  public SplitLayout(Component master, Component detail) {
    this(null, master, detail, null, null, false, "", "", null, null);
  }

  /** The constructor of earlier versions. */
  public SplitLayout(
      String id,
      Component master,
      Component detail,
      Orientation orientation,
      SplitLayoutVariant variant,
      boolean fullWidth,
      String style,
      String cssClasses) {
    this(id, master, detail, orientation, variant, fullWidth, style, cssClasses, null, null);
  }
}
