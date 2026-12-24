package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/** One collapsible panel of an accordion, with a label and its content. */
@Builder
public record AccordionPanel(
    String label,
    Component content,
    boolean active,
    boolean disabled,
    String style,
    String cssClasses,
    /** How it loads after the page; null = with it. */
    @io.mateu.uidl.annotations.Experimental("parts that load after the page (since 3.4)") Load load)
    implements Component {

  /** The shape before {@code load}, kept so code compiled against it keeps linking. */
  public AccordionPanel(
      String label,
      Component content,
      boolean active,
      boolean disabled,
      String style,
      String cssClasses) {
    this(label, content, active, disabled, style, cssClasses, null);
  }

  public AccordionPanel(String label, Component content) {
    this(label, content, false, false, "", "");
  }
}
