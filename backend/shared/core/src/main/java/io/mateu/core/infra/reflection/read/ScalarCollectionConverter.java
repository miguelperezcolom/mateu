package io.mateu.core.infra.reflection.read;

import io.mateu.core.domain.ports.InstanceFactory;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Array;
import java.lang.reflect.Field;
import java.lang.reflect.ParameterizedType;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/**
 * Binds a field holding several PLAIN values — a {@code List}, {@code Set}, {@code Collection} or
 * array of strings, numbers, booleans, dates or UUIDs — from the JSON list the browser sends: each
 * element is coerced to the element type the field declares (a JSON {@code Integer} into a {@code
 * Long} or a {@code BigDecimal}, a string into a {@code LocalDate} or a {@code UUID}…) and the
 * collection gets the field's shape (a {@code Set} keeps the first occurrence of each value, in
 * order).
 *
 * <p>Without it the list was poured in as it came (a {@code List<Long>} holding {@code Integer}s: a
 * {@code ClassCastException} waiting in the application's code), or could not be written at all (a
 * {@code Set}, a {@code long[]}) and the field silently kept what it had.
 */
final class ScalarCollectionConverter {

  private static final Set<Class<?>> SCALARS =
      Set.of(
          String.class,
          Integer.class,
          Long.class,
          Double.class,
          Float.class,
          Boolean.class,
          int.class,
          long.class,
          double.class,
          float.class,
          boolean.class,
          BigDecimal.class,
          BigInteger.class,
          LocalDate.class,
          LocalDateTime.class,
          LocalTime.class,
          UUID.class);

  private ScalarCollectionConverter() {}

  static boolean applies(Field field, Object rawValue) {
    return rawValue instanceof Collection<?> && elementType(field) != null;
  }

  /** The plain element type a collection/array field declares; null for anything else. */
  private static Class<?> elementType(Field field) {
    var type = field.getType();
    Class<?> element = null;
    if (type.isArray()) {
      element = type.getComponentType();
    } else if (Collection.class.isAssignableFrom(type)
        && field.getGenericType() instanceof ParameterizedType parameterized
        && parameterized.getActualTypeArguments().length == 1
        && parameterized.getActualTypeArguments()[0] instanceof Class<?> declared) {
      element = declared;
    }
    return element != null && SCALARS.contains(element) ? element : null;
  }

  static Object convert(
      Field field, Collection<?> rawValue, InstanceFactory instanceFactory, HttpRequest httpRequest)
      throws Exception {
    var type = field.getType();
    var elementType = elementType(field);
    var values = new ArrayList<Object>();
    for (var raw : rawValue) {
      if (raw == null) {
        continue; // a collection of values holds values
      }
      if (String.class.equals(elementType)) {
        values.add(raw.toString());
        continue;
      }
      if (raw instanceof String string && string.isBlank()) {
        continue; // an absence, not a number or a date
      }
      values.add(
          elementType.isInstance(raw)
              ? raw
              : TypeCoercionHelper.getActualValue(elementType, raw, instanceFactory, httpRequest));
    }
    if (type.isArray()) {
      var array = Array.newInstance(elementType, values.size());
      for (int i = 0; i < values.size(); i++) {
        Array.set(array, i, values.get(i));
      }
      return array;
    }
    if (Set.class.isAssignableFrom(type)) {
      return new LinkedHashSet<>(values);
    }
    return values;
  }
}
