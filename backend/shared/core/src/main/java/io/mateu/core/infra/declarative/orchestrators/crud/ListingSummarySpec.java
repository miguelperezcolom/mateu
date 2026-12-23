package io.mateu.core.infra.declarative.orchestrators.crud;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.GroupBy;
import io.mateu.uidl.data.AggregateFunction;
import io.mateu.uidl.data.Direction;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.Sort;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What a row class asks to be summarized: the {@code @Aggregate} columns (field → function) and the
 * {@code @GroupBy} column, read reflectively once per request. When a group column exists it is
 * prepended to the search sort so rows of the same group stay contiguous in the listing (the user's
 * own sort still applies within each group).
 */
public record ListingSummarySpec(Map<String, AggregateFunction> aggregates, String groupBy) {

  /**
   * {@link #of(Class)} for THIS caller: without the aggregates of the columns they may not read
   * ({@code @EyesOnly}), and not grouped by one — a total or a group key is the column's data as
   * much as its cells are, and the search narrowed to one row made the total that row's value.
   */
  public static ListingSummarySpec of(
      Class<?> rowClass, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var spec = of(rowClass);
    if (rowClass == null || spec.isEmpty()) {
      return spec;
    }
    var hidden = io.mateu.core.domain.SaidText.notSaidWhole(rowClass, httpRequest);
    if (hidden.isEmpty()) {
      return spec;
    }
    var aggregates = new LinkedHashMap<>(spec.aggregates());
    aggregates.keySet().removeAll(hidden);
    return new ListingSummarySpec(
        aggregates,
        spec.groupBy() != null && hidden.contains(spec.groupBy()) ? null : spec.groupBy());
  }

  /**
   * This one, not grouped when the {@code page} has, in the group's column, an object whose text is
   * not the caller's to read and its declared type does not say so.
   */
  ListingSummarySpec withoutHiddenGroup(
      Class<?> rowClass,
      io.mateu.uidl.data.ListingData<?> data,
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (groupBy == null || data.page() == null) {
      return this;
    }
    return allFields(rowClass).stream()
            .filter(field -> field.getName().equals(groupBy))
            .anyMatch(
                field ->
                    io.mateu.core.domain.SaidText.hiddenInOneOf(
                        data.page().content(), field, httpRequest))
        ? new ListingSummarySpec(aggregates, null)
        : this;
  }

  public static ListingSummarySpec of(Class<?> rowClass) {
    var aggregates = new LinkedHashMap<String, AggregateFunction>();
    String groupBy = null;
    for (Field field : allFields(rowClass)) {
      var aggregate = MetaAnnotations.find(field, Aggregate.class);
      if (aggregate != null) {
        aggregates.put(field.getName(), aggregate.value());
      }
      if (groupBy == null && MetaAnnotations.isPresent(field, GroupBy.class)) {
        groupBy = field.getName();
      }
    }
    return new ListingSummarySpec(aggregates, groupBy);
  }

  /** The row field annotated {@code @RowStatus} (its value tones the row), or null. */
  /** The drag type of a listing whose rows can be dragged (@DragRows on its class); null = none. */
  public static String dragTypeOf(Class<?> listingClass) {
    if (listingClass == null) return null;
    var dragRows = MetaAnnotations.find(listingClass, io.mateu.uidl.annotations.DragRows.class);
    return dragRows != null && !dragRows.value().isBlank() ? dragRows.value() : null;
  }

  public static String rowStatusFieldOf(Class<?> rowClass) {
    if (rowClass == null) return null;
    for (Field field : allFields(rowClass)) {
      if (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.RowStatus.class)) {
        return field.getName();
      }
    }
    return null;
  }

  private static List<Field> allFields(Class<?> type) {
    var fields = new ArrayList<Field>();
    for (Class<?> current = type;
        current != null && current != Object.class;
        current = current.getSuperclass()) {
      fields.addAll(List.of(current.getDeclaredFields()));
    }
    return fields;
  }

  public boolean isEmpty() {
    return aggregates.isEmpty() && groupBy == null;
  }

  /** Prepends the group column to the sort (unless the user already sorts by it first). */
  public Pageable prependGroupSort(Pageable pageable) {
    if (groupBy == null || pageable == null) {
      return pageable;
    }
    var sorts = pageable.sort() != null ? pageable.sort() : List.<Sort>of();
    if (!sorts.isEmpty() && groupBy.equals(sorts.get(0).field())) {
      return pageable;
    }
    var prepended = new ArrayList<Sort>();
    prepended.add(new Sort(groupBy, Direction.ascending));
    sorts.stream().filter(sort -> !groupBy.equals(sort.field())).forEach(prepended::add);
    return new Pageable(pageable.page(), pageable.size(), prepended);
  }

  /** The {@code @ToneWhen} rules of a row field or row class, or null. */
  public static List<io.mateu.uidl.data.ToneRule> toneRulesOf(
      java.lang.reflect.AnnotatedElement element) {
    return io.mateu.core.domain.out.componentmapper.CellRules.toneRulesOf(element);
  }

  /** The {@code @IconFor} icons of a row field (value → icon), or null. */
  public static Map<String, io.mateu.uidl.data.IconSpec> iconsOf(Field field) {
    return io.mateu.core.domain.out.componentmapper.CellRules.iconsOf(field);
  }

  /** How the row class's {@code @GroupBy} groups are shown; null = headings (the default). */
  public static io.mateu.uidl.annotations.GroupDisplay groupDisplayOf(Class<?> rowClass) {
    var groupBy = groupByAnnotationOf(rowClass);
    return groupBy != null && groupBy.display() == io.mateu.uidl.annotations.GroupDisplay.SPAN
        ? io.mateu.uidl.annotations.GroupDisplay.SPAN
        : null;
  }

  /** The parent's columns of a SPAN grouping as declared (empty = the group column alone). */
  public static List<String> groupColumnsOf(Class<?> rowClass) {
    var groupBy = groupByAnnotationOf(rowClass);
    return groupBy != null && groupBy.columns().length > 0 ? List.of(groupBy.columns()) : null;
  }

  /** Where the row class's summary band is drawn; null = top (or no band). */
  public static io.mateu.uidl.annotations.SummaryPosition summaryPositionOf(Class<?> rowClass) {
    var summary = io.mateu.uidl.data.SummaryBands.declaredOn(rowClass);
    return summary != null && summary.position() == io.mateu.uidl.annotations.SummaryPosition.BOTTOM
        ? io.mateu.uidl.annotations.SummaryPosition.BOTTOM
        : null;
  }

  private static GroupBy groupByAnnotationOf(Class<?> rowClass) {
    if (rowClass == null) return null;
    for (Field field : allFields(rowClass)) {
      var groupBy = MetaAnnotations.find(field, GroupBy.class);
      if (groupBy != null) return groupBy;
    }
    return null;
  }
}
