package io.mateu.core.infra.reflection.read;

import static io.mateu.core.infra.reflection.read.CollectionValueConverter.convertArrayValue;
import static io.mateu.core.infra.reflection.read.CollectionValueConverter.convertListValue;
import static io.mateu.core.infra.reflection.read.CollectionValueConverter.extractFirstMap;
import static io.mateu.core.infra.reflection.read.FieldByNameProvider.getFieldByName;
import static io.mateu.core.infra.reflection.read.FileChecker.isFile;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValue;

import io.mateu.core.domain.ports.InstanceFactory;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class ActualValueExtractor {

  private static boolean checkInjected(Object viewInstance, String fieldName) {
    Field field = getFieldByName(viewInstance.getClass(), fieldName);
    return field != null
        && (io.mateu.core.domain.InjectionAnnotations.isInjected(field)
            || Modifier.isFinal(field.getModifiers()));
  }

  public static Object getActualValue(
      Map.Entry<String, Object> entry,
      Object object,
      InstanceFactory instanceFactory,
      HttpRequest httpRequest)
      throws Exception {
    Object targetValue = entry.getValue();
    Field f = getFieldByName(object.getClass(), entry.getKey());
    if (f == null) {
      return targetValue;
    }
    if (checkInjected(object, f.getName())) {
      // a final/injected field keeps what the server put there: the client's map is never poured
      // into the held object (it used to set every editable field of it — of a bean possibly
      // shared by every request — and null the ones the map lacked; GA round 2, J3)
      return getValue(f, object);
    }
    if (targetValue == null) {
      return absentCollectionAsEmpty(f);
    }
    if (entry.getValue() != null) {
      if (entry.getValue() instanceof Component) return null;
      if (HolderFieldChecker.isNonDataHolder(f)) return null;
      if (SearchableIdsConverter.applies(f, entry.getValue())) {
        return SearchableIdsConverter.convert(
            f, (java.util.Collection<?>) entry.getValue(), instanceFactory, httpRequest);
      }
      if (holdsEnums(f)) {
        // left as sent: the writer's enum-collection conversion (FieldValueConverter) takes a
        // list OR a comma-joined string (a URL restore) and drops stale constants. The generic
        // list/array converters below cast a String to a List (ClassCastException) and let one
        // stale constant throw — either way hydration swallowed it and the whole selection was
        // lost.
        return entry.getValue();
      }
      if (!isFile(f) && ScalarCollectionConverter.applies(f, entry.getValue())) {
        // a List/Set/array of plain values: each element as the type the field declares, in the
        // collection shape it declares (a Set and a long[] could not be written at all, a
        // List<Long> got the JSON Integers as they came)
        return ScalarCollectionConverter.convert(
            f, (java.util.Collection<?>) entry.getValue(), instanceFactory, httpRequest);
      }
      if (List.class.isAssignableFrom(f.getType())) {
        return convertListValue(f, entry.getValue(), instanceFactory, httpRequest);
      }
      if (f.getType().isArray() && List.class.isAssignableFrom(entry.getValue().getClass())) {
        return convertArrayValue(
            f, (java.util.List) entry.getValue(), instanceFactory, httpRequest);
      }
      if (Map.class.isAssignableFrom(f.getType())) {
        targetValue =
            CollectionValueConverter.typedMap(f.getGenericType(), entry.getValue(), httpRequest);
      } else if (!f.getType().isAssignableFrom(entry.getValue().getClass())) {
        if (isFile(f)) {
          Map<String, Object> value = extractFirstMap(entry.getValue());
          targetValue = value == null ? null : toFile(f, f.getType(), value);
        } else if (entry.getValue() instanceof String) {
          targetValue =
              TypeCoercionHelper.getActualValue(
                  f.getType(), entry.getValue(), instanceFactory, httpRequest);
        } else if (java.util.Optional.class.equals(f.getType())
            && entry.getValue() instanceof Map
            && f.getGenericType() instanceof java.lang.reflect.ParameterizedType of
            && of.getActualTypeArguments()[0] instanceof Class<?> element) {
          targetValue =
              java.util.Optional.ofNullable(
                  CollectionValueConverter.objectOf(entry.getValue(), element, httpRequest));
        } else if (entry.getValue() instanceof Map) {
          targetValue =
              CollectionValueConverter.objectOf(entry.getValue(), f.getType(), httpRequest);
        } else if (float.class.equals(f.getType()) || Float.class.equals(f.getType())) {
          if (entry.getValue() instanceof Double doubleValue) {
            targetValue = doubleValue.floatValue();
          }
        } else if (BigDecimal.class.equals(f.getType())) {
          if (entry.getValue() instanceof Double d) targetValue = BigDecimal.valueOf(d);
          else if (entry.getValue() instanceof Integer i) targetValue = BigDecimal.valueOf(i);
          else if (entry.getValue() instanceof Long l) targetValue = BigDecimal.valueOf(l);
          else if (entry.getValue() instanceof Float fl) targetValue = BigDecimal.valueOf(fl);
        }
      }
    }
    return targetValue;
  }

  /** An array, List or Set of enum constants (a multi-choice field). */
  private static boolean holdsEnums(Field f) {
    var type = f.getType();
    if (type.isArray()) {
      return type.getComponentType().isEnum();
    }
    return Collection.class.isAssignableFrom(type)
        && f.getGenericType() instanceof java.lang.reflect.ParameterizedType p
        && p.getActualTypeArguments().length == 1
        && p.getActualTypeArguments()[0] instanceof Class<?> element
        && element.isEnum();
  }

  /**
   * What a collection field should hold when the browser sent nothing for it: an empty one.
   *
   * <p>A scalar can be absent — a user clearing a date means "no date", and null carries that
   * faithfully (see ClearedFieldsHydrationTest). A collection cannot: the browser offers no way to
   * say "no list" as distinct from "an empty list", because a grid with no rows and a lookup with
   * nothing picked are the same thing on screen. Null there is transport noise, and leaving it to
   * travel makes every consumer of the hydrated object responsible for a state the UI cannot even
   * produce — which is how creating a record without adding a row became a NullPointerException on
   * {@code values.stream()} several layers below the form.
   *
   * <p>Holder fields are left alone. They never round-trip as data, so their entry is always null,
   * and writing anything back would destroy the initializer that is the whole point of them. The
   * Hydrater already drops them before this is reached; the check is repeated because this method
   * is reachable from elsewhere and the cost of being wrong here is silent.
   */
  private static Object absentCollectionAsEmpty(Field f) {
    if (HolderFieldChecker.isNonDataHolder(f)) {
      return null;
    }
    var type = f.getType();
    if (Set.class.isAssignableFrom(type)) {
      return new LinkedHashSet<>();
    }
    if (Collection.class.isAssignableFrom(type)) {
      // Also the answer for a bare Collection: a List is the shape everything downstream expects.
      return new ArrayList<>();
    }
    return null;
  }

  private static Object toFile(Field f, Class<?> genericType, Map<String, Object> value) {
    return null;
  }
}
