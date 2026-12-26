package io.mateu.core.infra.declarative.orchestrators.importwizard;

import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ReadOnly;
import java.util.List;

/**
 * One row of the {@link MappingStep} grid: a CSV column, a sample value from the first data row,
 * and the target row-class field it pours into ({@code targetField} is the only editable cell — an
 * inline select whose options are the row class's assignable field names; blank = skip the column).
 */
@Internal
public class ColumnMapping {

  @ReadOnly
  @Label("CSV column")
  public String csvColumn;

  @ReadOnly
  @Label("Sample")
  public String sample;

  @Label("Target field")
  public String targetField;

  /** Which column of the file it is, from 0: two of them may have the same header. */
  @Hidden public Integer columnIndex;

  public ColumnMapping() {}

  public ColumnMapping(String csvColumn, String sample, String targetField) {
    this.csvColumn = csvColumn;
    this.sample = sample;
    this.targetField = targetField;
  }

  ColumnMapping(int columnIndex, String csvColumn, String sample, String targetField) {
    this(csvColumn, sample, targetField);
    this.columnIndex = columnIndex;
  }

  /** Its position in {@code header}, or -1: the one it says, else the first of that name. */
  int positionIn(List<String> header) {
    return columnIndex != null
            && columnIndex >= 0
            && columnIndex < header.size()
            && header.get(columnIndex).equals(csvColumn)
        ? columnIndex
        : header.indexOf(csvColumn);
  }
}
