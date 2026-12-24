package io.mateu.core.domain.out.componentmapper;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.reflection.read.AllFieldsProvider;
import io.mateu.uidl.annotations.EditableOnlyWhenCreating;
import io.mateu.uidl.annotations.GeneratedValue;
import io.mateu.uidl.annotations.PrimaryKey;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;

/**
 * A crud entity's TECHNICAL id: its declared id ({@code @PrimaryKey}, else a field named {@code
 * id}) when the entity does not let the user choose it — no {@code @EditableOnlyWhenCreating} (the
 * user types it on the creation form) and no {@code @GeneratedValue} (the server fills it into the
 * form). The store assigns it, so a creation form draws no input for it and a create never takes it
 * from the client: typing an existing id overwrote that record (GA Explorer pass, F6). The listing
 * already leaves it out (W-V-TABLE-ID).
 */
public final class TechnicalId {

  private TechnicalId() {}

  private static final ClassValue<java.util.Optional<String>> BY_CLASS =
      new ClassValue<>() {
        @Override
        protected java.util.Optional<String> computeValue(Class<?> type) {
          return java.util.Optional.ofNullable(compute(type));
        }
      };

  /** The technical id field of {@code entityClass}, or null when it has none. */
  public static String of(Class<?> entityClass) {
    return entityClass == null ? null : BY_CLASS.get(entityClass).orElse(null);
  }

  private static String compute(Class<?> entityClass) {
    Field id = null;
    for (var field : AllFieldsProvider.getAllFields(entityClass)) {
      if (MetaAnnotations.isPresent(field, PrimaryKey.class)) {
        id = field;
        break;
      }
      if (id == null && "id".equals(field.getName())) {
        id = field;
      }
    }
    return id != null && isTechnical(id) ? id.getName() : null;
  }

  /**
   * Request attribute naming the class of the record a crud's EDIT form is drawing (set by {@code
   * CrudFormComponentBuilder}), so the form's own technical id — and only that one, not an {@code
   * id} of a nested form — can be told apart.
   */
  public static final String EDITED_RECORD_CLASS = "mateu.crud.editedRecordClass";

  /**
   * Whether {@code field} is the technical id of the record a crud's EDIT form draws: shown, but
   * read-only — an edit saves the record it loaded and never takes the id from the client, so an
   * editable input only let the user clear it and be told "This record no longer exists".
   */
  public static boolean isLockedOnTheEditForm(
      Field field, Object instance, boolean forCreationForm, HttpRequest httpRequest) {
    if (forCreationForm || instance == null || httpRequest == null) {
      return false;
    }
    var type = instance instanceof Class<?> c ? c : instance.getClass();
    return httpRequest.getAttribute(EDITED_RECORD_CLASS) == type
        && field.getName().equals(of(type));
  }

  /**
   * Request attribute naming the row class of a grid field whose NEW-row editor is being drawn (set
   * by {@code CrudFieldHandlerHelper}). A row is part of the record it is edited in: no store
   * assigns its id, so its editor asks for it — hidden, a row whose id is required could not be
   * added at all.
   */
  public static final String NEW_ROW_CLASS = "mateu.grid.newRowClass";

  /**
   * Whether a creation form draws no input for {@code field} because the store assigns it: the
   * technical id of a crud's record. A grid row's is drawn, unless its persistence annotations say
   * the database generates it.
   */
  public static boolean isAssignedOnCreation(Field field, Object instance, HttpRequest rq) {
    var type =
        instance == null
            ? field.getDeclaringClass()
            : instance instanceof Class<?> c ? c : instance.getClass();
    if (!field.getName().equals(of(type))) {
      return false;
    }
    var newRow =
        rq != null
            && rq.getAttribute(NEW_ROW_CLASS) instanceof Class<?> part
            && (part == type || (instance == null && type.isAssignableFrom(part)));
    return !newRow || isGeneratedByTheDatabase(field);
  }

  /**
   * The {@code form} of an object that is part of the record being created: as for a row, no store
   * assigns its id, so it is asked for. Null {@code part}: the form is not one to create it.
   */
  static <T> T askingForThatOf(
      Object part, HttpRequest httpRequest, java.util.function.Supplier<T> form) {
    if (part == null || httpRequest == null) {
      return form.get();
    }
    var before = httpRequest.getAttribute(NEW_ROW_CLASS);
    httpRequest.setAttribute(NEW_ROW_CLASS, part instanceof Class<?> type ? type : part.getClass());
    try {
      return form.get();
    } finally {
      httpRequest.setAttribute(NEW_ROW_CLASS, before);
    }
  }

  /** JPA's {@code @GeneratedValue}, by name: Mateu does not depend on JPA. */
  public static boolean isGeneratedByTheDatabase(Field field) {
    return java.util.Arrays.stream(field.getAnnotations())
        .map(annotation -> annotation.annotationType().getName())
        .anyMatch(
            name ->
                name.equals("jakarta.persistence.GeneratedValue")
                    || name.equals("javax.persistence.GeneratedValue"));
  }

  /** Whether the user does not choose this id field (see the class comment). */
  public static boolean isTechnical(Field field) {
    return !MetaAnnotations.isPresent(field, EditableOnlyWhenCreating.class)
        && !MetaAnnotations.isPresent(field, GeneratedValue.class);
  }
}
