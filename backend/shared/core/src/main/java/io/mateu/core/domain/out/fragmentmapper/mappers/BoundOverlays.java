package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;

/**
 * A dialog or drawer BOUND to the host's state ({@code Dialog.bind("roomRates")}, design A2): it
 * edits a copy of a sub-tree of the host's state; its Apply writes the copy back into the host (the
 * host stays dirty until its own Save) and its Cancel drops it. Both are client-side: the renderer
 * claims the reserved ids {@link #APPLY} / {@link #CANCEL} on the overlay, never sending them.
 */
public final class BoundOverlays {

  /** The overlay's Apply: its state written into the host's under {@code boundStatePath}. */
  public static final String APPLY = "bound-apply";

  /** The overlay's Cancel: closed, nothing written. */
  public static final String CANCEL = "bound-cancel";

  private BoundOverlays() {}

  /**
   * The host state key prefix the overlay edits: the {@code bind} relative to the level whose
   * action opened it (a nested form's action carries its path, {@code conditions-prices-}), dots
   * read as the state's dashes. Null when the overlay is not bound.
   */
  public static String boundStatePath(String bind, HttpRequest httpRequest) {
    if (bind == null || bind.isBlank()) {
      return null;
    }
    var relative = bind.trim().replace('.', '-');
    while (relative.startsWith("-")) {
      relative = relative.substring(1);
    }
    var nested =
        httpRequest == null ? null : httpRequest.getAttribute(HttpRequest.NESTED_FORM_PATH);
    var prefix = nested instanceof String s ? s : "";
    return prefix + relative;
  }

  /** The overlay's footer with Cancel / Apply after what the developer put there. */
  public static Component footer(Component declared, HttpRequest httpRequest) {
    var content = new ArrayList<Component>();
    if (declared != null) {
      content.add(declared);
    }
    content.add(
        new Button(
            io.mateu.core.infra.declarative.BuiltInTexts.translate("Cancel", httpRequest), CANCEL));
    content.add(
        new Button(
                io.mateu.core.infra.declarative.BuiltInTexts.translate("Apply", httpRequest), APPLY)
            .toBuilder().buttonStyle(ButtonStyle.primary).build());
    return HorizontalLayout.builder()
        .content(content)
        .spacing(true)
        .style("width: 100%; justify-content: flex-end;")
        .build();
  }
}
