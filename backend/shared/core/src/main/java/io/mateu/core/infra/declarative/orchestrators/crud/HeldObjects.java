package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.lang.reflect.WildcardType;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * The objects a record being saved holds, as posted, with what the caller may not write inside them
 * taken from the stored record: an object's from the one in its place, a map's by its key, and a
 * list's from the row each one is.
 *
 * <p>A row is told by its id. Without one the user may write: an unchanged row is the one stored
 * that says the same; then {@code _rowNumber} says which it was, while no stored row is missing and
 * no unchanged one contradicts it (who draws a list again numbers it again); then the only one left
 * at its place, or any of them when they all protect the same. Otherwise the save is refused: a
 * guess would put one row's protected value into another. Only for rows with something protected
 * from the caller.
 */
@lombok.extern.slf4j.Slf4j
public final class HeldObjects {

  private static final int MAX_DEPTH = 8;

  private final HttpRequest httpRequest;

  /** What the user calls the list being looked at. */
  private String label;

  private HeldObjects(HttpRequest httpRequest) {
    this.httpRequest = httpRequest;
  }

  /** A stored value: as its state says it, and the object itself (null when it is not at hand). */
  private record Stored(Object said, Object object) {
    static final Stored NONE = new Stored(null, null);
  }

  /**
   * {@code posted} for {@code field} of {@code holder}, whose stored value is {@code said} in the
   * holder's state.
   */
  static Object of(
      Field field,
      Object posted,
      Object said,
      Object holder,
      boolean creation,
      HttpRequest httpRequest) {
    var objects = new HeldObjects(httpRequest);
    objects.creation = creation;
    // with nothing stored to compare with, whoever has it does this (an offline edit)
    objects.fixes = (holder != null || creation) && !isChosen(field);
    objects.label =
        io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.getLabel(
            field, holder, httpRequest);
    return objects.value(
        field.getGenericType(), posted, new Stored(said, FieldAccess.valueIn(field, holder)), 0);
  }

  /**
   * As {@link #of} for a page, or a step of one, that is made anew on each request: {@code posted}
   * for a {@code field} of it, laid over what its class puts there. Nothing says that it is still
   * the same object, so one with another id is not, and of a list only the rows that are surely the
   * same keep what is theirs: none is refused. {@code posted} itself when there is nothing to keep.
   */
  public static Object ofPage(Field field, Object posted, Object page, HttpRequest httpRequest) {
    return ofPage(field.getGenericType(), posted, FieldAccess.valueIn(field, page), httpRequest);
  }

  /** As the one above, for what is {@code held} there. */
  public static Object ofPage(Type type, Object posted, Object held, HttpRequest httpRequest) {
    if (held == null || !(posted instanceof Map<?, ?> || posted instanceof List<?>)) {
      return posted;
    }
    var objects = new HeldObjects(httpRequest);
    objects.surely = true;
    var stored = new Stored(saidOf(held), held);
    return objects.protects(type, stored) ? objects.value(type, posted, stored, 0) : posted;
  }

  private static Object saidOf(Object held) {
    if (held instanceof Optional<?> optional) {
      return saidOf(optional.orElse(null));
    }
    if (held instanceof java.util.Collection<?> all) {
      return all.stream().map(HeldObjects::saidOf).collect(ArrayList::new, List::add, List::addAll);
    }
    if (held instanceof Map<?, ?> map) {
      var out = new LinkedHashMap<Object, Object>(map);
      out.replaceAll((key, value) -> saidOf(value));
      return out;
    }
    return held != null && FieldAccess.isApplicationType(held.getClass()) && !(held instanceof Enum)
        ? io.mateu.core.infra.declarative.FormViewModel.toMap(held)
        : held;
  }

  /** Whether only what is surely the same object keeps what is its own (see {@link #ofPage}). */
  private boolean surely;

  private boolean isAnother(Class<?> declared, Map<?, ?> posted, Stored stored) {
    var id = declared == null ? null : ClientWritableFields.declaredIdOf(declared);
    return id != null
        && posted.get(id) != null
        && stored.said() instanceof Map<?, ?> said
        && !posted.get(id).toString().equals(String.valueOf(said.get(id)));
  }

