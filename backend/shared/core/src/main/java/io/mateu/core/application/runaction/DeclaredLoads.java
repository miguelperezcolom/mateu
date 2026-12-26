package io.mateu.core.application.runaction;

import io.mateu.core.domain.load.LoadRules;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.reflection.read.AllFieldsProvider;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.Collection;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * Whether a form declares a source that fills several of its fields, as far as its class and its
 * definition say it. A form that has none is saved without being drawn again ({@link BlankSaves}).
 */
enum DeclaredLoads {
  YES,
  NO,
  /** Part of what it draws is made in code. */
  UNKNOWN;

  /** The request attribute saying what the definition of the page declares. */
  private static final String IN_ITS_FILES = "_mateuLoadsInItsFiles";

  private static final String ANY_IN_ITS_FILES = "_mateuAnyLoadInItsFiles";

  private static final Map<Class<?>, Boolean> ANY_BY_CLASS = new ConcurrentHashMap<>();

  private static final Map<Class<?>, DeclaredLoads> BY_CLASS = new ConcurrentHashMap<>();

  /**
   * Whether a form of {@code type} may have anything that loads after the page. Of what is made in
   * code it cannot be told without drawing it, each time: it may depend on the record.
   */
  static DeclaredLoads any(Class<?> type, HttpRequest httpRequest) {
    if (httpRequest.getAttribute(ANY_IN_ITS_FILES) != null) {
      return YES;
    }
    if (type != null && type != Object.class) {
      var known = ANY_BY_CLASS.get(type);
      if (known == null) {
        known = anyIn(type, new HashSet<>());
        ANY_BY_CLASS.put(type, known);
      }
      if (known) {
        return YES;
      }
    }
    // none is declared: what is left is what cannot be told
    return of(type, httpRequest) == NO ? NO : UNKNOWN;
  }

  private static boolean anyIn(Class<?> type, Set<Class<?>> seen) {
    return seen.add(type)
        && AllFieldsProvider.getAllFields(type).stream()
            .filter(field -> !Modifier.isStatic(field.getModifiers()))
            .anyMatch(
                field ->
                    MetaAnnotations.isPresent(field, Load.class)
                        || (isASection(field.getType()) && anyIn(field.getType(), seen)));
  }

  static DeclaredLoads of(Class<?> type, HttpRequest httpRequest) {
    var inItsFiles = httpRequest.getAttribute(IN_ITS_FILES);
    if (inItsFiles == YES) {
      return YES;
    }
    var inItsClass = NO;
    if (type == null || type == Object.class) {
      inItsClass = UNKNOWN;
    } else {
      inItsClass = BY_CLASS.get(type);
      if (inItsClass == null) {
        inItsClass = declaredBy(type, new HashSet<>());
        BY_CLASS.put(type, inItsClass);
      }
    }
    return inItsClass == NO && inItsFiles == UNKNOWN ? UNKNOWN : inItsClass;
  }

  /** Remembers what {@code loads}, those of the page's definition, say of it. */
  static void inItsFiles(Collection<io.mateu.uidl.data.Load> loads, HttpRequest httpRequest) {
    if (!loads.isEmpty()) {
      httpRequest.setAttribute(ANY_IN_ITS_FILES, true);
      StaleLoads.inItsFiles(loads, httpRequest);
    }
    var sources = loads.stream().filter(load -> load.source() != null).toList();
    if (sources.isEmpty()) {
      return;
    }
    if (sources.stream().anyMatch(load -> LoadRules.intoOf(load, "").size() > 1)) {
      httpRequest.setAttribute(IN_ITS_FILES, YES);
    } else if (httpRequest.getAttribute(IN_ITS_FILES) == null) {
      httpRequest.setAttribute(IN_ITS_FILES, UNKNOWN); // its one key may be a section
    }
  }

  /** The type of what a load of {@code field} fills: the field called {@code key}, or itself. */
  private static Class<?> filled(Class<?> type, String key, Field field) {
    if (key == null) {
      return field.getType();
    }
    return AllFieldsProvider.getAllFields(type).stream()
        .filter(one -> one.getName().equals(key))
        .findFirst()
        .<Class<?>>map(Field::getType)
        .orElse(String.class);
  }

  private static DeclaredLoads declaredBy(Class<?> type, Set<Class<?>> seen) {
    if (!seen.add(type)) {
      return NO;
    }
    var found = drawsInCode(type) ? UNKNOWN : NO;
    for (var field : AllFieldsProvider.getAllFields(type)) {
      if (Modifier.isStatic(field.getModifiers())) {
        continue;
      }
      var load = MetaAnnotations.find(field, Load.class);
      if (load != null
          && !(load.source().isBlank() && load.url().isBlank())
          && (load.into().length > 1
              || isASection(
                  filled(type, load.into().length == 1 ? load.into()[0] : null, field)))) {
        return YES;
      }
      var held = field.getType();
      if (Component.class.isAssignableFrom(held)) {
        // the value of one with an annotation of its own is what it loads, not what loads
        found = load == null ? UNKNOWN : found;
      } else if (Callable.class.isAssignableFrom(held) || Supplier.class.isAssignableFrom(held)) {
        found = UNKNOWN;
      } else if (isASection(held)) {
        var inside = declaredBy(held, seen);
        if (inside == YES) {
          return YES;
        }
        found = inside == UNKNOWN ? UNKNOWN : found;
      }
    }
    return found;
  }

  /** It hands over components of its own: a tree, a layout, a content. */
  private static boolean drawsInCode(Class<?> type) {
    if (Component.class.isAssignableFrom(type)) {
      return true;
    }
    for (var at = type; at != null && at != Object.class; at = at.getSuperclass()) {
      for (var one : at.getInterfaces()) {
        if (one.getName().startsWith("io.mateu.uidl")
            && java.util.Arrays.stream(one.getMethods())
                .anyMatch(
                    method ->
                        Component.class.isAssignableFrom(method.getReturnType())
                            || method.toGenericString().contains("Component>"))) {
          return true;
        }
      }
    }
    return false;
  }

  private static boolean isASection(Class<?> type) {
    return !type.isPrimitive()
        && !Component.class.isAssignableFrom(type)
        && !Collection.class.isAssignableFrom(type)
        && !Map.class.isAssignableFrom(type)
        && !type.isEnum()
        && !type.isArray()
        && !type.isInterface()
        && !type.getName().startsWith("java.")
        && !type.getName().startsWith("io.mateu.uidl.");
  }
}
