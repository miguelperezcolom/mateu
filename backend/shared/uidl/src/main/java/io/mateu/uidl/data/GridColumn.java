package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;
import lombok.Builder;

/** A column of a grid or listing: header label, data type, alignment, sorting and width. */
@Builder(toBuilder = true)
public record GridColumn(
    String id,
    String label,
    FieldDataType dataType,
    FieldStereotype stereotype,
    String style,
    String cssClasses,
    ColumnAlignment align,
    boolean sortable,
    String sortingProperty,
    boolean filterable,
    boolean frozen,
    boolean frozenToEnd,
    boolean autoWidth,
    String flexGrow,
    boolean resizable,
    String width,
    String tooltipPath,
    String actionId,
    String text,
    // Rich "primary" column: the row field to read for the secondary caption
    // line, and the one for the leading avatar/icon. Both null unless stereotype == primary.
    String captionPath,
    String leadingPath,
    Integer priority,
    boolean identifier,
    boolean editable,
    String editorType,
    List<Option> editorOptions,
    Double weight,
    String aggregate,
    // Multi-line rows (@Line): the 1-based line of the row this column is drawn on; null/1 = the
    // ordinary columns. A listing with any column on line > 1 draws each row on several lines.
    Integer line,
    // A status column's badge tone per VALUE (OPEN -> warning): success | warning | danger | info |
    // neutral, like @RowStatus. Usually supplied by a field type (types.yaml). Null = none, every
    // value reads by its word as before.
    @Experimental("value tones, usually from a field type (types.yaml)")
        java.util.Map<String, String> tones,
    // What each raw VALUE of the column reads as (IN_HOUSE -> "In house"): an enum column's labels
    // — @Label > an overridden toString() > the humanized name, the same rule as form options.
    // Display only: the row keeps the raw value, so sorting, filtering, selection and editing are
    // unchanged. Null = values are shown as they are.
    java.util.Map<String, String> valueLabels,
    // The icon each VALUE is drawn as (@IconFor): value -> icon, tone, accessible label. A value
    // with no entry is drawn as before. Null = none.
    @Experimental("icon by value (3.0.23)") java.util.Map<String, IconSpec> icons,
    // Cell tones by RULE (@ToneWhen on the field): the first expression over the row that holds
    // tones the cell, before the value tones. Null = none.
    @Experimental("tone by rule (3.0.23)") List<ToneRule> toneWhen,
    // A cell that SHOWS another row value than the one it holds (a @Lookup column: the id stays
    // the value, its label is drawn): the row key with the text to draw; null = the value itself.
    @Experimental("lookup labels in listings (3.5)") String labelPath,
    // Each cell is filled after the rows, from a source that reads the row. Null = in the row.
    @Experimental("parts that load after the page (since 3.5)") Load load)
    implements GridContent {

  /** The shape before cells that load after the rows (3.5): no {@code load}. */
  public GridColumn(
      String id,
      String label,
      FieldDataType dataType,
      FieldStereotype stereotype,
      String style,
      String cssClasses,
      ColumnAlignment align,
      boolean sortable,
      String sortingProperty,
      boolean filterable,
      boolean frozen,
      boolean frozenToEnd,
      boolean autoWidth,
      String flexGrow,
      boolean resizable,
      String width,
      String tooltipPath,
      String actionId,
      String text,
      String captionPath,
      String leadingPath,
      Integer priority,
      boolean identifier,
      boolean editable,
      String editorType,
      List<Option> editorOptions,
      Double weight,
      String aggregate,
      Integer line,
      java.util.Map<String, String> tones,
      java.util.Map<String, String> valueLabels,
      java.util.Map<String, IconSpec> icons,
      List<ToneRule> toneWhen,
      String labelPath) {
    this(
        id,
        label,
        dataType,
        stereotype,
        style,
        cssClasses,
        align,
        sortable,
        sortingProperty,
        filterable,
        frozen,
        frozenToEnd,
        autoWidth,
        flexGrow,
        resizable,
        width,
        tooltipPath,
        actionId,
        text,
        captionPath,
        leadingPath,
        priority,
        identifier,
        editable,
        editorType,
        editorOptions,
        weight,
        aggregate,
        line,
        tones,
        valueLabels,
        icons,
        toneWhen,
        labelPath,
        null);
  }

  /** The shape before {@code labelPath}, kept so code compiled against it keeps linking. */
  public GridColumn(
      String id,
      String label,
      FieldDataType dataType,
      FieldStereotype stereotype,
      String style,
      String cssClasses,
      ColumnAlignment align,
      boolean sortable,
      String sortingProperty,
      boolean filterable,
      boolean frozen,
      boolean frozenToEnd,
      boolean autoWidth,
      String flexGrow,
      boolean resizable,
      String width,
      String tooltipPath,
      String actionId,
      String text,
      String captionPath,
      String leadingPath,
      Integer priority,
      boolean identifier,
      boolean editable,
      String editorType,
      List<Option> editorOptions,
      Double weight,
      String aggregate,
      Integer line,
      java.util.Map<String, String> tones,
      java.util.Map<String, String> valueLabels,
      java.util.Map<String, IconSpec> icons,
      List<ToneRule> toneWhen) {
    this(
        id,
        label,
        dataType,
        stereotype,
        style,
        cssClasses,
        align,
        sortable,
        sortingProperty,
        filterable,
        frozen,
        frozenToEnd,
        autoWidth,
        flexGrow,
        resizable,
        width,
        tooltipPath,
        actionId,
        text,
        captionPath,
        leadingPath,
        priority,
        identifier,
        editable,
        editorType,
        editorOptions,
        weight,
        aggregate,
        line,
        tones,
        valueLabels,
        icons,
        toneWhen,
        null,
        null);
  }

  /** The shape before icons by value and tone rules (3.0.23). */
  public GridColumn(
      String id,
      String label,
      FieldDataType dataType,
      FieldStereotype stereotype,
      String style,
      String cssClasses,
      ColumnAlignment align,
      boolean sortable,
      String sortingProperty,
      boolean filterable,
      boolean frozen,
      boolean frozenToEnd,
      boolean autoWidth,
      String flexGrow,
      boolean resizable,
      String width,
      String tooltipPath,
      String actionId,
      String text,
      String captionPath,
      String leadingPath,
      Integer priority,
      boolean identifier,
      boolean editable,
      String editorType,
      List<Option> editorOptions,
      Double weight,
      String aggregate,
      Integer line,
      java.util.Map<String, String> tones,
      java.util.Map<String, String> valueLabels) {
    this(
        id,
        label,
        dataType,
        stereotype,
        style,
        cssClasses,
        align,
        sortable,
        sortingProperty,
        filterable,
        frozen,
        frozenToEnd,
        autoWidth,
        flexGrow,
        resizable,
        width,
        tooltipPath,
        actionId,
        text,
        captionPath,
        leadingPath,
        priority,
        identifier,
        editable,
        editorType,
        editorOptions,
        weight,
        aggregate,
        line,
        tones,
        valueLabels,
        null,
        null,
        null);
  }

  /** The shape before {@code valueLabels} (v3.0 beta): no display labels per value. */
  public GridColumn(
      String id,
      String label,
      FieldDataType dataType,
      FieldStereotype stereotype,
      String style,
      String cssClasses,
      ColumnAlignment align,
      boolean sortable,
      String sortingProperty,
      boolean filterable,
      boolean frozen,
      boolean frozenToEnd,
      boolean autoWidth,
      String flexGrow,
      boolean resizable,
      String width,
      String tooltipPath,
      String actionId,
      String text,
      String captionPath,
      String leadingPath,
      Integer priority,
      boolean identifier,
      boolean editable,
      String editorType,
      List<Option> editorOptions,
      Double weight,
      String aggregate,
      Integer line,
      java.util.Map<String, String> tones) {
    this(
        id,
        label,
        dataType,
        stereotype,
        style,
        cssClasses,
        align,
        sortable,
        sortingProperty,
        filterable,
        frozen,
        frozenToEnd,
        autoWidth,
        flexGrow,
        resizable,
        width,
        tooltipPath,
        actionId,
        text,
        captionPath,
        leadingPath,
        priority,
        identifier,
        editable,
        editorType,
        editorOptions,
        weight,
        aggregate,
        line,
        tones,
        null);
  }

  /** The shape before {@code tones} (released in v3.0-alpha.408): no value tones. */
  public GridColumn(
      String id,
      String label,
      FieldDataType dataType,
      FieldStereotype stereotype,
      String style,
      String cssClasses,
      ColumnAlignment align,
      boolean sortable,
      String sortingProperty,
      boolean filterable,
      boolean frozen,
      boolean frozenToEnd,
      boolean autoWidth,
      String flexGrow,
      boolean resizable,
      String width,
      String tooltipPath,
      String actionId,
      String text,
      String captionPath,
      String leadingPath,
      Integer priority,
      boolean identifier,
      boolean editable,
      String editorType,
      List<Option> editorOptions,
      Double weight,
      String aggregate,
      Integer line) {
    this(
        id,
        label,
        dataType,
        stereotype,
        style,
        cssClasses,
        align,
        sortable,
        sortingProperty,
        filterable,
        frozen,
        frozenToEnd,
        autoWidth,
        flexGrow,
        resizable,
        width,
        tooltipPath,
        actionId,
        text,
        captionPath,
        leadingPath,
        priority,
        identifier,
        editable,
        editorType,
        editorOptions,
        weight,
        aggregate,
        line,
        null);
  }

  public FieldDataType dataType() {
    return dataType != null ? dataType : FieldDataType.string;
  }

  public FieldStereotype stereotype() {
    return stereotype != null ? stereotype : FieldStereotype.regular;
  }

  /**
   * Returns the layout priority; lower value = higher importance. Defaults to Integer.MAX_VALUE.
   */
  public Integer priority() {
    return priority != null ? priority : Integer.MAX_VALUE;
  }

  /** The 1-based line of the row this column is drawn on; defaults to 1. */
  public Integer line() {
    return line != null && line > 1 ? line : 1;
  }
}
