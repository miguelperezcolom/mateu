package io.mateu.core.infra.reflection.read;

import static io.mateu.core.infra.reflection.ClassLoaders.forName;

import io.mateu.core.domain.ports.InstanceFactory;
import io.mateu.uidl.interfaces.HttpRequest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Map;

public class TypeCoercionHelper {

  public static Object getActualValue(
      Class targetType, Object value, InstanceFactory instanceFactory, HttpRequest httpRequest)
      throws Exception {
    // A cleared control reports an empty string, and for anything that is not a String that is not
    // a value — it is the absence of one. Parsing it instead throws (LocalDate.parse(""),
    // Enum.valueOf(type, ""), new BigDecimal("")), and the hydration above logs the failure at
    // DEBUG and moves on, so the field silently keeps what it held: the user clears a date, saves,
    // and the old date is still there with nothing on screen saying so. Read as the absence it is,
    // it takes the null branch below — which already answers a primitive with its zero, since a
    // primitive cannot hold an absence.
    if (value instanceof String string && string.isBlank() && !String.class.equals(targetType)) {
      value = null;
    }
    if (value == null) {
      if (int.class.equals(targetType)) return 0;
      if (long.class.equals(targetType)) return 0L;
      if (short.class.equals(targetType)) return (short) 0;
      if (byte.class.equals(targetType)) return (byte) 0;
      if (float.class.equals(targetType)) return 0f;
      if (double.class.equals(targetType)) return 0.0;
      if (boolean.class.equals(targetType)) return false;
      return null;
    }
    if (targetType.equals(value.getClass())) {
      return value;
    }
    // numeric coercion without string round-trip — the JS client integerizes whole doubles
    // (343.0 travels as 343), and parseInt/parseLong choke on decimal renderings like "343.0"
    if (value instanceof Number number) {
      if (int.class.equals(targetType) || Integer.class.equals(targetType))
        return number.intValue();
      if (long.class.equals(targetType) || Long.class.equals(targetType)) return number.longValue();
      if (short.class.equals(targetType) || Short.class.equals(targetType))
        return number.shortValue();
      if (byte.class.equals(targetType) || Byte.class.equals(targetType)) return number.byteValue();
      if (double.class.equals(targetType) || Double.class.equals(targetType))
        return number.doubleValue();
      if (float.class.equals(targetType) || Float.class.equals(targetType))
        return number.floatValue();
      if (BigDecimal.class.equals(targetType)) return new BigDecimal(number.toString());
      if (java.math.BigInteger.class.equals(targetType))
        return new BigDecimal(number.toString()).toBigInteger();
    }
    if (io.mateu.core.infra.reflection.LegacyDateTimes.handles(targetType)) {
      return io.mateu.core.infra.reflection.LegacyDateTimes.parse(value, targetType);
    }
    if (int.class.equals(targetType)) return Integer.parseInt("" + value);
    if (short.class.equals(targetType) || Short.class.equals(targetType))
      return Short.parseShort(("" + value).trim());
    if (byte.class.equals(targetType) || Byte.class.equals(targetType))
      return Byte.parseByte(("" + value).trim());
    if (long.class.equals(targetType)) return Long.parseLong("" + value);
    if (double.class.equals(targetType)) return Double.parseDouble("" + value);
    if (float.class.equals(targetType)) return Float.parseFloat("" + value);
    if (boolean.class.equals(targetType)) return Boolean.parseBoolean("" + value);
    if (Integer.class.equals(targetType)) return Integer.parseInt("" + value);
    if (Long.class.equals(targetType)) return Long.parseLong("" + value);
    if (Double.class.equals(targetType)) return Double.parseDouble("" + value);
    if (Float.class.equals(targetType)) return Float.parseFloat("" + value);
    if (BigDecimal.class.equals(targetType)) return new BigDecimal("" + value);
    if (java.math.BigInteger.class.equals(targetType))
      return new java.math.BigInteger(("" + value).trim());
    if (java.io.File.class.equals(targetType)) return new java.io.File("" + value);
    if (Boolean.class.equals(targetType)) return Boolean.parseBoolean("" + value);
    if (LocalDate.class.equals(targetType)) return LocalDate.parse("" + value);
    if (LocalDateTime.class.equals(targetType)) return LocalDateTime.parse("" + value);
    if (LocalTime.class.equals(targetType)) return LocalTime.parse("" + value);
    if (java.util.UUID.class.equals(targetType)) return java.util.UUID.fromString("" + value);
    if (targetType.isEnum()) return Enum.valueOf(targetType, "" + value);
    if (Class.class.equals(targetType)) return forName("" + value);
    if (Map.class.isAssignableFrom(value.getClass())) {
      return instanceFactory
          .createInstance(targetType.getName(), (Map<String, Object>) value, httpRequest)
          .toFuture()
          .get();
    }
    return value;
  }
}
