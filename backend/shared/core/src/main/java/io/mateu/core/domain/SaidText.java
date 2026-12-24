package io.mateu.core.domain;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Array;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.lang.reflect.WildcardType;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;

/**
 * A value as text, for its caller. THE place where one is drawn with its {@code toString()}: a
 * generated one (a record's, Lombok's) says every field, so when some is not the caller's to read
 * nothing is said. One the author wrote is what they want said, as in a title.
 */
@lombok.extern.slf4j.Slf4j
public final class SaidText {

  private static final int MAX_DEPTH = 8;

  private SaidText() {}

  /** Null when there is no value, or when its text would say something hidden from the caller. */
  public static String of(Object value, HttpRequest httpRequest) {
    if (value == null || hides(value, httpRequest)) {
      return null;
    }
    return String.valueOf(value);
  }

  private static boolean hides(Object value, HttpRequest httpRequest) {
    try {
      return hides(value, httpRequest, Collections.newSetFromMap(new IdentityHashMap<>()), 0);
    } catch (RuntimeException unknown) {
      return true; // what cannot be looked at is not said
    }
  }

  private static boolean hides(Object value, HttpRequest rq, Set<Object> seen, int depth) {
    if (value instanceof Optional<?> optional) {
      return hides(optional.orElse(null), rq, seen, depth);
    }
    if (value instanceof Collection<?> collection) {
      return collection.stream().anyMatch(one -> hides(one, rq, seen, depth));
    }
    if (value instanceof Map<?, ?> map) {
      return map.keySet().stream().anyMatch(one -> hides(one, rq, seen, depth))
          || map.values().stream().anyMatch(one -> hides(one, rq, seen, depth));
    }
    if (value instanceof Map.Entry<?, ?> entry) {
      return hides(entry.getKey(), rq, seen, depth) || hides(entry.getValue(), rq, seen, depth);
    }
    if (value instanceof AtomicReference<?> reference) {
      return hides(reference.get(), rq, seen, depth);
    }
    if (value instanceof Object[] array) {
      return Arrays.stream(array).anyMatch(one -> hides(one, rq, seen, depth));
    }
    if (value == null
        || value instanceof Enum<?>
        || !FieldAccess.isApplicationType(value.getClass())
        || !seen.add(value)
        || !isGenerated(value)) {
      return false;
    }
    return depth > MAX_DEPTH
        || getAllFields(value.getClass()).stream()
            .filter(field -> !Modifier.isStatic(field.getModifiers()))
            .anyMatch(
                field ->
                    !FieldAccess.mayRead(value, field, rq)
                        || hides(FieldAccess.valueIn(field, value), rq, seen, depth + 1));
  }

  /**
   * The fields of {@code type} whose value is not said as a whole to the caller: the ones they may
   * not read, and the ones whose text says something they may not. A group's name, or the order of
   * a list, tells of it.
   */
  public static List<String> notSaidWhole(Class<?> type, HttpRequest httpRequest) {
    var out = new ArrayList<>(FieldAccess.unreadable(type, httpRequest));
    getAllFields(type).stream()
        .filter(field -> !Modifier.isStatic(field.getModifiers()))
        .filter(field -> !out.contains(field.getName()))
        .filter(field -> hides(field.getGenericType(), httpRequest))
        .forEach(field -> out.add(field.getName()));
    return out;
  }

  /** Whether the text of a value of {@code type} says something hidden from the caller. */
  public static boolean hides(Type type, HttpRequest httpRequest) {
    return hides(type, httpRequest, new HashSet<>());
  }

  private static boolean hides(Type type, HttpRequest rq, Set<Class<?>> seen) {
    if (type instanceof ParameterizedType of) {
      return Arrays.stream(of.getActualTypeArguments()).anyMatch(one -> hides(one, rq, seen));
    }
    if (type instanceof WildcardType any) {
      return hides(any.getUpperBounds()[0], rq, seen);
    }
    if (!(type instanceof Class<?> c)
        || c.isArray()
        || !FieldAccess.isApplicationType(c)
        || !seen.add(c)) {
      return false;
    }
    return getAllFields(c).stream()
            .filter(field -> !Modifier.isStatic(field.getModifiers()))
            .anyMatch(
                field ->
                    !FieldAccess.mayRead(c, field, rq) || hides(field.getGenericType(), rq, seen))
        && GENERATED.get(c);
  }

  /**
   * Whether {@code type} declares nothing of what it holds: an Object, an interface, a raw Map. One
   * with an order of its own is not ordered by its text.
   */
  public static boolean saysNothing(Type type) {
    if (type instanceof ParameterizedType of) {
      return Arrays.stream(of.getActualTypeArguments()).anyMatch(SaidText::saysNothing);
    }
    if (type instanceof WildcardType any) {
      return saysNothing(any.getUpperBounds()[0]);
    }
    if (type instanceof Class<?> array && array.isArray()) {
      return saysNothing(array.getComponentType());
    }
    return type instanceof Class<?> c
        && !c.isPrimitive() // abstract, for the JVM
        && (c == Object.class
            || c == Optional.class
            || Collection.class.isAssignableFrom(c)
            || Map.class.isAssignableFrom(c)
            || (Modifier.isAbstract(c.getModifiers())
                && !c.isEnum()
                && !Comparable.class.isAssignableFrom(c)
                && FieldAccess.isApplicationName(c.getName())));
  }

