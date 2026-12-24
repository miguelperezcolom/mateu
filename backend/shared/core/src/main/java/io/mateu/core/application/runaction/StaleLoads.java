package io.mateu.core.application.runaction;

import io.mateu.core.domain.ComponentState;
import io.mateu.core.domain.load.LoadRules;
import io.mateu.core.domain.out.componentmapper.LoadAnnotations;
import io.mateu.core.domain.out.fragmentmapper.mappers.Loads;
import io.mateu.core.infra.declarative.orchestrators.crud.ClientWritableFields;
import io.mateu.core.infra.reflection.read.AllFieldsProvider;
import io.mateu.uidl.data.Load;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * Tells the developer of an action that may have moved its page to another record while a part of
 * it keeps what it loaded for the one before. Nobody can tell on a page that says no id: the part
 * is only asked again when the page says after what. Of the loads that are declared, not of those
 * made in code; once for each method.
 */
@Slf4j
public final class StaleLoads {

  private static final String IN_ITS_FILES = "_mateuDeclaredLoadsInItsFiles";

  private static final Set<String> TOLD = ConcurrentHashMap.newKeySet();

  private static final ClassValue<Map<String, Load>> DECLARED =
      new ClassValue<>() {
        @Override
        protected Map<String, Load> computeValue(Class<?> type) {
          var loads = new LinkedHashMap<String, Load>();
          for (var field : AllFieldsProvider.getAllFields(type)) {
            var load = LoadAnnotations.ofPart(field);
            if (load != null) {
              loads.put(field.getName(), load);
            }
          }
          return loads;
        }
      };

  private StaleLoads() {}

  static void inItsFiles(Collection<Load> loads, HttpRequest httpRequest) {
    // a page may be drawn by more than one file
    var all = new java.util.ArrayList<Object>(loads);
    if (httpRequest.getAttribute(IN_ITS_FILES) instanceof Collection<?> before) {
      all.addAll(before);
    }
    httpRequest.setAttribute(IN_ITS_FILES, all);
  }

  /** The page's values before the action; null when there is nothing to look at after it. */
  public static Map<String, Object> before(Object page, String method, HttpRequest httpRequest) {
    if (page == null || httpRequest == null || page instanceof Identifiable) {
      return null;
    }
    try {
      return TOLD.contains(key(page, method))
              || ClientWritableFields.declaredIdOf(page.getClass()) != null
              || loadsOf(page, httpRequest).isEmpty()
          ? null
          : valuesOf(page, httpRequest);
    } catch (RuntimeException unreadable) {
      return null; // the action runs as it would without this
    }
  }

  /** The action answered the page's state alone. */
  public static void after(
      Object page, String method, Map<String, Object> before, HttpRequest httpRequest) {
    if (before == null) {
      return;
    }
    try {
      compare(page, method, before, httpRequest);
    } catch (RuntimeException unreadable) {
      log.debug("{} was not looked at after {}", page.getClass().getName(), method, unreadable);
    }
  }

  private static void compare(
      Object page, String method, Map<String, Object> before, HttpRequest httpRequest) {
    var now = valuesOf(page, httpRequest);
    var loads = loadsOf(page, httpRequest);
    var filled = new HashSet<String>();
    loads.forEach((part, load) -> filled.addAll(LoadRules.intoOf(load, part)));
    var changed = new HashSet<>(now.keySet());
    changed.addAll(before.keySet());
    changed.removeIf(name -> java.util.Objects.equals(before.get(name), now.get(name)));
    if (filled.containsAll(changed)) {
      return; // nothing of its own changed
    }
    loads.forEach(
        (part, load) -> {
          var keeps =
              LoadRules.intoOf(load, part).stream()
                  .anyMatch(
                      name ->
                          !changed.contains(name)
                              && hasValue(now.get(name))
                              && isEditable(page, name, now.get(name), httpRequest));
          var asksAgain =
              (load.reloadAfter() != null && load.reloadAfter().contains(method))
                  || readsAny(load, changed);
          if (keeps && !asksAgain && TOLD.add(key(page, method))) {
            log.warn(
                "load_may_be_stale: '{}' changed {}, but '{}' keeps what it loaded before. If it"
                    + " moves to another record, add reloadAfter: [{}] to the part, or give the"
                    + " page an id and return a new object.",
                method,
                page.getClass().getSimpleName(),
                part,
                method);
          }
        });
  }

  private static boolean readsAny(Load load, Set<String> changed) {
    if (load.source() == null) {
      return false; // an action: nothing says what it reads
    }
    var source = Loads.resolved(load.source());
    return source != null
        && LoadRules.readsOf(source).refs().stream()
            .filter(ref -> ref.startsWith("state."))
            .map(ref -> ref.split("\\.")[1])
            .anyMatch(changed::contains);
  }

  private static boolean isEditable(
      Object page, String name, Object value, HttpRequest httpRequest) {
    return ClientWritableFields.clientWritable(
            page.getClass(), Map.of(name, value), false, httpRequest)
        .containsKey(name);
  }

  private static boolean hasValue(Object value) {
    return value != null && !String.valueOf(value).isBlank();
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Load> loadsOf(Object page, HttpRequest httpRequest) {
    var loads = new LinkedHashMap<>(DECLARED.get(page.getClass()));
    if (httpRequest.getAttribute(IN_ITS_FILES) instanceof Collection<?> inFiles) {
      for (var load : (Collection<Load>) inFiles) {
        if (load.into() != null && !load.into().isEmpty()) {
          loads.putIfAbsent(load.into().get(0), load);
        }
      }
    }
    return loads;
  }

  /** The plain ones: an object is not compared, for its copy may look different. */
  private static Map<String, Object> valuesOf(Object page, HttpRequest httpRequest) {
    var values = new LinkedHashMap<String, Object>();
    if (ComponentState.getState(page, httpRequest) instanceof Map<?, ?> state) {
      state.forEach(
          (name, value) -> {
            if (value instanceof CharSequence
                || value instanceof Number
                || value instanceof Boolean
                || value instanceof Enum<?>
                || value instanceof java.time.temporal.Temporal) {
              values.put(String.valueOf(name), value);
            }
          });
    }
    return values;
  }

  private static String key(Object page, String method) {
    return page.getClass().getName() + "#" + method;
  }
}
