package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor.*;
import static io.mateu.core.domain.out.componentmapper.FieldTypeMapper.*;
import static io.mateu.core.domain.out.componentmapper.PageFormBuilder.getFormColumns;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.*;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.FormPosition;
import io.mateu.uidl.data.GridColumn;
import io.mateu.uidl.data.GridContent;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.util.ArrayList;

public class GridColumnBuilder {

  static Component createCrudForField(
      Field field, String prefix, boolean readOnly, Object instance, HttpRequest httpRequest) {
    // Row cells become editable inputs in the grid instead of opening a detail form: declared
    // (@InlineEditing) or, with nothing declared, because the row is small (RowEditing).
    boolean inlineEditing = !readOnly && RowEditing.inPlace(field);
    var columns = new ArrayList<GridContent>();
    var rowClass = getGenericClass(field, field.getType(), "E");
    getAllFields(rowClass).stream()
        .filter(
            columnField ->
                (!MetaAnnotations.isPresent(columnField, Hidden.class)
                        || !MetaAnnotations.find(columnField, Hidden.class).value().isEmpty())
                    && !MetaAnnotations.isPresent(columnField, HiddenInList.class)
                    && io.mateu.core.domain.FieldAccess.isShown(rowClass, columnField, httpRequest))
        .forEach(
            columnField -> {
              if (MetaAnnotations.isPresent(columnField, io.mateu.uidl.annotations.Load.class)) {
                io.mateu.core.domain.out.fragmentmapper.mappers.Loads.warnOfAGridField(
                    getFieldId(field, prefix, readOnly), columnField.getName());
              }
              var rawWidth = getColumnWidth(columnField);
              // @ColumnWidth("auto") → the column sizes to its content (header + widest cell) and
              // never truncates, adapting to the current density instead of a fixed width.
              var auto = "auto".equalsIgnoreCase(rawWidth);
              var colWidth = auto ? null : rawWidth;
              // In inline mode every data column is edited in place; a field marked @ReadOnly stays
              // display-only.
              boolean colEditable =
                  inlineEditing && !MetaAnnotations.isPresent(columnField, ReadOnly.class);
              var editorOptions =
                  colEditable ? getEditorOptions(columnField, instance, httpRequest) : null;
              columns.add(
                  GridColumn.builder()
                      // a list of rows inside a record reads like any listing: numbers to the end,
                      // dates
                      // and money in the UI's locale, icons, tones and totals
                      // (ListingColumnBuilder)
                      .dataType(getDataTypeForListingColumn(columnField))
                      .stereotype(getStereotypeForColumn(columnField))
                      .captionPath(getCaptionPathForColumn(columnField))
                      .leadingPath(getLeadingPathForColumn(columnField))
                      .id(columnField.getName())
                      .label(getLabel(columnField))
                      .autoWidth(auto)
                      .width(colWidth)
                      // A fixed @ColumnWidth (or an auto column) does not flex-grow; columns
                      // without
                      // any @ColumnWidth keep the default flex-grow so they share the remaining
                      // space.
                      .flexGrow(auto || colWidth != null ? "0" : null)
                      .filterable(getFilterable(columnField))
                      .editable(colEditable)
                      .editorType(colEditable ? getEditorType(columnField, editorOptions) : null)
                      .editorOptions(editorOptions)
                      .valueLabels(getValueLabels(columnField))
                      .aggregate(ListingColumnBuilder.aggregateOf(columnField))
                      .icons(CellRules.iconsOf(columnField))
                      .toneWhen(CellRules.toneRulesOf(columnField))
                      .build());
            });
    // The per-row "Edit" button opens the detail form; inline editing replaces it.
    if (!readOnly && !inlineEditing) {
      columns.add(
          GridColumn.builder()
              .dataType(FieldDataType.string)
              .stereotype(FieldStereotype.button)
              .id("_select")
              .label("")
              .text(io.mateu.core.infra.declarative.BuiltInTexts.translate("Edit", httpRequest))
              .actionId(getFieldId(field, prefix, readOnly) + "_select")
              .width("3rem")
              .build());
    }
    String detailPath = getDetailPath(field);
    return FormField.builder()
        .id(getFieldId(field, prefix, readOnly))
        .dataType(FieldDataType.array)
        .stereotype(FieldStereotype.grid)
        .readOnly(readOnly)
        .detailPath(detailPath)
        .useButtonForDetail(detailPath != null)
        .label(getLabel(field))
        .columns(columns)
        .inlineEditing(inlineEditing)
        .rowsNotCreatable(!readOnly && !io.mateu.core.domain.act.RowsOfField.creatable(field))
        .rowsNotDeletable(!readOnly && !io.mateu.core.domain.act.RowsOfField.deletable(field))
        .attributes(inlineEditing ? rowValidationsOf(field) : null)
        .style(getStyleForArray(field))
        .colspan(getColspan(field, null, null))
        .itemIdPath("_rowNumber")
        .onItemSelectionActionId(getOnItemSelectionActionId(field, prefix, readOnly))
        .rowSelectionShortcut(getRowSelectionShortcut(field))
        .fieldActions(FieldActionsReader.buttonsOf(field, prefix))
        .bulkActions(bulkActionsOf(field, prefix, instance, httpRequest))
        .formPosition(getFormPosition(field))
        .formStyle(getFormStyle(field))
        .formTheme(getFormTheme(field))
        .formColumns(getDetailFormColumns(field))
        .readOnly(readOnly)
        .minHeightWhenDetailVisible(getMinHeightWhenDetailVisible(field))
        .optionsColumns(getOptionsColumns(field))
        .build();
  }

