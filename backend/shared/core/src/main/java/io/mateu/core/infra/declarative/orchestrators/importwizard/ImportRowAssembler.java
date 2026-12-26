package io.mateu.core.infra.declarative.orchestrators.importwizard;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;
import static io.mateu.core.infra.reflection.write.ValueWriter.setValue;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.reflection.read.TypeCoercionHelper;
import io.mateu.uidl.interfaces.HttpRequest;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Modifier;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.IntStream;

/**
 * Builds typed rows from parsed CSV records per the {@link ColumnMapping}s: coerces each cell into
 * the target field (basics via {@link TypeCoercionHelper}: String/int/long/double/boolean/enum/ISO
 * dates), collects conversion failures, then applies a minimal reflective pass over the jakarta
 * constraints ({@code @NotNull}/{@code @NotEmpty}/{@code @NotBlank}/{@code @Min}/{@code @Max}) —
 * core maps bean validation to client-side rules but runs no jakarta {@code Validator} server-side,
 * so the import validates the same annotations reflectively.
 */
final class ImportRowAssembler {

  /** The outcome of assembling every data row: the valid typed rows plus the per-line issues. */
  record Preview<Row>(List<Row> validRows, List<RowIssue> issues, int invalidRowCount) {}

  /**
   * The row-class fields a CSV column can pour into (writable basics, enums and ISO temporals),
   * among those the user may write by their roles.
   */
  static List<Field> assignableFields(HttpRequest httpRequest, Class<?> rowClass) {
    return coercibleFields(rowClass).stream()
        .filter(field -> FieldAccess.mayWrite(rowClass, field, httpRequest))
        .toList();
  }

  /**
   * How many columns of the CSV no field takes: skipped, for a name that is no field, or for one
   * the user may not write. All together: apart, they would tell which names there are.
   */
  static int leftOut(
      HttpRequest httpRequest,
      Class<?> rowClass,
      List<List<String>> records,
      List<ColumnMapping> mappings) {
    if (records.isEmpty()) {
      return 0;
    }
    var header = records.get(0);
    return (int)
        IntStream.range(0, header.size())
            .filter(
                column ->
                    mappings == null
                        || mappings.stream()
                            .noneMatch(
                                mapping ->
                                    mapping.positionIn(header) == column
                                        && fieldByName(httpRequest, rowClass, mapping.targetField)
                                            != null))
            .count();
  }

  private static List<Field> coercibleFields(Class<?> rowClass) {
    return getAllFields(rowClass).stream()
        .filter(
            field ->
                !Modifier.isStatic(field.getModifiers()) && !Modifier.isFinal(field.getModifiers()))
        .filter(field -> isCoercible(field.getType()))
        .toList();
  }

  private static boolean isCoercible(Class<?> type) {
    return String.class.equals(type)
        || type.isPrimitive()
        || Integer.class.equals(type)
        || Long.class.equals(type)
        || Double.class.equals(type)
        || Float.class.equals(type)
        || Boolean.class.equals(type)
        || BigDecimal.class.equals(type)
        || LocalDate.class.equals(type)
        || LocalDateTime.class.equals(type)
        || LocalTime.class.equals(type)
        || type.isEnum();
  }

  static <Row> Preview<Row> assemble(
      HttpRequest httpRequest,
      Class<Row> rowClass,
      CsvParser.Csv csv,
      List<ColumnMapping> mappings) {
    var records = csv.rows();
    var validRows = new ArrayList<Row>();
    var issues = new ArrayList<RowIssue>();
    int invalidRowCount = 0;
    if (records.size() < 2 || mappings == null || mappings.isEmpty()) {
      return new Preview<>(validRows, issues, invalidRowCount);
    }
    var header = records.get(0);
    for (int r = 1; r < records.size(); r++) {
      int line = csv.lines().get(r);
      var record = records.get(r);
      var rowIssues = new ArrayList<RowIssue>();
      Row row;
      try {
        row = rowClass.getDeclaredConstructor().newInstance();
      } catch (InvocationTargetException e) {
        var cause = e.getCause() != null ? e.getCause() : e;
        if (cause instanceof RuntimeException re) {
          throw re;
        }
        if (cause instanceof Error err) {
          throw err;
        }
        throw new RuntimeException(cause);
      } catch (ReflectiveOperationException e) {
        throw new RuntimeException("Cannot instantiate " + rowClass.getName(), e);
      }
      // fewer values than columns are its last ones empty, as spreadsheets write them; one too many
      // is a value cut in two, and the ones after it are in the wrong column
      if (record.size() > header.size()) {
        var spare = record.subList(header.size(), record.size());
        if (!spare.stream().allMatch(String::isBlank)) {
          invalidRowCount++;
          issues.add(
              new RowIssue(
                  line,
                  "",
                  String.join(" ", spare).trim(),
                  "More values than columns: check the separators and the quotes"));
          continue;
        }
      }
      for (var mapping : mappings) {
        if (mapping.targetField == null || mapping.targetField.isBlank()) {
          continue;
        }
        int index = mapping.positionIn(header);
        if (index < 0 || index >= record.size()) {
          continue;
        }
        var raw = record.get(index);
        if (raw == null || raw.isBlank()) {
          continue; // leave the field default; requiredness is caught by the constraint pass
        }
        var field = fieldByName(httpRequest, rowClass, mapping.targetField);
        if (field == null) {
          rowIssues.add(
              new RowIssue(line, mapping.csvColumn, mapping.targetField, "Unknown target field"));
          continue;
        }
        try {
          setValue(
              field,
              row,
              isBoolean(field.getType())
                  ? yesOrNo(raw)
                  : TypeCoercionHelper.getActualValue(field.getType(), raw.trim(), null, null));
        } catch (Exception e) {
          rowIssues.add(
              new RowIssue(
                  line,
                  mapping.csvColumn,
                  raw,
                  "Cannot convert to " + field.getType().getSimpleName()));
        }
      }
      rowIssues.addAll(validateConstraints(httpRequest, rowClass, row, line, mappings));
      if (rowIssues.isEmpty()) {
        validRows.add(row);
      } else {
        invalidRowCount++;
        issues.addAll(rowIssues);
      }
    }
    return new Preview<>(validRows, issues, invalidRowCount);
  }

