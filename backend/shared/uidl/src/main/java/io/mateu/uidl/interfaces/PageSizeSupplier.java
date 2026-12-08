package io.mateu.uidl.interfaces;

import io.mateu.uidl.annotations.PageSize;
import java.lang.annotation.Annotation;

/**
 * Hook for a listing to declare its DEFAULT page size programmatically — the twin of {@link
 * PageSize}, and it wins over it. The user's own pick (the pager, the URL, a saved view) still wins
 * over both. Return 0 or less for "no opinion".
 */
public interface PageSizeSupplier {

  /** The default number of rows per page; 0 or less defers to {@link PageSize} / the renderer. */
  int pageSize();

  /**
   * The default page size {@code listing} declares: its {@link PageSizeSupplier} answer, else its
   * class's {@link PageSize} (directly or on a composed annotation), else 0 (none declared).
   */
  static int of(Object listing) {
    if (listing == null) {
      return 0;
    }
    if (listing instanceof PageSizeSupplier supplier) {
      int size = supplier.pageSize();
      if (size > 0) {
        return size;
      }
    }
    return declaredOn(listing instanceof Class<?> type ? type : listing.getClass());
  }

  /** The {@link PageSize} on {@code type} (or one level of composed annotation), else 0. */
  static int declaredOn(Class<?> type) {
    for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
      PageSize direct = c.getAnnotation(PageSize.class);
      if (direct != null && direct.value() > 0) {
        return direct.value();
      }
      for (Annotation annotation : c.getAnnotations()) {
        PageSize composed = annotation.annotationType().getAnnotation(PageSize.class);
        if (composed != null && composed.value() > 0) {
          return composed.value();
        }
      }
    }
    return 0;
  }
}
