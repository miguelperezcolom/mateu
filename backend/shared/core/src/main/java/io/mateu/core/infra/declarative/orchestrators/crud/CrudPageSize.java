package io.mateu.core.infra.declarative.orchestrators.crud;

import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.interfaces.PageSizeSupplier;

/**
 * The DEFAULT page size a crud declares ({@code @PageSize} / {@link PageSizeSupplier}): on the
 * listing it bridges to (a capability listing), on the crud itself, else on the class describing
 * it. 0 = none declared (the renderer's default).
 */
@Internal
public final class CrudPageSize {

  private CrudPageSize() {}

  public static int of(Crud<?, ?, ?, ?, ?, ?> crud) {
    if (crud == null) {
      return 0;
    }
    Object behaviour = crud.behaviourSource();
    if (behaviour != null && behaviour != crud) {
      int size = PageSizeSupplier.of(behaviour);
      if (size > 0) {
        return size;
      }
    }
    int own = PageSizeSupplier.of(crud);
    if (own > 0) {
      return own;
    }
    return PageSizeSupplier.declaredOn(crud.metadataSource());
  }
}
