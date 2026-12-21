package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.DetailFormCustomisation;
import io.mateu.uidl.annotations.Details;
import io.mateu.uidl.annotations.Disabled;
import io.mateu.uidl.annotations.DisabledUnless;
import io.mateu.uidl.annotations.EditableOnlyWhenCreating;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.GeneratedValue;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.HiddenInCreate;
import io.mateu.uidl.annotations.HiddenInEditor;
import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.MasterDetail;
import io.mateu.uidl.annotations.OnRowSelected;
import io.mateu.uidl.annotations.PlainText;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.interfaces.Identifiable;
import java.lang.annotation.Annotation;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

/**
 * Where the rows of an editable grid field are edited: in the row itself or in a form of their own
 * (beside the grid, below it, in a dialog). The ONE place that decides it, for the mapping, the "+"
 * action and the save.
 *
 * <p>What the app declares wins: {@link InlineEditing} is the row, {@link DetailFormCustomisation}
 * or {@link MasterDetail} the form. With no declaration the row is edited in place when it is small
 * — at most {@link #MAX_COLUMNS} fields to fill in, each a plain text, number, yes/no, date or
 * choice — and everything the row holds is in its cells: a field the grid does not show, one whose
 * editing depends on the caller or on the other values, or a row with buttons or suppliers of its
 * own needs the form.
 */
public final class RowEditing {

  /**
   * How many fields a row edited in place may have. More than five inputs side by side leave each
   * one narrower than what is typed in it on a form's usual width (about 60rem).
   */
  public static final int MAX_COLUMNS = 5;

  /**
   * The field attribute the cells' constraints travel in: a list of {@code {fieldId, condition,
   * message}} whose conditions read the ROW as {@code state}.
   */
  public static final String VALIDATIONS_ATTRIBUTE = "rowValidations";

  /** The values a row added by "+" came with, kept in the row itself; only those rows have it. */
  private static final String INITIAL_VALUES = "_initial";

  /** Declarations that make a row need its form (see {@link #isSmall}). */
  private static final List<Class<? extends Annotation>> FORM_ONLY =
      List.of(
          HiddenInList.class,
          HiddenInCreate.class,
          HiddenInEditor.class,
          Details.class,
          EditableOnlyWhenCreating.class,
          GeneratedValue.class,
          Disabled.class,
          DisabledUnless.class,
          ReadOnlyUnless.class,
          EyesOnly.class);

  private RowEditing() {}

  /** Whether the rows of {@code field} — an editable list — are edited in the grid's own cells. */
  public static boolean inPlace(Field field) {
    if (MetaAnnotations.isPresent(field, InlineEditing.class)) {
      return true;
    }
    if (MetaAnnotations.isPresent(field, DetailFormCustomisation.class)
        || MetaAnnotations.isPresent(field, MasterDetail.class)
        // a click on the row already does something else
        || MetaAnnotations.isPresent(field, OnRowSelected.class)) {
      return false;
    }
    return isSmall(getGenericClass(field, field.getType(), "E"));
  }

  static boolean isSmall(Class<?> rowClass) {
    if (rowClass == null
        || rowClass.getName().startsWith("java.")
        || MetaAnnotations.isPresent(rowClass, ReadOnly.class)
        || MetaAnnotations.isPresent(rowClass, PlainText.class)
        || hasBehaviour(rowClass)) {
      return false;
    }
    var toFillIn = 0;
    for (Field field : getAllFields(rowClass)) {
      if (Modifier.isStatic(field.getModifiers())) {
        continue;
      }
      var hidden = MetaAnnotations.find(field, Hidden.class);
      if (hidden != null && hidden.value().isEmpty()) {
        continue;
      }
      if (hidden != null || FORM_ONLY.stream().anyMatch(a -> MetaAnnotations.isPresent(field, a))) {
        return false;
      }
      if (MetaAnnotations.isPresent(field, ReadOnly.class)) {
        continue;
      }
      if (!isPlainInput(field)) {
        return false;
      }
      toFillIn++;
    }
    return toFillIn > 0 && toFillIn <= MAX_COLUMNS;
  }

