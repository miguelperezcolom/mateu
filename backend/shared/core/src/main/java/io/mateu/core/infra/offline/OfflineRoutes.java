package io.mateu.core.infra.offline;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.Authorizer;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.RoutedClassProvider;
import io.mateu.uidl.offline.Offline;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;

/**
 * The offline-capable screens: classes annotated {@link Offline}, found where the app reaches them
 * — a {@code @UI} class of their own (its route), or a {@code @Menu} field of a shell (the field's
 * route, {@code /<field name>}, mount-relative like every menu route).
 */
public final class OfflineRoutes {

  private OfflineRoutes() {}

  /** An offline-capable route: the screen's class and the dataset it works on. */
  public record OfflineRoute(String route, String dataset, Class<?> screen) {}

  /** The offline routes reachable from {@code app} (may be null) and the registered classes. */
  public static List<OfflineRoute> of(Object app, HttpRequest httpRequest) {
    var found = new LinkedHashMap<String, OfflineRoute>();
    var visited = new HashSet<Class<?>>();
    if (app != null) {
      walk(app.getClass(), found, visited, httpRequest, 0);
    }
    if (MateuBeanProvider.isInitialized()) {
      for (var provider : MateuBeanProvider.getSingletonBeans(RoutedClassProvider.class)) {
        var type = provider.routedClass();
        if (type == null) {
          continue;
        }
        var offline = MetaAnnotations.find(type, Offline.class);
        var ui = type.getAnnotation(UI.class);
        if (offline != null && ui != null) {
          var route = normalise(ui.value());
          found.putIfAbsent(route, new OfflineRoute(route, offline.dataset(), type));
        }
        walk(type, found, visited, httpRequest, 0);
      }
    }
    return new ArrayList<>(found.values());
  }

  /** The offline route {@code route} names (a sub-route of it too), or null. */
  public static OfflineRoute find(Object app, String route, HttpRequest httpRequest) {
    var wanted = normalise(route);
    for (var candidate : of(app, httpRequest)) {
      if (candidate.route().equals(wanted)) {
        return candidate;
      }
    }
    return null;
  }

  private static void walk(
      Class<?> type,
      LinkedHashMap<String, OfflineRoute> found,
      Set<Class<?>> visited,
      HttpRequest httpRequest,
      int depth) {
    if (type == null || depth > 6 || !visited.add(type) || isPlatform(type)) {
      return;
    }
    for (Field field : getAllFields(type)) {
      if (!MetaAnnotations.isPresent(field, Menu.class)
          || !Authorizer.isAuthorized(MetaAnnotations.find(field, EyesOnly.class), httpRequest)) {
        continue;
      }
      var target = field.getType();
      var offline = MetaAnnotations.find(target, Offline.class);
      if (offline != null) {
        var route = "/" + field.getName();
        found.putIfAbsent(route, new OfflineRoute(route, offline.dataset(), target));
      } else {
        // a submenu: a holder of further @Menu fields
        walk(target, found, visited, httpRequest, depth + 1);
      }
    }
  }

  private static boolean isPlatform(Class<?> type) {
    var name = type.getName();
    return type.isPrimitive()
        || name.startsWith("java.")
        || name.startsWith("io.mateu.uidl.")
        || name.startsWith("io.mateu.dtos.");
  }

  static String normalise(String route) {
    if (route == null || route.isBlank() || "/".equals(route.trim())) {
      return "/";
    }
    var trimmed = route.trim().replaceAll("/+$", "");
    return trimmed.startsWith("/") ? trimmed : "/" + trimmed;
  }
}
