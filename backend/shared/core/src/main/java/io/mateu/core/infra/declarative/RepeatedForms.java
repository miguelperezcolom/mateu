package io.mateu.core.infra.declarative;

import com.fasterxml.jackson.core.TreeNode;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

/**
 * Which objects of a view's state travel twice: whole, and flattened under the prefixed ids the
 * fields of their nested form bind to. Only a declared nested form needs it. Free-form data (a map,
 * a JSON tree) has no fields of its own, and an object of a class that already holds it is not
 * drawn as a form again: both travel once.
 */
public final class RepeatedForms {

  /** Whether {@code value}, held by objects of the {@code holders} classes, is repeated. */
  public static boolean isRepeated(Object value, List<Class<?>> holders) {
    return !isFreeForm(value) && !holders.contains(value.getClass());
  }

  public static boolean isFreeForm(Object value) {
    return value instanceof Map || value instanceof Collection || value instanceof TreeNode;
  }

  public static List<Class<?>> within(List<Class<?>> holders, Object instance) {
    return Stream.concat(holders.stream(), Stream.of(instance.getClass())).toList();
  }

  private RepeatedForms() {}
}
