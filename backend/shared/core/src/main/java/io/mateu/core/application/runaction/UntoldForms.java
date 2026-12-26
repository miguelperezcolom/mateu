package io.mateu.core.application.runaction;

import io.mateu.core.application.export.RouteRegistrations;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.RouteTable;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.WeakHashMap;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * The lists closed by a role that declare their forms as Object. Nothing ties the class of such a
 * form to its list, so the role of the list does not hold for a form asked for from another page:
 * the developer is told to put the role on the class of the form.
 */
@Slf4j
final class UntoldForms {

  private static final Map<ClassLoader, Boolean> SAID =
      Collections.synchronizedMap(new WeakHashMap<>());

  /** The lists closed by their page or their address, as found at startup. */
  private static final Set<Class<?>> CLOSED = ConcurrentHashMap.newKeySet();

  private static final Set<List<Class<?>>> TOLD = ConcurrentHashMap.newKeySet();

  private UntoldForms() {}

  /** One log line for each of those lists, when the routes of the application are read. */
  static void warnOnce(ClassLoader classLoader, RouteTable routes) {
    if (classLoader == null || SAID.putIfAbsent(classLoader, true) != null) {
      return;
    }
    try {
      var pages = new LinkedHashSet<Class<?>>();
      for (var name : RouteRegistrations.classes(classLoader)) {
        try {
          pages.add(Class.forName(name, false, classLoader));
        } catch (ClassNotFoundException | LinkageError e) {
          // said where the route is served
        }
      }
      in(pages, routes).forEach(UntoldForms::warn);
    } catch (RuntimeException | LinkageError e) {
      log.debug("The forms of the lists were not looked at", e);
    }
  }

  private static void warn(String list) {
    log.warn(
        "{} is closed by a role and declares its forms as Object, so nothing ties their classes to"
            + " it: its role does not hold for what one of them loads when it is asked for from"
            + " another page. Put the role on the form's class, or declare the class in the type"
            + " arguments of the list.",
        list);
  }

  /** The names of those in {@code pages}. */
  static Set<String> in(Collection<Class<?>> pages, RouteTable routes) {
    var found = new TreeSet<String>();
    for (var page : pages) {
      var closed = hasARole(page) || isClosedAtItsAddress(page, routes);
      for (var list : YamlUidlLoader.listsIn(page)) {
        if ((closed || hasARole(list)) && CrudFormClasses.leavesOneUntold(list)) {
          CLOSED.add(list);
          found.add(list.getName());
        }
      }
    }
    return found;
  }

  /**
   * A form is asked for something the server fetches for it: no method runs there, so nothing but a
   * role on its class can say who may have it.
   */
  static void loads(Class<?> list, Class<?> form) {
    if (CrudFormClasses.has(list, form)
        || !(CLOSED.contains(list) || hasARole(list))
        || hasARole(form)
        || !TOLD.add(List.of(list, form))) {
      return;
    }
    log.warn(
        "ANYBODY WHO CAN CALL THE APPLICATION CAN ASK FOR WHAT {} LOADS from a proxied source:"
            + " {}, whose form it is, is closed by a role but declares its forms as Object, and no"
            + " method runs that could check the user. Put the role on {}.",
        form.getName(),
        list.getName(),
        form.getSimpleName());
  }

  private static boolean isClosedAtItsAddress(Class<?> page, RouteTable routes) {
    for (var ui : page.getAnnotationsByType(UI.class)) {
      var address = io.mateu.core.infra.Slashes.trim(ui.value());
      if (routes != null
          && routes.routes().stream()
              .anyMatch(
                  entry ->
                      entry.access() != null
                          && entry.route() != null
                          && address.equals(io.mateu.core.infra.Slashes.trim(entry.route())))) {
        return true;
      }
    }
    return false;
  }

  private static boolean hasARole(Class<?> type) {
    var own = type;
    while (own.getName().contains("$$") && own.getSuperclass() != null) {
      own = own.getSuperclass(); // a container's proxy
    }
    for (Class<?> at = own; at != null && at != Object.class; at = at.getEnclosingClass()) {
      if (MetaAnnotations.find(at, EyesOnly.class) != null) {
        return true;
      }
    }
    return false;
  }
}
