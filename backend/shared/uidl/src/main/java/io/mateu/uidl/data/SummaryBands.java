package io.mateu.uidl.data;

import io.mateu.uidl.Humanizer;
import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Summary;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Builds a listing's summary band ({@code @Summary}) from the row class: one line per distinct
 * value of {@code by}, one value per {@code @Aggregate} column (declaration order). The same rule
 * in every backend:
 *
 * <ul>
 *   <li>line label = the {@code by} value as text (null when {@code by} is blank: one line);
 *   <li>lines in the order of {@code CrudStore.summaries}' groups (case-insensitive by value);
 *   <li>value label = the column's label ({@code @Label}, else the field name humanized);
 *   <li>dataType = {@code integer} for a count, {@code money} for a money column, {@code integer}
 *       for an integral field, else {@code number}.
 * </ul>
 *
 * Since 3.0.23.
 */
@Internal
public final class SummaryBands {

  private SummaryBands() {}

  /** The {@code @Summary} of a row class, or null. */
  public static Summary declaredOn(Class<?> rowClass) {
    if (rowClass == null) return null;
    var summary = rowClass.getAnnotation(Summary.class);
    if (summary != null) return summary;
    for (var annotation : rowClass.getAnnotations()) {
      var meta = annotation.annotationType().getAnnotation(Summary.class);
      if (meta != null) return meta;
    }
    return null;
  }

  /** The {@code @Aggregate} columns of the row class, in declaration order. */
  public static Map<String, AggregateFunction> aggregatesOf(Class<?> rowClass) {
    var aggregates = new LinkedHashMap<String, AggregateFunction>();
    for (var field : fieldsOf(rowClass)) {
      var aggregate = field.getAnnotation(Aggregate.class);
      if (aggregate != null) aggregates.put(field.getName(), aggregate.value());
    }
    return aggregates;
  }

  /** The band from per-key summaries (as {@code CrudStore.summaries(…, by)} answers them). */
  public static ListingSummaryBand fromSummaries(
      Class<?> rowClass, String by, ListingSummaries summaries) {
    var aggregates = aggregatesOf(rowClass);
    var lines = new ArrayList<SummaryLine>();
    if (by == null || by.isBlank()) {
      lines.add(lineOf(rowClass, null, aggregates, summaries.totals()));
    } else {
      for (var group : summaries.groups()) {
        lines.add(lineOf(rowClass, group.value(), aggregates, group.aggregates()));
      }
    }
    return new ListingSummaryBand(lines);
  }

  /**
   * The band computed in memory over the given rows (a custom listing's page), with the same
   * semantics as {@code CrudStore.summaries}: sum/avg/min/max over the numeric values, count of the
   * non-null ones, groups ordered case-insensitively by value.
   */
  public static ListingSummaryBand fromRows(Class<?> rowClass, String by, List<?> rows) {
    var aggregates = aggregatesOf(rowClass);
    var totals = aggregateOver(rows, aggregates);
    var groups = new ArrayList<GroupSummary>();
    if (by != null && !by.isBlank()) {
      var order = new LinkedHashMap<String, List<Object>>();
      for (Object row : rows) {
        var key = String.valueOf(read(row, by));
        order.computeIfAbsent(key, k -> new ArrayList<>()).add(row);
      }
      // stable, case-insensitive order (CrudStore sorts the rows then groups them)
      var keys = new ArrayList<>(order.keySet());
      keys.sort(String.CASE_INSENSITIVE_ORDER);
      for (var key : keys) {
        var members = order.get(key);
        groups.add(new GroupSummary(key, members.size(), aggregateOver(members, aggregates)));
      }
    }
    return fromSummaries(rowClass, by, new ListingSummaries(totals, groups));
  }

  private static Map<String, Object> aggregateOver(
      List<?> rows, Map<String, AggregateFunction> aggregates) {
    var result = new LinkedHashMap<String, Object>();
    aggregates.forEach(
        (field, function) -> {
          var values = rows.stream().map(row -> read(row, field)).filter(v -> v != null).toList();
          if (function == AggregateFunction.count) {
            result.put(field, (long) values.size());
            return;
          }
          var numbers =
              values.stream()
                  .filter(value -> value instanceof Number)
                  .map(value -> ((Number) value).doubleValue())
                  .toList();
          if (numbers.isEmpty()) return;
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

  private static Object read(Object target, String name) {
    if (target == null) return null;
    if (target instanceof Map<?, ?> map) return map.get(name);
    Class<?> type = target.getClass();
    String capitalized = Character.toUpperCase(name.charAt(0)) + name.substring(1);
    for (String methodName : new String[] {name, "get" + capitalized, "is" + capitalized}) {
      try {
        var method = type.getMethod(methodName);
        method.setAccessible(true);
        return method.invoke(target);
      } catch (ReflectiveOperationException | RuntimeException ignored) {
        // next accessor shape
      }
    }
    for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
      try {
        var declaredField = c.getDeclaredField(name);
        declaredField.setAccessible(true);
        return declaredField.get(target);
      } catch (ReflectiveOperationException | RuntimeException ignored) {
        // walk up
      }
    }
    return null;
  }

  private static SummaryLine lineOf(
      Class<?> rowClass,
      String label,
      Map<String, AggregateFunction> aggregates,
      Map<String, Object> values) {
    var lineValues = new ArrayList<SummaryValue>();
    aggregates.forEach(
        (fieldName, function) -> {
          var field = fieldOf(rowClass, fieldName);
          lineValues.add(
              new SummaryValue(
                  labelOf(field, fieldName),
                  values != null ? values.get(fieldName) : null,
                  dataTypeOf(field, function),
                  null));
        });
    return new SummaryLine(label, lineValues);
  }

  static String labelOf(Field field, String name) {
    if (field != null) {
      var label = field.getAnnotation(Label.class);
      if (label != null && !label.value().isBlank()) return label.value();
    }
    return Humanizer.toUpperCaseFirst(name);
  }

  static String dataTypeOf(Field field, AggregateFunction function) {
    if (function == AggregateFunction.count) return "integer";
    if (field == null) return "number";
    var stereotype = field.getAnnotation(Stereotype.class);
    if ((stereotype != null && stereotype.value() == FieldStereotype.money)
        || "Amount".equals(field.getType().getSimpleName())) {
      return "money";
    }
    var type = field.getType();
    if (type == int.class
        || type == long.class
        || type == short.class
        || type == Integer.class
        || type == Long.class
        || type == Short.class
        || type == java.math.BigInteger.class) {
      return function == AggregateFunction.avg ? "number" : "integer";
    }
    return "number";
  }

  private static Field fieldOf(Class<?> type, String name) {
    for (var field : fieldsOf(type)) {
      if (field.getName().equals(name)) return field;
    }
    return null;
  }

  private static List<Field> fieldsOf(Class<?> type) {
    var fields = new ArrayList<Field>();
    for (Class<?> current = type;
        current != null && current != Object.class;
        current = current.getSuperclass()) {
      fields.addAll(List.of(current.getDeclaredFields()));
    }
    return fields;
  }
}
