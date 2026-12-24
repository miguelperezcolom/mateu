package io.mateu.core.application.runaction;

import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.uidl.interfaces.Creatable;
import io.mateu.uidl.interfaces.Editable;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.reflection.GenericClassProvider;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** What a list declares of its forms, read off the class alone: no list is made to ask it. */
final class CrudFormClasses {

  /** The declared classes; null among them for one that cannot be read. */
  private static final ClassValue<List<Class<?>>> DECLARED =
      new ClassValue<>() {
        @Override
        protected List<Class<?>> computeValue(Class<?> list) {
          var out = new ArrayList<Class<?>>();
          if (Crud.class.isAssignableFrom(list)) {
            for (var form : List.of("View", "Editor", "CreationForm")) {
              out.add(declared(list, Crud.class, form));
            }
          } else {
            if (Navigable.class.isAssignableFrom(list)) {
              out.add(declared(list, Navigable.class, "Detail"));
            }
            if (Editable.class.isAssignableFrom(list)) {
              out.add(declared(list, Editable.class, "Editor"));
            }
            if (Creatable.class.isAssignableFrom(list)) {
              out.add(declared(list, Creatable.class, "Form"));
            }
          }
          return Collections.unmodifiableList(out);
        }
      };

  private CrudFormClasses() {}

  /** Whether the list declares a form of that very class. */
  static boolean has(Class<?> list, Class<?> type) {
    return DECLARED.get(list).contains(type);
  }

  /** Whether a form of the list can be of that class without the list saying so. */
  static boolean mayHave(Class<?> list, Class<?> type) {
    return DECLARED.get(list).stream()
        .anyMatch(form -> form == null || (!form.equals(type) && form.isAssignableFrom(type)));
  }

  /** Whether nothing says what class one of its forms is of. */
  static boolean leavesOneUntold(Class<?> list) {
    return mayHave(list, Unnamed.class);
  }

  /** No list has a form of it: one it may have is one it says nothing of. */
  private static final class Unnamed {}

  private static Class<?> declared(Class<?> list, Class<?> of, String argument) {
    try {
      return GenericClassProvider.getGenericClass(list, of, argument);
    } catch (RuntimeException unreadable) {
      return null;
    }
  }
}
