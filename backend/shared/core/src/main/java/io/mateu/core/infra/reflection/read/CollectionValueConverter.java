package io.mateu.core.infra.reflection.read;

import static io.mateu.core.domain.BasicTypeChecker.isBasic;
import static io.mateu.core.infra.JsonSerializer.listFromJson;
import static io.mateu.core.infra.JsonSerializer.pojoFromJson;
import static io.mateu.core.infra.JsonSerializer.toJson;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.domain.ports.InstanceFactory;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;

@Slf4j
final class CollectionValueConverter {

  static Object convertListValue(
      Field f, Object rawValue, InstanceFactory instanceFactory, HttpRequest httpRequest)
      throws Exception {
    if (holdsLists(f)) {
      return elementsOf(f.getGenericType(), rawValue);
    }
    if (FileChecker.isFile(f)) {
      List t = new ArrayList();
      List<Map<String, Object>> files = (List) rawValue;
      for (Map<String, Object> o : files) {
        t.add(toFile(f, getGenericClass(f.getGenericType()), o));
      }
      return t;
    }
    if (Integer.class.equals(getGenericClass(f.getGenericType()))) {
      List t = new ArrayList();
      for (Object v : (List) rawValue) {
        t.add(v instanceof String ? Integer.parseInt((String) v) : v);
      }
      return t;
    }
    if (Double.class.equals(getGenericClass(f.getGenericType()))) {
      List t = new ArrayList();
      for (Object v : (List) rawValue) {
        if (v instanceof String) v = Double.parseDouble((String) v);
        else if (v instanceof Integer) v = ((Integer) v).doubleValue();
        t.add(v);
      }
      return t;
    }
    if (getGenericClass(f.getGenericType()).isEnum()) {
      List value = new ArrayList();
      ((List<String>) rawValue)
          .stream()
              .map(
                  m -> {
                    try {
                      return Enum.valueOf(
                          (Class<? extends Enum>) getGenericClass(f.getGenericType()), m);
                    } catch (Exception e) {
                      log.error("Failed to convert enum value {}", m, e);
                    }
                    return null;
                  })
              .filter(v -> v != null)
              .forEach(value::add);
      return value;
    }
    if (URL.class.equals(getGenericClass(f.getGenericType()))) {
      List value = new ArrayList();
      ((List<String>) rawValue)
          .stream()
              .map(
                  m -> {
                    try {
                      return new URL(m);
                    } catch (Exception e) {
                      log.error("Failed to convert URL {}", m, e);
                    }
                    return null;
                  })
              .filter(v -> v != null)
              .forEach(value::add);
      return value;
    }
    if (!isBasic(getGenericClass(f.getGenericType()))) {
      List value = new ArrayList();
      ((List<Object>) rawValue)
          .stream()
              .map(
                  m -> {
                    try {
                      if (getGenericClass(f.getGenericType()).isInstance(m)) {
                        return m; // made already, of its own class
                      }
                      return pojoFromJson(toJson(m), getGenericClass(f.getGenericType()));
                    } catch (Exception e) {
                      log.error("Failed to convert pojo for field {}", f.getName(), e);
                    }
                    return null;
                  })
              .filter(v -> v != null)
              .forEach(value::add);
      return value;
    }
    return rawValue;
  }

  /** {@code raw} as {@code type} says, but for what is made already, of its own class. */
  private static Object elementsOf(java.lang.reflect.Type type, Object raw) {
    if (raw instanceof java.util.Collection<?> all
        && type instanceof java.lang.reflect.ParameterizedType of
        && of.getActualTypeArguments().length == 1
        && holdsMade(all)) {
      var element = of.getActualTypeArguments()[0];
      var out = new ArrayList<Object>();
      all.forEach(one -> out.add(elementsOf(element, one)));
      return java.util.Set.class.isAssignableFrom((Class<?>) of.getRawType())
          ? new java.util.LinkedHashSet<>(out)
          : out;
    }
    if (raw == null || type instanceof Class<?> declared && declared.isInstance(raw)) {
      return raw;
    }
    return listFromJson(toJson(raw), type);
  }

  private static boolean holdsMade(java.util.Collection<?> all) {
    return all.stream()
        .anyMatch(
            one ->
                one instanceof java.util.Collection<?> inner
                    ? holdsMade(inner)
                    : one != null
                        && io.mateu.core.domain.FieldAccess.isApplicationType(one.getClass()));
  }

  /** A list of lists (or of anything else that says of what): each element as it is declared. */
  private static boolean holdsLists(Field f) {
    return f.getGenericType() instanceof java.lang.reflect.ParameterizedType list
        && list.getActualTypeArguments().length == 1
        && list.getActualTypeArguments()[0] instanceof java.lang.reflect.ParameterizedType element
        && element.getRawType() instanceof Class<?> raw
        && java.util.Collection.class.isAssignableFrom(raw);
  }

  static Object convertArrayValue(
      Field f, List<?> l, InstanceFactory instanceFactory, HttpRequest httpRequest)
      throws Exception {
    return ArrayValueConverter.convertArrayValue(f, l, instanceFactory, httpRequest);
  }

  static Map<String, Object> extractFirstMap(Object value) {
    if (Map.class.isAssignableFrom(value.getClass())) {
      return (Map<String, Object>) value;
    } else if (List.class.isAssignableFrom(value.getClass())) {
      var list = ((List<Map<String, Object>>) value);
      return list.size() > 0 ? list.get(0) : null;
    }
    return null;
  }

  private static Object toFile(Field f, Class<?> genericType, Map<String, Object> value) {
    return null;
  }
}
