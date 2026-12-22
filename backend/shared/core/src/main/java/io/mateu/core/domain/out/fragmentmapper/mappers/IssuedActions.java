package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.dtos.UIFragmentActionDto;
import io.mateu.dtos.UIIncrementDto;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The action ids a view's RESPONSES have handed to the client — the confirm handler of a dialog one
 * of its actions returned ({@code confirmActionId("doArchive")}), the action of an undo toast, a
 * command naming an action — remembered per view class, so strict action mode lets the unannotated
 * method of that name answer when the client sends it back.
 *
 * <p>It replaces reading the view's constant pool ({@code ClassLiterals}), which advertised EVERY
 * string literal of the class: a label, a log line or an event name that happened to equal a public
 * method's name made that method callable from the browser. Now an id is advertised only when the
 * server actually emitted it as an action id — an overlay (dialog, drawer), a message or a command
 * of a response to that view.
 *
 * <p>Remembered PER CALLER (the identity the host framework authenticated — name and every grant —,
 * else the anonymous one), with a time to live, and bounded (callers × classes, ids each). In
 * strict mode reachability IS the authorisation: an id handed to an administrator (the confirm of a
 * dialog only an {@code @EyesOnly(roles = "admin")} button opens) must not become callable by
 * everybody else — it did while the ids were process-wide (final review M3). A server restart, or
 * the time to live, forgets them, so a dialog left open that long answers 403 to its confirm — the
 * method can be marked {@code @Action} to accept it regardless.
 */
public final class IssuedActions {

  private static final int MAX_KEYS = 4096;
  private static final int MAX_IDS_PER_CLASS = 512;
  private static final long TTL_MILLIS = java.util.concurrent.TimeUnit.HOURS.toMillis(8);

  /** An id set and when it was last written. */
  private record Issued(Set<String> ids, long[] touched) {}

