package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.MadeClasses;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * An object a record has is drawn as part of its form: its inputs go by the flattened name ({@code
 * address-city}), and the browser sends them next to the object as it was sent. They are what the
 * user edited, so they go over it, at any depth, before anybody asks what the user may write. One
 * that says what was there already changes nothing: a client may have edited the object itself.
 */
final class FlattenedNames {

  private static final int MAX_DEPTH = 8;

  private FlattenedNames() {}

  /**
   * {@code state} of a {@code type} with its flattened names inside the objects they are of. The
   * same map when there is none. {@code held}: the record, whose objects may be of a class that
   * extends the declared one; {@code was}: what it says.
   */
  static Map<String, Object> within(
      Class<?> type, Map<String, Object> state, Object held, Map<?, ?> was) {
    return within(type, state, held, was, 0);
  }

  private static Map<String, Object> within(
      Class<?> type, Map<String, Object> state, Object held, Map<?, ?> was, int depth) {
    if (type == null || state == null || depth > MAX_DEPTH) {
      return state;
    }
    Map<String, Object> out = null;
    for (var field : getAllFields(type)) {
      var inner = objectOf(field, held);
      if (inner == null) {
        continue;
      }
      var name = field.getName();
      var value = state.get(name);
      if (value != null && !(value instanceof Map<?, ?>)) {
        continue;
      }
      var prefix = name + "-";
      var names = new ArrayList<String>();
      for (var key : state.keySet()) {
        if (key != null && key.startsWith(prefix) && key.length() > prefix.length()) {
          names.add(key);
        }
      }
      var object = new LinkedHashMap<String, Object>();
      if (value instanceof Map<?, ?> said) {
        said.forEach((key, one) -> object.put(String.valueOf(key), one));
      }
      // the whole of an inner object first, then what is inside it
      names.sort(Comparator.comparingInt(FlattenedNames::steps));
      var before = was != null && was.get(name) instanceof Map<?, ?> map ? map : null;
      if (before != null && !names.isEmpty() && !state.containsKey(name)) {
        // not sent itself: what no name says of it is as it was
        before.forEach((key, one) -> object.put(String.valueOf(key), one));
      }
      for (var key : names) {
        over(object, key.substring(prefix.length()), state.get(key), before);
      }
      var removed = value == null && before != null && state.containsKey(name);
      if (value == null
          && names.stream()
              .allMatch(
                  key ->
                      isBlank(state.get(key))
                          || (removed
                              && isSame(
                                  state.get(key), in(before, key.substring(prefix.length())))))) {
        // no object, or no longer, and nothing was written for one
        if (!names.isEmpty()) {
          out = out == null ? new LinkedHashMap<>(state) : out;
          out.keySet().removeAll(names);
        }
        continue;
      }
      var whole = within(inner, object, valueOf(field, held), before, depth + 1);
      if (names.isEmpty() && whole == object) {
        continue;
      }
      out = out == null ? new LinkedHashMap<>(state) : out;
      out.keySet().removeAll(names);
      out.put(name, whole);
    }
    return out == null ? state : out;
  }

  private static void over(
      Map<String, Object> object, String name, Object value, Map<?, ?> before) {
    if (value instanceof Map<?, ?> inside && object.get(name) instanceof Map<?, ?>) {
      // the whole of an inner object: name by name, as what is inside it
      inside.forEach((key, one) -> over(object, name + "-" + key, one, before));
      return;
    }
    if (object.containsKey(name) && before != null && isSame(value, before.get(name))) {
      return;
    }
    object.put(name, value);
  }

  /** What {@code map} says of a flattened name. */
  private static Object in(Map<?, ?> map, String name) {
    Object at = map;
    for (var step : name.split("-")) {
      at = at instanceof Map<?, ?> inside ? inside.get(step) : null;
    }
    return at;
  }

  private static boolean isSame(Object value, Object before) {
    return (isBlank(value) && isBlank(before))
        || String.valueOf(value).equals(String.valueOf(before));
  }

  private static int steps(String key) {
    return (int) key.chars().filter(c -> c == '-').count();
  }

  private static boolean isBlank(Object value) {
    return value == null
        || (value instanceof String text && text.isEmpty())
        || (value instanceof Collection<?> all && all.isEmpty())
        || (value instanceof Map<?, ?> map
            && map.values().stream().allMatch(FlattenedNames::isBlank));
  }

  /** The class of the one object {@code field} has, or null when it has none, or several. */
  private static Class<?> objectOf(Field field, Object held) {
    if (Modifier.isStatic(field.getModifiers())) {
      return null;
    }
    var value = valueOf(field, held);
    if (value != null && FieldAccess.isApplicationType(MadeClasses.real(value.getClass()))) {
      return MadeClasses.real(value.getClass());
    }
    var type =
        Optional.class.equals(field.getType())
                && field.getGenericType() instanceof ParameterizedType of
                && of.getActualTypeArguments()[0] instanceof Class<?> element
            ? element
            : field.getType();
    return FieldAccess.isApplicationType(type) ? type : null;
  }

  private static Object valueOf(Field field, Object held) {
    if (held == null || !field.getDeclaringClass().isInstance(held)) {
      return null;
    }
    var value = FieldAccess.valueIn(field, held);
    return value instanceof Optional<?> optional ? optional.orElse(null) : value;
  }
}
