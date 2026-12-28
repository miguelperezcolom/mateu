package io.mateu.core.domain.out.componentmapper;

import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.function.Supplier;
import java.util.stream.Stream;

/**
 * A form is not drawn again inside one of its own class: a note that holds the note it answers, two
 * classes that hold each other. An empty one is drawn as a new object, that holds an empty one too,
 * so drawing it had no end. The value of such a field still travels in the state.
 */
public final class HeldForms {

  /** Request attribute with the classes of the forms that hold the one being walked. */
  private static final String HOLDERS = "mateu.form.holders";

  /** What {@code walk} gives, of a form held by {@code holder} (an object or its class). */
  public static <T> T within(Object holder, HttpRequest httpRequest, Supplier<T> walk) {
    if (holder == null || httpRequest == null) {
      return walk.get();
    }
    var before = httpRequest.getAttribute(HOLDERS);
    httpRequest.setAttribute(
        HOLDERS, Stream.concat(holders(httpRequest).stream(), Stream.of(classOf(holder))).toList());
    try {
      return walk.get();
    } finally {
      httpRequest.setAttribute(HOLDERS, before);
    }
  }

  /** Whether {@code type} is the class of {@code instance} or of a form that holds it. */
  static boolean isHeldBy(Class<?> type, Object instance, HttpRequest httpRequest) {
    return type == classOf(instance) || holders(httpRequest).contains(type);
  }

  private static Class<?> classOf(Object holder) {
    return holder instanceof Class<?> type ? type : holder.getClass();
  }

  @SuppressWarnings("unchecked")
  private static List<Class<?>> holders(HttpRequest httpRequest) {
    return httpRequest != null && httpRequest.getAttribute(HOLDERS) instanceof List<?> held
        ? (List<Class<?>>) held
        : List.of();
  }

  private HeldForms() {}
}
