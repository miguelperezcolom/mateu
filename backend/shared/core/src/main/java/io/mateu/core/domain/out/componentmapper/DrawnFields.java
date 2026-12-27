package io.mateu.core.domain.out.componentmapper;

import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.util.Set;

/** What a form draws of a class's fields, for whoever answers what those fields ask. */
public final class DrawnFields {

  /** Whether {@code field}, that holds a {@code type}, is drawn as a nested form. */
  public static boolean isForm(Field field, Class<?> type) {
    return NestedPrefixes.isNestedForm(field, type)
        && !EmbeddedOrchestratorFieldBuilder.isOrchestrator(type)
        && !Subresources.isSubresource(field);
  }

  /** Whether {@code field} is drawn as rows. */
  public static boolean isList(Field field) {
    return ReflectionFormFieldMapper.isGrid(field, field.getType());
  }

  /**
   * Whether {@code field} of {@code holder} (or of a {@code type} with none) is drawn for the
   * caller in some form; {@code hidden} are the names a layout file hides.
   */
  public static boolean isDrawn(
      Field field, Class<?> type, Object holder, Set<String> hidden, HttpRequest httpRequest) {
    return FormFieldFilter.filterField(
            field, false, false, holder != null ? holder : type, httpRequest)
        && !(FormFieldFilter.hiddenInEditor(field, false)
            && FormFieldFilter.hiddenInEditor(field, true))
        && !hidden.contains(field.getName());
  }

  private DrawnFields() {}
}
