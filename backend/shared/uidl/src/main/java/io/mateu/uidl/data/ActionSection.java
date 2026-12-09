package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.UserTrigger;
import java.util.List;

/**
 * A named section inside a menu ({@link ButtonGroup#items()}): its items are drawn under the
 * heading {@code label}, separated from the rest of the menu. On the wire each item carries {@code
 * section = label}.
 *
 * <pre>{@code
 * ButtonGroup.menu("Documents",
 *     new Button("Invoice", "invoice"),
 *     new ActionSection("Export", List.of(new Button("CSV", "exportCsv"), new Button("PDF", "exportPdf"))));
 * }</pre>
 */
@Experimental("hierarchical actions (since 3.0.22)")
public record ActionSection(String label, List<? extends UserTrigger> items)
    implements UserTrigger {

  /** A section of {@code items} under the heading {@code label}. */
  public static ActionSection of(String label, UserTrigger... items) {
    return new ActionSection(label, List.of(items));
  }
}
