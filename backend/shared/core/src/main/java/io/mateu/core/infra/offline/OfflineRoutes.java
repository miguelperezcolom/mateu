package io.mateu.core.infra.offline;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.RoutedClassProvider;
import io.mateu.uidl.offline.Offline;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;

/**
 * The derived half of an app's offline screens: classes annotated {@link Offline}, found where the
 * app reaches them — a {@code @Menu} field of the app (the field's route, {@code /<field name>},
 * mount-relative like every menu route; submenus walked), or a {@code @UI} class of their own under
 * the app's mount.
 */
public final class OfflineRoutes {

  private OfflineRoutes() {}

  /** An offline-capable route: the dataset it works on and the screen's class (null if unknown). */
  public record OfflineRoute(String route, String dataset, Class<?> screen) {}

  /** The {@link Offline} routes the app class (may be null) reaches, under {@code mount}. */
  public static List<OfflineRoute> derived(Class<?> appClass, String mount) {
    var found = new LinkedHashMap<String, OfflineRoute>();
    var visited = new HashSet<Class<?>>();
    if (appClass != null) {
      walk(appClass, found, visited, 0);
    }
    if (MateuBeanProvider.isInitialized()) {
      var mountPath = normalise(mount);
      for (var provider : MateuBeanProvider.getSingletonBeans(RoutedClassProvider.class)) {
        var type = provider.routedClass();
        if (type == null || type == appClass) {
          continue;
        }
        var offline = MetaAnnotations.find(type, Offline.class);
        var ui = type.getAnnotation(UI.class);
        if (offline != null && ui != null) {
          var route = normalise(ui.value());
          if ("/".equals(mountPath) || route.startsWith(mountPath + "/")) {
            var relative = "/".equals(mountPath) ? route : route.substring(mountPath.length());
            found.putIfAbsent(relative, new OfflineRoute(relative, offline.dataset(), type));
          }
        }
      }
    }
    return new ArrayList<>(found.values());
  }

  private static void walk(
      Class<?> type, LinkedHashMap<String, OfflineRoute> found, Set<Class<?>> visited, int depth) {
    if (type == null || depth > 6 || !visited.add(type) || isPlatform(type)) {
      return;
    }
    var own = MetaAnnotations.find(type, Offline.class);
    var ui = type.getAnnotation(UI.class);
    if (depth == 0 && own != null && ui != null) {
      found.putIfAbsent("/", new OfflineRoute("/", own.dataset(), type));
    }
    for (Field field : getAllFields(type)) {
      if (!MetaAnnotations.isPresent(field, Menu.class)) {
        continue;
      }
      var target = field.getType();
      var offline = MetaAnnotations.find(target, Offline.class);
      if (offline != null) {
        var route = "/" + field.getName();
        found.putIfAbsent(route, new OfflineRoute(route, offline.dataset(), target));
      } else {
        // a submenu: a holder of further @Menu fields
        walk(target, found, visited, depth + 1);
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

  /** {@code /x/y} form: a leading slash, no trailing one; {@code /} for the root. */
  static String normalise(String route) {
    if (route == null || route.isBlank()) {
      return "/";
    }
    var trimmed = route.trim().replaceAll("/+$", "");
    if (trimmed.isEmpty()) {
      return "/";
    }
    return trimmed.startsWith("/") ? trimmed : "/" + trimmed;
  }
}
