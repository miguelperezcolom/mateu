package io.mateu.core.domain;

import io.mateu.uidl.data.FieldOverride;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.FieldOverrideStore;
import io.mateu.uidl.interfaces.FieldRuleScopes;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;

/**
 * The field rules a {@link FieldOverrideStore} holds for the request's scope chain ({@link
 * FieldRuleScopes}), resolved per field: required / visible / read-only, each {@code null} when no
 * scope of the chain says anything. The one place every path asks — the form's filter, the field's
 * required and read-only flags, the client validations and rules, the server's own check and the
 * client-writable state — so they always agree.
 *
 * <p>Costs one bean lookup (remembered) when the app has no store. With one, the store is asked
 * once per view per request; the answer is kept in a request attribute.
 */
@Slf4j
public final class FieldRuleOverrides {

  private FieldRuleOverrides() {}

  /** What the chain says about one field; {@code scope*} name the scope each answer came from. */
  public record Resolved(
      Boolean required,
      Boolean visible,
      Boolean readOnly,
      String requiredScope,
      String visibleScope,
      String readOnlyScope) {

    public static final Resolved NONE = new Resolved(null, null, null, null, null, null);

    /** Hidden by an override. */
    public boolean hidden() {
      return Boolean.FALSE.equals(visible);
    }

    /** Shown by an override (lifts {@code @Hidden} / a {@code VisibilitySupplier}). */
    public boolean shown() {
      return Boolean.TRUE.equals(visible);
    }

    /** Made read-only by an override. */
    public boolean locked() {
      return Boolean.TRUE.equals(readOnly);
    }

    /** Made editable by an override (lifts {@code @ReadOnly} / a {@code ReadOnlySupplier}). */
    public boolean unlocked() {
      return Boolean.FALSE.equals(readOnly);
    }

    /** Whether the client may not write the field: hidden or read-only by an override. */
    public boolean notClientWritable() {
      return hidden() || locked();
    }
  }

  private static final String CACHE = "mateu.fieldRuleOverrides";

  /** The overrides of {@code field} as a field of {@code instance} (or of its declaring class). */
  public static Resolved of(Field field, Object instance, HttpRequest httpRequest) {
    if (field == null || httpRequest == null) {
      return Resolved.NONE;
    }
    var viewClass =
        instance instanceof Class<?> type
            ? type
            : instance != null ? instance.getClass() : field.getDeclaringClass();
    return of(viewClass, field.getName(), httpRequest);
  }

  /** The overrides of the field {@code fieldId} of the view {@code viewClass}. */
  public static Resolved of(Class<?> viewClass, String fieldId, HttpRequest httpRequest) {
    if (viewClass == null || fieldId == null || httpRequest == null) {
      return Resolved.NONE;
    }
    var resolved = forView(viewClass, httpRequest).get(fieldId);
    return resolved == null ? Resolved.NONE : resolved;
  }

  /** Field id → its overrides, for every overridden field of {@code viewClass}; never null. */
  public static Map<String, Resolved> forView(Class<?> viewClass, HttpRequest httpRequest) {
    if (viewClass == null || httpRequest == null) {
      return Map.of();
    }
    var stores = stores();
    if (stores.isEmpty()) {
      return Map.of();
    }
    var viewId = viewIdOf(viewClass);
    var cache = cache(httpRequest);
    if (cache != null) {
      var known = cache.get(viewId);
      if (known != null) {
        return known;
      }
    }
    var resolved = resolve(stores, viewId, scopeChain(httpRequest));
    if (cache != null) {
      cache.put(viewId, resolved);
    }
    return resolved;
  }

  /**
   * {@code state} (as the client posted it for a {@code type} instance) without the top-level
   * fields a field rule hides or makes read-only for this request: the client may not write them
   * (like an {@code @ReadOnlyUnless} the caller does not satisfy, the field keeps its own value).
   * The same map when nothing is removed.
   */
  public static Map<String, Object> withoutLocked(
      Class<?> type, Map<String, Object> state, HttpRequest httpRequest) {
    if (type == null || state == null || state.isEmpty() || httpRequest == null) {
      return state;
    }
    var overrides = forView(type, httpRequest);
    if (overrides.isEmpty()) {
      return state;
    }
    Map<String, Object> out = null;
    for (var entry : overrides.entrySet()) {
      if (entry.getValue().notClientWritable() && state.containsKey(entry.getKey())) {
        if (out == null) {
          out = new LinkedHashMap<>(state);
        }
        out.remove(entry.getKey());
      }
    }
    return out == null ? state : out;
  }

