package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.Records;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * The last look at an answer, before it is written: an object of the application that is still in
 * it, wherever it is, goes as its user may read it. Whoever puts one in an answer does this
 * already; this is for the place nobody thought of, and says so in the log. What is a text or a map
 * by now cannot be told, and is up to whoever made it.
 */
@Slf4j
public final class LastLook {

  private static final Set<String> SAID = ConcurrentHashMap.newKeySet();

  private LastLook() {}

  /** {@code increment}, or a copy of it without what its user may not read. */
  public static UIIncrementDto at(UIIncrementDto increment, HttpRequest httpRequest) {
    return increment == null ? null : (UIIncrementDto) look(increment, httpRequest);
  }

  private static Object look(Object value, HttpRequest httpRequest) {
    if (value == null || value instanceof String || value instanceof Number) {
      return value;
    }
    if (value instanceof Collection<?> all) {
      List<Object> out = null;
      int i = 0;
      for (var one : all) {
        var seen = look(one, httpRequest);
        if (seen != one && out == null) {
          out = new ArrayList<>(all);
        }
        if (out != null) {
          out.set(i, seen);
        }
        i++;
      }
      return out == null ? value : out;
    }
    if (value instanceof Map<?, ?> map) {
      if (map.keySet().stream()
          .anyMatch(key -> key != null && FieldAccess.isApplicationType(key.getClass()))) {
        return DataMapper.readableValue(map, httpRequest);
      }
      Map<Object, Object> out = null;
      for (var entry : map.entrySet()) {
        var seen = look(entry.getValue(), httpRequest);
        if (seen != entry.getValue()) {
          out = out == null ? new LinkedHashMap<>(map) : out;
          out.put(entry.getKey(), seen);
        }
      }
      return out == null ? value : out;
    }
    if (value instanceof Record && value.getClass().getName().startsWith("io.mateu.dtos.")) {
      Map<String, Object> changed = null;
      for (var component : Records.components(value.getClass())) {
        if (component.getType().isPrimitive() || component.getType() == String.class) {
          continue;
        }
        Object held;
        try {
          held = component.getAccessor().invoke(value);
        } catch (ReflectiveOperationException unreachable) {
          throw new IllegalStateException(unreachable);
        }
        var seen = look(held, httpRequest);
        if (seen != held) {
          changed = changed == null ? new LinkedHashMap<>() : changed;
          changed.put(component.getName(), seen);
        }
      }
      return changed == null ? value : Records.with(value, changed);
    }
    if (value instanceof java.util.Optional<?> optional) {
      var seen = look(optional.orElse(null), httpRequest);
      return seen == optional.orElse(null) ? value : java.util.Optional.ofNullable(seen);
    }
    Object seen;
    try {
      seen = DataMapper.readableValue(value, httpRequest);
    } catch (RuntimeException unreadable) {
      // an answer that was fine is still one, and what cannot be told is not sent
      log.warn("An object of {} of an answer was left out", value.getClass().getName(), unreadable);
      return null;
    }
    if (seen != value && SAID.add(value.getClass().getName())) {
      log.warn(
          "An answer had an object of {} with something its user may not read, and it was taken"
              + " out at the last moment. Please tell the authors of Mateu where it came from.",
          value.getClass().getName());
    }
    return seen;
  }
}
