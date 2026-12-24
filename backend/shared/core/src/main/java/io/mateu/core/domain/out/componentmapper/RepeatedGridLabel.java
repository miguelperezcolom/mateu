package io.mateu.core.domain.out.componentmapper;

import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.FormLayout;
import io.mateu.uidl.data.FormRow;
import io.mateu.uidl.data.LoadedPart;
import io.mateu.uidl.data.TabLayout;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * A grid that opens a section or a tab and is named like it ({@code @Section("Services")} over a
 * {@code List<Service> services}, a "Passengers" tab holding the passengers) would print the same
 * word twice: the heading and, right under it, the grid's own label. The grid's label is dropped —
 * the hidden-label convention ({@code @Label("")}): renderers still name the grid for assistive
 * technology from its field id. Only the FIRST field of the container counts (a grid further down
 * is introduced by the fields above it), and a tab strip met before any field stops the search
 * (what follows sits under the tab's own title). Same rule in the .NET, Python and TypeScript
 * ports.
 */
final class RepeatedGridLabel {

  /** The content with its leading grid's label dropped when it repeats {@code title}. */
  static Component dropped(Component content, String title) {
    if (title == null || title.isBlank() || content == null) return content;
    var result = new Result();
    var out = walk(content, normalized(title), result);
    return result.done ? out : content;
  }

  private static final class Result {
    boolean done;
  }

  private static Component walk(Component component, String title, Result result) {
    if (result.done) return component;
    if (component instanceof LoadedPart part) {
      return part.around(walk(part.content(), title, result));
    }
    if (component instanceof FormField field) {
      result.done = true;
      if (field.stereotype() == FieldStereotype.grid
          && field.label() != null
          && normalized(field.label()).equals(title)) {
        return field.toBuilder().label("").build();
      }
      return field;
    }
    if (component instanceof TabLayout) {
      result.done = true;
      return component;
    }
    if (component instanceof VerticalLayout layout && layout.content() != null) {
      return layout.toBuilder().content(walk(layout.content(), title, result)).build();
    }
    if (component instanceof FormLayout layout && layout.content() != null) {
      return layout.toBuilder().content(walk(layout.content(), title, result)).build();
    }
    if (component instanceof FormRow row && row.content() != null) {
      return row.toBuilder().content(walk(row.content(), title, result)).build();
    }
    return component;
  }

  private static List<Component> walk(List<Component> content, String title, Result result) {
    var out = new ArrayList<Component>(content.size());
    for (var c : content) out.add(walk(c, title, result));
    return out;
  }

  private static String normalized(String text) {
    return text.trim().toLowerCase(Locale.ROOT);
  }

  private RepeatedGridLabel() {}
}