  /** The view id a store is asked with: the simple name of the form's class (proxies unwrapped). */
  public static String viewIdOf(Class<?> viewClass) {
    var type = viewClass;
    while (type.getSuperclass() != null
        && type.getSuperclass() != Object.class
        && type.getName().contains("$$")) {
      type = type.getSuperclass();
    }
    return type.getSimpleName();
  }

  /** The request's scope chain: the app's {@link FieldRuleScopes}, else the default one. */
  public static List<String> scopeChain(HttpRequest httpRequest) {
    try {
      for (var scopes : MateuBeanProvider.getSingletonBeans(FieldRuleScopes.class)) {
        var chain = scopes.scopeChain(httpRequest);
        if (chain != null && !chain.isEmpty()) {
          return chain;
        }
      }
    } catch (RuntimeException e) {
      log.debug("field rule scopes: none ({})", e.toString());
    }
    return FieldRuleScopes.defaultChain(httpRequest);
  }

  static Map<String, Resolved> resolve(
      Collection<FieldOverrideStore> stores, String viewId, List<String> chain) {
    var rank = new HashMap<String, Integer>();
    for (int i = 0; i < chain.size(); i++) {
      rank.put(chain.get(i), i);
    }
    // field id → [required, visible, readOnly] winning entries
    var winners = new LinkedHashMap<String, FieldOverride[]>();
    var ranks = new HashMap<String, int[]>();
    for (var store : stores) {
      List<FieldOverride> overrides;
      try {
        overrides = store.overrides(viewId, List.copyOf(chain));
      } catch (RuntimeException e) {
        log.warn("field override store {} failed for {}: {}", store, viewId, e.toString());
        continue;
      }
      if (overrides == null) {
        continue;
      }
      for (var override : overrides) {
        if (override == null || override.fieldId() == null) {
          continue;
        }
        var position = rank.get(override.scope());
        if (position == null) {
          continue; // a scope outside this request's chain
        }
        var slot = winners.computeIfAbsent(override.fieldId(), k -> new FieldOverride[3]);
        var best = ranks.computeIfAbsent(override.fieldId(), k -> new int[] {-1, -1, -1});
        Boolean[] values = {override.required(), override.visible(), override.readOnly()};
        for (int a = 0; a < 3; a++) {
          if (values[a] != null && position >= best[a]) {
            best[a] = position;
            slot[a] = override;
          }
        }
      }
    }
    var out = new LinkedHashMap<String, Resolved>();
    winners.forEach(
        (fieldId, slot) ->
            out.put(
                fieldId,
                new Resolved(
                    slot[0] != null ? slot[0].required() : null,
                    slot[1] != null ? slot[1].visible() : null,
                    slot[2] != null ? slot[2].readOnly() : null,
                    slot[0] != null ? slot[0].scope() : null,
                    slot[1] != null ? slot[1].scope() : null,
                    slot[2] != null ? slot[2].scope() : null)));
    return Map.copyOf(out);
  }

  private static Collection<FieldOverrideStore> stores() {
    try {
      if (!MateuBeanProvider.isInitialized()) {
        return List.of();
      }
      return MateuBeanProvider.getSingletonBeans(FieldOverrideStore.class);
    } catch (RuntimeException e) {
      return List.of();
    }
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Map<String, Resolved>> cache(HttpRequest httpRequest) {
    try {
      var cache = httpRequest.getAttribute(CACHE);
      if (cache instanceof Map<?, ?> map) {
        return (Map<String, Map<String, Resolved>>) map;
      }
      var fresh = new java.util.concurrent.ConcurrentHashMap<String, Map<String, Resolved>>();
      httpRequest.setAttribute(CACHE, fresh);
      return fresh;
    } catch (RuntimeException e) {
      return null;
    }
  }
}