  /**
   * A field a cell edits as well as a form would: no widget of its own (a text area, a lookup…).
   */
  private static boolean isPlainInput(Field field) {
    var stereotype = FieldTypeMapper.getStereotype(field);
    if (field.getType().isEnum()) {
      return switch (stereotype) {
        case select, radio, combobox, regular -> true;
        default -> false;
      };
    }
    if (stereotype != io.mateu.uidl.data.FieldStereotype.regular
        && stereotype != io.mateu.uidl.data.FieldStereotype.money) {
      return false;
    }
    return switch (FieldTypeMapper.getDataType(field)) {
      // "string" is also what a type nobody knows answers
      case string -> String.class.equals(field.getType());
      case integer, number, bool, date -> true;
      default -> false;
    };
  }

  private static boolean hasBehaviour(Class<?> rowClass) {
    for (Class<?> c = rowClass; c != null && c != Object.class; c = c.getSuperclass()) {
      for (Class<?> i : c.getInterfaces()) {
        if (i.getPackageName().equals(Identifiable.class.getPackageName())
            && i != Identifiable.class) {
          return true;
        }
      }
      for (Method m : c.getDeclaredMethods()) {
        if (MetaAnnotations.isPresent(m, Button.class)
            || MetaAnnotations.isPresent(m, Toolbar.class)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * {@code data} — the state a view of class {@code viewClass} is built from — without the rows the
   * user added to a grid edited in place and left as they came: "+" is not a promise to fill a row
   * in. Rows that were already there are never touched, however empty.
   */
  public static Map<String, Object> withoutBlankRows(Class<?> viewClass, Map<String, Object> data) {
    if (data == null
        || data.values().stream()
            .noneMatch(
                v -> v instanceof List<?> l && l.stream().anyMatch(RowEditing::isBlankRow))) {
      return data;
    }
    var out = new java.util.HashMap<>(data);
    for (Field field : getAllFields(viewClass)) {
      if (List.class.isAssignableFrom(field.getType())
          && data.get(field.getName()) instanceof List<?> rows
          && rows.stream().anyMatch(RowEditing::isBlankRow)
          && inPlace(field)) {
        out.put(
            field.getName(), new ArrayList<>(rows.stream().filter(r -> !isBlankRow(r)).toList()));
      }
    }
    return out;
  }

  /**
   * {@code row} — a fresh row object, serialised — as the row "+" appends to a grid edited in
   * place: with an id of its own and the defaults its type gave it ({@code _initial}), which mark
   * it as a row the user added and tell one nobody filled in.
   */
  public static Map<String, Object> newRow(Map<String, Object> row) {
    var initial = new java.util.LinkedHashMap<String, Object>();
    row.forEach(
        (key, value) -> {
          if (!key.startsWith("_") && !isBlank(value)) {
            initial.put(key, value);
          }
        });
    var out = new java.util.LinkedHashMap<>(row);
    out.put("_rowNumber", java.util.UUID.randomUUID().toString());
    out.put(INITIAL_VALUES, initial);
    return out;
  }

  /**
   * Whether {@code row} is one the user added ({@code _initial}) in which nothing was filled in:
   * every value blank, zero, false or the one the row came with.
   */
  static boolean isBlankRow(Object row) {
    if (!(row instanceof Map<?, ?> values)
        || !(values.get(INITIAL_VALUES) instanceof Map<?, ?> initial)) {
      return false;
    }
    return values.entrySet().stream()
        .filter(e -> !String.valueOf(e.getKey()).startsWith("_"))
        .allMatch(
            e ->
                isBlank(e.getValue())
                    || String.valueOf(e.getValue())
                        .equals(String.valueOf(initial.get(e.getKey()))));
  }

  private static boolean isBlank(Object value) {
    return value == null
        || Boolean.FALSE.equals(value)
        || (value instanceof CharSequence text && text.toString().isBlank())
        || (value instanceof Number number && number.doubleValue() == 0)
        || (value instanceof java.util.Collection<?> c && c.isEmpty())
        || (value instanceof Map<?, ?> m && m.isEmpty())
        || (value.getClass().isArray() && Arrays.asList(value).isEmpty());
  }
}
