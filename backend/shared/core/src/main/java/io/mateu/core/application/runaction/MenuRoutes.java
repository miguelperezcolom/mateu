package io.mateu.core.application.runaction;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.FieldByNameProvider.getFieldByName;
import static io.mateu.core.infra.reflection.read.MethodProvider.getMethod;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;

import io.mateu.core.domain.out.componentmapper.MenuEntryMapper;
import io.mateu.core.infra.reflection.ClassLoaders;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.FieldLink;
import io.mateu.uidl.data.MethodLink;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.fluent.AppSupplier;
import io.mateu.uidl.interfaces.Actionable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import io.mateu.uidl.interfaces.MenuSupplier;
import io.mateu.uidl.interfaces.RoutedClassProvider;
import java.util.ArrayDeque;
import java.util.Collection;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;

/**
 * The paths at which the menus of the apps open a class ({@code @Menu Orders orders} in
 * {@code @UI("/shop")}: {@code shop/orders}, and {@code orders} as the app's mount serves it). A
 * menu a supplier builds in code is asked for with each request ({@link #inCode}).
 */
@Slf4j
final class MenuRoutes {

  private static final int MAX_DEPTH = 8;

  private MenuRoutes() {}

  /** Class name → the paths, without slashes around, of the menu entries that open it. */
  static Map<String, Set<String>> all(Set<Class<?>> apps) {
    var out = new HashMap<String, Set<String>>();
    for (var app : apps) {
      for (var ui : app.getAnnotationsByType(UI.class)) {
        var home = io.mateu.core.infra.Slashes.trim(ui.value());
        walk(app, null, home, home, new ArrayDeque<>(), out);
      }
    }
    return out;
  }

  /** {@link #all}, of the menus built in code, as {@code httpRequest} gets them. */
  static Map<String, Set<String>> inCode(Set<Class<?>> apps, HttpRequest httpRequest) {
    var out = new HashMap<String, Set<String>>();
    for (var app : apps) {
      if (!buildsMenusInCode(app, new ArrayDeque<>())) {
        continue;
      }
      try {
        var instance = MateuInstanceFactory.newInstance(app, Map.of(), httpRequest);
        for (var ui : app.getAnnotationsByType(UI.class)) {
          var home = io.mateu.core.infra.Slashes.trim(ui.value());
          var at = home.isEmpty() ? "" : "/" + home;
          entries(MenuEntryMapper.menuOf(at, instance, httpRequest), home, "", out, instance);
        }
      } catch (RuntimeException e) {
        log.warn(
            "The menu of {} could not be built to see which files are of its pages: {}",
            app.getName(),
            e.toString());
      }
    }
    return out;
  }

  /**
   * The homes of the apps whose menu does not say, for every caller, the class each entry opens:
   * one built in code (it may leave an entry out), or a field of a type that may hold anything.
   */
  static Set<String> homesNotKnown(Set<Class<?>> apps) {
    var out = new LinkedHashSet<String>();
    for (var app : apps) {
      if (buildsMenusInCode(app, new ArrayDeque<>())) {
        for (var ui : app.getAnnotationsByType(UI.class)) {
          out.add(io.mateu.core.infra.Slashes.trim(ui.value()));
        }
      }
    }
    return out;
  }

  private static boolean buildsMenusInCode(Class<?> holder, Deque<Class<?>> chain) {
    if (MenuSupplier.class.isAssignableFrom(holder) || AppSupplier.class.isAssignableFrom(holder)) {
      return true;
    }
    if (chain.contains(holder)
        || chain.size() >= MAX_DEPTH
        || holder.getName().startsWith("java.")) {
      return false;
    }
    chain.push(holder);
    try {
      return getAllFields(holder).stream()
          .filter(field -> MetaAnnotations.isPresent(field, Menu.class))
          .anyMatch(
              field ->
                  Actionable.class.isAssignableFrom(field.getType())
                      || field.getType() == Object.class
                      || field.getType().getName().startsWith("java.util.")
                      || buildsMenusInCode(field.getType(), chain));
    } finally {
      chain.pop();
    }
  }

