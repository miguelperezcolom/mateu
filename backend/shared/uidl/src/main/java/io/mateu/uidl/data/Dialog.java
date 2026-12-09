package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/** A modal dialog with optional header, content and footer, opened over the current page. */
@Builder
public record Dialog(
    String id,
    String headerTitle,
    Component header,
    Component content,
    Component footer,
    boolean noPadding,
    boolean modeless,
    String top,
    String left,
    boolean draggable,
    String width,
    String height,
    boolean resizable,
    boolean closeButtonOnHeader,
    String style,
    String cssClasses,
    Object initialData,
    /**
     * Binds the dialog to a sub-tree of the HOST's state ({@code "roomRates"}, relative to the
     * level whose action opened it): the dialog edits a copy, Apply writes it back into the host
     * (which stays dirty until its own Save) and Cancel drops it. Apply / Cancel are added to its
     * footer. Null: an ordinary dialog with its own state.
     */
    @io.mateu.uidl.annotations.Experimental("dialogs bound to the host's state (since 3.0.23)")
        String bind)
    implements Component {

  public Dialog(
      String id,
      String headerTitle,
      Component header,
      Component content,
      Component footer,
      boolean noPadding,
      boolean modeless,
      String top,
      String left,
      boolean draggable,
      String width,
      String height,
      boolean resizable,
      boolean closeButtonOnHeader,
      String style,
      String cssClasses,
      Object initialData) {
    this(
        id,
        headerTitle,
        header,
        content,
        footer,
        noPadding,
        modeless,
        top,
        left,
        draggable,
        width,
        height,
        resizable,
        closeButtonOnHeader,
        style,
        cssClasses,
        initialData,
        null);
  }
}