  @SuppressWarnings("unchecked")
  private Object value(Type type, Object posted, Stored stored, int depth) {
    var raw = rawOf(type);
    if (raw == null || depth > MAX_DEPTH) {
      return posted;
    }
    if (posted instanceof Map<?, ?> map) {
      if (Map.class.isAssignableFrom(raw)) {
        var out = new LinkedHashMap<Object, Object>(map);
        out.replaceAll(
            (key, value) -> value(argumentOf(type, 1), value, underKey(stored, key), depth + 1));
        return out;
      }
      var object =
          stored.object() instanceof Optional<?> optional
              ? new Stored(stored.said(), optional.orElse(null))
              : stored;
      var declared = Optional.class.equals(raw) ? rawOf(argumentOf(type, 0)) : raw;
      if (surely && isAnother(declared, map, object)) {
        object = Stored.NONE;
      }
      return asItWas(
          declared, object(declared, (Map<String, Object>) map, object, List.of(), depth), object);
    }
    if (posted instanceof List<?> list) {
      var element = raw.isArray() ? raw.getComponentType() : argumentOf(type, 0);
      return list(element, list, rowsOf(stored), depth);
    }
    return posted;
  }

  private List<Object> list(Type element, List<?> posted, List<Stored> stored, int depth) {
    var type = rawOf(element);
    var out = new ArrayList<Object>(posted.size());
    if (!FieldAccess.isApplicationType(type)) {
      // a list of lists has nothing to tell an inner one by but its place
      if (!stored.isEmpty()
          && posted.size() != stored.size()
          && !surely
          && stored.stream().anyMatch(one -> protects(element, one))) {
        throw untold();
      }
      for (int i = 0; i < posted.size(); i++) {
        out.add(
            value(
                element,
                posted.get(i),
                i < stored.size() ? stored.get(i) : Stored.NONE,
                depth + 1));
      }
      return out;
    }
    // one of a class that extends the declared one: the form does not say which, nor what is its
    // own
    var mixed = stored.stream().anyMatch(one -> classOf(type, one) != type);
    var fixed = fixes && fixesSome(type);
    if (!mixed && !fixed && !isGuarded(type, stored)) {
      out.addAll(posted);
      return out;
    }
    var rows = new Rows(type, posted, stored);
    var of =
        surely
            ? toldOfPage(type, posted, stored)
            : mixed || protectsFrom(type, stored) || rows.idOf() != null
                ? rows.told()
                : fixed ? rows.toldOfFixed() : inOrder(posted, stored);
    for (int i = 0; i < posted.size(); i++) {
      out.add(
          posted.get(i) instanceof Map<?, ?> row
              ? asItWas(
                  type,
                  object(type, asRow(row), of[i] == null ? Stored.NONE : of[i], stored, depth + 1),
                  of[i])
              : posted.get(i));
    }
    return out;
  }

  /**
   * {@code posted} as an object of {@code type}: what the caller may not write of it, by its class
   * or by the one of the object {@code stored}, as stored, else left to the class. {@code others}:
   * the stored ones of its list, for one that is new.
   */
  private Map<String, Object> object(
      Class<?> declared,
      Map<String, Object> posted,
      Stored stored,
      List<Stored> others,
      int depth) {
    var type = classOf(declared, stored);
    if (!FieldAccess.isApplicationType(type)) {
      return posted;
    }
    var all = stored == Stored.NONE ? others : List.of(stored);
    if (stored.object() == null && !isGuarded(type, all) && !(fixes && fixesSome(type))) {
      return posted;
    }
    var said = stored.said() instanceof Map<?, ?> map ? map : null;
    var out = new LinkedHashMap<>(FieldAccess.writable(type, posted, httpRequest));
    for (var field : fieldsOf(type)) {
      var name = field.getName();
      if (!mayWrite(type, all, field) || isFixed(type, field, stored.object() != null)) {
        if (said != null && (said.containsKey(name) || isStoredEmpty(field, stored.object()))) {
          out.put(name, said.get(name));
        } else {
          out.remove(name);
        }
        out.keySet().removeIf(key -> key.startsWith(name + "-"));
      } else if (posted.get(name) != null) {
        var before = fixes;
        fixes = before && !isChosen(field);
        out.put(
            name,
            value(
                field.getGenericType(),
                posted.get(name),
                new Stored(
                    said == null ? null : said.get(name),
                    FieldAccess.valueIn(field, stored.object())),
                depth + 1));
        fixes = before;
      } else if (!posted.containsKey(name) && isStoredEmpty(field, stored.object())) {
        out.put(name, null);
      }
    }
    return out;
  }

