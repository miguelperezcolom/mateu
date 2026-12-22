package io.mateu.core.infra.security;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.application.security.WireTypes;
import io.mateu.core.domain.out.componentmapper.ScopeSeals;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.uploads.UploadTickets;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * What a page says a list it embeds is about comes from the page's address and from the server,
 * never from the request.
 *
 * <p>{@link ScopeSeals} binds a list to the page that drew it. The page itself is drawn from a
 * request too: its address ({@code /bookings/7}) and the state the browser holds, which used to win
 * over the address — so a request for {@code /bookings/7} naming another booking in its state drew
 * the page, and sealed its lists, for that other booking, while whoever checked the address had
 * seen 7. For the fields of a page that say what a list it embeds is about ({@link #feeding}), and
 * only for those, a value is taken from the first of:
 *
 * <ul>
 *   <li>the page's own seal ({@code _pageSeal}, in the state the server answered): what the server
 *       itself set, for this caller; over the address only when the page was drawn at this address;
 *   <li>the address: the path parameters of the route and what the route table fixes (its query
 *       string, for a field the user cannot edit);
 *   <li>a field the user can edit: the request — it is what the user typed;
 *   <li>a field the user cannot edit ({@code @ReadOnly}, {@code @Hidden}, one no form draws): what
 *       the page itself says. When it says nothing and the request claims a value, the request is
 *       refused: a list with no parent may list all.
 * </ul>
 */
public final class PageScope {

  /** The state key a page's seal travels under. */
  public static final String PAGE_SEAL = "_pageSeal";

  /** The request attribute holding the pages it is to check once built, by type. */
  private static final String PAGES = "_pageScopes";

  private static final Map<Class<?>, Map<String, Boolean>> FEEDING = new ConcurrentHashMap<>();

  private final Class<?> type;
  private final Map<String, Object> address;
  private final Map<String, Object> state;
  private final List<List<String>> claims = new ArrayList<>();

  private record Level(Class<?> type, List<String> path, Map<String, Object> state) {}

  /** Forgets what was read from the declarations (dev reload). */
  public static void invalidate() {
    FEEDING.clear();
  }

  /**
   * {@code type}'s fields that say what a list it embeds is about, and whether the user cannot edit
   * them. Empty for a page that embeds none.
   */
  static Map<String, Boolean> feeding(Class<?> type) {
    var known = FEEDING.get(type);
    if (known != null) {
      return known;
    }
    List<Field> fields;
    try {
      fields = List.copyOf(getAllFields(type));
    } catch (RuntimeException | LinkageError unreadable) {
      return Map.of();
    }
    var named = new HashSet<String>();
    var lists = new HashSet<Field>();
    for (var f : fields) {
      var list = ScopeSeals.listOf(f);
      if (list == null) {
        continue;
      }
      lists.add(f);
      named.addAll(ScopeSeals.sourcesOf(f, list));
    }
    var out = new LinkedHashMap<String, Boolean>();
    if (!named.isEmpty()) {
      var readOnly = MetaAnnotations.isPresent(type, ReadOnly.class);
      for (var f : fields) {
        if (!lists.contains(f)
            && !Modifier.isStatic(f.getModifiers())
            && named.contains(f.getName())) {
          out.put(
              f.getName(),
              readOnly || MetaAnnotations.isPresent(f, ReadOnly.class) || !ScopeSeals.isDrawn(f));
        }
      }
    }
    var result = java.util.Collections.unmodifiableMap(out);
    FEEDING.put(type, result);
    return result;
  }

  /** {@code type} and the sections it nests that embed a list, with where each is and its state. */
  private static void levels(
      Class<?> type,
      Map<String, Object> state,
      List<String> path,
      Set<Class<?>> within,
      List<Level> out) {
    if (!feeding(type).isEmpty()) {
      out.add(new Level(type, path, state));
    }
    var inside = new HashSet<>(within);
    inside.add(type);
    for (var f : getAllFields(type)) {
      var nested = f.getType();
      if (Modifier.isStatic(f.getModifiers())
          || inside.contains(nested)
          || nested.isPrimitive()
          || nested.isArray()
          || nested.isEnum()
          || nested.isInterface()
          || WireTypes.isDeniedPackage(nested.getName())
          || WireTypes.isFramework(nested)
          || ScopeSeals.listOf(f) != null) {
        continue;
      }
      var deeper = new ArrayList<>(path);
      deeper.add(f.getName());
      levels(nested, nestedState(state, f.getName()), deeper, inside, out);
    }
  }

  private static Map<String, Object> nestedState(Map<String, Object> state, String key) {
    var nested = new LinkedHashMap<String, Object>();
    if (state.get(key) instanceof Map<?, ?> map) {
      map.forEach((k, v) -> nested.put(String.valueOf(k), v));
    }
    state.forEach(
        (k, v) -> {
          if (k.startsWith(key + "-")) {
            nested.put(k.substring(key.length() + 1), v);
          }
        });
    return nested;
  }

  private static boolean says(Object value) {
    return value != null && !"".equals(value) && !"0".equals(String.valueOf(value));
  }

  private PageScope(
      Class<?> type,
      Map<String, Object> state,
      Map<String, Object> address,
      List<Level> levels,
      HttpRequest httpRequest) {
    this.type = type;
    this.address = address;
    this.state = new LinkedHashMap<>(state);
    var seal =
        state.get(PAGE_SEAL) instanceof String token
            ? UploadTickets.openSeal(token, httpRequest)
            : null;
    if (seal != null
        && (!type.getName().equals(seal.islandType())
            || !seal.origin().startsWith(ScopeSeals.PAGE_ORIGIN))) {
      seal = null;
    }
    var here = seal != null && seal.origin().equals(ScopeSeals.PAGE_ORIGIN + pathOf(httpRequest));
    for (var level : levels) {
      for (var entry : feeding(level.type()).entrySet()) {
        var name = entry.getKey();
        var path = new ArrayList<>(level.path());
        path.add(name);
        var key = String.join("-", path);
        var root = level.path().isEmpty();
        var addressed = root && address.containsKey(name);
        if (seal != null && seal.scope().containsKey(key) && (here || !addressed)) {
          put(level.path(), name, seal.scope().get(key));
        } else if (addressed) {
          put(level.path(), name, address.get(name));
        } else if (entry.getValue()) {
          var asked = root ? asked(httpRequest, name) : null;
          if (asked == null && says(level.state().get(name))) {
            claims.add(path);
          }
          put(level.path(), name, asked);
        }
      }
    }
  }

  private static Object asked(HttpRequest httpRequest, String name) {
    try {
      var value = httpRequest == null ? null : httpRequest.getParameterValue(name);
      return says(value) ? value : null;
    } catch (RuntimeException unreadable) {
      return null;
    }
  }

  private void put(List<String> path, String name, Object value) {
    var level = state;
    for (int i = 0; i < path.size(); i++) {
      level.remove(String.join("-", path.subList(i, path.size())) + "-" + name);
      if (!(level.get(path.get(i)) instanceof Map<?, ?>) && value == null) {
        return;
      }
      var nested = new LinkedHashMap<String, Object>();
      if (level.get(path.get(i)) instanceof Map<?, ?> map) {
        map.forEach((k, v) -> nested.put(String.valueOf(k), v));
      }
      level.put(path.get(i), nested);
      level = nested;
    }
    level.remove(name);
    if (value != null) {
      level.put(name, value);
    }
  }

  private static String pathOf(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    var route = rq == null || rq.route() == null ? "" : rq.route();
    return route.split("\\?", 2)[0].replaceAll("^/+|/+$", "");
  }

  /**
   * {@code state} as a page of {@code className} may be hydrated from it. {@code address}: what the
   * page's route says (its path parameters, what the route table fixes), or null when the page was
   * reached with no route of its own to read.
   */
  @SuppressWarnings("unchecked")
  public static Map<String, Object> stateFor(
      String className,
      Map<String, Object> state,
      Map<String, Object> address,
      HttpRequest httpRequest) {
    var type = className == null ? null : WireTypes.loadWithoutInit(className);
    if (type == null || httpRequest == null) {
      return state;
    }
    if (!(httpRequest.getAttribute(PAGES) instanceof Map<?, ?>)) {
      httpRequest.setAttribute(PAGES, new java.util.HashMap<Class<?>, PageScope>());
    }
    var pages = (Map<Class<?>, PageScope>) httpRequest.getAttribute(PAGES);
    var before = pages.get(type);
    if (address == null && before != null) {
      return before.state; // the route was folded into this type's state already
    }
    var given = state == null ? Map.<String, Object>of() : state;
    var levels = new ArrayList<Level>();
    levels(type, given, List.of(), Set.of(), levels);
    if (levels.isEmpty()) {
      return state;
    }
    var page =
        new PageScope(type, given, address == null ? Map.of() : address, levels, httpRequest);
    pages.put(type, page);
    return page.state;
  }

  private static PageScope of(Class<?> type, HttpRequest httpRequest) {
    return httpRequest != null
            && httpRequest.getAttribute(PAGES) instanceof Map<?, ?> pages
            && pages.get(type) instanceof PageScope page
        ? page
        : null;
  }

  /** Refuses the request when it claims a value the page itself does not say. */
  public static void check(Object instance, Class<?> type, HttpRequest httpRequest) {
    var page = of(type, httpRequest);
    if (page == null) {
      return;
    }
    for (var claim : page.claims) {
      Object value = instance;
      for (var step : claim) {
        value = valueOf(value, step);
      }
      if (!says(value)) {
        throw new MateuForbiddenException(
            "Forbidden: "
                + type.getName()
                + ": the request says '"
                + String.join("-", claim)
                + "', which only the page can");
      }
    }
  }

  private static Object valueOf(Object holder, String name) {
    if (holder == null) {
      return null;
    }
    for (var f : getAllFields(holder.getClass())) {
      if (f.getName().equals(name)) {
        try {
          f.setAccessible(true);
          return f.get(holder);
        } catch (IllegalAccessException | RuntimeException unreadable) {
          return null;
        }
      }
    }
    return null;
  }

  /** {@code increment} with each page's own values sealed: those its address does not say. */
  @SuppressWarnings("unchecked")
  public static UIIncrementDto seal(UIIncrementDto increment, HttpRequest httpRequest) {
    if (increment == null || increment.fragments() == null || httpRequest == null) {
      return increment;
    }
    var changed = false;
    var fragments = new ArrayList<UIFragmentDto>();
    var rq = httpRequest.runActionRq();
    for (var fragment : increment.fragments()) {
      var sealed = fragment;
      if (fragment != null) {
        var page = fragment.component() instanceof ServerSideComponentDto drawn ? drawn : null;
        // a drawn page's values travel in the fragment's state (and in its initial data, when that
        // is a map and not the view itself); an answer of state alone is the asking page's
        var initial =
            page != null && page.initialData() instanceof Map<?, ?> map
                ? (Map<String, Object>) map
                : null;
        var sent = fragment.state() instanceof Map<?, ?> map ? (Map<String, Object>) map : null;
        var values = sent != null ? sent : initial;
        var className =
            page != null
                ? page.serverSideType()
                : fragment.component() == null && rq != null ? rq.serverSideType() : null;
        var seal = values == null ? null : sealOf(className, values, httpRequest);
        if (seal != null) {
          if (initial != null) {
            sealed = sealed.withComponent(page.withInitialData(with(initial, seal)));
          }
          if (sent != null) {
            sealed = sealed.withState(with(sent, seal));
          }
          changed = true;
        }
      }
      fragments.add(sealed);
    }
    return changed ? increment.withFragments(fragments) : increment;
  }

  private static Map<String, Object> with(Map<String, Object> values, String seal) {
    var sealed = new LinkedHashMap<>(values);
    sealed.put(PAGE_SEAL, seal);
    return sealed;
  }

  private static String sealOf(
      String className, Map<String, Object> initial, HttpRequest httpRequest) {
    var type = className == null ? null : WireTypes.loadWithoutInit(className);
    if (type == null) {
      return null;
    }
    var levels = new ArrayList<Level>();
    levels(type, initial, List.of(), Set.of(), levels);
    var page = of(type, httpRequest);
    var address = page == null ? Map.<String, Object>of() : page.address;
    var scope = new java.util.TreeMap<String, Object>();
    for (var level : levels) {
      for (var entry : feeding(level.type()).entrySet()) {
        var name = entry.getKey();
        var value = level.state().get(name);
        if (!says(value) || value instanceof Map || value instanceof java.util.Collection) {
          continue;
        }
        if (level.path().isEmpty() && address.containsKey(name)
            ? String.valueOf(address.get(name)).equals(String.valueOf(value))
            : !entry.getValue()) {
          continue;
        }
        var path = new ArrayList<>(level.path());
        path.add(name);
        scope.put(String.join("-", path), value instanceof Enum<?> e ? e.name() : value);
      }
    }
    return scope.isEmpty()
        ? null
        : UploadTickets.issueSeal(
            type.getName(), ScopeSeals.PAGE_ORIGIN + pathOf(httpRequest), scope, httpRequest);
  }

  /**
   * {@code record}, rebuilt from its page's state, with what the STORED one says its lists are
   * about.
   */
  public static void keepStored(Object record, java.util.function.Supplier<Object> stored) {
    if (record == null || feeding(record.getClass()).isEmpty()) {
      return;
    }
    var original = stored.get();
    if (original == null || !record.getClass().isInstance(original)) {
      return;
    }
    for (var f : getAllFields(record.getClass())) {
      if (feeding(record.getClass()).containsKey(f.getName())) {
        try {
          f.setAccessible(true);
          io.mateu.core.infra.reflection.write.ValueWriter.setValue(f, record, f.get(original));
        } catch (Exception unsettable) {
          throw new MateuForbiddenException(
              "Forbidden: " + f.getName() + " cannot take the stored record's value");
        }
      }
    }
  }
}