  /**
   * The constraints of a row edited in place, for its cells: the same validations a row form sends,
   * their conditions read on the ROW ({@code state} is the row). They travel as a field attribute,
   * like the other settings only some fields have: a client that does not know it leaves the check
   * to the server ({@code ServerConstraintCheck}).
   */
  private static java.util.Map<String, String> rowValidationsOf(Field field) {
    var validations =
        io.mateu.core.domain.out.fragmentmapper.mappers.ValidationMapper.rowValidations(
            getGenericClass(field, field.getType(), "E"));
    return validations.isEmpty()
        ? null
        : java.util.Map.of(
            RowEditing.VALIDATIONS_ATTRIBUTE,
            io.mateu.core.infra.JsonSerializer.toJson(java.util.Map.of("rows", validations)));
  }

  /**
   * Action id fired when a grid row is selected. With {@link OnRowSelected} the field binds
   * selection to a developer method (and works even on read-only grids); the id is routed to that
   * method via the {@code nested-form-action-} scheme when the grid lives inside a nested section.
   * Without it, keeps the legacy CRUD behaviour: {@code <fieldId>_selected} for editable grids,
   * nothing for read-only ones.
   */
  private static String getOnItemSelectionActionId(Field field, String prefix, boolean readOnly) {
    if (MetaAnnotations.isPresent(field, OnRowSelected.class)) {
      var method = MetaAnnotations.find(field, OnRowSelected.class).value();
      return (prefix == null || prefix.isEmpty())
          ? method
          : "nested-form-action-" + prefix + method;
    }
    return readOnly ? null : getFieldId(field, prefix, readOnly) + "_selected";
  }

  /**
   * The grid's BULK BAR (design/backoffice-components.md §4): the {@code @Button(forGrid = <this
   * field>)} methods of the form that declares it; null when it has none.
   */
  private static java.util.List<io.mateu.uidl.fluent.UserTrigger> bulkActionsOf(
      Field field, String prefix, Object instance, HttpRequest httpRequest) {
    var actions = PageButtonsBuilder.getGridActions(instance, field.getName(), prefix, httpRequest);
    return actions.isEmpty() ? null : actions;
  }

  /**
   * Keyboard-shortcut base for selecting a row by position (see {@link OnRowSelected#shortcut()}).
   */
  private static String getRowSelectionShortcut(Field field) {
    if (MetaAnnotations.isPresent(field, OnRowSelected.class)) {
      var shortcut = MetaAnnotations.find(field, OnRowSelected.class).shortcut();
      return shortcut == null || shortcut.isEmpty() ? null : shortcut;
    }
    return null;
  }

  public static int getDetailFormColumns(Field field) {
    if (MetaAnnotations.isPresent(field, DetailFormCustomisation.class)) {
      var columns = MetaAnnotations.find(field, DetailFormCustomisation.class).columns();
      if (columns != 2) {
        return columns;
      }
    }
    return getFormColumns(getGenericClass(field, field.getType(), "E"));
  }

  /**
   * The inline-cell editor to use for a column, derived from the element field's real Java type
   * (the coarse column {@code dataType} collapses most types to {@code string}).
   */
  static String getEditorType(Field columnField) {
    if (MetaAnnotations.isPresent(columnField, Lookup.class)) {
      // Remote, search-as-you-type reference: a combo box whose options come from the server.
      return "lookup";
    }
    if (columnField.getType().isEnum()) {
      return "select";
    }
    if (MetaAnnotations.isPresent(columnField, io.mateu.uidl.annotations.Stereotype.class)
        && MetaAnnotations.find(columnField, io.mateu.uidl.annotations.Stereotype.class).value()
            == io.mateu.uidl.data.FieldStereotype.money) {
      return "number";
    }
    return switch (getDataType(columnField)) {
      case bool -> "boolean";
      case integer -> "integer";
      case number, money -> "number";
      case date -> "date";
      case dateTime -> "datetime";
      case time -> "time";
      default -> "text";
    };
  }