  private static final Set<String> UNORDERED = java.util.concurrent.ConcurrentHashMap.newKeySet();

  /**
   * Whether a list of {@code rowClass} is neither sorted nor grouped by {@code field}, for anybody:
   * its declared {@code type} says nothing of what it holds, and the whole list, not only the page
   * at hand, would tell of it. Said once in the log.
   */
  public static boolean isUnordered(Class<?> rowClass, String field, Type type) {
    if (!saysNothing(type)) {
      return false;
    }
    if (UNORDERED.add(rowClass.getName() + "." + field)) {
      log.warn(
          "{} is not sorted or grouped by '{}': it is declared as an Object, an interface or an"
              + " abstract class, which does not say whether its values hold something the user may"
              + " not read. Declare the concrete class, make it Comparable, or use a field of the row"
              + " that holds one of its values.",
          rowClass.getName(),
          field);
    }
    return true;
  }

  /** {@link #isUnordered(Class, String, Type)} for the field of {@code rowClass} of that name. */
  public static boolean isUnordered(Class<?> rowClass, String name) {
    return rowClass != null
        && name != null
        && !name.isBlank()
        && getAllFields(rowClass).stream()
            .filter(field -> field.getName().equals(name))
            .anyMatch(field -> isUnordered(rowClass, name, field.getGenericType()));
  }

  /** Whether the text of what {@code field} has in one of the {@code rows} is not the caller's. */
  public static boolean hiddenInOneOf(Collection<?> rows, Field field, HttpRequest httpRequest) {
    return rows != null
        && !Modifier.isStatic(field.getModifiers())
        && saysNothing(field.getGenericType())
        && rows.stream()
            .filter(row -> field.getDeclaringClass().isInstance(row))
            .anyMatch(row -> hides(FieldAccess.valueIn(field, row), httpRequest));
  }

  /** Per class, by the text of an empty one; when none can be made, as if it were generated. */
  private static final ClassValue<Boolean> GENERATED =
      new ClassValue<>() {
        @Override
        protected Boolean computeValue(Class<?> type) {
          try {
            if (type.getMethod("toString").getDeclaringClass() == Object.class) {
              return false;
            }
            var constructor =
                type.isRecord()
                    ? type.getDeclaredConstructor(
                        Arrays.stream(Records.components(type))
                            .map(java.lang.reflect.RecordComponent::getType)
                            .toArray(Class[]::new))
                    : type.getDeclaredConstructor();
            constructor.setAccessible(true);
            return isGenerated(
                constructor.newInstance(
                    Arrays.stream(constructor.getParameterTypes())
                        .map(one -> Array.get(Array.newInstance(one, 1), 0))
                        .toArray()));
          } catch (ReflectiveOperationException | RuntimeException | LinkageError unknown) {
            return true;
          }
        }
      };

  /**
   * Whether an object's toString is a field dump nobody wrote: a record's, or Lombok's {@code
   * Name(a=1, b=2)} ({@code @Data}, {@code @Value}, {@code @ToString}) — which names nothing, and
   * says every field, the ones the caller may not read too.
   */
  public static boolean isGenerated(Object instance) {
    var type = instance.getClass();
    if (type.isRecord()) {
      return isGeneratedRecordToString(instance);
    }
    var text = instance.toString();
    if (text == null) {
      return false;
    }
    for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
      // Lombok names a nested class with its outer ones: Outer.Inner(...)
      var start = text.indexOf(c.getSimpleName() + "(");
      if (start < 0
          || !text.endsWith(")")
          || !(start == 0 || text.charAt(start - 1) == '.')
          || !text.substring(0, start).chars().allMatch(ch -> ch == '.' || isNamePart(ch))) {
        continue;
      }
      var inside = text.substring(start + c.getSimpleName().length() + 1);
      if (inside.startsWith("super=")
          || Arrays.stream(c.getDeclaredFields())
              .anyMatch(field -> inside.startsWith(field.getName() + "="))) {
        return true;
      }
    }
    return false;
  }

  private static boolean isNamePart(int ch) {
    return Character.isJavaIdentifierPart(ch);
  }

  /** Whether a record's toString is the one the compiler generates: {@code Name[a=1, b=2]}. */
  private static boolean isGeneratedRecordToString(Object record) {
    var text = String.valueOf(record);
    var prefix = record.getClass().getSimpleName() + "[";
    if (!text.startsWith(prefix) || !text.endsWith("]")) {
      return false;
    }
    var components = Records.components(record.getClass());
    if (components == null || components.length == 0) {
      return text.equals(prefix + "]");
    }
    return text.startsWith(prefix + components[0].getName() + "=");
  }
}
