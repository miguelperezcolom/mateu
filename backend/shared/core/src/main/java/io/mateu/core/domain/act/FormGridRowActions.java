package io.mateu.core.domain.act;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.uidl.data.ColumnAction;
import io.mateu.uidl.data.ColumnActionGroup;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.ReactiveListing;
import java.lang.reflect.Field;
import java.lang.reflect.ParameterizedType;
import java.util.Collection;

/**
 * The row buttons of a form's own list: a {@code List<Row>} field whose row carries a {@link
 * ColumnAction}. They work as in a listing: the button {@code ColumnAction("move", "Move")} runs
 * the form's {@code move(Row row)}.
 */
public final class FormGridRowActions {

  /** What the form advertises for them, as a listing does. */
  public static final String ADVERTISED = "action-on-row-*";

  private static final ClassValue<Boolean> DECLARED =
      new ClassValue<>() {
        @Override
        protected Boolean computeValue(Class<?> type) {
          return getAllFields(type).stream().anyMatch(FormGridRowActions::hasRowButtons);
        }
      };

  private FormGridRowActions() {}

  /** Whether {@code view} is a form (not a listing) with a list whose rows carry buttons. */
  public static boolean declaredBy(Object view) {
    return view != null
        && !(view instanceof Listing<?>)
        && !(view instanceof ReactiveListing<?>)
        && DECLARED.get(view.getClass());
  }

  private static boolean hasRowButtons(Field field) {
    var row = rowClassOf(field);
    return row != null
        && !row.getName().startsWith("java.")
        && getAllFields(row).stream()
            .map(Field::getType)
            .anyMatch(
                type ->
                    ColumnAction.class.equals(type)
                        || ColumnAction[].class.equals(type)
                        || ColumnActionGroup.class.equals(type));
  }

  private static Class<?> rowClassOf(Field field) {
    if (field.getType().isArray()) {
      return field.getType().getComponentType();
    }
    if (Collection.class.isAssignableFrom(field.getType())
        && field.getGenericType() instanceof ParameterizedType type
        && type.getActualTypeArguments()[0] instanceof Class<?> row) {
      return row;
    }
    return null;
  }
}
