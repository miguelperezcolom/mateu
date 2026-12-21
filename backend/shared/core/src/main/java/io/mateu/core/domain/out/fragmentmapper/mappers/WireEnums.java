package io.mateu.core.domain.out.fragmentmapper.mappers;

import java.util.Locale;
import lombok.extern.slf4j.Slf4j;

/**
 * Converts a uidl enum constant into its wire twin by name, tolerantly.
 *
 * <p>The uidl enums (what a Java app or a YAML page authors) and the wire DTO enums are separate
 * types that are meant to agree, and sometimes do not: {@code ButtonStyle} has a {@code none} that
 * {@code ButtonStyleDto} lacks. A strict {@code Dto.valueOf(value.name())} turned that one value
 * into an {@code IllegalArgumentException} that took the WHOLE page down. Here {@code none} means
 * "not set" (the wire's absent value, so the renderer's default), the match ignores case, and a
 * value with no wire twin is logged and sent as absent instead of crashing.
 */
@Slf4j
final class WireEnums {

  private WireEnums() {}

  static <E extends Enum<E>> E toWire(Enum<?> value, Class<E> wireType) {
    if (value == null) {
      return null;
    }
    return toWire(value.name(), wireType);
  }

  static <E extends Enum<E>> E toWire(String name, Class<E> wireType) {
    if (name == null || name.isBlank()) {
      return null;
    }
    var wanted = name.trim();
    for (var constant : wireType.getEnumConstants()) {
      if (constant.name().equalsIgnoreCase(wanted)) {
        return constant;
      }
    }
    if (!"none".equals(wanted.toLowerCase(Locale.ROOT))) {
      log.warn(
          "\"{}\" has no {} on the wire; sending it as not set", wanted, wireType.getSimpleName());
    }
    return null;
  }
}
