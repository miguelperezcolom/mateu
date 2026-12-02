package io.mateu.core.domain.out.componentmapper;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.FieldAction;
import io.mateu.uidl.annotations.FieldActions;
import io.mateu.uidl.data.FormFieldAction;
import java.lang.reflect.Field;
import java.util.Arrays;
import java.util.List;

/** The {@code @FieldAction}s of a field, and the action ids they dispatch. */
public final class FieldActionsReader {

  /** {@code fieldaction-<field>-<method>}. */
  public static final String PREFIX = "fieldaction-";

  /** The field's declarations: its own (repeatable) or those of an annotation composing them. */
  public static List<FieldAction> of(Field field) {
    var several = MetaAnnotations.find(field, FieldActions.class);
    if (several != null) {
      return Arrays.asList(several.value());
    }
    var one = MetaAnnotations.find(field, FieldAction.class);
    return one != null ? List.of(one) : List.of();
  }

  /** The id a field's action answers to, on the class declaring the field. */
  public static String idOf(Field field, FieldAction action) {
    return PREFIX + field.getName() + "-" + action.method();
  }

  /** The buttons drawn with the field, or null when it has none. */
  static List<FormFieldAction> buttonsOf(Field field, String prefix) {
    var declared = of(field);
    if (declared.isEmpty()) {
      return null;
    }
    var nesting = prefix == null || prefix.isEmpty() ? "" : "nested-form-action-" + prefix;
    return declared.stream()
        .map(
            a ->
                new FormFieldAction(
                    nesting + idOf(field, a),
                    a.label().isEmpty()
                        ? io.mateu.uidl.Humanizer.toUpperCaseFirst(a.method())
                        : a.label(),
                    a.icon().isEmpty() ? null : a.icon()))
        .toList();
  }

  private FieldActionsReader() {}
}
