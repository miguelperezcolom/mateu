package io.mateu.core.domain.out.componentmapper;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

/**
 * Lazy tabs ({@code @Tab(load = ON_OPEN)}, design/backoffice-components.md A5): a tab built the
 * first time it is opened, not with the page. Its nested levels (fields holding a form of their
 * own) are sent as islands loaded when shown ({@link EmbeddedOrchestratorFieldBuilder#lazyLevel});
 * its plain fields are drawn as usual (they cost nothing). The tab carries {@code lazy} on the
 * wire, so the renderers draw its panel only once shown.
 */
final class LazyTabs {

  private LazyTabs() {}

  /** Whether any field of the tab asks for it to be built on open. */
  static boolean isLazy(List<Field> fields) {
    for (var field : fields) {
      var tab = MetaAnnotations.find(field, Tab.class);
      if (tab != null && tab.load() == Tab.Load.ON_OPEN) {
        return true;
      }
    }
    return false;
  }

  /** The tab's content: eager as before, or (lazy) its levels as islands after its plain fields. */
  static Component content(
      List<Field> fields,
      String prefix,
      Object instance,
      String initiatorComponentId,
      HttpRequest httpRequest,
      int maxColumns,
      Function<List<Field>, Component> eager) {
    if (!isLazy(fields) || instance instanceof Class) {
      return eager.apply(fields);
    }
    var plain = new ArrayList<Field>();
    var levels = new ArrayList<Field>();
    for (var field : fields) {
      if (NestedPrefixes.isNestedForm(field)
          && !EmbeddedOrchestratorFieldBuilder.isOrchestrator(field.getType())
          && !Subresources.isSubresource(field)) {
        levels.add(field);
      } else {
        plain.add(field);
      }
    }
    if (levels.isEmpty()) {
      return eager.apply(fields);
    }
    var content = new ArrayList<Component>();
    if (!plain.isEmpty()) {
      content.add(eager.apply(plain));
    }
    for (var level : levels) {
      content.add(
          EmbeddedOrchestratorFieldBuilder.lazyLevel(
              prefix, level, instance, initiatorComponentId, httpRequest, maxColumns));
    }
    return content.size() == 1
        ? content.get(0)
        : VerticalLayout.builder().content(content).style("width: 100%;").build();
  }
}
