package io.mateu.core.infra.savedviews;

import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.data.SavedListingView;
import io.mateu.uidl.interfaces.SavedViewStore;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Mateu's default {@link SavedViewStore}: in memory, per process, LOST ON RESTART, bounded —
 * {@value #MAX_OWNERS} owners and {@value #MAX_VIEWS_PER_OWNER} views per owner (a save beyond a
 * bound is refused, nothing is evicted). Not shared between the nodes of a cluster: an app keeps
 * saved views with its own store (io.mateu:mateu-saved-views-jdbc, or any bean).
 */
public final class InMemorySavedViewStore implements SavedViewStore {

  static final int MAX_OWNERS = 10_000;
  static final int MAX_VIEWS_PER_OWNER = 500;

  /** owner → scope → name → view (insertion order = the order they were first saved). */
  private final Map<String, Map<String, LinkedHashMap<String, SavedListingView>>> views =
      new HashMap<>();

  @Override
  public synchronized List<SavedListingView> list(String owner, String scope) {
    var byScope = views.get(owner);
    var byName = byScope != null ? byScope.get(scope) : null;
    return byName != null ? List.copyOf(byName.values()) : List.of();
  }

  @Override
  public synchronized void save(String owner, String scope, SavedListingView view) {
    var byScope = views.get(owner);
    if (byScope == null) {
      if (views.size() >= MAX_OWNERS) {
        throw new UserFacingException("Saved views are full on this server. Try again later.");
      }
      byScope = new HashMap<>();
      views.put(owner, byScope);
    }
    var byName = byScope.computeIfAbsent(scope, s -> new LinkedHashMap<>());
    if (!byName.containsKey(view.name()) && countOf(byScope) >= MAX_VIEWS_PER_OWNER) {
      throw new UserFacingException("You have too many saved views. Delete some first.");
    }
    var kept = view;
    if (view.preferred()) {
      // one preferred view per listing
      byName.replaceAll((n, v) -> v.preferred() ? new SavedListingView(n, v.values(), false) : v);
    }
    byName.put(view.name(), kept);
  }

  @Override
  public synchronized void delete(String owner, String scope, String name) {
    var byScope = views.get(owner);
    var byName = byScope != null ? byScope.get(scope) : null;
    if (byName == null) return;
    byName.remove(name);
    if (byName.isEmpty()) byScope.remove(scope);
    if (byScope.isEmpty()) views.remove(owner);
  }

  @Override
  public synchronized void setPreferred(String owner, String scope, String name) {
    var byScope = views.get(owner);
    var byName = byScope != null ? byScope.get(scope) : null;
    if (byName == null) return;
    var updated = new ArrayList<>(byName.values());
    byName.clear();
    for (var v : updated) {
      byName.put(v.name(), new SavedListingView(v.name(), v.values(), v.name().equals(name)));
    }
  }

  private static int countOf(Map<String, LinkedHashMap<String, SavedListingView>> byScope) {
    return byScope.values().stream().mapToInt(Map::size).sum();
  }
}
