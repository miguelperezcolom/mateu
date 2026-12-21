package io.mateu.uidl.data;

import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * A small key-performance-indicator pair showing a title and a value. {@code tone} (info, success,
 * warning, danger) makes the value of a page's key figure stand out; {@code null} for none. {@code
 * dataType} ({@code date}, {@code dateTime}, {@code time} or {@code money}) says that the text of a
 * page's key figure is a plain value (an ISO date, {@code 1552.0 EUR}) to write in the page's
 * locale, or in {@code locale} when the amount has its own.
 */
@Builder
public record KPI(
    String title,
    String text,
    String style,
    String cssClasses,
    @io.mateu.uidl.annotations.Experimental("tone of a key figure (since 3.2.1)") String tone,
    @io.mateu.uidl.annotations.Experimental("type of a key figure (since 3.3.0)")
        FieldDataType dataType,
    @io.mateu.uidl.annotations.Experimental("locale of a key figure (since 3.3.0)") String locale)
    implements Component {

  public KPI(String title, String text, String style, String cssClasses, String tone) {
    this(title, text, style, cssClasses, tone, null, null);
  }

  public KPI(String title, String text, String style, String cssClasses) {
    this(title, text, style, cssClasses, null);
  }

  public KPI(String title, String text) {
    this(title, text, "", "", null);
  }
}
