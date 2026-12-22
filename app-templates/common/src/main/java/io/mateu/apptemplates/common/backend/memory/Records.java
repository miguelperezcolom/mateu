package io.mateu.apptemplates.common.backend.memory;

import java.lang.reflect.RecordComponent;
import java.util.LinkedHashMap;
import java.util.Map;

/** Reads and copies records by component name — what a generic in-memory store needs. */
public final class Records {

  private Records() {}

  public static Object get(Object record, String component) {
    for (RecordComponent c : record.getClass().getRecordComponents()) {
      if (c.getName().equals(component)) {
        try {
          var accessor = c.getAccessor();
          accessor.setAccessible(true);
          return accessor.invoke(record);
        } catch (ReflectiveOperationException e) {
          throw new IllegalStateException(e);
        }
      }
    }
    throw new IllegalArgumentException(
        record.getClass().getSimpleName() + " has no component " + component);
  }

  public static boolean has(Class<?> type, String component) {
    for (RecordComponent c : type.getRecordComponents()) {
      if (c.getName().equals(component)) {
        return true;
      }
    }
    return false;
  }

  public static Map<String, Object> values(Object record) {
    var out = new LinkedHashMap<String, Object>();
    for (RecordComponent c : record.getClass().getRecordComponents()) {
      out.put(c.getName(), get(record, c.getName()));
    }
    return out;
  }

  /** A copy of {@code record} with some components replaced. */
  @SuppressWarnings("unchecked")
  public static <T> T with(T record, Map<String, Object> changes) {
    var components = record.getClass().getRecordComponents();
    var types = new Class<?>[components.length];
    var args = new Object[components.length];
    for (int i = 0; i < components.length; i++) {
      types[i] = components[i].getType();
      args[i] =
          changes.containsKey(components[i].getName())
              ? changes.get(components[i].getName())
              : get(record, components[i].getName());
    }
    try {
      var constructor = record.getClass().getDeclaredConstructor(types);
      constructor.setAccessible(true);
      return (T) constructor.newInstance(args);
    } catch (ReflectiveOperationException e) {
      throw new IllegalStateException(e);
    }
  }

  public static <T> T with(T record, String component, Object value) {
    var changes = new LinkedHashMap<String, Object>();
    changes.put(component, value);
    return with(record, changes);
  }
}
