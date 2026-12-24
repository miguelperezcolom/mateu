package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.application.security.WireTypes;
import io.mateu.core.infra.reflection.read.TypeCoercionHelper;
import io.mateu.core.infra.reflection.write.ValueWriter;
import io.mateu.core.infra.uploads.UploadTickets;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * What a page fixes for a list it embeds is SEALED by the server, never taken from the browser.
 *
 * <p>A {@code @Subresource} list is given its parent as context ({@code bookingId: 7}): the list's
 * store reads it to know whose rows it lists, and whose a new row is. The list is a separate island
 * and the browser sends that context back with each of its requests, so a request could name
 * another parent. Now the page seals the context when it draws the list ({@code _seal}, in the
 * island's route and its initial data: an HMAC with the upload tickets' secret over the list's
 * type, where the page embeds it, the values and the caller, valid for a working day), and every
 * request of the list is checked against it once the list is built and before it is used:
 *
 * <ul>
 *   <li>a valid seal: the context fields take the sealed values, whatever the request says;
 *   <li>a missing, tampered, expired or foreign seal on a request of the island: refused (403), and
 *       the list's store is never called;
 *   <li>the list on a page of its own (its menu route): its context fields are NOT taken from the
 *       request; a list with no route of its own is reachable only through a sealed island.
 * </ul>
 *
 * <p>Which fields are context ("context names"): for a {@code @Subresource}, the list's own fields
 * it could fill — named like a field of the host page, like a path parameter of the route table, or
 * bound by its {@code context}; for a list a page embeds by holding it (a crud field, one produced
 * by a {@code Callable} or a {@code Supplier}, an {@code EmbeddedView}), every simple field of its
 * own, for the page may seed any. They are read from the declarations AND from what the pages of
 * this process sealed: a page the declarations do not lead to (one an action returns as an {@code
 * Object}) is known from the moment it is drawn. With a seal, what it carries is enforced whatever
 * is known.
 *
 * <p>What the route itself names (a crud under {@code customers/:customerId/orders}, a value the
 * route table fixes) is the URL: the application checks it like any URL.
 *
 * <p>An own field the SERVER changes while it answers (a button of the list that switches a mode)
 * travels in a new seal ({@link #reseal}); a list on a page of its own gets one of its own then,
 * which opens no island.
 */
public final class ScopeSeals {

  /** The route marker (and state key) the seal travels under. */
  public static final String SEAL_MARKER = "_seal";

  /**
   * The origin of a PAGE's own seal ({@link io.mateu.core.infra.security.PageScope}): it opens no
   * list.
   */
  public static final String PAGE_ORIGIN = "_page:";

  private static final String SUBRESOURCE_PREFIX = "_subresource/";
  private static final String EMBEDDED_PREFIX = "_embedded/";

  /** The origin of a seal a list on a page of its own gives itself: it opens no island. */
  private static final String OWN_ORIGIN = "_own.";

  /** The request's {@link Guard}, and what was enforced for it ({@link Enforced}). */
  private static final String GUARD = "_scopeGuard";

  private static final String ENFORCED = "_scopeEnforced";

  /**
   * What the declarations say of a list: the names a page could fix, and whether a menu holds it.
   */
  private record Declared(Set<String> names, boolean inMenu) {}

  private static final Map<Class<?>, Declared> DECLARED = new ConcurrentHashMap<>();

  /** The context names the pages this process drew showed, whatever the declarations say. */
  private static final Map<Class<?>, Set<String>> DRAWN = new ConcurrentHashMap<>();

  private ScopeSeals() {}

  /** Forgets what was read from the declarations (dev reload). */
  public static void invalidate() {
    io.mateu.core.infra.security.PageScope.invalidate();
    DECLARED.clear();
    DRAWN.clear();
  }

  /** Where a page embeds a list: {@code BookingPage.guests} (its _subresource route's names). */
  public static String originOf(Field field) {
    return field.getDeclaringClass().getSimpleName() + "." + field.getName();
  }

  /**
   * The seal of what a page fixes for an island: its values (the state it starts with, but the
   * island's own markers), for the island's type and where the page embeds it. {@code subresource}:
   * the page gives it its context; else the page holds it, and may have seeded any of its fields.
   */
  public static String issue(
      Class<?> island,
      String origin,
      boolean subresource,
      Map<String, Object> initialData,
      Object host,
      HttpRequest httpRequest) {
    return issue(island, origin, subresource, initialData, Set.of(), host, httpRequest);
  }

  /** {@code hidden}: context the page took from something the caller may not read. */
  static String issue(
      Class<?> island,
      String origin,
      boolean subresource,
      Map<String, Object> initialData,
      Set<String> hidden,
      Object host,
      HttpRequest httpRequest) {
    var scope = new java.util.TreeMap<String, Object>();
    initialData.forEach(
        (k, v) -> {
          if (!k.startsWith("_") && v != null) {
            scope.put(k, v instanceof Enum<?> e ? e.name() : v);
          }
        });
    var drawn = DRAWN.computeIfAbsent(island, t -> ConcurrentHashMap.newKeySet());
    var own = simpleOwnFields(island);
    if (subresource) {
      scope.keySet().stream().filter(own::contains).forEach(drawn::add);
    } else {
      drawn.addAll(seedable(island));
    }
    // whatever filled a page that did not come through PageScope may have been the request: no
    // seal,
    // and the list answers 403
    if (!io.mateu.core.infra.security.PageScope.vouched(host, httpRequest)) {
      return null;
    }
    var names = simpleOwnFields(island);
    var why =
        isList(island) && !names.isEmpty()
            ? io.mateu.core.infra.security.PageScope.noParent(
                host, island, names, scope, httpRequest)
            : null;
    if (why != null) {
      scope.put(UNBORN, why);
    }
    return UploadTickets.issueSeal(
        island.getName(), origin, scope, unreadable(island, hidden, httpRequest), httpRequest);
  }

  private static Set<String> unreadable(
      Class<?> island, Set<String> hidden, HttpRequest httpRequest) {
    var names = new HashSet<>(hidden);
    names.addAll(io.mateu.core.domain.FieldAccess.unreadable(island, httpRequest));
    return names;
  }

  /** What a seal says of a list with no parent, and why ({@code PageScope.noParent}). */
  private static final String UNBORN = "_unborn";

  /**
   * Whether {@code type} is drawn as an island whose own fields say what it is about: a crud, a
   * listing, an editable view. Not a master-detail (its fields are what it shows) nor a view that
   * edits ITSELF (its fields are what the user types).
   */
  private static boolean scoped(Class<?> type) {
    if (io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(type)
        || io.mateu.uidl.interfaces.ReactiveListing.class.isAssignableFrom(type)) {
      return true;
    }
    if (!io.mateu.core.infra.declarative.orchestrators.MultiView.class.isAssignableFrom(type)
        || io.mateu.core.infra.declarative.orchestrators.masterdetail.MasterDetailView.class
            .isAssignableFrom(type)) {
      return false;
    }
    if (io.mateu.core.infra.declarative.orchestrators.editableview.EditableView.class
        .isAssignableFrom(type)) {
      for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
        if (c.getGenericSuperclass() instanceof ParameterizedType parameterized) {
          for (var argument : parameterized.getActualTypeArguments()) {
            if (argument instanceof Class<?> model && model.isAssignableFrom(type)) {
              return false;
            }
          }
        }
      }
    }
    return true;
  }

  /** The own fields a page can seed (EmbeddedOrchestratorFieldBuilder.seedValueState's rule). */
  public static Set<String> simpleOwnFields(Class<?> type) {
    return scoped(type) ? simpleFields(type) : Set.of();
  }

  public static Set<String> simpleFields(Class<?> type) {
    var names = new HashSet<String>();
    for (var f : getAllFields(type)) {
      var t = f.getType();
      if (ownField(f)
          && (String.class.equals(t)
              || Number.class.isAssignableFrom(t)
              || t.isPrimitive()
              || Boolean.class.equals(t)
              || t.isEnum())) {
        names.add(f.getName());
      }
    }
    return names;
  }

  /**
   * What a page that HOLDS {@code type} makes context of it: any field it can seed. Not for an
   * editable view: on a page of its own its fields are that page's context ({@code /profile} opened
   * for a stay), which its state carries; inside a page the seal says them all the same.
   */
  private static Set<String> seedable(Class<?> type) {
    return io.mateu.core.infra.declarative.orchestrators.editableview.EditableView.class
            .isAssignableFrom(type)
        ? Set.of()
        : simpleOwnFields(type);
  }

  /** The list (or the editable view) a page's field embeds as an island, or null. */
  public static Class<?> listOf(Field field) {
    if (io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
        field, io.mateu.uidl.annotations.Menu.class)) {
      return null;
    }
    var held = heldBy(field);
    if (held == null || held == Object.class) {
      return null;
    }
    return Subresources.isSubresource(field)
            || io.mateu.core.infra.declarative.orchestrators.MultiView.class.isAssignableFrom(held)
        ? held
        : null;
  }

  /**
   * The names of a page's fields that say what {@code list}, embedded by {@code field}, is about.
   */
  public static Set<String> sourcesOf(Field field, Class<?> list) {
    var names = new HashSet<>(simpleOwnFields(list));
    if (Subresources.isSubresource(field)) {
      for (var binding : Subresources.of(field).context()) {
        var parts = binding.split("=", 2);
        names.add(parts[parts.length - 1].trim());
      }
    }
    return names;
  }

  /** Whether some form draws the field (one none draws is not the user's to edit). */
  public static boolean isDrawn(Field field) {
    return FormFieldFilter.rendersInAnyForm(field);
  }

  /** {@link io.mateu.core.infra.security.PageScope#at}. */
  public static void pageAt(
      String className, Map<String, Object> address, HttpRequest httpRequest) {
    io.mateu.core.infra.security.PageScope.at(className, address, httpRequest);
  }

  /** {@link io.mateu.core.infra.security.PageScope#notFromTheAddress}. */
  public static Set<String> notFromTheAddress(
      Class<?> type, Set<String> path, HttpRequest httpRequest) {
    return io.mateu.core.infra.security.PageScope.notFromTheAddress(type, path, httpRequest);
  }

  /** {@link io.mateu.core.infra.security.PageScope#checked}. */
  public static Map<String, Object> checked(
      Map<String, Object> state, HttpRequest httpRequest, String... but) {
    return io.mateu.core.infra.security.PageScope.checked(state, httpRequest, but);
  }

  /** {@link io.mateu.core.infra.security.PageScope#recordIsThere}. */
  public static Boolean recordIsThere(HttpRequest httpRequest) {
    return io.mateu.core.infra.security.PageScope.recordIsThere(httpRequest);
  }

  /** {@link io.mateu.core.infra.security.PageScope#built}. */
  public static void built(Object answer, HttpRequest httpRequest) {
    io.mateu.core.infra.security.PageScope.built(answer, httpRequest);
  }

  /**
   * The state of a view drawn inside a page. A list keeps what the page made it about: it travels,
   * sealed, in the list's own state, as a list in a tab has it — and always marked as embedded, so
   * one that lost its seal is refused instead of answering for no parent.
   */
  @SuppressWarnings("unchecked")
  public static Object insideAPage(Object view, Object drawn, HttpRequest httpRequest) {
    if (!isList(view.getClass())) {
      return sealedInside(view.getClass(), drawn, httpRequest);
    }
    var state =
        new LinkedHashMap<String, Object>(
            drawn instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of());
    var given = new LinkedHashMap<String, Object>();
    EmbeddedOrchestratorFieldBuilder.seedValueState(view, given);
    given.keySet().retainAll(simpleOwnFields(view.getClass()));
    if (given.isEmpty() && whyNoParent(view, view.getClass(), given, httpRequest) == null) {
      return drawn; // the page gives it nothing: it is about nobody in particular
    }
    state.putAll(given);
    // what the caller may not read is in the seal, which only the server opens
    state
        .keySet()
        .removeAll(io.mateu.core.domain.FieldAccess.unreadable(view.getClass(), httpRequest));
    state.put(EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER, true);
    var seal =
        issue(
            view.getClass(),
            "_embedded." + view.getClass().getSimpleName(),
            false,
            given,
            view,
            httpRequest);
    if (seal != null) {
      state.put(SEAL_MARKER, seal);
    }
    return state;
  }

  /** {@link io.mateu.core.infra.security.PageScope#answered}. */
  public static void answered(Object answer, HttpRequest httpRequest) {
    io.mateu.core.infra.security.PageScope.answered(answer, httpRequest);
  }

  /** {@link io.mateu.core.infra.security.PageScope#sealedInside}. */
  public static Object sealedInside(Class<?> type, Object state, HttpRequest httpRequest) {
    return io.mateu.core.infra.security.PageScope.sealedInside(type, state, httpRequest);
  }

  /** {@link io.mateu.core.infra.security.PageScope#noParent}. */
  static String whyNoParent(
      Object host, Class<?> list, Map<String, Object> parent, HttpRequest httpRequest) {
    return io.mateu.core.infra.security.PageScope.noParent(
        host, list, simpleOwnFields(list), parent, httpRequest);
  }

  /** Whether {@code type} is a list (a crud, a listing): not a page whose fields the user edits. */
  public static boolean isList(Class<?> type) {
    return io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(type)
        || io.mateu.uidl.interfaces.ReactiveListing.class.isAssignableFrom(type)
        || io.mateu.core.infra.declarative.orchestrators.crud.Crud.class.isAssignableFrom(type);
  }

  /** Whether the own fields of a page are what it is about, whatever it shows. */
  public static boolean isAboutItself(Class<?> type) {
    return io.mateu.core.infra.declarative.orchestrators.masterdetail.MasterDetailView.class
            .isAssignableFrom(type)
        || (io.mateu.core.infra.declarative.orchestrators.editableview.EditableView.class
                .isAssignableFrom(type)
            && scoped(type));
  }

  /**
   * What the page a list is embedded in fixes of it, for the records it saves: a child belongs to
   * the parent of the page it is edited in, whatever its form says; and to the one its list's route
   * names ({@code customers/:customerId/orders}). Empty for a list on a page of its own.
   */
  public static Map<String, Object> parentOfRecords(HttpRequest httpRequest) {
    var parent = new LinkedHashMap<String, Object>();
    if (httpRequest != null && httpRequest.getAttribute(PARENT) instanceof Map<?, ?> routed) {
      routed.forEach((name, value) -> parent.put(String.valueOf(name), value));
    }
    if (httpRequest != null
        && httpRequest.getAttribute(ENFORCED) instanceof Enforced enforced
        && enforced.seal() != null
        && isList(enforced.type())) {
      parent.putAll(enforced.before());
    }
    return parent;
  }

  private static final String PARENT = "_scopeSeals#routed";

  /** Keeps what the route of the list {@code type} says of it, for the records it saves. */
  public static void rememberRouted(Class<?> type, HttpRequest httpRequest) {
    if (httpRequest != null && isList(type)) {
      var routed =
          new LinkedHashMap<String, Object>(
              io.mateu.core.infra.security.PageScope.addressOf(type, httpRequest));
      routed.keySet().retainAll(simpleFields(type));
      routed.putAll(
          io.mateu.core.application.runaction.RouteChains.scopeValuesFor(type, httpRequest));
      httpRequest.setAttribute(PARENT, routed);
    }
  }

  /** The names the page {@code type} is embedded in fixed for this request, once decided. */
  public static Set<String> fixedNames(Class<?> type, HttpRequest httpRequest) {
    var guard = guardOf(httpRequest);
    var fixed = guard == null ? null : guard.decided.get(type);
    return fixed == null || fixed.isEmpty() ? Set.of() : fixed.get().values().keySet();
  }

  /** {@link io.mateu.core.infra.security.PageScope#seal}. */
  public static io.mateu.dtos.UIIncrementDto sealPage(
      io.mateu.dtos.UIIncrementDto increment, HttpRequest httpRequest) {
    return io.mateu.core.infra.security.PageScope.seal(increment, httpRequest);
  }

  /** The class a page's field holds or produces ({@code Callable<Notes>}), or null. */
  private static Class<?> heldBy(Field field) {
    var type = field.getType();
    if (java.util.concurrent.Callable.class.isAssignableFrom(type)
        || Supplier.class.isAssignableFrom(type)) {
      if (field.getGenericType() instanceof ParameterizedType parameterized
          && parameterized.getActualTypeArguments().length == 1) {
        var argument = parameterized.getActualTypeArguments()[0];
        if (argument instanceof java.lang.reflect.WildcardType wildcard
            && wildcard.getUpperBounds().length > 0) {
          argument = wildcard.getUpperBounds()[0];
        }
        if (argument instanceof ParameterizedType generic) {
          argument = generic.getRawType();
        }
        return argument instanceof Class<?> produced ? produced : null;
      }
      return null;
    }
    return type;
  }

  private static boolean ownField(Field f) {
    return !Modifier.isStatic(f.getModifiers())
        && !f.isSynthetic()
        && !framework(f.getDeclaringClass());
  }

  /** A class Mateu ships (a base orchestrator's own fields are never an app's context). */
  private static boolean framework(Class<?> type) {
    var source = codeSource(type);
    return source != null
        && (source.equals(codeSource(ScopeSeals.class))
            || source.equals(codeSource(HttpRequest.class))
            || source.equals(codeSource(io.mateu.dtos.RunActionRqDto.class)));
  }

  private static java.net.URL codeSource(Class<?> type) {
    try {
      var domain = type.getProtectionDomain();
      return domain == null || domain.getCodeSource() == null
          ? null
          : domain.getCodeSource().getLocation();
    } catch (SecurityException unknown) {
      return null;
    }
  }

  /** The names of {@code type}'s fields a page that embeds it could fix. */
  public static Set<String> contextNames(Class<?> type, Supplier<Collection<String>> hostNames) {
    var declared = declared(type, hostNames).names();
    var drawn = DRAWN.get(type);
    if (drawn == null || declared.containsAll(drawn)) {
      return declared;
    }
    var names = new HashSet<>(declared);
    names.addAll(drawn);
    return names;
  }

  private static Declared declared(Class<?> type, Supplier<Collection<String>> hostNames) {
    var known = DECLARED.get(type);
    if (known != null) {
      return known;
    }
    var own = new HashSet<String>();
    for (var f : getAllFields(type)) {
      if (ownField(f)) {
        own.add(f.getName());
      }
    }
    var params = new HashSet<String>();
    var hosts = new java.util.LinkedHashSet<String>(hostNames.get());
    var registry = io.mateu.core.application.runaction.RouteChains.registryOrNull();
    if (registry != null) {
      for (var entry : registry.table().routes()) {
        for (var segment : String.valueOf(entry.route()).split("/")) {
          if (segment.startsWith(":")) {
            params.add(segment.substring(1));
          }
        }
        // the pages the route table binds are hosts too
        if (entry.viewModel() != null) {
          hosts.add(entry.viewModel());
        }
      }
    }
    var names = new HashSet<String>();
    var inMenu = false;
    for (var hostName : hosts) {
      var host = WireTypes.loadWithoutInit(hostName);
      if (host == null) {
        continue;
      }
      Collection<Field> fields;
      try {
        fields = getAllFields(host);
      } catch (RuntimeException | LinkageError unreadable) {
        continue;
      }
      for (var f : fields) {
        if (!Subresources.isSubresource(f)) {
          // a page that HOLDS the list seeds its fields: any of them
          var held = heldBy(f);
          if (held == null
              || held == Object.class
              || framework(held)
              || !held.isAssignableFrom(type)) {
            continue;
          }
          if (io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
              f, io.mateu.uidl.annotations.Menu.class)) {
            inMenu = true; // an entry of the menu: a page of its own, embedded in none
          } else if (FormFieldFilter.rendersInAnyForm(f)) {
            names.addAll(seedable(type));
          }
          continue;
        }
        if (!f.getType().isAssignableFrom(type)) {
          continue;
        }
        var candidates = new HashSet<>(params);
        for (var h : fields) {
          if (!h.equals(f)) {
            candidates.add(h.getName());
          }
        }
        for (var binding : Subresources.of(f).context()) {
          candidates.add(binding.split("=", 2)[0].trim());
        }
        for (var n : own) {
          if (candidates.contains(n)) {
            names.add(n);
          }
        }
      }
    }
    var result = new Declared(Set.copyOf(names), inMenu);
    if (!hosts.isEmpty()) {
      DECLARED.put(type, result);
    }
    return result;
  }

  private static String queryValue(String route, String key) {
    if (route == null) {
      return null;
    }
    int q = route.indexOf('?');
    if (q < 0) {
      return null;
    }
    for (var pair : route.substring(q + 1).split("&")) {
      var parts = pair.split("=", 2);
      if (parts[0].equals(key) && parts.length == 2 && !parts[1].isEmpty()) {
        return URLDecoder.decode(parts[1].replace("+", "%2B"), StandardCharsets.UTF_8);
      }
    }
    return null;
  }

  /**
   * The seals a request carries, the newest first: its state's (the server's last word, {@link
   * #reseal}), its route's, its island's route's.
   */
  private static List<String> tokensOf(
      String route, String componentRoute, Map<String, Object> state) {
    var tokens = new ArrayList<String>();
    if (state != null && state.get(SEAL_MARKER) instanceof String s && !s.isBlank()) {
      tokens.add(s);
    }
    for (var r : new String[] {route, componentRoute}) {
      var token = queryValue(r, SEAL_MARKER);
      if (token != null) {
        tokens.add(token);
      }
    }
    return tokens;
  }

  /** The seal a request carries, or null. */
  public static String tokenOf(String route, String componentRoute, Map<String, Object> state) {
    var tokens = tokensOf(route, componentRoute, state);
    return tokens.isEmpty() ? null : tokens.get(0);
  }

  private static String subresourceOrigin(String... routes) {
    for (var route : routes) {
      if (route == null) {
        continue;
      }
      var path = route.split("\\?", 2)[0].replaceAll("^/+|/+$", "");
      var parts = path.split("/");
      if (path.startsWith(EMBEDDED_PREFIX) && parts.length >= 2) {
        return "_embedded." + parts[1];
      }
      if (path.startsWith(SUBRESOURCE_PREFIX) && parts.length >= 3) {
        return parts[1] + "." + parts[2];
      }
    }
    return null;
  }

  private static boolean isTrue(Object value) {
    return Boolean.TRUE.equals(value) || "true".equals(value) || "1".equals(value);
  }

  /** What was enforced on the instance that answers a request. */
  private record Enforced(
      Object instance,
      Class<?> type,
      String origin,
      String seal,
      Map<String, Object> scope,
      Set<String> keys,
      Map<String, Object> before) {}

  /** What a request fixes: the values of the context names, and the seal they come from. */
  private record Fixed(
      Map<String, Object> values, String seal, String origin, Map<String, Object> scope) {}

  /**
   * One request's view of the seals: asked for the state an instance is hydrated from ({@link
   * #stateFor}), so nothing the instance runs while it is built ({@code onHydrated}) sees a parent
   * the page did not fix, and for the instance itself ({@link #enforce}).
   */
  public static final class Guard {
    private final Supplier<Collection<String>> hostNames;
    private final HttpRequest httpRequest;
    private final String route;
    private final String componentRoute;
    private final Map<String, Object> sent;

    /** An island whatever its markers say: one saved with its host. */
    private final boolean island;

    /** What the route itself (its path, the route table) gives each type's context names. */
    private final Map<Class<?>, Map<String, Object>> routed = new java.util.HashMap<>();

    private final Map<Class<?>, java.util.Optional<Fixed>> decided = new java.util.HashMap<>();

    /** The types an instance was hydrated for from {@link #stateFor}. */
    private final Set<Class<?>> hydrated = new HashSet<>();

    private Guard(
        String route,
        String componentRoute,
        Map<String, Object> sent,
        boolean island,
        Supplier<Collection<String>> hostNames,
        HttpRequest httpRequest) {
      this.island = island;
      this.route = route;
      this.componentRoute = componentRoute;
      this.sent = sent;
      this.hostNames = hostNames;
      this.httpRequest = httpRequest;
    }

    /** The guard of another state the same request posted (an island saved with its host). */
    public Guard forState(Map<String, Object> state) {
      return new Guard(null, null, state, true, hostNames, httpRequest);
    }

    /**
     * Refuses a request about an embedded list that does not carry the seal its page gave it, also
     * when the page fixes nothing in the list, which {@link #enforce} has nothing to say about.
     */
    public void requireSeal(Class<?> type) {
      var tokens = tokensOf(route, componentRoute, sent);
      if (tokens.stream()
          .map(token -> UploadTickets.openSeal(token, httpRequest))
          .anyMatch(seal -> isOfItsPage(seal, type))) {
        return;
      }
      if (tokens.stream()
          .map(token -> UploadTickets.expiredSeal(token, httpRequest))
          .anyMatch(seal -> isOfItsPage(seal, type))) {
        throw new io.mateu.uidl.UserFacingException(io.mateu.core.infra.security.PageScope.RELOAD);
      }
      throw new MateuForbiddenException(
          "Forbidden: " + type.getName() + " without the seal of its page");
    }

    /** The lists the seals of the request are of, each given to this caller by a page. */
    public Set<Class<?>> sealedLists() {
      var lists = new java.util.LinkedHashSet<Class<?>>();
      for (var token : tokensOf(route, componentRoute, sent)) {
        var seal = UploadTickets.openSeal(token, httpRequest);
        var type = seal == null ? null : WireTypes.loadWithoutInit(seal.islandType());
        if (type != null && isList(type) && isOfItsPage(seal, type)) {
          lists.add(type);
        }
      }
      return lists;
    }

    private static boolean isOfItsPage(UploadTickets.Seal seal, Class<?> type) {
      return seal != null
          && type.getName().equals(seal.islandType())
          && !seal.origin().startsWith(PAGE_ORIGIN)
          && !seal.origin().startsWith(OWN_ORIGIN);
    }

    private Fixed fixed(Class<?> type) {
      var known = decided.get(type);
      if (known == null) {
        known = java.util.Optional.ofNullable(decide(type));
        decided.put(type, known);
      }
      return known.orElse(null);
    }

    private Fixed decide(Class<?> type) {
      if (!scoped(type)
          && !io.mateu.core.infra.declarative.orchestrators.MultiView.class.isAssignableFrom(
              type)) {
        return null;
      }
      var names = contextNames(type, hostNames);
      var tokens = tokensOf(route, componentRoute, sent);
      var origin = subresourceOrigin(route, componentRoute);
      var embedded =
          island || origin != null || marked(route) || marked(componentRoute) || markedState();
      var own = simpleOwnFields(type);
      if (names.isEmpty() && tokens.isEmpty() && !(embedded && !own.isEmpty())) {
        return null;
      }
      for (var token : tokens) {
        var seal = UploadTickets.openSeal(token, httpRequest);
        if (seal == null
            || !type.getName().equals(seal.islandType())
            || (origin != null && !origin.equals(seal.origin()))
            || seal.origin().startsWith(PAGE_ORIGIN)
            || (embedded && seal.origin().startsWith(OWN_ORIGIN))) {
          continue;
        }
        if (seal.scope().get(UNBORN) != null && asksForMore(type)) {
          // it has no parent (its seal says so, whatever else the request carries): no rows, and
          // nothing to do in it. Its store is not asked
          throw new NoParent(String.valueOf(seal.scope().get(UNBORN)));
        }
        var values = new LinkedHashMap<String, Object>();
        names.forEach(n -> values.put(n, null));
        // whatever is known of the pages that embed it: what the seal says is fixed, is
        seal.scope()
            .forEach(
                (n, v) -> {
                  if (names.contains(n) || own.contains(n)) {
                    values.put(n, v);
                  }
                });
        if (seal.scope().get(UploadTickets.HIDDEN) instanceof java.util.Collection<?> hidden) {
          // the page took it from something the caller may not read: the list works with it, and
          // its state does not say it
          io.mateu.core.domain.ComponentState.hide(
              type, hidden.stream().map(String::valueOf).toList(), httpRequest);
        }
        return new Fixed(values, token, seal.origin(), seal.scope());
      }
      if (names.isEmpty() && (own.isEmpty() || !embedded)) {
        return null; // nothing any page fixes: a seal of another view has nothing to say
      }
      if (embedded || !(hasOwnRoute(type) || declared(type, hostNames).inMenu())) {
        if ((island || asksForALoad())
            && tokens.stream()
                .map(token -> UploadTickets.expiredSeal(token, httpRequest))
                .anyMatch(
                    seal ->
                        seal != null
                            && type.getName().equals(seal.islandType())
                            && (origin == null || origin.equals(seal.origin())))) {
          // it was this island's, for this caller: the page is old, not somebody else's
          throw new io.mateu.uidl.UserFacingException(
              io.mateu.core.infra.security.PageScope.RELOAD);
        }
        throw new MateuForbiddenException(
            "Forbidden: "
                + type.getName()
                + (tokens.isEmpty()
                    ? " without the seal of its page"
                    : " with a seal that is not its own"));
      }
      var values = new LinkedHashMap<String, Object>();
      names.forEach(n -> values.put(n, null));
      return new Fixed(values, null, OWN_ORIGIN + type.getSimpleName(), Map.of());
    }

    /** Whether the request is for what loads after the page: a part, a cell or a page of them. */
    private boolean asksForALoad() {
      var rq = httpRequest == null ? null : httpRequest.runActionRq();
      return rq != null
          && "__restfetch__".equals(rq.actionId())
          && rq.parameters() != null
          && Set.of("part", "cell", "cellBatch")
              .contains(String.valueOf(rq.parameters().get("_sourceKind")));
    }

    /** Whether the request wants anything of the list but to be drawn. */
    private boolean asksForMore(Class<?> type) {
      var rq = httpRequest == null ? null : httpRequest.runActionRq();
      var action = rq == null ? null : rq.actionId();
      if (action != null && !action.isEmpty() && !"__load__".equals(action)) {
        return true;
      }
      var path = (route == null ? "" : route).split("[?#]", 2)[0].replaceAll("^/+|/+$", "");
      var segments = path.split("/");
      if (path.startsWith("_subresource/")) {
        return segments.length > 3;
      }
      if (path.startsWith("_embedded/")) {
        return segments.length > 2;
      }
      // inside the list: /new, /{id}, /{id}/edit below its own route
      var home = EmbeddedOrchestratorFieldBuilder.homeOf(type);
      return home.isEmpty()
          ? !path.isEmpty()
          : ("/" + path + "/").contains("/" + home + "/") && !("/" + path).endsWith("/" + home);
    }

    private static boolean marked(String route) {
      return route != null && route.contains(EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER);
    }

    private boolean markedState() {
      return sent != null && isTrue(sent.get(EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER));
    }

    /**
     * {@code state} as an instance of {@code className} may be hydrated from it: its context names
     * take what the page sealed (or the route gives), never what the request says. Refuses the
     * request like {@link #enforce}.
     */
    public Map<String, Object> stateFor(String className, Map<String, Object> state) {
      var type = className == null ? null : WireTypes.loadWithoutInit(className);
      var fixed = type == null ? null : fixed(type);
      if (fixed == null) {
        return state;
      }
      hydrated.add(type);
      var trusted = new LinkedHashMap<String, Object>(state == null ? Map.of() : state);
      var given = routed.getOrDefault(type, Map.of());
      fixed
          .values()
          .forEach(
              (n, v) -> {
                var value = v != null ? v : given.get(n);
                if (value != null) {
                  trusted.put(n, value);
                } else {
                  trusted.remove(n);
                }
              });
      return trusted;
    }

    /**
     * {@code state} once the route's parameters were folded into it: a context name the page did
     * not fix keeps what the route itself gives ({@code served}: its path, the route table), never
     * the query string's.
     */
    public Map<String, Object> routed(
        String className, Map<String, Object> state, Map<String, Object> served) {
      var type = className == null ? null : WireTypes.loadWithoutInit(className);
      var fixed = type == null ? null : fixed(type);
      if (fixed == null) {
        return state;
      }
      var given = new java.util.HashMap<String, Object>();
      for (var n : fixed.values().keySet()) {
        if (served.get(n) != null) {
          given.put(n, served.get(n));
        }
      }
      routed.put(type, given);
      return stateFor(className, state);
    }

    /**
     * What a call the server makes for the list (a proxied REST source) interpolates with: {@code
     * state} with the context names the page fixed as the page fixed them, whatever the request's
     * state and parameters say. Returned apart, so it also wins over each selected row's values.
     */
    public Map<String, Object> pin(Map<String, Object> state) {
      var enforced =
          httpRequest != null && httpRequest.getAttribute(ENFORCED) instanceof Enforced e
              ? e.type()
              : null;
      var fixed = enforced == null ? null : fixed(enforced);
      if (fixed == null) {
        return Map.of();
      }
      var given = routed.getOrDefault(enforced, Map.of());
      var pinned = new LinkedHashMap<String, Object>();
      fixed
          .values()
          .forEach(
              (n, v) -> {
                var value = v != null ? v : given.get(n);
                if (value != null) {
                  pinned.put(n, value);
                } else {
                  state.remove(n);
                }
              });
      state.putAll(pinned);
      return pinned;
    }

    /**
     * The context fields of {@code instance} set to what its page sealed for this request; refused
     * ({@link MateuForbiddenException}) when the request may not reach it as it asks to. An
     * instance none of whose fields is context is left as it is.
     */
    public Object enforce(Object instance, Class<?> type) {
      var fixed = fixed(type);
      if (fixed == null) {
        return instance;
      }
      var given = routed.getOrDefault(type, Map.of());
      for (var f : getAllFields(type)) {
        if (!ownField(f) || !fixed.values().containsKey(f.getName())) {
          continue;
        }
        var value = fixed.values().get(f.getName());
        if (value == null) {
          value = given.get(f.getName());
        }
        try {
          f.setAccessible(true);
          if (value == null) {
            // hydrated from stateFor, it holds what the class itself says (its default)
            if (!hydrated.contains(type) && !f.getType().isPrimitive()) {
              ValueWriter.setValue(f, instance, null);
            }
            continue;
          }
          var actual = TypeCoercionHelper.getActualValue(f.getType(), value, null, httpRequest);
          if (!java.util.Objects.equals(actual, f.get(instance))) {
            ValueWriter.setValue(f, instance, actual);
          }
        } catch (Exception unsettable) {
          throw new MateuForbiddenException(
              "Forbidden: " + type.getName() + "." + f.getName() + " cannot take its page's value");
        }
      }
      if (scoped(type)) {
        httpRequest.setAttribute(
            ENFORCED,
            new Enforced(
                instance,
                type,
                fixed.origin(),
                fixed.seal(),
                fixed.scope(),
                Set.copyOf(fixed.values().keySet()),
                valuesOf(instance, type, fixed.values().keySet())));
      }
      return instance;
    }
  }

  /** The answer of a list with no parent, on its way to the caller. */
  public static final class NoParent extends RuntimeException {
    private final String why;

    NoParent(String why) {
      super("it has no parent", null, false, false);
      this.why = why;
    }

    /** What its user is told when they do anything in it. */
    public String said() {
      return io.mateu.core.infra.security.PageScope.NOT_STORED.equals(why)
          ? "Save the record first"
          : "There is no record to work on here.";
    }

    /** The one behind {@code error}, or null. */
    public static NoParent in(Throwable error) {
      for (var cause = error; cause != null; cause = cause.getCause()) {
        if (cause instanceof NoParent found) {
          return found;
        }
      }
      return null;
    }
  }

  /** Whether {@code type} is on a page of its own ({@code @UI} or an entry of the route table). */
  private static boolean hasOwnRoute(Class<?> type) {
    var registry = io.mateu.core.application.runaction.RouteChains.registryOrNull();
    return type.isAnnotationPresent(io.mateu.uidl.annotations.UI.class)
        || (registry != null
            && registry.table().routes().stream()
                .anyMatch(e -> type.getName().equals(e.viewModel())));
  }

  /** The guard of a request, kept for every instance created for it. */
  public static Guard guard(
      String route,
      String componentRoute,
      Map<String, Object> state,
      Supplier<Collection<String>> hostNames,
      HttpRequest httpRequest) {
    var guard = new Guard(route, componentRoute, state, false, hostNames, httpRequest);
    if (httpRequest != null) {
      httpRequest.setAttribute(GUARD, guard);
    }
    return guard;
  }

  /** The request's guard, or null when it has none (an instance built outside a request). */
  public static Guard guardOf(HttpRequest httpRequest) {
    return httpRequest != null && httpRequest.getAttribute(GUARD) instanceof Guard guard
        ? guard
        : null;
  }

  private static Map<String, Object> valuesOf(
      Object instance, Class<?> type, Collection<String> names) {
    var values = new LinkedHashMap<String, Object>();
    for (var f : getAllFields(type)) {
      if (!ownField(f) || !names.contains(f.getName())) {
        continue;
      }
      try {
        f.setAccessible(true);
        var value = f.get(instance);
        if (value != null) {
          values.put(f.getName(), value instanceof Enum<?> e ? e.name() : value);
        }
      } catch (IllegalAccessException | RuntimeException unreadable) {
        // not one the seal can carry
      }
    }
    return values;
  }

  /**
   * {@code increment} with the seal its list goes on with: a new one when the application changed a
   * sealed field while it answered (a button of the list that switches a mode), so the change
   * survives the next request and only the server can make one; else the one the request came with,
   * when it is not the one its route still names.
   */
  public static io.mateu.dtos.UIIncrementDto reseal(
      io.mateu.dtos.UIIncrementDto increment, HttpRequest httpRequest) {
    if (increment == null
        || increment.fragments() == null
        || httpRequest == null
        || !(httpRequest.getAttribute(ENFORCED) instanceof Enforced enforced)) {
      return increment;
    }
    var now = valuesOf(enforced.instance(), enforced.type(), enforced.keys());
    var seal = enforced.seal();
    if (!now.equals(enforced.before())) {
      var scope = new java.util.TreeMap<String, Object>(enforced.scope());
      enforced.keys().forEach(scope::remove);
      scope.putAll(now);
      seal =
          UploadTickets.issueSeal(
              enforced.type().getName(),
              enforced.origin(),
              scope,
              unreadable(enforced.type(), Set.of(), httpRequest),
              httpRequest);
    } else {
      var rq = httpRequest.runActionRq();
      if (seal == null || rq == null || seal.equals(queryValue(rq.route(), SEAL_MARKER))) {
        return increment;
      }
    }
    var stamped = new ArrayList<io.mateu.dtos.UIFragmentDto>();
    for (var fragment : increment.fragments()) {
      stamped.add(stamp(fragment, enforced.type(), seal));
    }
    return increment.withFragments(stamped);
  }

  @SuppressWarnings("unchecked")
  private static io.mateu.dtos.UIFragmentDto stamp(
      io.mateu.dtos.UIFragmentDto fragment, Class<?> type, String seal) {
    if (fragment == null) {
      return null;
    }
    var out = fragment;
    if (fragment.component() instanceof io.mateu.dtos.ServerSideComponentDto page) {
      if (!type.getName().equals(page.serverSideType())) {
        return fragment; // another view: the seal is the list's
      }
      if (page.initialData() instanceof Map<?, ?> initial) {
        var data = new LinkedHashMap<>((Map<String, Object>) initial);
        data.put(SEAL_MARKER, seal);
        out = out.withComponent(page.withInitialData(data));
      }
    }
    if (fragment.state() instanceof Map<?, ?> state) {
      var sent = new LinkedHashMap<>((Map<String, Object>) state);
      sent.put(SEAL_MARKER, seal);
      out = out.withState(sent);
    } else if (fragment.state() == null && fragment.component() == null) {
      out = out.withState(Map.of(SEAL_MARKER, seal));
    }
    return out;
  }
}
