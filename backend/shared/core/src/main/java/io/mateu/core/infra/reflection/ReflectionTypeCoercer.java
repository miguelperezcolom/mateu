package io.mateu.core.infra.reflection;

import static io.mateu.core.domain.BasicTypeChecker.isBasic;
import static io.mateu.core.infra.reflection.ClassLoaders.forName;
import static org.apache.commons.beanutils.ConvertUtils.convert;

import io.mateu.uidl.data.Amount;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Array;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class ReflectionTypeCoercer {

  static Object coerce(
      Class type,
      Object data,
      HttpRequest httpRequest,
      Class genericType,
      ReflectionInstanceFactory factory) {
    if (java.util.Optional.class.equals(type)) {
      // an Optional<X> constructor parameter (a record component): X, wrapped
      var content = data instanceof java.util.Optional<?> optional ? optional.orElse(null) : data;
      return java.util.Optional.ofNullable(
          content == null
              ? null
              : coerce(
                  genericType != null ? genericType : String.class,
                  content,
                  httpRequest,
                  null,
                  factory));
    }
    if (data == null) {
      if (int.class.equals(type)) return 0;
      if (long.class.equals(type)) return 0L;
      if (float.class.equals(type)) return 0f;
      if (double.class.equals(type)) return 0d;
      if (boolean.class.equals(type)) return false;
      // a primitive cannot hold an absence: these three got null, and the constructor threw
      if (short.class.equals(type)) return (short) 0;
      if (byte.class.equals(type)) return (byte) 0;
      if (char.class.equals(type)) return (char) 0;
      return null;
    }
    if (type.isInstance(data)
        && io.mateu.core.domain.FieldAccess.isApplicationType(data.getClass())) {
      return data; // made already, of its own class
    }
    if (type.isEnum()) {
      // {value, label} is the shape a select's option travels in; a CLEARED select sends "" — an
      // absence, which Enum.valueOf refused, failing the whole record
      var name =
          data instanceof Map<?, ?> map && map.containsKey("value") ? map.get("value") : data;
      if (name == null || (name instanceof String text && text.isBlank())) {
        return null;
      }
      return type.isInstance(name) ? name : Enum.valueOf(type, name.toString().trim());
    }
    if (PARSED_HERE.contains(type) && !boxed(type).isInstance(data)) {
      // a time, a UUID, a short or a byte: the bean converter below knows none of them and handed
      // the value back as it came, so the constructor refused it and the whole record failed
      try {
        var parsed =
            io.mateu.core.infra.reflection.read.TypeCoercionHelper.getActualValue(
                type, data, factory, httpRequest);
        return parsed != null || !type.isPrimitive()
            ? parsed
            : coerce(type, null, null, null, null);
      } catch (RuntimeException e) {
        throw e;
      } catch (Exception e) {
        throw new IllegalArgumentException(e);
      }
    }
    if (isBasic(type)) {
      if (LocalDate.class.equals(type)) {
        if ("".equals(data)) return null;
        return LocalDate.parse(convert(data));
      } else if (LocalDateTime.class.equals(type)) {
        if ("".equals(data)) return null;
        return LocalDateTime.parse(convert(data));
      } else if (LegacyDateTimes.handles(type)) {
        return LegacyDateTimes.parse(data, type);
      } else {
        if ("".equals(data) && !type.equals(String.class)) return null;
        return convert(data, type);
      }
    } else if (type.isArray()) {
      List<Object> values = new ArrayList<>();
      ((List<Object>) data)
          .forEach(
              v -> {
                if (v instanceof Map<?, ?> map) {
                  values.add(
                      factory.newInstance(
                          type.componentType(), (Map<String, Object>) map, httpRequest));
                } else if (v instanceof List<?> list) {
                  values.add(list);
                } else if (v != null && isPlain(type.componentType())) {
                  // each element as the component type: a JSON Integer is no Long, a name no enum
                  // constant (ArrayStoreException, and the whole record failed)
                  addCoerced(values, type.componentType(), v, httpRequest, factory);
                } else {
                  values.add(v);
                }
              });
      var array = Array.newInstance(type.componentType(), values.size());
      for (var i = 0; i < values.size(); i++) {
        var value = values.get(i);
        if (value != null && array.getClass().componentType().isArray()) {
          if (value instanceof List<?> list) {
            var innerArray =
                Array.newInstance(array.getClass().componentType().componentType(), list.size());
            for (var j = 0; j < list.size(); j++) {
              Array.set(innerArray, j, list.get(j));
            }
            value = innerArray;
          }
        }
        Array.set(array, i, value); // a primitive array (int[]) is no Object[]
      }
      return array;
    } else if (Class.class.equals(type)) {
      return forName((String) data);
    } else if (Collection.class.isAssignableFrom(type)) {
      // The value may already be a Set (a multi-select filter that FilterStateAssembler hydrated
      // into
      // a typed Set) or a List (a JSON array from the wire) — accept either, and never assume List.
      // And PRODUCE the collection the target field actually declares: a Set<Enum> filter field
      // must
      // receive a Set, not an ArrayList, or the record constructor throws.
      Collection<?> source = data instanceof Collection<?> collection ? collection : List.of(data);
      Collection<Object> out =
          Set.class.isAssignableFrom(type) ? new LinkedHashSet<>() : new ArrayList<>();
      source.forEach(
          item -> {
            if (item instanceof Map<?, ?> map) {
              out.add(factory.newInstance(genericType, (Map<String, Object>) map, httpRequest));
            } else if (item != null && genericType != null && isPlain(genericType)) {
              // each element as the type the collection declares: it used to be added as JSON
              // brought it — Integers in a List<Long>, names in a Set<SomeEnum> — and the
              // application's first read of an element threw ClassCastException
              addCoerced(out, genericType, item, httpRequest, factory);
            } else {
              out.add(item);
            }
          });
      return out;
    } else if (data instanceof Map map && Map.class.isAssignableFrom(type)) {
      // a Map-typed value (a multilingual text, a free-form map) is the map itself — an interface
      // cannot be built as an object, and a record component typed Map came back null
      return new java.util.LinkedHashMap<>(map);
    } else if (data instanceof Map map) {
      if (Amount.class.equals(type)) {
        return new Amount(
            (String) map.get("currency"), toDouble(map.get("value")), (String) map.get("locale"));
      }
      return factory.newInstance(type, map, httpRequest);
    } else {
      return data;
    }
  }

  /** Scalars this class parses itself: the bean converter hands them back unconverted. */
  private static final java.util.Set<Class<?>> PARSED_HERE =
      java.util.Set.of(
          java.time.LocalTime.class,
          java.util.UUID.class,
          short.class,
          Short.class,
          byte.class,
          Byte.class);

  private static Class<?> boxed(Class<?> type) {
    if (short.class.equals(type)) return Short.class;
    if (byte.class.equals(type)) return Byte.class;
    return type;
  }

  /** An element type with a plain value on the wire: a scalar or an enum constant's name. */
  private static boolean isPlain(Class<?> type) {
    return type.isEnum()
        || PARSED_HERE.contains(type)
        || (isBasic(type)
            && !java.util.Optional.class.equals(type)
            && !java.io.File.class.equals(type));
  }

  /**
   * Adds {@code item} to {@code out} as an {@code elementType}. A blank among numbers or dates and
   * an enum constant that no longer exists (an old saved view, a renamed value) are dropped, as
   * they are for a class's field.
   */
  private static void addCoerced(
      Collection<Object> out,
      Class<?> elementType,
      Object item,
      HttpRequest httpRequest,
      ReflectionInstanceFactory factory) {
    if (boxed(elementType).isInstance(item) || primitiveHolds(elementType, item)) {
      out.add(item);
      return;
    }
    if (item instanceof String text && text.isBlank()) {
      return; // an absence among numbers, dates or constants (a String element was added above)
    }
    Object coerced;
    try {
      coerced = coerce(elementType, item, httpRequest, null, factory);
    } catch (IllegalArgumentException staleConstant) {
      if (elementType.isEnum()) {
        return;
      }
      throw staleConstant;
    }
    if (coerced != null) {
      out.add(coerced);
    }
  }

  private static boolean primitiveHolds(Class<?> type, Object item) {
    return (int.class.equals(type) && item instanceof Integer)
        || (long.class.equals(type) && item instanceof Long)
        || (double.class.equals(type) && item instanceof Double)
        || (float.class.equals(type) && item instanceof Float)
        || (boolean.class.equals(type) && item instanceof Boolean);
  }

  private static Double toDouble(Object value) {
    if (value == null) return null;
    if (value instanceof Double doubleValue) return doubleValue;
    return Double.parseDouble(value.toString());
  }
}