  /**
   * The class a stored object is of, which may extend the {@code declared} one: not the one a
   * container or a persistence library made of it.
   */
  private static Class<?> classOf(Class<?> declared, Stored stored) {
    return stored == null ? declared : classOf(declared, stored.object());
  }

  static Class<?> classOf(Class<?> declared, Object stored) {
    if (declared == null || !declared.isInstance(stored)) {
      return declared;
    }
    var type = io.mateu.core.domain.MadeClasses.real(stored.getClass());
    return declared.isAssignableFrom(type) ? type : declared;
  }

  /**
   * {@code state} as it is, or made an object of the class the stored one is of: the field declares
   * only the class above it, and what is its own would be lost.
   */
  private Object asItWas(Class<?> declared, Map<String, Object> state, Stored stored) {
    var type = classOf(declared, stored);
    if (type == null || type == declared) {
      return state;
    }
    var all = new LinkedHashMap<String, Object>();
    if (stored.said() instanceof Map<?, ?> said) {
      said.forEach((name, value) -> all.put(String.valueOf(name), value));
    }
    all.putAll(state);
    return FieldAccess.asServer(
        () -> io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(type, all, httpRequest));
  }

  /**
   * Whether the stored object has nothing in the field: its state does not say so, and what is made
   * of it would have the class's default instead.
   */
  static boolean isStoredEmpty(Field field, Object stored) {
    return stored != null
        && field.getDeclaringClass().isInstance(stored)
        && !field.getType().isPrimitive()
        && FieldAccess.valueIn(field, stored) == null;
  }

  // ── what the form gives nobody to edit ─────────────────────────────────────────────────────

  /** Whether it is a record's save, and what is fixed for everybody is not the client's to say. */
  private boolean fixes;

  /** Whether the record is a new one: so is what it has. */
  private boolean creation;

