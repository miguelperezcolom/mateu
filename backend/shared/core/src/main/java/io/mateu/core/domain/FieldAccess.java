package io.mateu.core.domain;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.reflection.read.AllFieldsProvider;
import io.mateu.uidl.annotations.Audience;
import io.mateu.uidl.annotations.DisabledUnless;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * THE one place that decides what a caller may READ and WRITE of a field — {@code @EyesOnly},
 * {@code @ReadOnlyUnless}, {@code @DisabledUnless} (and, for what is drawn, {@code @Audience}) —
 * and the walks that apply it to state-shaped maps, top level and NESTED alike.
 *
 * <p>Every path uses it: the form (FormFieldFilter), the listing columns and rows, the state sent
 * to the client (ComponentState, State/Data fragments), the state taken from the client (the
 * instance factory, before a setter, a constructor or a builder sees it) and the CRUD saves
 * (ClientWritableFields). Before it, each path asked its own question, and three of them forgot
 * one: listing rows ignored {@code @EyesOnly}, nested forms were not checked one level down, and
 * records skipped the setter-only check (GA review S2, S3, java-core #3).
 *
 * <p>The shape of a class (which fields are guarded, which hold nested application objects) is read
 * once per class; per request only the guarded fields are authorized.
 */
public final class FieldAccess {

  private FieldAccess() {}

  // ── the predicates ─────────────────────────────────────────────────────────────────────────

  /** Whether the caller may READ the field's value ({@code @EyesOnly}). */
  public static boolean mayRead(Field field, HttpRequest httpRequest) {
    var eyesOnly = MetaAnnotations.find(field, EyesOnly.class);
    return (eyesOnly == null
            || (httpRequest != null && Authorizer.isAuthorized(eyesOnly, httpRequest)))
        && !keptByItsFile(field.getDeclaringClass(), httpRequest, false).contains(field.getName());
  }

  /**
   * What the layout file a class names ({@code @UISpec}) keeps the caller from reading (or, with
   * {@code write}, from changing) of it: said of its fields as an annotation on them says it,
   * whatever holds the object (a page, a record being saved, a row, a step, another object).
   */
  private static Collection<String> keptByItsFile(
      Class<?> type, HttpRequest httpRequest, boolean write) {
    if (httpRequest == null || !namesAFile(type)) {
      return List.of(); // without a request nothing is drawn for anybody
    }
    var file = io.mateu.core.application.runaction.YamlUidlLoader.specOf(type, httpRequest);
    if (file == null) {
      return List.of();
    }
    if (!write) {
      return file.hiddenFields();
    }
    var out = new java.util.HashSet<>(file.lockedFields());
    out.addAll(file.hiddenFields());
    return out;
  }

  private static boolean namesAFile(Class<?> type) {
    return MetaAnnotations.isPresent(type, io.mateu.uidl.annotations.UISpec.class);
  }

  /** Whether the layout file of the field's class keeps the caller from changing it. */
  public static boolean isLockedByItsFile(Field field, HttpRequest httpRequest) {
    return keptByItsFile(field.getDeclaringClass(), httpRequest, true).contains(field.getName());
  }

  /**
   * Whether the field is DRAWN for the caller: they may read it and it belongs to the current
   * audience's projection ({@code @Audience}, a UX aid, not security).
   */
  public static boolean isShown(Field field, HttpRequest httpRequest) {
    return mayRead(field, httpRequest)
        && AudienceGate.visible(MetaAnnotations.find(field, Audience.class), httpRequest);
  }

  /**
   * Whether the CLIENT may write the field: it is view state (not static, not a dependency the
   * container injected), the caller may read it and neither {@code @ReadOnlyUnless} nor {@code
   * DisabledUnless} locks it for them.
   */
  public static boolean mayWrite(Field field, HttpRequest httpRequest) {
    if (Modifier.isStatic(field.getModifiers())
        || io.mateu.core.application.security.WireTypes.isInjected(field)) {
      return false;
    }
    if (!mayRead(field, httpRequest)) {
      return false;
    }
    var readOnlyUnless = MetaAnnotations.find(field, ReadOnlyUnless.class);
    if (readOnlyUnless != null && !Authorizer.isAuthorized(readOnlyUnless, httpRequest)) {
      return false;
    }
    var disabledUnless = MetaAnnotations.find(field, DisabledUnless.class);
    return (disabledUnless == null || Authorizer.isAuthorized(disabledUnless, httpRequest))
        && !isLockedByItsFile(field, httpRequest);
  }

  // ── the server scope ───────────────────────────────────────────────────────────────────────

  private static final ThreadLocal<int[]> SERVER_SCOPE = ThreadLocal.withInitial(() -> new int[1]);

  /**
   * Runs {@code work} building instances from a map the SERVER assembled (a CRUD save lays the
   * client-writable fields over the stored record): there the protected fields carry the stored
   * values, and dropping them as if the client had sent them would erase them.
   */
  public static <T> T asServer(Supplier<T> work) {
    var depth = SERVER_SCOPE.get();
    depth[0]++;
    try {
      return work.get();
    } finally {
      depth[0]--;
    }
  }

  /** Whether the current thread is building from a server-assembled map ({@link #asServer}). */
  public static boolean inServerScope() {
    return SERVER_SCOPE.get()[0] > 0;
  }

  // ── the walks ──────────────────────────────────────────────────────────────────────────────

  /** One field of a shape: guarded by an access annotation, or holding application objects. */
  private record Slot(
      Field field, boolean guarded, Class<?> nested, boolean many, boolean keyed, boolean dynamic) {
    /** Whether the field's value is looked into: a declared nested type, or a runtime one. */
    boolean holdsObjects() {
      return nested != null || dynamic;
    }
  }

  private record Shape(Map<String, Slot> slots, boolean guardedAnywhere) {
    static final Shape NONE = new Shape(Map.of(), false);
  }

  private static final ClassValue<Shape> SHAPES =
      new ClassValue<>() {
        @Override
        protected Shape computeValue(Class<?> type) {
          return shapeOf(type);
        }
      };

  private static Shape shapeOf(Class<?> type) {
    if (!isApplicationType(type)) {
      return Shape.NONE;
    }
    var slots = new LinkedHashMap<String, Slot>();
    var guardedAnywhere = false;
    for (var field : AllFieldsProvider.getAllFields(type)) {
      var guarded =
          Modifier.isStatic(field.getModifiers())
              || io.mateu.core.application.security.WireTypes.isInjected(field)
              || MetaAnnotations.isPresent(field, EyesOnly.class)
              || MetaAnnotations.isPresent(field, ReadOnlyUnless.class)
              || MetaAnnotations.isPresent(field, DisabledUnless.class)
              || namesAFile(field.getDeclaringClass());
      Class<?> nested = null;
      var many = false;
      var keyed = false;
      if (!Modifier.isStatic(field.getModifiers())) {
        if (Collection.class.isAssignableFrom(field.getType())) {
          var element = elementType(field);
          if (element != null && isApplicationType(element)) {
            nested = element;
            many = true;
          }
        } else if (field.getType().isArray()) {
          // an array of application objects travels as a list of maps (GA round 2, J5)
          var element = field.getType().getComponentType();
          if (isApplicationType(element)) {
            nested = element;
            many = true;
          }
        } else if (Map.class.isAssignableFrom(field.getType())) {
          // a map's VALUES are the application objects (Map<String, Pay>), each a nested map
          var value = typeArgument(field, 1, 2);
          if (value != null && isApplicationType(value)) {
            nested = value;
            keyed = true;
          }
        } else if (java.util.Optional.class.equals(field.getType())) {
          // an Optional<Pay> travels as Pay's own map (or nothing)
          var content = typeArgument(field, 0, 1);
          if (content != null && isApplicationType(content)) {
            nested = content;
          }
        } else if (isApplicationType(field.getType())) {
          nested = field.getType();
        }
      }
      // a field whose DECLARED type cannot say what it holds (Object, Map<String, List<Pay>>,
      // List<List<Pay>>, a wildcard, an application interface) is looked into by the RUNTIME
      // value: by the declared type alone its objects' @EyesOnly fields travelled (GA round 2, J5
      // residual on rc.1)
      var dynamic =
          nested == null
              && !Modifier.isStatic(field.getModifiers())
              && !io.mateu.core.infra.reflection.read.HolderFieldChecker.isNonDataHolder(field)
              && mayHoldObjects(field.getGenericType(), 0);
      if (guarded || nested != null || dynamic) {
        slots.put(field.getName(), new Slot(field, guarded, nested, many, keyed, dynamic));
        guardedAnywhere = true;
      }
    }
    return slots.isEmpty() ? Shape.NONE : new Shape(Map.copyOf(slots), guardedAnywhere);
  }

  /**
   * Whether a value of the declared {@code type} may hold application objects that the declared
   * type does not name: {@code Object}, an application interface, a container (collection, map,
   * array, Optional) of those or of containers, a raw container, a wildcard or a type variable.
   */
  private static boolean mayHoldObjects(java.lang.reflect.Type type, int depth) {
    if (depth > 4) {
      return true;
    }
    if (type instanceof Class<?> c) {
      if (c == Object.class) {
        return true;
      }
      if (c.isArray()) {
        var component = c.getComponentType();
        return isApplicationType(component) || mayHoldObjects(component, depth + 1);
      }
      if (Collection.class.isAssignableFrom(c)
          || Map.class.isAssignableFrom(c)
          || java.util.Optional.class.equals(c)) {
        return c.getTypeParameters().length > 0; // raw: the elements are unknown
      }
      return c.isInterface() && isApplicationName(c.getName());
    }
    if (type instanceof ParameterizedType parameterized
        && parameterized.getRawType() instanceof Class<?> raw) {
      if (!Collection.class.isAssignableFrom(raw)
          && !Map.class.isAssignableFrom(raw)
          && !java.util.Optional.class.equals(raw)) {
        return false;
      }
      for (var argument : parameterized.getActualTypeArguments()) {
        if ((argument instanceof Class<?> c && isApplicationType(c))
            || mayHoldObjects(argument, depth + 1)) {
          return true;
        }
      }
      return false;
    }
    // a wildcard, a type variable or a generic array
    return true;
  }

  /** The {@code index}-th of the field's {@code arity} type arguments, when it is a plain class. */
  private static Class<?> typeArgument(Field field, int index, int arity) {
    if (field.getGenericType() instanceof ParameterizedType parameterized
        && parameterized.getActualTypeArguments().length == arity
        && parameterized.getActualTypeArguments()[index] instanceof Class<?> argument) {
      return argument;
    }
    return null;
  }

  private static Class<?> elementType(Field field) {
    if (field.getGenericType() instanceof ParameterizedType parameterized
        && parameterized.getActualTypeArguments().length == 1
        && parameterized.getActualTypeArguments()[0] instanceof Class<?> element) {
      return element;
    }
    return null;
  }

  /** An object of the application's own (a form, a row, an entity), worth looking into. */
  public static boolean isApplicationType(Class<?> type) {
    if (type == null
        || type.isPrimitive()
        || type.isEnum()
        || type.isArray()
        || type.isInterface()
        || BasicTypeChecker.isBasic(type)
        || Map.class.isAssignableFrom(type)
        || Collection.class.isAssignableFrom(type)) {
      return false;
    }
    return isApplicationName(type.getName());
  }

  private static boolean isApplicationName(String name) {
    return !name.startsWith("java.")
        && !name.startsWith("javax.")
        && !name.startsWith("jakarta.")
        && !name.startsWith("com.fasterxml.")
        && !name.startsWith("io.mateu.uidl.")
        && !name.startsWith("io.mateu.dtos.")
        && !name.startsWith("reactor.");
  }

  private static final int MAX_DEPTH = 8;

  /**
   * {@code state} (a state-shaped map of a {@code type} instance) without the values the caller may
   * not READ, at any depth: nested objects and lists of them, and the flattened {@code a-b} keys of
   * an inline nested form. The same map when nothing is removed.
   */
  public static Map<String, Object> readable(
      Class<?> type, Map<String, Object> state, HttpRequest httpRequest) {
    return walk(type, null, state, httpRequest, false, 0);
  }

  /**
   * As {@link #readable(Class, Map, HttpRequest)} for the state of {@code source}, walked by the
   * RUNTIME class of each nested value: a {@code Derived} held in a {@code Base} field (or list, or
   * map) is filtered by {@code Derived}'s own rules — by the declared type alone its {@code
   * EyesOnly} fields travelled (GA round 2, J5).
   */
  public static Map<String, Object> readable(
      Object source, Map<String, Object> state, HttpRequest httpRequest) {
    if (source == null) {
      return state;
    }
    return walk(source.getClass(), source, state, httpRequest, false, 0);
  }

  /**
   * {@code state} as sent by the client, without the values it may not WRITE (see {@link
   * #mayWrite}), at any depth. The same map when nothing is removed.
   */
  public static Map<String, Object> writable(
      Class<?> type, Map<String, Object> state, HttpRequest httpRequest) {
    return walk(type, null, withoutDottedKeys(state), httpRequest, true, 0);
  }

  /**
   * {@code state} without its DOTTED keys ({@code pay.salary}). The client never sends one — a
   * nested form travels as a nested map or as flattened {@code pay-salary} keys — but the
   * reflective writer follows a dot through the parent's getter, so such a key reached the leaf
   * past every rule of its parent ({@code @EyesOnly}/{@code @ReadOnlyUnless} on {@code pay}) and
   * past any bean a view exposes through a getter (GA round 2, J2/J3). The same map when there is
   * none.
   */
  public static Map<String, Object> withoutDottedKeys(Map<String, Object> state) {
    if (state == null || state.isEmpty()) {
      return state;
    }
    Map<String, Object> out = null;
    for (var key : state.keySet()) {
      if (key != null && key.indexOf('.') >= 0) {
        if (out == null) {
          out = new LinkedHashMap<>(state);
        }
        out.remove(key);
      }
    }
    return out == null ? state : out;
  }

  /** The names of {@code type}'s own fields the caller may not READ. */
  public static List<String> unreadable(Class<?> type, HttpRequest httpRequest) {
    var shape = SHAPES.get(type);
    // and what hides for this request alone: its page's layout, or where its page took them from
    var out = new ArrayList<>(ComponentState.hiddenOf(type, httpRequest));
    if (!shape.guardedAnywhere()) {
      return out;
    }
    for (var slot : shape.slots().values()) {
      if (slot.guarded()
          && !mayRead(slot.field(), httpRequest)
          && !out.contains(slot.field().getName())) {
        out.add(slot.field().getName());
      }
    }
    return out;
  }

  /** Whether {@code type} (or something nested in it) carries an access annotation. */
  public static boolean isGuarded(Class<?> type) {
    return type != null && SHAPES.get(type).guardedAnywhere();
  }

  private static final ClassValue<Boolean> RESTRICTS_READING =
      new ClassValue<>() {
        @Override
        protected Boolean computeValue(Class<?> type) {
          return restrictsReading(type, new java.util.HashSet<>());
        }
      };

  /**
   * Whether reading an instance of {@code type} can depend on the caller: it (or an object nested
   * in it, at any depth) has an {@code @EyesOnly} field. Narrower than {@link #isGuarded}, which
   * also counts any field holding an application object — a plain nested object needs no narrowing
   * and is serialised as it is.
   */
  public static boolean restrictsReading(Class<?> type) {
    return type != null && RESTRICTS_READING.get(type);
  }

  private static boolean restrictsReading(Class<?> type, java.util.Set<Class<?>> visited) {
    if (!visited.add(type)) {
      return false; // a cycle (customer → orders → customer): already being looked at
    }
    for (var slot : SHAPES.get(type).slots().values()) {
      if (MetaAnnotations.isPresent(slot.field(), EyesOnly.class)
          || namesAFile(slot.field().getDeclaringClass())) {
        return true;
      }
      if (slot.nested() != null && restrictsReading(slot.nested(), visited)) {
        return true;
      }
      if (slot.dynamic()) {
        return true; // what it holds is only known at run time
      }
    }
    return false;
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> walk(
      Class<?> type,
      Object source,
      Map<String, Object> state,
      HttpRequest rq,
      boolean write,
      int depth) {
    if (type == null || state == null || state.isEmpty() || depth > MAX_DEPTH) {
      return state;
    }
    var shape = SHAPES.get(type);
    if (!shape.guardedAnywhere()) {
      return state;
    }
    Map<String, Object> out = null;
    for (var entry : state.entrySet()) {
      var key = entry.getKey();
      if (key == null) {
        continue;
      }
      var dash = key.indexOf('-');
      var name = dash > 0 ? key.substring(0, dash) : key;
      var slot = shape.slots().get(name);
      if (slot == null) {
        continue;
      }
      Object replacement = entry.getValue();
      var drop = slot.guarded() && !allowed(slot.field(), rq, write);
      var held = slot.holdsObjects() ? valueIn(slot.field(), source) : null;
      if (!drop && dash > 0 && slot.holdsObjects()) {
        // a flattened key: pay-salary is pay's salary, record-pay is the record's pay (whose own
        // value is a nested map), anything-secretNote is the secretNote of what anything holds
        var rest = key.substring(dash + 1);
        if (held != null) {
          var leaf = leafOf(unwrapped(held), rest, rq, write, depth + 1);
          drop = leaf == REFUSED;
          if (!drop && leaf != null) {
            replacement = narrowedByValue(leaf, entry.getValue(), rq, write, depth + 1);
          }
        } else if (slot.nested() != null && !slot.many() && !slot.keyed()) {
          drop = !allowedPath(slot.nested(), rest, rq, write, depth + 1);
          var leafType = drop ? null : leafTypeOf(slot.nested(), rest, depth + 1);
          if (leafType != null && entry.getValue() instanceof Map<?, ?> nestedMap) {
            replacement =
                walk(leafType, null, (Map<String, Object>) nestedMap, rq, write, depth + 1);
          }
        }
      } else if (!drop && dash < 0 && slot.dynamic()) {
        replacement = narrowedByValue(held, entry.getValue(), rq, write, depth);
      } else if (!drop && slot.nested() != null && dash < 0) {
        replacement = nestedValue(slot, held, entry.getValue(), rq, write, depth);
      }
      if (drop || replacement != entry.getValue()) {
        if (out == null) {
          out = new LinkedHashMap<>(state);
        }
        if (drop) {
          out.remove(key);
        } else {
          out.put(key, replacement);
        }
      }
    }
    // a file also names what is inside a section of the class: pay-salary
    for (var id : keptByItsFile(type, rq, write)) {
      if (id.indexOf('-') > 0) {
        out = out == null ? new LinkedHashMap<>(state) : out;
        ComponentState.withoutHidden(out, id);
      }
    }
    return out == null ? state : out;
  }

  @SuppressWarnings("unchecked")
  private static Object nestedValue(
      Slot slot, Object held, Object value, HttpRequest rq, boolean write, int depth) {
    if (slot.keyed() && value instanceof Map<?, ?> map) {
      Map<Object, Object> copy = null;
      for (var entry : map.entrySet()) {
        if (entry.getValue() instanceof Map<?, ?> item) {
          var element = held instanceof Map<?, ?> heldMap ? heldMap.get(entry.getKey()) : null;
          var narrowed =
              walk(
                  runtimeType(slot.nested(), element),
                  element,
                  (Map<String, Object>) item,
                  rq,
                  write,
                  depth + 1);
          if (narrowed != item) {
            if (copy == null) {
              copy = new LinkedHashMap<>(map);
            }
            copy.put(entry.getKey(), narrowed);
          }
        }
      }
      return copy == null ? value : copy;
    }
    if (!slot.many() && value instanceof Map<?, ?> map) {
      var element = held instanceof java.util.Optional<?> optional ? optional.orElse(null) : held;
      return walk(
          runtimeType(slot.nested(), element),
          element,
          (Map<String, Object>) map,
          rq,
          write,
          depth + 1);
    }
    if (slot.many() && value instanceof List<?> list) {
      List<Object> copy = null;
      for (int i = 0; i < list.size(); i++) {
        var item = list.get(i);
        if (item instanceof Map<?, ?> map) {
          var element = elementAt(held, i);
          var narrowed =
              walk(
                  runtimeType(slot.nested(), element),
                  element,
                  (Map<String, Object>) map,
                  rq,
                  write,
                  depth + 1);
          if (narrowed != item) {
            if (copy == null) {
              copy = new ArrayList<>(list);
            }
            copy.set(i, narrowed);
          }
        }
      }
      return copy == null ? value : copy;
    }
    return value;
  }

  /** Marks a flattened path the caller may not read or write. */
  private static final Object REFUSED = new Object();

  private static Object unwrapped(Object held) {
    return held instanceof java.util.Optional<?> optional ? optional.orElse(null) : held;
  }

  /**
   * The object a flattened {@code path} ({@code pay}, {@code pay-salary}) names inside {@code
   * held}, by RUNTIME class: {@link #REFUSED} when a field on the way is one the caller may not
   * read (or write), null when the path leaves the objects (a plain value) or names nothing.
   */
  private static Object leafOf(Object held, String path, HttpRequest rq, boolean write, int depth) {
    if (held == null || depth > MAX_DEPTH || !isApplicationType(held.getClass())) {
      return null;
    }
    var dash = path.indexOf('-');
    var name = dash > 0 ? path.substring(0, dash) : path;
    var slot = SHAPES.get(held.getClass()).slots().get(name);
    if (slot == null) {
      return null;
    }
    if (slot.guarded() && !allowed(slot.field(), rq, write)) {
      return REFUSED;
    }
    if (!slot.holdsObjects()) {
      return null;
    }
    var value = unwrapped(valueIn(slot.field(), held));
    return dash < 0 ? value : leafOf(value, path.substring(dash + 1), rq, write, depth + 1);
  }

  /** The declared nested type a flattened {@code path} names inside {@code type}, or null. */
  private static Class<?> leafTypeOf(Class<?> type, String path, int depth) {
    if (depth > MAX_DEPTH) {
      return null;
    }
    var dash = path.indexOf('-');
    var name = dash > 0 ? path.substring(0, dash) : path;
    var slot = SHAPES.get(type).slots().get(name);
    if (slot == null || slot.nested() == null || slot.many() || slot.keyed()) {
      return null;
    }
    return dash < 0
        ? slot.nested()
        : leafTypeOf(slot.nested(), path.substring(dash + 1), depth + 1);
  }

  /**
   * {@code value} (the state-shaped form of {@code held}) narrowed by what {@code held} REALLY
   * holds, at any depth: an application object's map by its runtime class, a map's values and a
   * list's (or array's, or set's) items by their own runtime values, so lists of lists, maps of
   * lists and {@code Object} fields are filtered like a plain nested object (GA round 2, J5).
   */
  @SuppressWarnings("unchecked")
  private static Object narrowedByValue(
      Object held, Object value, HttpRequest rq, boolean write, int depth) {
    held = unwrapped(held);
    if (held == null || value == null || depth > MAX_DEPTH) {
      return value;
    }
    if (value instanceof Map<?, ?> map) {
      if (held instanceof Map<?, ?> heldMap) {
        Map<Object, Object> copy = null;
        for (var entry : map.entrySet()) {
          var element = elementOf(heldMap, entry.getKey());
          var narrowed = narrowedByValue(element, entry.getValue(), rq, write, depth + 1);
          if (narrowed != entry.getValue()) {
            if (copy == null) {
              copy = new LinkedHashMap<>(map);
            }
            copy.put(entry.getKey(), narrowed);
          }
        }
        return copy == null ? value : copy;
      }
      if (isApplicationType(held.getClass())) {
        return walk(held.getClass(), held, (Map<String, Object>) map, rq, write, depth + 1);
      }
      return value;
    }
    if (value instanceof List<?> list
        && (held instanceof Collection<?> || held.getClass().isArray())) {
      List<Object> copy = null;
      for (int i = 0; i < list.size(); i++) {
        var item = list.get(i);
        var narrowed = narrowedByValue(elementAt(held, i), item, rq, write, depth + 1);
        if (narrowed != item) {
          if (copy == null) {
            copy = new ArrayList<>(list);
          }
          copy.set(i, narrowed);
        }
      }
      return copy == null ? value : copy;
    }
    return value;
  }

  /** The value {@code map} holds under {@code key}, also when the state spells the key as text. */
  private static Object elementOf(Map<?, ?> map, Object key) {
    var element = map.get(key);
    if (element != null || key == null) {
      return element;
    }
    var text = String.valueOf(key);
    for (var entry : map.entrySet()) {
      if (entry.getKey() != null && String.valueOf(entry.getKey()).equals(text)) {
        return entry.getValue();
      }
    }
    return null;
  }

  /** {@code declared}, or the runtime class of {@code value} when it is a subclass of it. */
  private static Class<?> runtimeType(Class<?> declared, Object value) {
    if (value == null || value.getClass() == declared || !declared.isInstance(value)) {
      return declared;
    }
    return isApplicationType(value.getClass()) ? value.getClass() : declared;
  }

  /** The value of {@code field} in {@code source}, or null when there is no source or it fails. */
  private static Object valueIn(Field field, Object source) {
    if (source == null || !field.getDeclaringClass().isInstance(source)) {
      return null;
    }
    try {
      field.setAccessible(true);
      return field.get(source);
    } catch (ReflectiveOperationException | RuntimeException e) {
      return null;
    }
  }

  /** The {@code index}-th element of a list or array, or null. */
  private static Object elementAt(Object held, int index) {
    if (held instanceof List<?> list) {
      return index < list.size() ? list.get(index) : null;
    }
    if (held instanceof Collection<?> collection) {
      return collection.stream().skip(index).findFirst().orElse(null);
    }
    if (held != null && held.getClass().isArray()) {
      return index < java.lang.reflect.Array.getLength(held)
          ? java.lang.reflect.Array.get(held, index)
          : null;
    }
    return null;
  }

  private static boolean allowedPath(
      Class<?> type, String path, HttpRequest rq, boolean write, int depth) {
    if (depth > MAX_DEPTH) {
      return true;
    }
    var dash = path.indexOf('-');
    var name = dash > 0 ? path.substring(0, dash) : path;
    var slot = SHAPES.get(type).slots().get(name);
    if (slot == null) {
      return true;
    }
    if (slot.guarded() && !allowed(slot.field(), rq, write)) {
      return false;
    }
    return dash < 0
        || slot.nested() == null
        || allowedPath(slot.nested(), path.substring(dash + 1), rq, write, depth + 1);
  }

  private static boolean allowed(Field field, HttpRequest rq, boolean write) {
    return write ? mayWrite(field, rq) : mayRead(field, rq);
  }
}