  private static void entries(
      Collection<? extends Actionable> menu,
      String home,
      String above,
      Map<String, Set<String>> out,
      Object app) {
    if (menu == null) {
      return;
    }
    for (var entry : menu) {
      var at = above + (entry.path() == null ? "" : entry.path());
      if (entry instanceof io.mateu.uidl.data.Menu group) {
        entries(group.submenu(), home, at, out, app);
        continue;
      }
      for (var opens : openedBy(entry, app)) {
        var relative = io.mateu.core.infra.Slashes.trim(at);
        var paths = out.computeIfAbsent(opens.getName(), t -> new LinkedHashSet<>());
        paths.add(relative); // as its mount serves it
        paths.add(home.isEmpty() ? relative : home + "/" + relative);
      }
    }
  }

  /** Not what says nothing of the page: {@code Object}, an interface, something that builds it. */
  private static void add(Class<?> type, Set<Class<?>> out) {
    if (!type.isInterface()
        && !type.isPrimitive()
        && !type.isSynthetic()
        && !type.isHidden()
        && !type.getName().startsWith("java.")
        && !type.getName().startsWith("io.mateu.uidl.")) {
      out.add(type);
    }
  }

  /**
   * The classes an entry may open: what its field or its method declares, and the class of what the
   * field holds, which may be a subclass or anything at all.
   */
  private static Set<Class<?>> openedBy(Actionable entry, Object app) {
    var out = new LinkedHashSet<Class<?>>();
    try {
      if (entry instanceof FieldLink link) {
        var holder = ClassLoaders.forName(link.serverSideType());
        var field = getFieldByName(holder, link.fieldName());
        if (field != null) {
          add(field.getType(), out);
          var value =
              getValue(
                  field,
                  holder.isInstance(app)
                      ? app
                      : MateuInstanceFactory.newInstance(holder, Map.of(), null));
          if (value != null) {
            add(value.getClass(), out);
          }
        }
      }
      if (entry instanceof MethodLink link) {
        var method = getMethod(ClassLoaders.forName(link.serverSideType()), link.methodName());
        if (method != null) {
          add(method.getReturnType(), out);
        }
      }
    } catch (RuntimeException | LinkageError e) {
      log.debug("no class behind {}: {}", entry.path(), e.toString());
    }
    return out;
  }

  /** The view classes whose menus count: the routed ones, and those the authored routes name. */
  static Set<Class<?>> apps(Iterable<String> alsoClasses) {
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
      Object instance,
      String home,
      String path,
      Deque<Class<?>> chain,
      Map<String, Set<String>> out) {
    if (chain.contains(holder)
        || chain.size() >= MAX_DEPTH
        || holder.getName().startsWith("java.")) {
      return;
    }
    var entries =
        getAllFields(holder).stream()
            .filter(field -> MetaAnnotations.isPresent(field, Menu.class))
            .toList();
    if (entries.isEmpty()) {
      return;
    }
    chain.push(holder);
    try {
      var menu = instance != null ? instance : built(holder);
      for (var field : entries) {
        var value = menu == null ? null : getValue(field, menu);
        // what the field declares, and the class of what it holds: a subclass, or anything at all
        var opens = new LinkedHashSet<Class<?>>(Set.of(field.getType()));
        if (value != null) {
          add(value.getClass(), opens);
        }
        var kebab = io.mateu.uidl.Humanizer.toKebabCase(field.getName());
        for (var segment : new LinkedHashSet<>(java.util.List.of(field.getName(), kebab))) {
          var at = path.isEmpty() ? segment : path + "/" + segment;
          for (var type : opens) {
            var paths = out.computeIfAbsent(type.getName(), t -> new LinkedHashSet<>());
            paths.add(at);
            if (!home.isEmpty()) {
              paths.add(at.substring(home.length() + 1)); // as its mount serves it
            }
            walk(type, type.isInstance(value) ? value : null, home, at, chain, out);
          }
        }
      }
    } finally {
      chain.pop();
    }
  }

  private static Object built(Class<?> holder) {
    try {
      return MateuInstanceFactory.newInstance(holder, Map.of(), null);
    } catch (RuntimeException | LinkageError e) {
      log.debug("{} could not be built to see what its menu holds: {}", holder, e.toString());
      return null;
    }
  }
}