  /** An object chosen among others is another one, and comes whole. */
  private static boolean isChosen(Field field) {
    return MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Lookup.class);
  }

  /**
   * Whether the form lets nobody edit {@code field} of an object of the record, or of a row of it:
   * the rule of the record's own fields ({@link ClientWritableFields}). {@code stored}: it is one
   * the record has already.
   */
  private boolean isFixed(Class<?> type, Field field, boolean stored) {
    if (!fixes
        || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Version.class)
        || OptimisticLock.isStoreManaged(field)) {
      return false;
    }
    if (isFixedAlways(type, field)) {
      return true;
    }
    return stored && !creation
        ? MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.HiddenInEditor.class)
            || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.GeneratedValue.class)
            || MetaAnnotations.isPresent(
                field, io.mateu.uidl.annotations.EditableOnlyWhenCreating.class)
        : MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.HiddenInCreate.class);
  }

  private static boolean isFixedAlways(Class<?> type, Field field) {
    return MetaAnnotations.isPresent(type, io.mateu.uidl.annotations.ReadOnly.class)
        || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.ReadOnly.class)
        || ClientWritableFields.unconditionallyHidden(field)
        || ClientWritableFields.neverTravels(field)
        // no form asks for it, and with another's the store would write over that one
        || io.mateu.core.domain.out.componentmapper.TechnicalId.isGeneratedByTheDatabase(field);
  }

  private static boolean fixesSome(Class<?> type) {
    return type != null && FIXES.get(type);
  }

  private static final ClassValue<Boolean> FIXES =
      new ClassValue<>() {
        @Override
        protected Boolean computeValue(Class<?> type) {
          return fixesSome(type, new HashSet<>());
        }
      };

  private static boolean fixesSome(Type type, Set<Class<?>> seen) {
    if (type instanceof java.lang.reflect.ParameterizedType of) {
      return java.util.Arrays.stream(of.getActualTypeArguments())
          .anyMatch(one -> fixesSome(one, seen));
    }
    if (type instanceof Class<?> array && array.isArray()) {
      return fixesSome(array.getComponentType(), seen);
    }
    return type instanceof Class<?> c
        && FieldAccess.isApplicationType(c)
        && seen.add(c)
        && fieldsOf(c).stream()
            .anyMatch(
                field ->
                    isFixedAlways(c, field)
                        || java.util.stream.Stream.of(
                                io.mateu.uidl.annotations.HiddenInEditor.class,
                                io.mateu.uidl.annotations.HiddenInCreate.class,
                                io.mateu.uidl.annotations.GeneratedValue.class,
                                io.mateu.uidl.annotations.EditableOnlyWhenCreating.class)
                            .anyMatch(one -> MetaAnnotations.isPresent(field, one))
                        || fixesSome(field.getGenericType(), seen));
  }

  // ── what is protected ──────────────────────────────────────────────────────────────────────

  private boolean isGuarded(Class<?> type, List<Stored> stored) {
    return FieldAccess.isGuarded(type, httpRequest)
        || stored.stream()
            .anyMatch(
                one ->
                    one.object() != null
                        && FieldAccess.isGuarded(one.object().getClass(), httpRequest));
  }

  /** Whether it matters which row is which: some of what they say is not the caller's to say. */
  private boolean protectsFrom(Class<?> type, List<Stored> stored) {
    return FieldAccess.protectsFrom(type, httpRequest)
        || stored.stream()
            .map(Stored::object)
            .filter(Objects::nonNull)
            .map(Object::getClass)
            .distinct()
            .anyMatch(one -> FieldAccess.protectsFrom(one, httpRequest));
  }

  private static Stored[] inOrder(List<?> posted, List<Stored> stored) {
    var out = new Stored[posted.size()];
    if (posted.size() != stored.size()) {
      return out; // nothing of them is kept from the caller, and nothing says which is which
    }
    for (int i = 0; i < out.length && i < stored.size(); i++) {
      out[i] = stored.get(i);
    }
    return out;
  }

  private boolean mayWrite(Class<?> type, List<Stored> stored, Field field) {
    return FieldAccess.mayWrite(type, field, httpRequest)
        && stored.stream()
            .allMatch(
                one ->
                    one.object() == null || FieldAccess.mayWrite(one.object(), field, httpRequest));
  }

  private boolean mayRead(Class<?> type, Stored stored, Field field) {
    return FieldAccess.mayRead(type, field, httpRequest)
        && (stored.object() == null || FieldAccess.mayRead(stored.object(), field, httpRequest));
  }

  private boolean protects(Type type, Stored stored) {
    return !isNothing(protectedOf(type, stored, 0));
  }

  private static boolean isNothing(Object kept) {
    return kept == null
        || (kept instanceof Map<?, ?> map && map.values().stream().allMatch(HeldObjects::isNothing))
        || (kept instanceof List<?> list && list.stream().allMatch(HeldObjects::isNothing));
  }

  /** What the caller may not write of a stored value, at any depth, and nothing else. */
  private Object protectedOf(Type type, Stored stored, int depth) {
    var raw = rawOf(type);
    if (raw == null || stored.said() == null || depth > MAX_DEPTH) {
      return null;
    }
    if (stored.said() instanceof List<?>) {
      var element = raw.isArray() ? raw.getComponentType() : argumentOf(type, 0);
      return rowsOf(stored).stream().map(one -> protectedOf(element, one, depth + 1)).toList();
    }
    if (!(stored.said() instanceof Map<?, ?> said)) {
      return null;
    }
    var out = new TreeMap<String, Object>();
    if (Map.class.isAssignableFrom(raw)) {
      said.keySet()
          .forEach(
              key ->
                  out.put(
                      String.valueOf(key),
                      protectedOf(argumentOf(type, 1), underKey(stored, key), depth + 1)));
      return out;
    }
    if (Optional.class.equals(raw)) {
      raw = rawOf(argumentOf(type, 0));
    }
    var declared = raw;
    raw = classOf(raw, stored);
    if (!FieldAccess.isApplicationType(raw)) {
      return null;
    }
    if (raw != declared) {
      out.put("", List.of(raw.getName()));
    }
    for (var field : fieldsOf(raw)) {
      var name = field.getName();
      if (!field.getDeclaringClass().isAssignableFrom(declared)
          || !mayWrite(raw, List.of(stored), field)) {
        // said even when it is null: that is a value too
        out.put(name, List.of(Optional.ofNullable(said.get(name))));
        continue;
      }
      var inside =
          protectedOf(
              field.getGenericType(),
              new Stored(said.get(name), FieldAccess.valueIn(field, stored.object())),
              depth + 1);
      if (!isNothing(inside)) {
        out.put(name, inside);
      }
    }
    return out;
  }

  private UserFacingException untold() {
    return new UserFacingException(
        "The rows of "
            + label
            + " can't be told apart. Reload the page and change them one at a time.");
  }

  private static final Set<String> UNTOLD = java.util.concurrent.ConcurrentHashMap.newKeySet();

  /**
   * Which row each one is, in a page that has only the list it was made with: its own code may have
   * changed it since, so one that cannot be told is no reason to refuse what the page is asked.
   */
  private Stored[] toldOfPage(Class<?> type, List<?> posted, List<Stored> stored) {
    try {
      return new Rows(type, posted, stored).told();
    } catch (UserFacingException untold) {
      if (UNTOLD.add(type.getName())) {
        log.warn(
            "A list of {} in a page says no id, and its rows can't be told apart: what the user may"
                + " not change of the ones they changed is what the class says. Give the rows a"
                + " visible id.",
            type.getSimpleName());
      }
      var rows = new Rows(type, posted, stored);
      rows.unchanged(Map.of());
      return rows.told;
    }
  }

  // ── which row is which ─────────────────────────────────────────────────────────────────────

  private final class Rows {

    private final Class<?> type;
    private final List<?> posted;
    private final List<Stored> stored;
    private final Stored[] told;

    /** The posted ones not told yet, and the stored ones that are nobody's, by position. */
    private final TreeSet<Integer> pending = new TreeSet<>();

    private final TreeSet<Integer> free = new TreeSet<>();

    Rows(Class<?> type, List<?> posted, List<Stored> stored) {
      this.type = type;
      this.posted = posted;
      this.stored = stored;
      this.told = new Stored[posted.size()];
      for (int i = 0; i < posted.size(); i++) {
        if (posted.get(i) instanceof Map<?, ?>) {
          pending.add(i);
        }
      }
      for (int i = 0; i < stored.size(); i++) {
        free.add(i);
      }
    }

    private void tell(int row, int of) {
      told[row] = stored.get(of);
      pending.remove(row);
      free.remove(of);
    }

    private Map<?, ?> row(int i) {
      return (Map<?, ?>) posted.get(i);
    }

    /** The stored row each posted one is, or null for a new one. */
    Stored[] told() {
      var id = idOf();
      if (id != null) {
        byId(id);
        return told;
      }
      var numbers = numbers();
      var twins = unchanged(numbers);
      var count = count(numbers);
      twins(twins, numbers, count);
      rest(numbers, count);
      return told;
    }

    /**
     * As {@link #told}, when all that is kept is what nobody edits: none is refused. The ones that
     * say the same; then the ones that say the same of what is kept, which came with them; then the
     * ones their number tells, or their place among as many. The others are new.
     */
    Stored[] toldOfFixed() {
      unchanged(Map.of())
          .forEach(
              (row, same) ->
                  same.stream().filter(free::contains).findFirst().ifPresent(at -> tell(row, at)));
      var kept = visible().stream().filter(field -> isFixed(type, field, true)).toList();
      var numbers = new LinkedHashMap<Integer, Integer>();
      for (var i : List.copyOf(pending)) {
        var number = row(i).get("_rowNumber");
        if (number != null && !isNumber(number)) {
          pending.remove(i); // added by the user
          continue;
        }
        var said = kept.stream().filter(field -> row(i).containsKey(field.getName())).toList();
        if (!said.isEmpty()) {
          var says = saying(said, row(i), Stored.NONE);
          var at =
              free.stream()
                  .filter(one -> says.equals(saying(said, stored.get(one).said(), stored.get(one))))
                  .findFirst();
          if (at.isPresent()) {
            tell(i, at.get());
            continue;
          }
        }
        if (number != null) {
          var place = new java.math.BigDecimal(number.toString().trim());
          if (place.signum() >= 0
              && place.compareTo(java.math.BigDecimal.valueOf(stored.size())) < 0
              && place.stripTrailingZeros().scale() <= 0) {
            numbers.put(i, place.intValue());
          }
        }
      }
      // numbered again after one was taken away, a number is another row's: it tells among as many
      if (posted.size() >= stored.size()
          && new HashSet<>(numbers.values()).size() == numbers.size()) {
        numbers.forEach(
            (row, at) -> {
              if (free.contains(at)) {
                tell(row, at);
              }
            });
      }
      if (posted.size() == stored.size()) {
        for (var i : List.copyOf(pending)) {
          if (free.contains(i)) {
            tell(i, i);
          }
        }
      }
      return told;
    }

    private Field idOf() {
      var id = ClientWritableFields.declaredIdOf(type);
      return id == null
          ? null
          : fieldsOf(type).stream()
              .filter(field -> field.getName().equals(id))
              .filter(
                  field ->
                      mayWrite(type, stored, field)
                          && stored.stream().allMatch(one -> mayRead(type, one, field)))
              .findFirst()
              .orElse(null);
    }

    private void byId(Field id) {
      var places = new LinkedHashMap<String, Integer>();
      for (int i = 0; i < stored.size(); i++) {
        if (stored.get(i).said() instanceof Map<?, ?> one && one.get(id.getName()) != null) {
          places.putIfAbsent(one.get(id.getName()).toString(), i);
        }
      }
      for (var i : List.copyOf(pending)) {
        var said = row(i).get(id.getName());
        var at = said == null ? null : places.remove(said.toString());
        if (at != null) {
          tell(i, at);
        }
      }
    }

    /** The number each posted row says it had. One added by the user has none: it is new. */
    private Map<Integer, Integer> numbers() {
      var out = new LinkedHashMap<Integer, Integer>();
      var seen = new HashSet<Integer>();
      for (var i : List.copyOf(pending)) {
        var said = row(i).get("_rowNumber");
        if (said == null) {
          continue;
        }
        java.math.BigDecimal number;
        try {
          number = new java.math.BigDecimal(said.toString().trim());
        } catch (NumberFormatException notANumber) {
          pending.remove(i);
          continue;
        }
        int whole;
        try {
          whole = number.intValueExact();
        } catch (ArithmeticException fractional) {
          throw untold();
        }
        if (whole < 0 || !seen.add(whole)) {
          throw untold();
        }
        out.put(i, whole);
      }
      return out;
    }

    /**
     * Tells the rows that say the same as exactly one stored; answers the ones that say the same as
     * several, with those.
     */
    private Map<Integer, Set<Integer>> unchanged(Map<Integer, Integer> numbers) {
      var twins = new LinkedHashMap<Integer, Set<Integer>>();
      // by what they say, and not each one against each other: a request may bring many
      var names = visible();
      var alike = new java.util.HashMap<String, Map<List<Object>, Set<Integer>>>();
      for (var i : List.copyOf(pending)) {
        var carried = names.stream().filter(field -> row(i).containsKey(field.getName())).toList();
        if (carried.isEmpty()) {
          continue;
        }
        var key = String.join(",", carried.stream().map(Field::getName).toList());
        if (!alike.containsKey(key) && alike.size() >= MAX_KINDS) {
          continue; // rows of one list carry the same fields: these go on as changed
        }
        var same =
            alike
                .computeIfAbsent(
                    key,
                    k -> {
                      var by = new java.util.HashMap<List<Object>, Set<Integer>>();
                      for (int s = 0; s < stored.size(); s++) {
                        by.computeIfAbsent(
                                saying(carried, stored.get(s).said(), stored.get(s)),
                                said -> new LinkedHashSet<>())
                            .add(s);
                      }
                      return by;
                    })
                .getOrDefault(saying(carried, row(i), Stored.NONE), Set.of());
        if (same.size() == 1) {
          var at = same.iterator().next();
          if (free.contains(at)) {
            tell(i, at);
            if (numbers.containsKey(i) && !numbers.get(i).equals(at)) {
              contradicted = true;
            }
          }
        } else if (!same.isEmpty()) {
          twins.put(i, same);
        }
      }
      return twins;
    }

    private boolean contradicted;

    private List<Field> visible() {
      return fieldsOf(type).stream()
          .filter(field -> stored.stream().allMatch(one -> mayRead(type, one, field)))
          .filter(field -> FieldAccess.mayRead(type, field, httpRequest))
          .toList();
    }

    private List<Object> saying(List<Field> fields, Object said, Stored of) {
      return fields.stream()
          .map(
              field ->
                  Optional.ofNullable(
                      seen(
                          field.getGenericType(),
                          said instanceof Map<?, ?> row ? row.get(field.getName()) : null,
                          FieldAccess.valueIn(field, of.object()),
                          0)))
          .map(Object.class::cast)
          .toList();
    }

    private boolean count(Map<Integer, Integer> numbers) {
      return !contradicted
          && numbers.size() == stored.size()
          && numbers.values().stream().allMatch(number -> number < stored.size());
    }

    private void twins(
        Map<Integer, Set<Integer>> twins, Map<Integer, Integer> numbers, boolean count) {
      if (count) {
        return; // the number says which of them each one is
      }
      var groups = new LinkedHashMap<Set<Integer>, List<Integer>>();
      twins.forEach((row, same) -> groups.computeIfAbsent(same, k -> new ArrayList<>()).add(row));
      groups.forEach(
          (same, rows) -> {
            if (rows.size() != same.size() && !protectTheSame(same)) {
              throw untold();
            }
            var places = same.iterator();
            for (var row : rows) {
              if (places.hasNext()) {
                tell(row, places.next());
              }
            }
          });
    }

    private void rest(Map<Integer, Integer> numbers, boolean count) {
      if (pending.isEmpty() || free.isEmpty()) {
        return; // all the others are new
      }
      if (count) {
        for (var i : List.copyOf(pending)) {
          var at = numbers.get(i);
          if (at == null) {
            continue; // new
          }
          if (!free.contains(at)) {
            throw untold();
          }
          tell(i, at);
        }
        return;
      }
      if (pending.size() == 1
          && free.size() == 1
          && pending.first().equals(free.first())
          && posted.size() - added() == stored.size()) {
        tell(pending.first(), free.first());
        return;
      }
      // one that is not at the place of any left may be new, and a new one has the class's values
      if (protectTheSame(free) && (pending.containsAll(free) || protectsAsANewOne(free.first()))) {
        // each takes the one at its place, and the rest of them in order
        for (var i : List.copyOf(pending)) {
          if (free.contains(i)) {
            tell(i, i);
          }
        }
        for (var i : List.copyOf(pending)) {
          if (!free.isEmpty()) {
            tell(i, free.first());
          }
        }
        return;
      }
      throw untold();
    }

    /** The rows the user added: the ones that are named and not numbered. */
    private long added() {
      return posted.stream()
          .filter(
              one ->
                  one instanceof Map<?, ?> row
                      && row.get("_rowNumber") != null
                      && !isNumber(row.get("_rowNumber")))
          .count();
    }

    private boolean protectTheSame(Set<Integer> places) {
      return places.stream()
              .map(at -> Optional.ofNullable(protectedOf(type, stored.get(at), 0)))
              .distinct()
              .count()
          <= 1;
    }

    private boolean protectsAsANewOne(int at) {
      try {
        var made =
            io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(type, Map.of(), httpRequest);
        var said = io.mateu.core.infra.declarative.FormViewModel.toMap(made);
        return Objects.equals(
            protectedOf(type, stored.get(at), 0), protectedOf(type, new Stored(said, made), 0));
      } catch (RuntimeException unknown) {
        return false;
      }
    }
  }

  private static final int MAX_KINDS = 32;

  private static boolean isNumber(Object said) {
    try {
      new java.math.BigDecimal(said.toString().trim());
      return true;
    } catch (NumberFormatException e) {
      return false;
    }
  }

  /** A value as the caller sees it, to be compared: a number or a date may travel as a text. */
  private Object seen(Type type, Object said, Object object, int depth) {
    if (said == null || depth > MAX_DEPTH) {
      return null;
    }
    var raw = rawOf(type);
    if (said instanceof Collection<?> list) {
      var element = raw != null && raw.isArray() ? raw.getComponentType() : argumentOf(type, 0);
      var rows = rowsOf(new Stored(List.copyOf(nullsAsNone(list)), object));
      return rows.stream()
          .map(one -> Optional.ofNullable(seen(element, one.said(), one.object(), depth + 1)))
          .toList();
    }
    if (said instanceof Map<?, ?> map) {
      var of = Optional.class.equals(raw) ? rawOf(argumentOf(type, 0)) : raw;
      var held = object instanceof Optional<?> optional ? optional.orElse(null) : object;
      var out = new TreeMap<String, Object>();
      if (!FieldAccess.isApplicationType(of)) {
        map.forEach(
            (key, value) ->
                out.put(
                    String.valueOf(key),
                    Optional.ofNullable(
                        seen(
                            argumentOf(type, 1),
                            value,
                            underKey(new Stored(map, held), key).object(),
                            depth + 1))));
        return out;
      }
      for (var field : fieldsOf(of)) {
        var value = map.get(field.getName());
        if (value != null
            && FieldAccess.mayRead(of, field, httpRequest)
            && (held == null || FieldAccess.mayRead(held, field, httpRequest))) {
          out.put(
              field.getName(),
              Optional.ofNullable(
                  seen(
                      field.getGenericType(), value, FieldAccess.valueIn(field, held), depth + 1)));
        }
      }
      return out;
    }
    return said instanceof Number number
        ? new java.math.BigDecimal(number.toString()).stripTrailingZeros().toPlainString()
        : said.toString();
  }

  private static List<Object> nullsAsNone(Collection<?> list) {
    return list.stream().map(one -> one == null ? (Object) "" : one).toList();
  }

  // ── shapes ─────────────────────────────────────────────────────────────────────────────────

  @SuppressWarnings("unchecked")
  private static Map<String, Object> asRow(Map<?, ?> row) {
    return (Map<String, Object>) row;
  }

  private static List<Field> fieldsOf(Class<?> type) {
    return getAllFields(type).stream()
        .filter(field -> !Modifier.isStatic(field.getModifiers()))
        .filter(field -> !MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Menu.class))
        .toList();
  }

  private static List<Stored> rowsOf(Stored stored) {
    if (!(stored.said() instanceof List<?> said)) {
      return List.of();
    }
    var objects =
        stored.object() instanceof Collection<?> collection
            ? new ArrayList<Object>(collection)
            : stored.object() instanceof Object[] array ? java.util.Arrays.asList(array) : null;
    var known = objects != null && objects.size() == said.size();
    var out = new ArrayList<Stored>(said.size());
    for (int i = 0; i < said.size(); i++) {
      out.add(new Stored(said.get(i), known ? objects.get(i) : null));
    }
    return out;
  }

  private static Stored underKey(Stored stored, Object key) {
    if (!(stored.said() instanceof Map<?, ?> said) || !said.containsKey(key)) {
      return Stored.NONE;
    }
    Object object = null;
    if (stored.object() instanceof Map<?, ?> held) {
      for (var entry : held.entrySet()) {
        if (String.valueOf(entry.getKey()).equals(String.valueOf(key))) {
          object = entry.getValue();
        }
      }
    }
    return new Stored(said.get(key), object);
  }

  private static Class<?> rawOf(Type type) {
    if (type instanceof ParameterizedType parameterized) {
      return rawOf(parameterized.getRawType());
    }
    if (type instanceof WildcardType wildcard) {
      return rawOf(wildcard.getUpperBounds()[0]);
    }
    return type instanceof Class<?> c ? c : null;
  }

  private static Type argumentOf(Type type, int index) {
    return type instanceof ParameterizedType parameterized
            && parameterized.getActualTypeArguments().length > index
        ? parameterized.getActualTypeArguments()[index]
        : null;
  }
}
