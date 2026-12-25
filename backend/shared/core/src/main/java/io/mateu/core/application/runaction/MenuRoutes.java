package io.mateu.core.application.runaction;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.FieldByNameProvider.getFieldByName;
import static io.mateu.core.infra.reflection.read.MethodProvider.getMethod;

import io.mateu.core.domain.out.componentmapper.MenuEntryMapper;
import io.mateu.core.infra.reflection.ClassLoaders;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.FieldLink;
import io.mateu.uidl.data.MethodLink;
import io.mateu.uidl.fluent.AppSupplier;
import io.mateu.uidl.interfaces.Actionable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import io.mateu.uidl.interfaces.MenuSupplier;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayDeque;
import java.util.Collection;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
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

  /**
   * Class name → the paths, without slashes around, of the menu entries that open it. {@code
   * failed} gets the homes of the apps whose fields could not be read.
   */
  static Map<String, Set<String>> all(Set<Class<?>> apps, Set<String> failed) {
    var out = new HashMap<String, Set<String>>();
    for (var app : apps) {
      try {
        for (var ui : app.getAnnotationsByType(UI.class)) {
          var home = io.mateu.core.infra.Slashes.trim(ui.value());
          walk(app, null, home, home, new ArrayDeque<>(), out, failed);
        }
      } catch (RuntimeException | LinkageError e) {
        for (var ui : app.getAnnotationsByType(UI.class)) {
          failed.add(io.mateu.core.infra.Slashes.trim(ui.value()));
        }
        log.warn("The menu of {} could not be read: {}", app.getName(), e.getClass().getName());
      }
    }
    return out;
  }

  /**
   * {@link #all}, of the menus built in code, as {@code httpRequest} gets them. {@code failed} gets
   * the apps that could not say theirs.
   */
  static Map<String, Set<String>> inCode(
      Set<Class<?>> apps, HttpRequest httpRequest, Set<String> failed) {
    var out = new HashMap<String, Set<String>>();
    for (var app : apps) {
      if (!buildsMenusInCode(app, new ArrayDeque<>())) {
        continue;
      }
      try {
        var instance = MateuInstanceFactory.newInstance(app, Map.of(), httpRequest);
        var holders = new Holders(instance, httpRequest);
        for (var ui : app.getAnnotationsByType(UI.class)) {
          var home = io.mateu.core.infra.Slashes.trim(ui.value());
          var at = home.isEmpty() ? "" : "/" + home;
          entries(MenuEntryMapper.menuOf(at, instance, httpRequest), home, "", out, holders);
        }
      } catch (Exception | LinkageError | StackOverflowError | AssertionError e) {
        failed.add(app.getName());
        log.warn(
            "The menu of {} could not be built to see which files are of its pages: {}",
            app.getName(),
            e.getClass().getName());
      }
    }
    return out;
  }

  /**
   * Notes the entries of a menu already built whose class can be known. Nothing is created for it:
   * the menu is being drawn.
   */
  static void note(Collection<? extends Actionable> menu, Map<String, Actionable> entries) {
    if (menu == null) {
      return;
    }
    for (var entry : menu) {
      if (entry instanceof io.mateu.uidl.data.Menu group) {
        note(group.submenu(), entries);
      } else if (entry instanceof FieldLink link) {
        entries.putIfAbsent(link.serverSideType() + "#" + link.fieldName(), entry);
      } else if (entry instanceof MethodLink link) {
        entries.putIfAbsent(link.serverSideType() + "#" + link.methodName() + "()", entry);
      }
    }
  }

  /** What holds the pages of some entries: each class is created once at most, if it can be. */
  static final class Holders {
    private final Object app;
    private final HttpRequest httpRequest;
    private final Map<Class<?>, java.util.Optional<Object>> created = new HashMap<>();

    Holders(Object app, HttpRequest httpRequest) {
      this.app = app;
      this.httpRequest = httpRequest;
    }

    /** Null when it cannot be created. */
    Object of(Class<?> holder) {
      if (holder.isInstance(app)) {
        return app;
      }
      var known = created.get(holder);
      if (known == null) {
        known = java.util.Optional.empty();
        try {
          known =
              java.util.Optional.ofNullable(
                  MateuInstanceFactory.newInstance(holder, Map.of(), httpRequest));
        } catch (Exception | LinkageError | StackOverflowError | AssertionError e) {
          log.debug("{} could not be created: {}", holder.getName(), e.toString());
        }
        created.put(holder, known);
      }
      return known.orElse(null);
    }

    boolean failed(Actionable entry) {
      return entry instanceof FieldLink link
          && created.entrySet().stream()
              .anyMatch(
                  one ->
                      one.getValue().isEmpty()
                          && one.getKey().getName().equals(link.serverSideType()));
    }
  }

  /** A menu entry: what its address may be written as, and who sees it, from the outside in. */
  record Place(Set<String> addresses, List<EyesOnly> gates) {

    boolean seenBy(HttpRequest httpRequest) {
      return gates.stream()
          .allMatch(gate -> io.mateu.core.domain.Authorizer.isAuthorized(gate, httpRequest));
    }
  }

  /** Class name → the menu entries that open it, one by one: {@link #all}, whoever asks. */
  static Map<String, List<Place>> places(Set<Class<?>> apps) {
    var out = new HashMap<String, List<Place>>();
    for (var app : apps) {
      try {
        for (var ui : app.getAnnotationsByType(UI.class)) {
          var home = io.mateu.core.infra.Slashes.trim(ui.value());
          places(app, null, home, Set.of(home), List.of(), new ArrayDeque<>(), out);
        }
      } catch (RuntimeException | LinkageError e) {
        log.warn("The menu of {} could not be read: {}", app.getName(), e.getClass().getName());
      }
    }
    return out;
  }

  /** {@code declared}, and {@link #inCode} of each app, without what its caller does not see. */
  static Map<String, List<Place>> places(
      Map<String, List<Place>> declared, Map<Class<?>, Map<String, Set<String>>> inCode) {
    var out = new HashMap<String, List<Place>>();
    declared.forEach((type, places) -> out.put(type, new java.util.ArrayList<>(places)));
    for (var each : inCode.entrySet()) {
      var app = each.getKey();
      var paths = each.getValue();
      for (var ui : app.getAnnotationsByType(UI.class)) {
        var home = io.mateu.core.infra.Slashes.trim(ui.value());
        paths.forEach(
            (type, all) ->
                all.stream()
                    .filter(at -> home.isEmpty() || at.startsWith(home + "/"))
                    .map(at -> new Place(spelled(home, Set.of(at)), List.of()))
                    .forEach(
                        place ->
                            out.computeIfAbsent(type, t -> new java.util.ArrayList<>())
                                .add(place)));
      }
    }
    return out;
  }

  private static void places(
      Class<?> holder,
      Object instance,
      String home,
      Set<String> above,
      List<EyesOnly> gates,
      Deque<Class<?>> chain,
      Map<String, List<Place>> out) {
    if (chain.contains(holder)
        || chain.size() >= MAX_DEPTH
        || holder.getName().startsWith("java.")
        || menuFields(holder).isEmpty()) {
      return;
    }
    chain.push(holder);
    try {
      var menu = instance != null ? instance : built(holder);
      for (var field : menuFields(holder)) {
        var value = menu == null ? null : held(field, menu);
        var opens = new LinkedHashSet<Class<?>>(Set.of(field.getType()));
        if (value != null) {
          add(value.getClass(), opens);
        }
        var at = new LinkedHashSet<String>();
        for (var path : above) {
          for (var segment :
              List.of(field.getName(), io.mateu.uidl.Humanizer.toKebabCase(field.getName()))) {
            at.add(path.isEmpty() ? segment : path + "/" + segment);
          }
        }
        var seen = new java.util.ArrayList<>(gates);
        var gate = MetaAnnotations.find(field, EyesOnly.class);
        if (gate != null) {
          seen.add(gate);
        }
        for (var type : opens) {
          out.computeIfAbsent(type.getName(), t -> new java.util.ArrayList<>())
              .add(new Place(spelled(home, at), List.copyOf(seen)));
          places(type, type.isInstance(value) ? value : null, home, at, seen, chain, out);
        }
      }
    } finally {
      chain.pop();
    }
  }

  /** The same, and as the app's mount serves them. */
  private static Set<String> spelled(String home, Set<String> paths) {
    var out = new LinkedHashSet<>(paths);
    if (!home.isEmpty()) {
      paths.forEach(path -> out.add(path.substring(home.length() + 1)));
    }
    return out;
  }

  /**
   * The homes of the apps whose menu does not say, for every caller, the class each entry opens:
   * one built in code (it may leave an entry out), a field of a type that is no page (it may hold
   * anything, or something that makes the page).
   */
  static Set<String> homesNotKnown(Set<Class<?>> apps) {
    var out = new LinkedHashSet<String>();
    for (var app : apps) {
      if (app.getAnnotationsByType(UI.class).length > 0
          && (buildsMenusInCode(app, new ArrayDeque<>())
              || holdsWhatIsNoPage(app, new ArrayDeque<>()))) {
        for (var ui : app.getAnnotationsByType(UI.class)) {
          out.add(io.mateu.core.infra.Slashes.trim(ui.value()));
        }
      }
    }
    return out;
  }

  /** Whether an app builds its menu, or part of it, in code. */
  static boolean buildsMenusInCode(Class<?> app) {
    return buildsMenusInCode(app, new ArrayDeque<>());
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
                      || List.class.isAssignableFrom(field.getType())
                      || buildsMenusInCode(field.getType(), chain));
    } finally {
      chain.pop();
    }
  }

  /** Whether an entry's type does not say which page it opens. A text or a link opens a route. */
  private static boolean holdsWhatIsNoPage(Class<?> holder, Deque<Class<?>> chain) {
    if (chain.contains(holder) || chain.size() >= MAX_DEPTH) {
      return false;
    }
    chain.push(holder);
    try {
      return menuFields(holder).stream()
          .map(Field::getType)
          .filter(type -> type != String.class && type != java.net.URI.class)
          .anyMatch(
              type ->
                  !isPage(type)
                      || Modifier.isAbstract(type.getModifiers())
                      || holdsWhatIsNoPage(type, chain));
    } finally {
      chain.pop();
    }
  }

  private static List<Field> menuFields(Class<?> holder) {
    return getAllFields(holder).stream()
        .filter(field -> MetaAnnotations.isPresent(field, Menu.class))
        .toList();
  }

  private static void entries(
      Collection<? extends Actionable> menu,
      String home,
      String above,
      Map<String, Set<String>> out,
      Holders holders) {
    if (menu == null) {
      return;
    }
    for (var entry : menu) {
      var at = above + (entry.path() == null ? "" : entry.path());
      if (entry instanceof io.mateu.uidl.data.Menu group) {
        entries(group.submenu(), home, at, out, holders);
        continue;
      }
      for (var opens : openedBy(entry, holders)) {
        var relative = io.mateu.core.infra.Slashes.trim(at);
        var paths = out.computeIfAbsent(opens.getName(), t -> new LinkedHashSet<>());
        paths.add(relative); // as its mount serves it
        paths.add(home.isEmpty() ? relative : home + "/" + relative);
      }
    }
  }

  private static boolean isPage(Class<?> type) {
    return !type.isInterface()
        && !type.isPrimitive()
        && !type.isArray()
        && !type.isSynthetic()
        && !type.isHidden()
        && !type.getName().startsWith("java.")
        && !type.getName().startsWith("io.mateu.uidl.");
  }

  /** Not what says nothing of the page: {@code Object}, an interface, something that builds it. */
  private static void add(Class<?> type, Set<Class<?>> out) {
    var plain = type;
    while ((plain.getName().contains("$$") || plain.getName().endsWith("_ClientProxy"))
        && plain.getSuperclass() != null) {
      plain = plain.getSuperclass(); // a container's proxy, for the class it stands for
    }
    if (isPage(plain)) {
      out.add(plain);
    }
  }

  /**
   * The classes an entry may open: what its field or its method declares, and the class of what the
   * field holds, which may be a subclass or anything at all.
   */
  static Set<Class<?>> openedBy(Actionable entry, Holders holders) {
    var out = new LinkedHashSet<Class<?>>();
    try {
      if (entry instanceof FieldLink link) {
        var holder = ClassLoaders.forName(link.serverSideType());
        var field = getFieldByName(holder, link.fieldName());
        if (field != null) {
          add(field.getType(), out);
          var instance = holders.of(holder);
          var value = instance == null ? null : held(field, instance);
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
    } catch (Exception | LinkageError | StackOverflowError | AssertionError e) {
      log.debug("no class behind {}: {}", entry.path(), e.toString());
    }
    return out;
  }

  /** The view classes whose menus count: the routed ones, and those the authored routes name. */
  static Set<Class<?>> apps(Iterable<String> alsoClasses) {
    var apps = new LinkedHashSet<>(RoutedClasses.all());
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
      Map<String, Set<String>> out,
      Set<String> failed) {
    if (chain.contains(holder)
        || chain.size() >= MAX_DEPTH
        || holder.getName().startsWith("java.")) {
      return;
    }
    var entries = menuFields(holder);
    if (entries.isEmpty()) {
      return;
    }
    chain.push(holder);
    try {
      var menu = instance != null ? instance : built(holder);
      if (menu == null) {
        failed.add(home);
      }
      for (var field : entries) {
        var value = menu == null ? null : held(field, menu);
        // what the field declares, and the class of what it holds: a subclass, or anything at all
        var opens = new LinkedHashSet<Class<?>>(Set.of(field.getType()));
        if (value != null) {
          add(value.getClass(), opens);
        }
        var kebab = io.mateu.uidl.Humanizer.toKebabCase(field.getName());
        for (var segment : new LinkedHashSet<>(List.of(field.getName(), kebab))) {
          var at = path.isEmpty() ? segment : path + "/" + segment;
          for (var type : opens) {
            var paths = out.computeIfAbsent(type.getName(), t -> new LinkedHashSet<>());
            paths.add(at);
            if (!home.isEmpty()) {
              paths.add(at.substring(home.length() + 1)); // as its mount serves it
            }
            walk(type, type.isInstance(value) ? value : null, home, at, chain, out, failed);
          }
        }
      }
    } finally {
      chain.pop();
    }
  }

  /**
   * What the field itself holds, or null. No code of the application is run to know: not its
   * getter, nor what makes the page (a supplier, a future, a publisher), nor a text of the value;
   * nobody has said yet that the caller may open it.
   */
  private static Object held(Field field, Object menu) {
    try {
      field.setAccessible(true);
      return field.get(menu);
    } catch (ReflectiveOperationException | RuntimeException | LinkageError e) {
      log.warn("The class that the menu entry {} opens is not known: {}", field, e.getClass());
      return null;
    }
  }

  private static Object built(Class<?> holder) {
    try {
      return MateuInstanceFactory.newInstance(holder, Map.of(), null);
    } catch (RuntimeException | LinkageError e) {
      log.warn(
          "{} could not be created to see what its menu holds ({}). Its entries count for the"
              + " classes their fields declare",
          holder.getName(),
          e.getClass().getName());
      return null;
    }
  }
}
