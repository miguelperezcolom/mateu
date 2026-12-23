package io.mateu.core.domain;

import java.lang.reflect.Field;
import java.lang.reflect.Modifier;

/**
 * Classes a library makes at run time out of the application's: a persistence library's lazy
 * object, a container's proxy. They extend the application's class but are not one of its own, and
 * the fields they inherit are empty: what they stand for is in another object.
 */
public final class MadeClasses {

  private MadeClasses() {}

  public static boolean isMade(Class<?> type) {
    if (type.isSynthetic() || type.isAnonymousClass()) {
      return true;
    }
    var name = type.getName();
    return name.contains("$$")
        || name.contains("$HibernateProxy")
        || name.contains("_ClientProxy")
        || name.contains("_Subclass");
  }

  /** {@code type}, or the class of the application's it was made of. */
  public static Class<?> real(Class<?> type) {
    var real = type;
    while (isMade(real) && real.getSuperclass() != null && real.getSuperclass() != Object.class) {
      real = real.getSuperclass();
    }
    return real;
  }

  /** The object {@code source} stands for, or itself when it is not one of these or hides it. */
  public static Object behind(Object source) {
    if (source == null || !isMade(source.getClass())) {
      return source;
    }
    var initializer = asked(source, "getHibernateLazyInitializer");
    if (initializer != null) {
      var real = asked(initializer, "getImplementation");
      return real == null ? source : real;
    }
    var target = asked(source, "getTargetSource"); // Spring's Advised
    if (target != null) {
      var real = asked(target, "getTarget");
      return real == null ? source : real;
    }
    return source;
  }

  private static Object asked(Object object, String method) {
    for (var type : object.getClass().getInterfaces()) {
      try {
        return type.getMethod(method).invoke(object);
      } catch (ReflectiveOperationException | RuntimeException none) {
        // not this one
      }
    }
    try {
      return object.getClass().getMethod(method).invoke(object);
    } catch (ReflectiveOperationException | RuntimeException none) {
      return null;
    }
  }

  /** What {@code field} holds in the object behind {@code source}, by its getter if it hides it. */
  static Object valueOf(Field field, Object source) throws ReflectiveOperationException {
    var behind = behind(source);
    if (behind == source && isMade(source.getClass()) && !Modifier.isStatic(field.getModifiers())) {
      var name = Character.toUpperCase(field.getName().charAt(0)) + field.getName().substring(1);
      for (var getter : new String[] {"get" + name, "is" + name, field.getName()}) {
        try {
          var method = source.getClass().getMethod(getter);
          if (field.getType().isAssignableFrom(method.getReturnType())) {
            return method.invoke(source);
          }
        } catch (NoSuchMethodException none) {
          // by another name, or none: the field itself
        }
      }
    }
    field.setAccessible(true);
    return field.get(behind);
  }
}