  /** (caller, view class) → issued ids; the least recently used key goes first when full. */
  private static final Map<String, Issued> ISSUED =
      java.util.Collections.synchronizedMap(
          new java.util.LinkedHashMap<>(256, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Issued> eldest) {
              return size() > MAX_KEYS;
            }
          });

  private IssuedActions() {}

  /**
   * Records the action ids {@code increment} hands out on behalf of {@code view}, for the caller of
   * {@code httpRequest}.
   */
  public static void record(
      Object view, UIIncrementDto increment, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (view == null || increment == null) {
      return;
    }
    var ids = new LinkedHashSet<String>();
    var visited = new java.util.IdentityHashMap<Object, Boolean>();
    if (increment.fragments() != null) {
      for (var fragment : increment.fragments()) {
        // only what the response ADDS (an overlay) — a re-rendered view advertises its own ids
        if (fragment != null && fragment.action() == UIFragmentActionDto.Add) {
          TreeActionHarvester.collectReferenced(fragment.component(), ids, visited);
        }
        // the row actions the served rows offer (a ColumnAction in a row): the client sends
        // action-on-row-<name> for them, and the row runner asks for <name>
        if (fragment != null) {
          collectRowActions(fragment.data(), ids, new java.util.IdentityHashMap<>(), 0);
        }
      }
    }
    TreeActionHarvester.collectReferenced(increment.messages(), ids, visited);
    TreeActionHarvester.collectReferenced(increment.commands(), ids, visited);
    // an overlay's row-bound action (an ActionPanel a row action answered with) is sent back as
    // action-on-row-<name>, and the row runner asks for <name>
    for (var id : java.util.List.copyOf(ids)) {
      if (id != null && id.startsWith("action-on-row-")) {
        ids.add(id.substring("action-on-row-".length()));
      }
    }
    ids.removeIf(id -> id == null || id.isBlank() || id.contains("*"));
    if (ids.isEmpty()) {
      return;
    }
    var key = keyOf(view, httpRequest);
    var now = System.currentTimeMillis();
    var known =
        ISSUED.computeIfAbsent(
            key, k -> new Issued(ConcurrentHashMap.newKeySet(), new long[] {now}));
    known.touched()[0] = now;
    for (var id : ids) {
      if (known.ids().size() >= MAX_IDS_PER_CLASS) {
        break;
      }
      known.ids().add(id);
    }
  }

  /**
   * Whether a response to {@code view}'s class has handed {@code id} to THIS caller (the one of
   * {@code httpRequest}), within the time to live.
   */
  public static boolean issued(
      Object view, String id, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (view == null || id == null) {
      return false;
    }
    var key = keyOf(view, httpRequest);
    var known = ISSUED.get(key);
    if (known == null) {
      return false;
    }
    if (System.currentTimeMillis() - known.touched()[0] > TTL_MILLIS) {
      ISSUED.remove(key);
      return false;
    }
    return known.ids().contains(id);
  }

  /**
   * The caller (every grant of the identity, not only its name: the same user with another role is
   * another caller) and the view class. Hashed, so a key never holds the identity itself.
   */
  private static String keyOf(Object view, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var identity = io.mateu.core.infra.security.IdentityResolver.resolve(httpRequest);
    var caller =
        String.join(
            "\u0001",
            String.valueOf(identity.name()),
            sorted(identity.roles()),
            sorted(identity.groups()),
            sorted(identity.scopes()),
            sorted(identity.permissions()));
    return TreeActionHarvester.ownerClassOf(view).getName() + "#" + sha256(caller);
  }

  private static String sorted(java.util.List<String> values) {
    return String.join(",", new java.util.TreeSet<>(values));
  }

  private static String sha256(String text) {
    try {
      return java.util.HexFormat.of()
          .formatHex(
              java.security.MessageDigest.getInstance("SHA-256")
                  .digest(text.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException e) {
      return Integer.toHexString(text.hashCode());
    }
  }

  // data → ListingData → Page → rows → row → ColumnActionGroup → array → ColumnAction is 7 deep
  private static final int MAX_DEPTH = 10;

  /**
   * The {@code ColumnAction}s found in a response's data (a listing page's rows), walked through
   * collections, maps, arrays, records and the fields of plain row objects, bounded in depth.
   */
  private static void collectRowActions(
      Object node, Set<String> ids, Map<Object, Boolean> visited, int depth) {
    if (node == null || depth > MAX_DEPTH || ids.size() >= MAX_IDS_PER_CLASS) {
      return;
    }
    if (node instanceof io.mateu.uidl.data.ColumnAction action) {
      // a submenu runs nothing of its own: its children are the actions it offers
      if (action.methodNameInCrud() != null && !action.methodNameInCrud().isBlank()) {
        ids.add(action.methodNameInCrud());
      }
      if (action.children() != null) {
        for (var child : action.children()) {
          collectRowActions(child, ids, visited, depth + 1);
        }
      }
      return;
    }
    var type = node.getClass();
    if (type.isPrimitive()
        || node instanceof CharSequence
        || node instanceof Number
        || node instanceof Boolean
        || node instanceof Enum<?>
        || node instanceof java.time.temporal.Temporal
        || visited.put(node, Boolean.TRUE) != null) {
      return;
    }
    if (node instanceof java.util.Collection<?> items) {
      for (var item : items) {
        collectRowActions(item, ids, visited, depth + 1);
      }
      return;
    }
    if (node instanceof Map<?, ?> map) {
      for (var value : map.values()) {
        collectRowActions(value, ids, visited, depth + 1);
      }
      return;
    }
    if (type.isArray()) {
      if (!type.getComponentType().isPrimitive()) {
        for (var item : (Object[]) node) {
          collectRowActions(item, ids, visited, depth + 1);
        }
      }
      return;
    }
    if (type.getName().startsWith("java.") || type.getName().startsWith("javax.")) {
      return;
    }
    // Mateu's own data records (ListingData, Page…) are walked whole; an APPLICATION object (a row,
    // an entity) only through the fields DECLARED to hold row actions — never into its other
    // fields: a JPA row's lazy associations were initialised on every search, recursively (an
    // N+1 per listing), and a lazy proxy was walked into its session (GA review java-core #4)
    var framework = type.getName().startsWith("io.mateu.uidl.");
    for (var field : ROW_ACTION_FIELDS.get(type)) {
      if (!framework && !holdsRowActions(field)) {
        continue;
      }
      try {
        if (!field.canAccess(node)) {
          field.setAccessible(true);
        }
        collectRowActions(field.get(node), ids, visited, depth + 1);
      } catch (ReflectiveOperationException | RuntimeException e) {
        // an inaccessible field (a module boundary): nothing to harvest there
      }
    }
  }

  /** The instance, non-primitive fields of a class and its superclasses, read once per class. */
  private static final ClassValue<java.util.List<java.lang.reflect.Field>> ROW_ACTION_FIELDS =
      new ClassValue<>() {
        @Override
        protected java.util.List<java.lang.reflect.Field> computeValue(Class<?> type) {
          var out = new java.util.ArrayList<java.lang.reflect.Field>();
          for (var c = type; c != null && c != Object.class; c = c.getSuperclass()) {
            for (var field : c.getDeclaredFields()) {
              if (!java.lang.reflect.Modifier.isStatic(field.getModifiers())
                  && !field.getType().isPrimitive()) {
                out.add(field);
              }
            }
          }
          return java.util.List.copyOf(out);
        }
      };

  /**
   * Whether a field of an application object is declared to hold row actions: a {@code
   * ColumnAction}, a {@code ColumnActionGroup}, an array of them, or a collection whose element
   * type is one.
   */
  static boolean holdsRowActions(java.lang.reflect.Field field) {
    var type = field.getType();
    if (isRowActionType(type) || (type.isArray() && isRowActionType(type.getComponentType()))) {
      return true;
    }
    if (java.util.Collection.class.isAssignableFrom(type)
        && field.getGenericType() instanceof java.lang.reflect.ParameterizedType parameterized
        && parameterized.getActualTypeArguments().length == 1
        && parameterized.getActualTypeArguments()[0] instanceof Class<?> element) {
      return isRowActionType(element);
    }
    return false;
  }

  private static boolean isRowActionType(Class<?> type) {
    return io.mateu.uidl.data.ColumnAction.class.isAssignableFrom(type)
        || io.mateu.uidl.data.ColumnActionGroup.class.isAssignableFrom(type);
  }

  /** Test hook: forget everything. */
  static void clear() {
    ISSUED.clear();
  }
}
