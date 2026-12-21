package io.mateu.uidl.interfaces;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.data.StatusType;

/**
 * Implemented by a page to give a tone to its key figures ({@code @KPI}) and its tabs, so what
 * needs attention stands out: a pending amount in red, a warning on the tab that holds the problem.
 *
 * <pre>{@code
 * public StatusType toneOf(String name) {
 *   return switch (name) {
 *     case "pending" -> pending.signum() > 0 ? StatusType.DANGER : null;  // the @KPI field
 *     case "services" -> anyToConfirm() ? StatusType.WARNING : null;      // the @Tab's key
 *     default -> null;
 *   };
 * }
 * }</pre>
 *
 * <p>A tab in WARNING or DANGER shows a warning sign beside its count, or on its own.
 */
@Experimental("tone of key figures and tabs (since 3.2.1)")
public interface ToneSupplier {

  /**
   * The tone of a key figure or a tab, asked each time the page is drawn.
   *
   * @param name the field's name for a {@code @KPI}; a tab is asked by its {@code key} and then,
   *     when that says nothing, by its label
   * @return the tone, or {@code null} (or {@link StatusType#NONE}) for none
   */
  StatusType toneOf(String name);
}
