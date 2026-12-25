package io.mateu.core.domain.out.componentmapper;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.dtos.ComponentDto;
import io.mateu.uidl.annotations.MappedValue;
import io.mateu.uidl.annotations.PrimaryColumn;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.data.Amount;
import io.mateu.uidl.data.ColumnAction;
import io.mateu.uidl.data.ColumnActionGroup;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.Status;
import java.lang.reflect.Field;

final class ColumnTypeMapper {

  static FieldDataType getDataTypeForColumn(Field columnField) {
    if (ColumnAction.class.equals(columnField.getType())) {
      return FieldDataType.action;
    }
    if (ColumnActionGroup.class.equals(columnField.getType())) {
      return FieldDataType.actionGroup;
    }
    if (Status.class.equals(columnField.getType())) {
      return FieldDataType.status;
    }
    if (MetaAnnotations.isPresent(columnField, io.mateu.uidl.annotations.Status.class)) {
      return FieldDataType.status;
    }
    if (MetaAnnotations.isPresent(columnField, MappedValue.class)) {
      return FieldDataType.string;
    }
    if (ComponentDto.class.isAssignableFrom(columnField.getType())) {
      return FieldDataType.component;
    }
    // an Amount carries its own currency and locale: a money column, formatted by every renderer's
    // money rule (it used to be "string" and the web wrote the object as "[object Object]")
    if (Amount.class.isAssignableFrom(columnField.getType())) {
      return FieldDataType.money;
    }
    if (ColumnAction.class.isAssignableFrom(columnField.getType())) {
      return FieldDataType.action;
    }
    // a Bar is drawn as a block on its scale (a span on a time axis, a share, a progress)
    if (io.mateu.uidl.data.Bar.class.isAssignableFrom(columnField.getType())) {
      return FieldDataType.bar;
    }
    if (boolean.class.equals(columnField.getType())
        || Boolean.class.equals(columnField.getType())) {
      return FieldDataType.bool;
    }
    return FieldDataType.string;
  }

  /**
   * A LISTING column keeps the number-ness of its field: integer / number instead of the coarse
   * "string", so the renderers right-align it (GridColumnMapper.getAlignment, the web columnAlign,
   * Redwood alignOf) — numbers in a data table line up at the end so magnitudes compare at a glance
   * (NN/g "Data tables"). The grid of a record's list field reads the same way.
   */
  static FieldDataType getDataTypeForListingColumn(Field columnField) {
    var coarse = getDataTypeForColumn(columnField);
    if (coarse != FieldDataType.string
        || MetaAnnotations.isPresent(columnField, MappedValue.class)
        || MetaAnnotations.isPresent(columnField, Stereotype.class)) {
      return coarse;
    }
    var type = columnField.getType();
    if (type == int.class
        || type == long.class
        || type == short.class
        || type == Integer.class
        || type == Long.class
        || type == Short.class
        || type == java.math.BigInteger.class) {
      return FieldDataType.integer;
    }
    if (type == double.class
        || type == float.class
        || type == Double.class
        || type == Float.class
        || type == java.math.BigDecimal.class) {
      return FieldDataType.number;
    }
    // a date / date-time / time column says so, so the renderers write it in the UI's locale
    // ("5/11/2026", not the ISO "2026-11-05" the row carries) — they used to guess from the value
    if (type == java.time.LocalDate.class) {
      return FieldDataType.date;
    }
    if (type == java.time.LocalDateTime.class
        || type == java.time.OffsetDateTime.class
        || type == java.time.ZonedDateTime.class) {
      return FieldDataType.dateTime;
    }
    if (type == java.time.LocalTime.class) {
      return FieldDataType.time;
    }
    return coarse;
  }

  static FieldStereotype getStereotypeForColumn(Field columnField) {
    // A @PrimaryColumn field is the rich "primary" cell (coherence-plan #6): title + caption +
    // leading. Wins over an explicit @Stereotype so the annotation reads as the whole intent.
    if (MetaAnnotations.isPresent(columnField, PrimaryColumn.class)) {
      return FieldStereotype.primary;
    }
    if (MetaAnnotations.isPresent(columnField, Stereotype.class)) {
      return MetaAnnotations.find(columnField, Stereotype.class).value();
    }
    return FieldStereotype.regular;
  }

  /** The row field a @PrimaryColumn shows as its secondary caption line, or null. */
  static String getCaptionPathForColumn(Field columnField) {
    if (MetaAnnotations.isPresent(columnField, PrimaryColumn.class)) {
      var caption = MetaAnnotations.find(columnField, PrimaryColumn.class).caption();
      return caption != null && !caption.isBlank() ? caption : null;
    }
    return null;
  }

  /** The row field a @PrimaryColumn shows as its leading avatar/icon, or null. */
  static String getLeadingPathForColumn(Field columnField) {
    if (MetaAnnotations.isPresent(columnField, PrimaryColumn.class)) {
      var leading = MetaAnnotations.find(columnField, PrimaryColumn.class).leading();
      return leading != null && !leading.isBlank() ? leading : null;
    }
    return null;
  }

  private ColumnTypeMapper() {}
}
