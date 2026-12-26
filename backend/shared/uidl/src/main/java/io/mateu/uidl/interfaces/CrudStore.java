package io.mateu.uidl.interfaces;

import io.mateu.uidl.data.Direction;
import io.mateu.uidl.data.FilterCriterion;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.Sort;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The data-access port an {@code AutoCrud} uses to load, save, list and delete its entities — a
 * thin adapter over your persistence (a JPA repository, a Mongo collection, a Map, a remote API…).
 * Mateu materializes the listing, view and forms by itself; this only supplies the data. Implement
 * it inline or as a bean and return it from {@code AutoCrud.store()}. The core CRUD operations are
 * {@link #findById(String)}, {@link #save(T)}, {@link #findAll()} and {@link #deleteAllById(List)};
 * {@link #find(String, T, Pageable)} is the single search+filter+sort+paginate entry point that
 * fills the listing — it defaults to filtering {@code findAll()} in memory, so override it to push
 * the work to the database.
 *
 * <p>For the whole CRUD lifecycle with distinct view/editor/creation objects (when this data port
 * is not enough), extend {@code Crud} directly and implement its lifecycle methods ({@code view},
 * {@code edit}, {@code creationForm}, {@code search}, {@code save}, {@code saveNew}, {@code
 * deleteAllById}).
 *
 * @param <T> the entity type, which must be {@link Identifiable}
 */
public interface CrudStore<T extends Identifiable> {
  Optional<T> findById(String id);

  String save(T entity);

  List<T> findAll();

  void deleteAllById(List<String> selectedIds);

  /**
   * Searches, filters and paginates entities.
   *
   * <p>The returned {@link Page} already carries {@code totalElements}, so implementers backed by a
   * database are expected to run both the count and the page query here (no separate count method
   * is needed on the port).
   *
   * <p>The default implementation loads {@link #findAll()} and filters/sorts/paginates in memory:
   * rows are matched against {@code searchText} using {@link SearchableText#searchableText()} (or
   * {@code toString()} when the entity is not {@link SearchableText}) — word by word: every
   * whitespace-separated word must be contained, case-insensitively and in any order — then against
   * each basic field of {@code filters} whose value differs from a freshly-constructed instance of
   * the filters class — the difference-from-default check is what tells a filter the user actually
   * set apart from field initializers and primitive zeros/falses (the filters object is hydrated
   * from the component state, so untouched fields keep their defaults; the flip side is that
   * filtering BY a default value needs an overridden {@code find}). String filters match by
   * case-insensitive containment, everything else by equality. Then rows are ordered according to
   * {@link Pageable#sort()} (reading each sort field reflectively via
   * getter/record-accessor/field). Override to push the work to the database.
   *
   * @param searchText free-text query; {@code null}/empty matches everything
   * @param filters an entity-shaped object carrying field-level filter values (may be {@code null})
   * @param pageable page number, size and sort; {@code null} returns a single page with all rows
   */
  default Page<T> find(String searchText, T filters, Pageable pageable) {
    return find(searchText, filters, List.of(), pageable);
  }

  /**
   * Like {@link #find(String, T, Pageable)} plus the {@code criteria} the example object can't
   * express: date/number ranges and value lists (see {@link FilterCriterion}). The framework calls
   * this overload only when such criteria exist, so implementations that override the 3-arg {@code
   * find} keep working unchanged for plain searches; override this one too to push range/list
   * filtering to the database (the default applies everything in memory over {@link #findAll()}).
   */
  default Page<T> find(
      String searchText, T filters, List<FilterCriterion> criteria, Pageable pageable) {
    var restricted = new java.util.HashMap<Class<?>, RowRestrictions>();
    var all =
        findAll().stream()
            .filter(item -> matchesSearchText(item, searchText, restricted))
            .filter(matchesFilters(filters))
            .filter(item -> matchesCriteria(item, criteria))
            .collect(java.util.stream.Collectors.toCollection(ArrayList::new));
    var comparator = comparatorFor(pageable);
    if (comparator != null) {
      all.sort(comparator);
    }
    int pageSize = pageable != null && pageable.size() > 0 ? pageable.size() : all.size();
    int pageNumber = pageable != null ? pageable.page() : 0;
    int from = Math.min(pageNumber * pageSize, all.size());
    int to = Math.min(from + pageSize, all.size());
    return new Page<>("", pageSize, pageNumber, all.size(), all.subList(from, to));
  }

  /**
   * Aggregation companion of {@link #find}: computes the {@code @Aggregate} totals over the WHOLE
   * filtered result set (same search text, filters and criteria as the listing search — not just
   * the visible page) plus, when {@code groupByField} is set, one {@link
   * io.mateu.uidl.data.GroupSummary} per distinct value of that field (rows grouped after sorting
   * by it, so the group order matches the listing's). The default runs in memory over {@link
   * #findAll()} — same cost class as the default {@code find}; override it to run a single
   * aggregate query in the database instead.
   *
   * @param aggregates the columns to aggregate: field name → function
   * @param groupByField the {@code @GroupBy} field name, or null for totals only
   */
  default io.mateu.uidl.data.ListingSummaries summaries(
      String searchText,
      T filters,
      List<FilterCriterion> criteria,
      Map<String, io.mateu.uidl.data.AggregateFunction> aggregates,
      String groupByField) {
    var restricted = new java.util.HashMap<Class<?>, RowRestrictions>();
    var all =
        findAll().stream()
            .filter(item -> matchesSearchText(item, searchText, restricted))
            .filter(matchesFilters(filters))
            .filter(item -> matchesCriteria(item, criteria))
            .collect(java.util.stream.Collectors.toCollection(ArrayList::new));
    var totals = aggregateOver(all, aggregates);
    List<io.mateu.uidl.data.GroupSummary> groups = List.of();
    if (groupByField != null && !groupByField.isBlank()) {
      var byGroup = new java.util.LinkedHashMap<String, List<Object>>();
      all.stream()
          .sorted(
              Comparator.comparing(
                  item -> String.valueOf(readProperty(item, groupByField)),
                  String.CASE_INSENSITIVE_ORDER))
          .forEach(
              item ->
                  byGroup
                      .computeIfAbsent(
                          String.valueOf(readProperty(item, groupByField)),
                          key -> new ArrayList<>())
                      .add(item));
      groups =
          byGroup.entrySet().stream()
              .map(
                  entry ->
                      new io.mateu.uidl.data.GroupSummary(
                          entry.getKey(),
                          entry.getValue().size(),
                          aggregateOver(entry.getValue(), aggregates)))
              .toList();
    }
    return new io.mateu.uidl.data.ListingSummaries(totals, groups);
  }

  private static Map<String, Object> aggregateOver(
      List<? extends Object> rows, Map<String, io.mateu.uidl.data.AggregateFunction> aggregates) {
    if (aggregates == null || aggregates.isEmpty()) {
      return Map.of();
    }
    var result = new java.util.LinkedHashMap<String, Object>();
    aggregates.forEach(
        (field, function) -> {
          var values =
              rows.stream()
                  .map(row -> readProperty(row, field))
                  .filter(value -> value != null)
                  .toList();
          if (function == io.mateu.uidl.data.AggregateFunction.count) {
            result.put(field, (long) values.size());
            return;
          }
          var numbers =
              values.stream()
                  .filter(value -> value instanceof Number)
                  .map(value -> ((Number) value).doubleValue())
                  .toList();
          if (numbers.isEmpty()) {
            return;
          }
          switch (function) {
            case sum -> result.put(field, numbers.stream().mapToDouble(d -> d).sum());
            case avg -> result.put(field, numbers.stream().mapToDouble(d -> d).average().orElse(0));
            case min -> result.put(field, numbers.stream().mapToDouble(d -> d).min().orElse(0));
            case max -> result.put(field, numbers.stream().mapToDouble(d -> d).max().orElse(0));
            default -> {}
          }
        });
    return result;
  }

  /**
   * Word-based free-text match: the search text is split on whitespace and a row matches when its
   * searchable text ({@link SearchableText#searchableText()} or {@code toString()}) contains EVERY
   * word, case-insensitively and in any order — "13 producto" finds "Producto 13", while requiring
   * the literal whole phrase would not.
   */
  private static boolean matchesSearchText(
      Object item, String searchText, Map<Class<?>, RowRestrictions> known) {
    if (searchText == null || searchText.isBlank()) {
      return true;
    }
    var haystack =
        (item instanceof SearchableText searchable
                ? searchable.searchableText()
                // toString() is searched only when no field of the row is restricted: a generated
                // one (a record's, Lombok's) prints every field, the restricted ones included
                : textOf(item, known.computeIfAbsent(item.getClass(), CrudStore::restrictionsOf)))
            .toLowerCase();
    for (String word : searchText.trim().split("\\s+")) {
      if (!haystack.contains(word.toLowerCase())) {
        return false;
      }
    }
    return true;
  }

  /** What is only for some callers of a row's class: asked once per search. */
  private static RowRestrictions restrictionsOf(Class<?> type) {
    var files = io.mateu.uidl.reflection.RestrictedByFile.files();
    return new RowRestrictions(
        files.hiddenOf(type), hasRestrictedField(type) || files.restricts(type));
  }

  private static String textOf(Object item, RowRestrictions restricted) {
    return (restricted.any() ? "" : item.toString() + " ")
        + plainValuesOf(item, restricted.fields());
  }

  /**
   * The row's plain values (text, numbers, enums, dates) — what the listing SHOWS. Without them the
   * search box searched only {@code toString()} (usually the name), so typing a value the user
   * could see in another column ("Engineering" in a Department column) found nothing: the box did
   * not search what the screen showed (UX review W-V-SEARCH). A row that implements {@link
   * SearchableText} still decides for itself.
   */
  private static String plainValuesOf(Object item, java.util.Set<String> restricted) {
    var out = new StringBuilder();
    for (Class<?> c = item.getClass(); c != null && c != Object.class; c = c.getSuperclass()) {
      for (var f : c.getDeclaredFields()) {
        if (java.lang.reflect.Modifier.isStatic(f.getModifiers())
            || f.isSynthetic()
            || restricted.contains(f.getName())
            || isEyesOnly(f)) {
          continue;
        }
        var t = f.getType();
        if (!(t == String.class
            || t.isEnum()
            || Number.class.isAssignableFrom(t)
            || (t.isPrimitive() && t != boolean.class)
            || java.time.temporal.Temporal.class.isAssignableFrom(t))) {
          continue;
        }
        try {
          f.setAccessible(true);
          var v = f.get(item);
          if (v != null) {
            out.append(v).append(' ');
          }
        } catch (RuntimeException | IllegalAccessException e) {
          // not readable (module boundary): the row's toString() still applies
        }
      }
    }
    return out.toString();
  }

  /**
   * Whether a row class has a field restricted to some callers ({@code @EyesOnly}). Such a row's
   * {@code toString()} is not searched: nothing says it leaves the restricted values out, and the
   * generated ones — a record's, Lombok's {@code @Data}/{@code @Value}/{@code @ToString} — print
   * every field, which brought the restricted column back into the match the field walk keeps it
   * out of. The row is still found by every value it shows; one that must also be found by text of
   * its own implements {@link SearchableText}.
   */
  private static boolean hasRestrictedField(Class<?> type) {
    for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
      for (var f : c.getDeclaredFields()) {
        if (!java.lang.reflect.Modifier.isStatic(f.getModifiers()) && isEyesOnly(f)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Whether {@code field} is restricted to some callers ({@code @EyesOnly}, directly or through a
   * composed annotation; what a YAML file says of it counts the same, {@link
   * io.mateu.uidl.reflection.RestrictedByFile}). Its value is never searched by the default text
   * match: the store does not know the caller, and matching it let anyone test guesses against a
   * column they may not read — rows came back or not (GA round 2, J6). A row that must be found by
   * such a value for the callers allowed to see it implements {@link SearchableText}, or the store
   * overrides {@code find}.
   */
  private static boolean isEyesOnly(java.lang.reflect.Field field) {
    return carriesEyesOnly(field, new java.util.HashSet<>());
  }

  private static boolean carriesEyesOnly(
      java.lang.reflect.AnnotatedElement element, java.util.Set<Class<?>> seen) {
    if (element.isAnnotationPresent(io.mateu.uidl.annotations.EyesOnly.class)) {
      return true;
    }
    for (var annotation : element.getAnnotations()) {
      var type = annotation.annotationType();
      if (seen.add(type) && carriesEyesOnly(type, seen)) {
        return true;
      }
    }
    return false;
  }

  /**
   * In-memory evaluation of the range/list criteria: numbers compare numerically whatever their
   * exact type, everything else through {@link Comparable} (with a toString fallback); {@code in}
   * accepts a match on equality or on the string form, so enum constants and their names both work.
   * A null row value never matches a criterion.
   */
  private static boolean matchesCriteria(Object item, List<FilterCriterion> criteria) {
    if (criteria == null || criteria.isEmpty()) {
      return true;
    }
    for (FilterCriterion criterion : criteria) {
      if (criterion == null || criterion.values() == null || criterion.values().isEmpty()) {
        continue;
      }
      Object rowValue = readProperty(item, criterion.field());
      if (rowValue == null) {
        return false;
      }
      switch (criterion.operator()) {
        case between -> {
          if (compareValues(rowValue, criterion.values().get(0)) < 0
              || (criterion.values().size() > 1
                  && compareValues(rowValue, criterion.values().get(1)) > 0)) {
            return false;
          }
        }
        case gte -> {
          if (compareValues(rowValue, criterion.values().get(0)) < 0) {
            return false;
          }
        }
        case lte -> {
          if (compareValues(rowValue, criterion.values().get(0)) > 0) {
            return false;
          }
        }
        case in -> {
          var matched = false;
          for (Object candidate : criterion.values()) {
            if (sameValue(rowValue, candidate)
                || (candidate != null && rowValue.toString().equals(candidate.toString()))) {
              matched = true;
              break;
            }
          }
          if (!matched) {
            return false;
          }
        }
      }
    }
    return true;
  }

  /**
   * Row predicate for the field-level filters: a filter field counts as SET only when its value
   * differs from a freshly-constructed filters instance (untouched fields keep their initializers /
   * primitive defaults, since the filters object is hydrated from the component state). Only basic
   * values (strings, numbers, booleans, chars, enums) are matched — strings by case-insensitive
   * containment, the rest by equality. If the filters class has no reachable no-arg constructor the
   * baseline is null-only, so primitive defaults would count as set — acceptable for the in-memory
   * default; override find() for anything smarter.
   */
  private java.util.function.Predicate<T> matchesFilters(T filters) {
    if (filters == null) {
      return item -> true;
    }
    Object defaults = defaultsInstance(filters.getClass());
    List<java.lang.reflect.Field> active = new ArrayList<>();
    List<Object> values = new ArrayList<>();
    for (Class<?> c = filters.getClass(); c != null && c != Object.class; c = c.getSuperclass()) {
      for (var field : c.getDeclaredFields()) {
        if (field.isSynthetic() || java.lang.reflect.Modifier.isStatic(field.getModifiers())) {
          continue;
        }
        try {
          field.setAccessible(true);
          Object value = field.get(filters);
          if (value == null || !isBasicFilterValue(value)) {
            continue;
          }
          if (value instanceof String s && s.isBlank()) {
            continue;
          }
          if (defaults != null && sameValue(value, field.get(defaults))) {
            continue;
          }
          active.add(field);
          values.add(value);
        } catch (ReflectiveOperationException ignored) {
          // unreadable field: not filterable
        }
      }
    }
    if (active.isEmpty()) {
      return item -> true;
    }
    return item -> {
      for (int i = 0; i < active.size(); i++) {
        Object rowValue = readProperty(item, active.get(i).getName());
        Object filterValue = values.get(i);
        if (filterValue instanceof String s) {
          if (rowValue == null || !rowValue.toString().toLowerCase().contains(s.toLowerCase())) {
            return false;
          }
        } else if (!sameValue(rowValue, filterValue)) {
          return false;
        }
      }
      return true;
    };
  }

  /**
   * Baseline instance for the difference-from-default check: the no-arg constructor when there is
   * one, or — for records, which have none — the canonical constructor fed with null/zero/false, so
   * primitive components left untouched by the state hydration don't count as user-set filters.
   * Returns {@code null} when neither works (then only null means "unset").
   */
  private static Object defaultsInstance(Class<?> type) {
    try {
      if (type.isRecord()) {
        var components = type.getRecordComponents();
        var argTypes = new Class<?>[components.length];
        var args = new Object[components.length];
        for (int i = 0; i < components.length; i++) {
          argTypes[i] = components[i].getType();
          args[i] = primitiveDefault(argTypes[i]);
        }
        var canonical = type.getDeclaredConstructor(argTypes);
        canonical.setAccessible(true);
        return canonical.newInstance(args);
      }
      var constructor = type.getDeclaredConstructor();
      constructor.setAccessible(true);
      return constructor.newInstance();
    } catch (ReflectiveOperationException | RuntimeException ignored) {
      return null;
    }
  }

  private static Object primitiveDefault(Class<?> type) {
    if (!type.isPrimitive()) {
      return null;
    }
    if (type == boolean.class) return false;
    if (type == char.class) return '\0';
    if (type == byte.class) return (byte) 0;
    if (type == short.class) return (short) 0;
    if (type == int.class) return 0;
    if (type == long.class) return 0L;
    if (type == float.class) return 0f;
    return 0d;
  }

  private static boolean isBasicFilterValue(Object value) {
    return value instanceof String
        || value instanceof Number
        || value instanceof Boolean
        || value instanceof Character
        || value.getClass().isEnum();
  }

  /** Builds a {@link Comparator} honouring {@link Pageable#sort()}, or {@code null} if no sort. */
  private static Comparator<Object> comparatorFor(Pageable pageable) {
    if (pageable == null || pageable.sort() == null) {
      return null;
    }
    Comparator<Object> comparator = null;
    for (Sort sort : pageable.sort()) {
      if (sort == null || sort.field() == null || sort.field().isBlank()) {
        continue;
      }
      String field = sort.field();
      Comparator<Object> next =
          (a, b) -> compareValues(readProperty(a, field), readProperty(b, field));
      if (sort.direction() == Direction.descending) {
        next = next.reversed();
      }
      comparator = (comparator == null) ? next : comparator.thenComparing(next);
    }
    return comparator;
  }

  /**
   * Natural-order comparison of two property values; {@code null}s sort last, numbers numerically
   * whatever their exact type (an Integer row value must compare correctly against a Double coming
   * from the wire), non-Comparables by {@code toString()}.
   */
  @SuppressWarnings({"unchecked", "rawtypes"})
  private static int compareValues(Object a, Object b) {
    if (a == null && b == null) {
      return 0;
    }
    if (a == null) {
      return 1;
    }
    if (b == null) {
      return -1;
    }
    if (a instanceof Number numberA && b instanceof Number numberB) {
      return compareNumbers(numberA, numberB);
    }
    if (a instanceof Comparable && a.getClass().isInstance(b)) {
      return ((Comparable) a).compareTo(b);
    }
    return a.toString().compareTo(b.toString());
  }

  /** Equality as ranges and sorting see it: numbers by value, whatever their type or scale. */
  private static boolean sameValue(Object a, Object b) {
    if (a instanceof Number numberA && b instanceof Number numberB) {
      return compareNumbers(numberA, numberB) == 0;
    }
    return java.util.Objects.equals(a, b);
  }

  /** Exact comparison; only NaN and the infinities, which have no decimal form, go as doubles. */
  private static int compareNumbers(Number a, Number b) {
    if (!Double.isFinite(a.doubleValue()) || !Double.isFinite(b.doubleValue())) {
      // a BigDecimal too big for a double reads as infinite here, yet is still below infinity
      if (a instanceof java.math.BigDecimal x && b instanceof java.math.BigDecimal y) {
        return x.compareTo(y);
      }
      return Double.compare(a.doubleValue(), b.doubleValue());
    }
    return decimal(a).compareTo(decimal(b));
  }

  private static java.math.BigDecimal decimal(Number number) {
    if (number instanceof java.math.BigDecimal decimal) {
      return decimal;
    }
    if (number instanceof java.math.BigInteger integer) {
      return new java.math.BigDecimal(integer);
    }
    if (number instanceof Double || number instanceof Float) {
      // a whole one is exactly what it holds; a fraction is what it reads as (0.1, not 0.1000…055)
      double value = number.doubleValue();
      return value == Math.rint(value)
          ? new java.math.BigDecimal(value)
          : new java.math.BigDecimal(number.toString());
    }
    return java.math.BigDecimal.valueOf(number.longValue());
  }

  /**
   * The value of the PROPERTY {@code name} of a row: a field of its class (read through its
   * accessor — {@code name()}, {@code getName()}, {@code isName()} — when it has one), or the
   * property of a bean getter with no field behind it ({@code amountWithTax} for {@code
   * getAmountWithTax()}). Null for anything else.
   *
   * <p>The name can come from the client (the field a search sorts by), so it is never taken as a
   * METHOD name: that ran any public no-arg method of the row class on every row ({@code sort:
   * archive}), and let {@code getSalary} or {@code Salary} name a column the listing guard had
   * refused under its own name, {@code salary}.
   */
  private static Object readProperty(Object target, String name) {
    if (target == null || name == null || name.isEmpty()) {
      return null;
    }
    Class<?> type = target.getClass();
    var field = instanceField(type, name);
    String capitalized = Character.toUpperCase(name.charAt(0)) + name.substring(1);
    String[] accessors;
    if (field != null) {
      accessors = new String[] {name, "get" + capitalized, "is" + capitalized};
    } else {
      var decapitalized = java.beans.Introspector.decapitalize(name);
      if (!decapitalized.equals(name) && instanceField(type, decapitalized) != null) {
        return null; // another spelling of a field: the field's own name is its only name
      }
      accessors = new String[] {"get" + capitalized, "is" + capitalized};
    }
    for (String methodName : accessors) {
      try {
        var method = type.getMethod(methodName);
        if (java.lang.reflect.Modifier.isStatic(method.getModifiers())
            || method.getReturnType() == void.class) {
          continue;
        }
        method.setAccessible(true);
        return method.invoke(target);
      } catch (ReflectiveOperationException | RuntimeException ignored) {
        // try the next accessor shape
      }
    }
    if (field != null) {
      try {
        field.setAccessible(true);
        return field.get(target);
      } catch (ReflectiveOperationException | RuntimeException ignored) {
        // not readable (module boundary)
      }
    }
    return null;
  }

  /** The instance field called {@code name} that {@code type} declares or inherits, or null. */
  private static java.lang.reflect.Field instanceField(Class<?> type, String name) {
    for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
      try {
        var declared = c.getDeclaredField(name);
        if (!java.lang.reflect.Modifier.isStatic(declared.getModifiers())) {
          return declared;
        }
      } catch (NoSuchFieldException ignored) {
        // walk up the hierarchy
      }
    }
    return null;
  }
}

/** The fields of a row that are only for some callers, and whether something in it is. */
record RowRestrictions(java.util.Set<String> fields, boolean any) {}
