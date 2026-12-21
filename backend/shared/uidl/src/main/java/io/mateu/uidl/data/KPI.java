package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * A small key-performance-indicator pair showing a title and a value. {@code tone} (info, success,
 * warning, danger) makes the value of a page's key figure stand out; {@code null} for none.
 */
@Builder
public record KPI(
    String title,
    String text,
    String style,
    String cssClasses,
    @io.mateu.uidl.annotations.Experimental("tone of a key figure (since 3.2.1)") String tone)
    implements Component {

  public KPI(String title, String text, String style, String cssClasses) {
    this(title, text, style, cssClasses, null);
  }

  public KPI(String title, String text) {
    this(title, text, "", "", null);
  }
}
