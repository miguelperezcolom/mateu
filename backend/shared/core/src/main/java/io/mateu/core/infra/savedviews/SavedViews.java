package io.mateu.core.infra.savedviews;

import io.mateu.core.infra.MateuSettings;
import io.mateu.core.infra.security.IdentityResolver;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.data.SavedListingView;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.SavedViewStore;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import lombok.extern.slf4j.Slf4j;

/**
 * Saved listing views kept on the server: where they live ({@link #store()}), whether a caller's
 * views live there ({@link #onServer}) and the checks every request passes before the store is
 * called — the browser decides nothing (names, values, bounds and the owner are all the server's).
 */
@Slf4j
public final class SavedViews {

  /** {@code server} (default) or {@code browser}: where a signed-in caller's views are kept. */
  public static final String STORAGE_PROPERTY = "mateu.saved-views.storage";

  public static final int MAX_VIEWS_PER_LISTING = 50;
  public static final int MAX_NAME_LENGTH = 100;
  public static final int MAX_SCOPE_LENGTH = 512;
  public static final int MAX_VALUES = 100;
  public static final int MAX_KEY_LENGTH = 200;
  public static final int MAX_TEXT_LENGTH = 2_000;
  public static final int MAX_LIST_SIZE = 200;

  private static final InMemorySavedViewStore DEFAULT = new InMemorySavedViewStore();
  private static final AtomicBoolean WARNED = new AtomicBoolean();

  private SavedViews() {}

  /** The store in use: the app's {@code SavedViewStore} bean, else Mateu's in-memory one. */
  public static SavedViewStore store() {
    try {
      var beans = io.mateu.uidl.di.MateuBeanProvider.getSingletonBeans(SavedViewStore.class);
      if (!beans.isEmpty()) {
        return beans.iterator().next();
      }
    } catch (RuntimeException noContainer) {
      // no bean provider (a plain unit test): the default store
    }
    if (WARNED.compareAndSet(false, true)) {
      log.warn(
          "Saved listing views are kept in memory and are lost on restart: register a"
              + " SavedViewStore bean (io.mateu:mateu-saved-views-jdbc has one) to keep them, or"
              + " set {}=browser to keep them in the browser",
          STORAGE_PROPERTY);
    }
    return DEFAULT;
  }

  /** Whether views are kept on the server for this app at all (the setting). */
  public static boolean serverStorage() {
    return !"browser".equalsIgnoreCase(String.valueOf(MateuSettings.get(STORAGE_PROPERTY)).trim());
  }

  /** The owner of the caller's views: the signed-in caller's name, or null (anonymous). */
  public static String ownerOf(HttpRequest httpRequest) {
    if (httpRequest == null) return null;
    var name = IdentityResolver.resolve(httpRequest).name();
    return name == null || name.isBlank() ? null : name;
  }

  /** Whether this caller's views live on the server: the setting allows it and they signed in. */
  public static boolean onServer(HttpRequest httpRequest) {
    return serverStorage() && ownerOf(httpRequest) != null;
  }

  /** A listing's scope as the browser named it, checked. */
  public static String scopeOf(Object raw) {
    if (!(raw instanceof String scope) || scope.isBlank() || scope.length() > MAX_SCOPE_LENGTH) {
      throw new UserFacingException("Which listing?");
    }
    return scope;
  }

  /** A view's name, trimmed and checked. */
  public static String nameOf(Object raw) {
    var name = raw instanceof String s ? s.trim() : "";
    if (name.isEmpty()) {
      throw new UserFacingException("Give the view a name.");
    }
    if (name.length() > MAX_NAME_LENGTH || name.chars().anyMatch(Character::isISOControl)) {
      throw new UserFacingException("That name is too long.");
    }
    return name;
  }

  /**
   * A view's conditions, checked: a map of at most {@value #MAX_VALUES} keys, each value a string,
   * a number, a boolean or a list of those — nothing nested, nothing huge. Unset values are left
   * out; an empty set of conditions is refused (there is nothing to save).
   */
  public static Map<String, Object> valuesOf(Object raw) {
    if (!(raw instanceof Map<?, ?> map) || map.size() > MAX_VALUES) {
      throw new UserFacingException("That view cannot be saved.");
    }
    var values = new LinkedHashMap<String, Object>();
    for (var e : map.entrySet()) {
      if (!(e.getKey() instanceof String key) || key.isBlank() || key.length() > MAX_KEY_LENGTH) {
        throw new UserFacingException("That view cannot be saved.");
      }
      var value = scalarOrList(e.getValue());
      if (value != null) {
        values.put(key, value);
      }
    }
    if (values.isEmpty()) {
      throw new UserFacingException("Apply some filters first.");
    }
    return values;
  }

  private static Object scalarOrList(Object value) {
    if (value == null) return null;
    if (value instanceof Collection<?> list) {
      if (list.size() > MAX_LIST_SIZE) throw new UserFacingException("That view cannot be saved.");
      var items = new ArrayList<Object>(list.size());
      for (var item : list) {
        if (item instanceof Collection<?> || item instanceof Map<?, ?>) {
          throw new UserFacingException("That view cannot be saved.");
        }
        var scalar = scalarOrList(item);
        if (scalar != null) items.add(scalar);
      }
      return items.isEmpty() ? null : items;
    }
    if (value instanceof String text) {
      if (text.length() > MAX_TEXT_LENGTH)
        throw new UserFacingException("That view cannot be saved.");
      return text.isEmpty() ? null : text;
    }
    if (value instanceof Number || value instanceof Boolean) return value;
    throw new UserFacingException("That view cannot be saved.");
  }

  /** The views as the browser reads them: {@code [{name, values, isDefault}]}. */
  public static List<Map<String, Object>> toWire(List<SavedListingView> views) {
    var wire = new ArrayList<Map<String, Object>>(views != null ? views.size() : 0);
    if (views != null) {
      for (var v : views) {
        if (v == null) continue;
        var entry = new LinkedHashMap<String, Object>();
        entry.put("name", v.name());
        entry.put("values", v.values());
        entry.put("isDefault", v.preferred());
        wire.add(entry);
      }
    }
    return wire;
  }
}