  /**
   * Eager options for a {@code select} editor: only the constants of an enum column.
   * {@code @Lookup} columns are intentionally <b>not</b> preloaded here — the frontend combo box
   * resolves its options lazily through a remote search-as-you-type {@code dataProvider} (see
   * {@code renderColumn.ts}), so eagerly running the lookup's {@code LookupOptionsSupplier} on
   * every render would (a) fire a full search query per lookup column even when the user never
   * edits, and (b) risk breaking the whole page render if the supplier needs an instance we don't
   * have here. The already-set value shows its id until the combo is opened and the label arrives
   * from the search.
   */
  /**
   * What each value of an enum column reads as in its cells (constant name → {@code @Label} > an
   * overridden {@code toString()} > the humanized name): the same labels its options use. Display
   * only — rows keep the raw constant, which is what sorting, filtering and editing work on. Null
   * for any other type.
   */
  static java.util.Map<String, String> getValueLabels(Field columnField) {
    if (!columnField.getType().isEnum()) {
      return null;
    }
    var labels = new java.util.LinkedHashMap<String, String>();
    for (Object constant : columnField.getType().getEnumConstants()) {
      labels.put(((Enum<?>) constant).name(), FieldMetadataExtractor.enumLabel(constant));
    }
    return labels;
  }

  static java.util.List<io.mateu.uidl.data.Option> getEditorOptions(Field columnField) {
    if (columnField.getType().isEnum()) {
      return java.util.Arrays.stream(columnField.getType().getEnumConstants())
          .map(
              c ->
                  new io.mateu.uidl.data.Option(
                      ((Enum<?>) c).name(), FieldMetadataExtractor.enumLabel(c)))
          .toList();
    }
    return null;
  }

  /**
   * Editor options honouring the form instance: when the form hosting the grid implements {@code
   * OptionsSupplier} and supplies options for the column's field name, those become the cell
   * editor's choices (a dynamic select — used e.g. by the import wizard's mapping grid, whose
   * target-field choices are computed at runtime). Falls back to the static per-column rules (enum
   * constants).
   */
  static java.util.List<io.mateu.uidl.data.Option> getEditorOptions(
      Field columnField, Object instance, HttpRequest httpRequest) {
    if (instance instanceof io.mateu.uidl.interfaces.OptionsSupplier optionsSupplier
        && optionsSupplier.supports(
            columnField.getType(), columnField.getName(), columnField.getDeclaringClass())) {
      var supplied = optionsSupplier.options(columnField.getName(), httpRequest);
      if (supplied != null && !supplied.isEmpty()) {
        return supplied;
      }
    }
    return getEditorOptions(columnField);
  }

  /** A text column with supplied options is edited with a select instead of a free-text input. */
  static String getEditorType(
      Field columnField, java.util.List<io.mateu.uidl.data.Option> options) {
    var editorType = getEditorType(columnField);
    if ("text".equals(editorType) && options != null && !options.isEmpty()) {
      return "select";
    }
    return editorType;
  }

  private static String getColumnWidth(Field columnField) {
    if (MetaAnnotations.isPresent(columnField, ColumnWidth.class)) {
      return MetaAnnotations.find(columnField, ColumnWidth.class).value();
    }
    return null;
  }

  private static boolean getFilterable(Field columnField) {
    return MetaAnnotations.isPresent(columnField, Filterable.class);
  }

  private static String getDetailPath(Field field) {
    return getAllFields(getGenericClass(field, field.getType(), "E")).stream()
        .filter(columnField -> MetaAnnotations.isPresent(columnField, Details.class))
        .map(Field::getName)
        .findFirst()
        .orElse(null);
  }

  private static String getFormTheme(Field field) {
    return DetailFormCustomisationExtractor.getFormTheme(field);
  }

  private static String getFormStyle(Field field) {
    return DetailFormCustomisationExtractor.getFormStyle(field);
  }

  private static FormPosition getFormPosition(Field field) {
    return DetailFormCustomisationExtractor.getFormPosition(field);
  }

  private static String getMinHeightWhenDetailVisible(Field field) {
    return DetailFormCustomisationExtractor.getMinHeightWhenDetailVisible(field);
  }

  private static String getStyleForArray(Field field) {
    var style = getStyle(field, null, null);
    if (style != null && !style.isEmpty()) {
      return style;
    }
    return "min-width: 10rem; width: 100%;";
  }
}
