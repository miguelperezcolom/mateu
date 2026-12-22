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
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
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
 * <p>Which fields are context ("context names") is read from the declarations: the list's own
 * fields a {@code @Subresource} of it could fill — named like a field of the host page, like a path
 * parameter of the route table, or bound by its {@code context}. What the route itself names (a
 * crud under {@code customers/:customerId/orders}) is the URL: the application checks it like any
 * URL.
 */
public final class ScopeSeals {

  /** The route marker (and state key) the seal travels under. */
  public static final String SEAL_MARKER = "_seal";

  private static final String SUBRESOURCE_PREFIX = "_subresource/";

  private static final Map<Class<?>, Set<String>> NAMES = new ConcurrentHashMap<>();

  private ScopeSeals() {}

  /** Forgets what was read from the declarations (dev reload). */
  public static void invalidate() {
    NAMES.clear();
  }

  /** Where a page embeds a list: {@code BookingPage.guests} (its _subresource route's names). */
  public static String originOf(Field field) {
    return field.getDeclaringClass().getSimpleName() + "." + field.getName();
  }

  /**
   * The seal of what a page fixes for an island: its values (the state it starts with, but the
   * island's own markers), for the island's type and where the page embeds it.
   */
  public static String issue(
      Class<?> island, String origin, Map<String, Object> initialData, HttpRequest httpRequest) {
    var scope = new java.util.TreeMap<String, Object>();
    initialData.forEach(
        (k, v) -> {
          if (!k.startsWith("_") && v != null) {
            scope.put(k, v instanceof Enum<?> e ? e.name() : v);
          }
        });
    return UploadTickets.issueSeal(island.getName(), origin, scope, httpRequest);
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

  /** The names of {@code type}'s fields a {@code @Subresource} of it could fill as context. */
  public static Set<String> contextNames(Class<?> type, Supplier<Collection<String>> hostNames) {
    var known = NAMES.get(type);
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
        if (!Subresources.isSubresource(f) || !f.getType().isAssignableFrom(type)) {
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
    var result = Set.copyOf(names);
    if (!hosts.isEmpty()) {
      NAMES.put(type, result);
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

  /** The seal a request carries: in its route, its island's route, or its state. */
  public static String tokenOf(String route, String componentRoute, Map<String, Object> state) {
    var token = queryValue(route, SEAL_MARKER);
    if (token == null) {
      token = queryValue(componentRoute, SEAL_MARKER);
    }
    if (token == null
        && state != null
        && state.get(SEAL_MARKER) instanceof String s
        && !s.isBlank()) {
      token = s;
    }
    return token;
  }

  private static String subresourceOrigin(String... routes) {
    for (var route : routes) {
      if (route == null) {
        continue;
      }
      var path = route.split("\\?", 2)[0].replaceAll("^/+|/+$", "");
      if (!path.startsWith(SUBRESOURCE_PREFIX)) {
        continue;
      }
      var parts = path.split("/");
      if (parts.length >= 3) {
        return parts[1] + "." + parts[2];
      }
    }
    return null;
  }

  private static boolean isTrue(Object value) {
    return Boolean.TRUE.equals(value) || "true".equals(value) || "1".equals(value);
  }

  /**
   * The context fields of {@code instance} set to what its page sealed for this request; refused
   * ({@link MateuForbiddenException}) when the request may not reach it as it asks to. An instance
   * none of whose fields is context is left as it is.
   */
  public static Object enforce(
      Object instance,
      Class<?> type,
      String route,
      String componentRoute,
      Map<String, Object> state,
      boolean hasOwnRoute,
      Supplier<Collection<String>> hostNames,
      HttpRequest httpRequest) {
    var names = contextNames(type, hostNames);

    if (names.isEmpty()) {
      return instance;
    }
    var origin = subresourceOrigin(route, componentRoute);
    var token = tokenOf(route, componentRoute, state);
    Map<String, Object> fixed = new LinkedHashMap<>();
    if (token != null) {
      var seal = UploadTickets.openSeal(token, httpRequest);
      if (seal == null
          || !type.getName().equals(seal.islandType())
          || (origin != null && !origin.equals(seal.origin()))) {
        throw new MateuForbiddenException(
            "Forbidden: " + type.getName() + " with a seal that is not its own");
      }
      for (var n : names) {
        fixed.put(n, seal.scope().get(n));
      }
    } else {
      var embedded =
          (route != null && route.contains(EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER))
              || (componentRoute != null
                  && componentRoute.contains(EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER))
              || (state != null
                  && isTrue(state.get(EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER)));
      if (embedded || origin != null || !hasOwnRoute) {
        throw new MateuForbiddenException(
            "Forbidden: " + type.getName() + " without the seal of its page");
      }
      for (var n : names) {
        fixed.put(n, null);
      }
    }
    for (var f : getAllFields(type)) {
      if (!ownField(f) || !fixed.containsKey(f.getName())) {
        continue;
      }
      try {
        f.setAccessible(true);
        ValueWriter.setValue(
            f,
            instance,
            TypeCoercionHelper.getActualValue(
                f.getType(), fixed.get(f.getName()), null, httpRequest));
      } catch (Exception unsettable) {
        throw new MateuForbiddenException(
            "Forbidden: " + type.getName() + "." + f.getName() + " cannot take its page's value");
      }
    }
    return instance;
  }
}