  /** Yes and no as spreadsheets and other systems write them, in the languages Mateu speaks. */
  private static final Set<String> YES =
      Set.of(
          "true",
          "t",
          "yes",
          "y",
          "1",
          "on",
          "verdadero",
          "sí",
          "si",
          "s",
          "vrai",
          "oui",
          "wahr",
          "ja",
          "verdadeiro",
          "sim",
          "vero",
          "sì");

  private static final Set<String> NO =
      Set.of(
          "false", "f", "no", "n", "0", "off", "falso", "faux", "non", "falsch", "nein", "não",
          "nao");

  private static boolean isBoolean(Class<?> type) {
    return boolean.class.equals(type) || Boolean.class.equals(type);
  }

  /** Anything else is a problem of its row, never a no. */
  private static boolean yesOrNo(String raw) {
    var said = raw.trim().toLowerCase(Locale.ROOT);
    if (YES.contains(said)) {
      return true;
    }
    if (NO.contains(said)) {
      return false;
    }
    throw new IllegalArgumentException("neither yes nor no");
  }

  /** The field of that name, or null: one the user may not write is as one that does not exist. */
  private static Field fieldByName(HttpRequest httpRequest, Class<?> rowClass, String name) {
    return getAllFields(rowClass).stream()
        .filter(field -> FieldAccess.mayWrite(rowClass, field, httpRequest))
        .filter(field -> field.getName().equals(name))
        .findFirst()
        .orElse(null);
  }

  /** Minimal reflective evaluation of @NotNull/@NotEmpty/@NotBlank/@Min/@Max on the built row. */
  private static List<RowIssue> validateConstraints(
      HttpRequest httpRequest,
      Class<?> rowClass,
      Object row,
      int line,
      List<ColumnMapping> mappings) {
    var issues = new ArrayList<RowIssue>();
    boolean unseen = false;
    for (var field : coercibleFields(rowClass)) {
      if (!FieldAccess.mayRead(rowClass, field, httpRequest)) {
        unseen |= !issuesOf(field, row, line, mappings).isEmpty();
        continue;
      }
      issues.addAll(issuesOf(field, row, line, mappings));
    }
    if (unseen) {
      issues.add(new RowIssue(line, "", "", "This row needs a value that you can't give"));
    }
    return issues;
  }

  private static List<RowIssue> issuesOf(
      Field field, Object row, int line, List<ColumnMapping> mappings) {
    var issues = new ArrayList<RowIssue>();
    var value = getValue(field, row);
    var column = columnFor(field.getName(), mappings);
    if (MetaAnnotations.isPresent(field, NotNull.class) && value == null) {
      issues.add(new RowIssue(line, column, "", "Must not be null"));
    }
    if (MetaAnnotations.isPresent(field, NotEmpty.class)
        && (value == null || String.valueOf(value).isEmpty())) {
      issues.add(new RowIssue(line, column, "", "Must not be empty"));
    }
    if (MetaAnnotations.isPresent(field, NotBlank.class)
        && (value == null || String.valueOf(value).isBlank())) {
      issues.add(new RowIssue(line, column, "", "Must not be blank"));
    }
    if (value instanceof Number number && decimal(number) != null) {
      // with its decimals: 10.01 is over a maximum of 10
      var decimal = decimal(number);
      if (MetaAnnotations.isPresent(field, Min.class)
          && decimal.compareTo(BigDecimal.valueOf(MetaAnnotations.find(field, Min.class).value()))
              < 0) {
        issues.add(
            new RowIssue(
                line,
                column,
                String.valueOf(value),
                "Must be at least " + MetaAnnotations.find(field, Min.class).value()));
      }
      if (MetaAnnotations.isPresent(field, Max.class)
          && decimal.compareTo(BigDecimal.valueOf(MetaAnnotations.find(field, Max.class).value()))
              > 0) {
        issues.add(
            new RowIssue(
                line,
                column,
                String.valueOf(value),
                "Must be at most " + MetaAnnotations.find(field, Max.class).value()));
      }
    }
    return issues;
  }

  private static BigDecimal decimal(Number number) {
    try {
      return new BigDecimal(number.toString());
    } catch (NumberFormatException notFinite) {
      return null;
    }
  }

  /** The CSV column mapped onto the field (for issue reporting), or the field name itself. */
  private static String columnFor(String fieldName, List<ColumnMapping> mappings) {
    return mappings.stream()
        .filter(mapping -> fieldName.equals(mapping.targetField))
        .map(mapping -> mapping.csvColumn)
        .findFirst()
        .orElse(fieldName);
  }

  private ImportRowAssembler() {}
}
