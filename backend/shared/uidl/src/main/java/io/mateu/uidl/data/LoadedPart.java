package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.fluent.Component;
import lombok.Builder;

/**
 * A component that loads after the page. A thin authoring wrapper, like {@link Slotted}: fluent
 * components carry no {@code load} of their own. See {@link Load#part(Component)}.
 */
@Builder(toBuilder = true)
@Experimental("parts that load after the page (since 3.5)")
public record LoadedPart(
    /** The id of the part; without one, what {@code content} declares. */
    String id, Component content, Load load) implements Component {

  /** The same load, around {@code other}. */
  public LoadedPart around(Component other) {
    return new LoadedPart(id, other, load);
  }

  @Override
  public String style() {
    return content == null ? "" : content.style();
  }

  @Override
  public String cssClasses() {
    return content == null ? "" : content.cssClasses();
  }
}
