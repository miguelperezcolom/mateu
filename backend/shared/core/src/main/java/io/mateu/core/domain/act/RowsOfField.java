package io.mateu.core.domain.act;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.NotCreatable;
import io.mateu.uidl.annotations.NotDeletable;
import java.lang.reflect.Field;

/** What {@link NotCreatable} / {@link NotDeletable} on a list field take away from its rows. */
public final class RowsOfField {

  public static boolean creatable(Field field) {
    return !MetaAnnotations.isPresent(field, NotCreatable.class);
  }

  public static boolean deletable(Field field) {
    return !MetaAnnotations.isPresent(field, NotDeletable.class);
  }

  /** Whether the list offers the row action of this suffix ({@code _add}, {@code _remove}…). */
  public static boolean allows(Field field, String action) {
    if (action.endsWith("_add")
        || action.endsWith("_create")
        || action.endsWith("_create-and-stay")) return creatable(field);
    return !action.endsWith("_remove") || deletable(field);
  }

  private RowsOfField() {}
}
