package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * A form field slot that holds an arbitrary component with a label. Its {@code id} is what a rule
 * on the page names to hide it ({@code <id>.hidden}).
 */
@Builder
public record CustomField(
    String id, String label, Component content, String style, String cssClasses, int colspan)
    implements Component {

  public CustomField(
      String label, Component content, String style, String cssClasses, int colspan) {
    this(null, label, content, style, cssClasses, colspan);
  }
}
