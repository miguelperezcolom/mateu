package io.mateu.core.application.runaction;

import io.mateu.core.domain.Records;
import io.mateu.uidl.data.ComponentEntry;
import io.mateu.uidl.data.ComponentRef;
import io.mateu.uidl.data.Load;
import io.mateu.uidl.data.Partial;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * How the parts and columns of a layout load after the page, those of the partials and business
 * components it names included: these are composed when the page is mapped, and whether the page
 * has to hold what they load is decided before.
 */
final class LayoutLoads {

  private final List<Load> loads = new ArrayList<>();
  private final Map<Object, Boolean> seen = new IdentityHashMap<>();
  private final Set<String> named = new HashSet<>();
  private final HttpRequest httpRequest;

  private LayoutLoads(HttpRequest httpRequest) {
    this.httpRequest = httpRequest;
  }

  /** Those {@code layout} has, for this caller. */
  static List<Load> of(Object layout, HttpRequest httpRequest) {
    var found = new LayoutLoads(httpRequest);
    found.walk(layout);
    return found.loads;
  }

  private void walk(Object node) {
    if (node == null || node instanceof String || seen.put(node, Boolean.TRUE) != null) {
      return;
    }
    if (node instanceof Load load) {
      loads.add(load);
      return;
    }
    if (node instanceof Collection<?> all) {
      all.forEach(this::walk);
      return;
    }
    if (node instanceof Partial partial) {
      if (partial.ref() != null && named.add("partial " + partial.ref())) {
        walk(PartialRegistry.instance().resolve(partial.ref(), httpRequest));
      }
      return;
    }
    if (node instanceof ComponentRef(var ref)) {
      composed(ref);
      return;
    }
    if (node instanceof io.mateu.core.application.security.FixedComponentRef fixed) {
      composed(fixed.ref());
      return;
    }
    if (!node.getClass().isRecord() || !node.getClass().getName().startsWith("io.mateu.uidl")) {
      return;
    }
    for (var component : Records.components(node.getClass())) {
      var type = component.getType();
      if (type.isPrimitive() || type == String.class || type.isEnum()) {
        continue;
      }
      try {
        walk(component.getAccessor().invoke(node));
      } catch (ReflectiveOperationException e) {
        // an accessor that cannot be read holds nothing that loads
      }
    }
  }

  private void composed(String name) {
    if (name == null || !named.add("component " + name)) {
      return;
    }
    var registry = MateuBeanProvider.getBean(ComponentRegistry.class);
    if (registry != null) {
      registry.get(name, httpRequest).map(ComponentEntry::component).ifPresent(this::walk);
    }
  }
}
