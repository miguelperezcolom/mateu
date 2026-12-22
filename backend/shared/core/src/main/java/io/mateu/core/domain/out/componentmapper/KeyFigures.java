package io.mateu.core.domain.out.componentmapper;

import io.mateu.core.infra.reflection.LegacyDateTimes;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.data.Amount;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.FieldStereotype;
import java.lang.reflect.Field;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;

/**
 * What a {@code @KPI} field is, for the client to write its value in the UI's locale: a date, a
 * date-time, a time or an amount of money. Any other type travels as its text.
 */
public final class KeyFigures {

  private KeyFigures() {}

  /** The type of a key figure the client formats, or null for one it shows as it comes. */
  public static FieldDataType typeOf(Field field) {
    var type = field.getType();
    if (Amount.class.isAssignableFrom(type)) {
      return FieldDataType.money;
    }
    if (type == LocalDate.class) {
      return FieldDataType.date;
    }
    if (type == LocalTime.class) {
      return FieldDataType.time;
    }
    if (type == LocalDateTime.class
        || type == OffsetDateTime.class
        || type == Instant.class
        || LegacyDateTimes.handles(type)) {
      return FieldDataType.dateTime;
    }
    if ((type.isPrimitive() && type != boolean.class && type != char.class
            || Number.class.isAssignableFrom(type))
        && MetaAnnotations.isPresent(field, Stereotype.class)
        && MetaAnnotations.find(field, Stereotype.class).value() == FieldStereotype.money) {
      return FieldDataType.money;
    }
    return null;
  }

  /** The value as plain text: an ISO date, a number, {@code 1552.0 EUR} for an amount. */
  static String textOf(Object value) {
    if (value == null) {
      return "";
    }
    if (value instanceof Amount amount) {
      return amount.currency() == null
          ? String.valueOf(amount.value())
          : amount.value() + " " + amount.currency();
    }
    if (value instanceof BigDecimal number) {
      return number.toPlainString();
    }
    return LegacyDateTimes.handles(value.getClass())
        ? LegacyDateTimes.format(value)
        : value.toString();
  }

  /** The amount's own locale, or null. */
  static String localeOf(Object value) {
    return value instanceof Amount amount ? amount.locale() : null;
  }
}
