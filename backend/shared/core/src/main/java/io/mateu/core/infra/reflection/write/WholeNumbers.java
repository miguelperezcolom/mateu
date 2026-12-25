package io.mateu.core.infra.reflection.write;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.InjectionAnnotations;
import io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor;
import io.mateu.core.domain.out.componentmapper.TranslatorContext;
import io.mateu.core.infra.declarative.BuiltInTexts;
import io.mateu.core.infra.declarative.orchestrators.crud.NumbersDoNotFit;
import io.mateu.core.infra.reflection.OptionalFields;
import io.mateu.core.infra.reflection.read.AllFieldsProvider;
import io.mateu.core.infra.reflection.read.HolderFieldChecker;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Whether the numbers a client sends fit the whole-number fields they are for ({@code int}, {@code
 * long}, {@code short}, {@code byte}, {@code BigInteger}). Each way of writing a field had an
 * answer of its own for one that doesn't — a zero, the fraction cut off, another number, the value
 * the field had, the whole row left out — and the save said it went well. Refused instead, all of
 * them at once, before anything is built.
 */
public final class WholeNumbers {

  private record Limits(BigDecimal min, BigDecimal max) {
    static Limits of(long min, long max) {
      return new Limits(BigDecimal.valueOf(min), BigDecimal.valueOf(max));
    }
  }

  private static final Limits INT = Limits.of(Integer.MIN_VALUE, Integer.MAX_VALUE);
  private static final Limits LONG = Limits.of(Long.MIN_VALUE, Long.MAX_VALUE);
  private static final Limits SHORT = Limits.of(Short.MIN_VALUE, Short.MAX_VALUE);
  private static final Limits BYTE = Limits.of(Byte.MIN_VALUE, Byte.MAX_VALUE);

  private static final Map<Class<?>, Limits> LIMITS =
      Map.of(
          int.class, INT,
          Integer.class, INT,
          long.class, LONG,
          Long.class, LONG,
          short.class, SHORT,
          Short.class, SHORT,
          byte.class, BYTE,
          Byte.class, BYTE,
          BigInteger.class, new Limits(null, null));

  private WholeNumbers() {}

  /** False only for a number that {@code type}, one of whole numbers, can't hold as it is. */
  public static boolean fits(Class<?> type, Object value) {
    var limits = LIMITS.get(type);
    if (limits == null) {
      return true;
    }
    BigDecimal number;
    try {
      if (value instanceof Number sent) {
        number = new BigDecimal(sent.toString());
      } else if (value instanceof String text) {
        number = new BigDecimal(text.trim());
        if (!text.trim().matches("[+-]?\\d+")) {
          return false; // "3.5", "1e3": a number, and none that a whole-number field reads
        }
      } else {
        return true;
      }
    } catch (NumberFormatException notANumber) {
      return true;
    }
    if (limits.min() != null
        && (number.compareTo(limits.min()) < 0 || number.compareTo(limits.max()) > 0)) {
      return false;
    }
    return number.signum() == 0 || number.stripTrailingZeros().scale() <= 0;
  }

