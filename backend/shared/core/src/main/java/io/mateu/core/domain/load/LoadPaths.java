package io.mateu.core.domain.load;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.List;
import java.util.Map;

/**
 * How a part that loads after the page reads a value and writes it as a key: the same rules as the
 * browser's {@code pathOf} and {@code keyText} (libs/mateu {@code deferredParts.ts}), pinned by
 * {@code conformance/client/deferred-parts.json}.
 */
public final class LoadPaths {

  /** What {@link #pathOf} answers when there is nothing there; null is a value that is null. */
  public static final Object MISSING =
      new Object() {
        @Override
        public String toString() {
          return "missing";
        }
      };

  private LoadPaths() {}

  /**
   * A dot path into a value ({@code data.items}, {@code items.0.name}); none or blank = the value
   * itself. A segment is a key of a map or, on a list, a decimal index; {@link #MISSING} otherwise.
   */
  public static Object pathOf(Object value, String path) {
    if (path == null || path.isBlank()) {
      return value;
    }
    var at = value;
    for (var segment : path.split("\\.", -1)) {
      if (at instanceof List<?> list) {
        var index = indexOf(segment);
        if (index < 0 || index >= list.size()) {
          return MISSING;
        }
        at = list.get(index);
      } else if (at instanceof Map<?, ?> map) {
        if (!map.containsKey(segment)) {
          return MISSING;
        }
        at = map.get(segment);
      } else {
        return MISSING;
      }
    }
    return at;
  }

  private static int indexOf(String segment) {
    if (!segment.matches("0|[1-9][0-9]{0,8}")) {
      return -1;
    }
    return Integer.parseInt(segment);
  }

  /** A key value as text, the same in every language; null when it is no key. */
  public static String keyText(Object value) {
    if (value instanceof CharSequence text) {
      return text.isEmpty() ? null : text.toString();
    }
    if (value instanceof Character one) {
      return one.toString();
    }
    if (value instanceof Boolean flag) {
      return flag.toString();
    }
    if (value instanceof Enum<?> constant) {
      return constant.name();
    }
    if (value instanceof java.util.UUID id) {
      return id.toString();
    }
    if (value instanceof BigInteger
        || value instanceof Long
        || value instanceof Integer
        || value instanceof Short
        || value instanceof Byte) {
      return value.toString();
    }
    if (value instanceof BigDecimal decimal) {
      return numberText(decimal);
    }
    if (value instanceof Number number) {
      var real = number.doubleValue();
      return Double.isNaN(real) || Double.isInfinite(real)
          ? null
          : numberText(new BigDecimal(number.toString()));
    }
    return null;
  }

  /** As a browser writes a number: whole ones by their digits, tiny ones with an exponent. */
  private static String numberText(BigDecimal number) {
    if (number.signum() == 0) {
      return "0";
    }
    var shortest = number.stripTrailingZeros();
    var digits = shortest.unscaledValue().abs().toString();
    var exponent = digits.length() - shortest.scale() - 1;
    if (exponent > -7 && exponent < 21) {
      return shortest.toPlainString();
    }
    return (shortest.signum() < 0 ? "-" : "")
        + digits.charAt(0)
        + (digits.length() > 1 ? "." + digits.substring(1) : "")
        + (exponent < 0 ? "e-" : "e+")
        + Math.abs(exponent);
  }
}
