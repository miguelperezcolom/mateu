package io.mateu.core.application.runaction;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.RoutedClassProvider;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;

/**
 * The paths at which the menus of the apps open a class ({@code @Menu Orders orders} in
 * {@code @UI("/shop")}: {@code shop/orders}, and {@code orders} as the app's mount serves it). A
 * menu a supplier builds for each request is not known here.
 */
@Slf4j
final class MenuRoutes {

  private static final int MAX_DEPTH = 8;

  private MenuRoutes() {}

  /** Class name → the paths, without slashes around, of the menu entries that open it. */
  static Map<String, Set<String>> all(Iterable<String> alsoClasses) {
    var out = new HashMap<String, Set<String>>();
    for (var app : apps(alsoClasses)) {
      for (var ui : app.getAnnotationsByType(UI.class)) {
        var home = io.mateu.core.infra.Slashes.trim(ui.value());
        walk(app, home, home, new ArrayDeque<>(), out);
      }
    }
    return out;
  }

  private static Set<Class<?>> apps(Iterable<String> alsoClasses) {
    var apps = new LinkedHashSet<Class<?>>();
    if (MateuBeanProvider.isInitialized()) {
      var providers = MateuBeanProvider.getBeans(RoutedClassProvider.class);
      if (providers != null) {
        for (var provider : providers) {
          if (provider.routedClass() != null) {
            apps.add(provider.routedClass());
          }
        }
      }
    }
    var context = Thread.currentThread().getContextClassLoader();
    for (var name : alsoClasses) {
      try {
        apps.add(
            Class.forName(
                name, false, context != null ? context : MenuRoutes.class.getClassLoader()));
      } catch (ClassNotFoundException | LinkageError e) {
        log.debug("no view class {}: {}", name, e.toString());
      }
    }
    return apps;
  }

  private static void walk(
      Class<?> holder,
      String home,
      String path,
      Deque<Class<?>> chain,
      Map<String, Set<String>> out) {
    if (chain.contains(holder)
        || chain.size() >= MAX_DEPTH
        || holder.getName().startsWith("java.")) {
      return;
    }
    chain.push(holder);
    try {
      for (var field : getAllFields(holder)) {
        if (!MetaAnnotations.isPresent(field, Menu.class)) {
          continue;
        }
        var kebab = io.mateu.uidl.Humanizer.toKebabCase(field.getName());
        for (var segment : new LinkedHashSet<>(java.util.List.of(field.getName(), kebab))) {
          var at = path.isEmpty() ? segment : path + "/" + segment;
          var paths = out.computeIfAbsent(field.getType().getName(), t -> new LinkedHashSet<>());
          paths.add(at);
          if (!home.isEmpty()) {
            paths.add(at.substring(home.length() + 1)); // as its mount serves it
          }
          walk(field.getType(), home, at, chain, out);
        }
      }
    } finally {
      chain.pop();
    }
  }
}