  /**
   * {@code data}, what a {@code type} is built from. Refused, naming each number that won't fit;
   * but one that the page's address says, which nobody typed, is left out and the page opens.
   */
  public static Map<String, Object> checked(
      Class<?> type, Map<String, Object> data, HttpRequest httpRequest) {
    if (data == null || data.isEmpty() || !FieldAccess.isApplicationType(type)) {
      return data;
    }
    var found = new ArrayList<Misfit>();
    collect(type, data, "", null, "", found);
    if (found.isEmpty()) {
      return data;
    }
    var kept = new LinkedHashMap<>(data);
    found.removeIf(
        misfit -> {
          var ofTheAddress = isOfTheAddress(misfit.id(), data.get(misfit.id()), httpRequest);
          if (ofTheAddress) {
            kept.remove(misfit.id());
          }
          return ofTheAddress;
        });
    if (found.isEmpty()) {
      return kept;
    }
    var violations = new ArrayList<String>();
    var byField = new LinkedHashMap<String, String>();
    TranslatorContext.within(
        httpRequest,
        () -> {
          for (var misfit : found) {
            var said =
                FieldMetadataExtractor.getLabel(misfit.field())
                    + ": "
                    + message(misfit.type(), httpRequest);
            if (misfit.list() == null) {
              byField.putIfAbsent(misfit.id(), message(misfit.type(), httpRequest));
              violations.add(said);
            } else {
              // as the constraint check words a row's: "Lines 2 · Quantity: …"
              byField.putIfAbsent(misfit.id(), misfit.rows() + " · " + said);
              violations.add(
                  FieldMetadataExtractor.getLabel(misfit.list())
                      + " "
                      + misfit.rows()
                      + " · "
                      + said);
            }
          }
          return null;
        });
    throw new NumbersDoNotFit(violations, byField);
  }

  /** Whether the text {@code value} is the query's {@code name}, or a segment of the path. */
  private static boolean isOfTheAddress(String name, Object value, HttpRequest httpRequest) {
    if (httpRequest == null || !(value instanceof String text)) {
      return false;
    }
    try {
      var rq = httpRequest.runActionRq();
      return text.equals(httpRequest.getParameterValue(name))
          || (rq != null
              && rq.route() != null
              && List.of(rq.route().split("[?#]", 2)[0].split("/")).contains(text));
    } catch (RuntimeException noAddress) {
      return false;
    }
  }

  /**
   * @param id the id its error goes by: the input's, or its list's for a number in a row
   * @param list the list its row is in, or null
   */
  private record Misfit(Field field, Class<?> type, String id, Field list, String rows) {}

  private static void collect(
      Class<?> type, Map<?, ?> data, String prefix, Field list, String rows, List<Misfit> found) {
    for (var field : AllFieldsProvider.getAllFields(type)) {
      var value = data.get(field.getName());
      if (value == null
          || Modifier.isStatic(field.getModifiers())
          || InjectionAnnotations.isInjected(field)
          || HolderFieldChecker.isNonDataHolder(field)) {
        continue;
      }
      var id = list == null ? prefix + field.getName() : prefix;
      if (value instanceof Collection<?> values) {
        var element = elementOf(field);
        if (element == null) {
          continue;
        }
        int position = 0;
        for (var one : values) {
          position++;
          if (!fits(element, one)) {
            found.add(new Misfit(field, element, id, list, rows));
          } else if (one instanceof Map<?, ?> row && FieldAccess.isApplicationType(element)) {
            collect(
                element,
                row,
                id,
                list == null ? field : list,
                rows.isEmpty() ? "" + position : rows + "." + position,
                found);
          }
        }
        continue;
      }
      var declared = OptionalFields.valueType(field);
      if (!fits(declared, value)) {
        found.add(new Misfit(field, declared, id, list, rows));
      } else if (value instanceof Map<?, ?> object && FieldAccess.isApplicationType(declared)) {
        collect(declared, object, list == null ? id + "-" : prefix, list, rows, found);
      }
    }
  }

  private static Class<?> elementOf(Field field) {
    if (field.getType().isArray()) {
      return field.getType().getComponentType();
    }
    return Collection.class.isAssignableFrom(field.getType())
            && field.getGenericType() instanceof ParameterizedType of
            && of.getActualTypeArguments().length == 1
            && of.getActualTypeArguments()[0] instanceof Class<?> element
        ? element
        : null;
  }

  private static String message(Class<?> type, HttpRequest httpRequest) {
    var limits = LIMITS.get(type);
    return limits.min() == null
        ? BuiltInTexts.translate("Must be a whole number", httpRequest)
        : BuiltInTexts.translate("Must be a whole number between {0} and {1}", httpRequest)
            .replace("{0}", limits.min().toPlainString())
            .replace("{1}", limits.max().toPlainString());
  }
}
